// Jogo anunciado: validação do que chega nas rotas e formato do que sai.
// Regras de docs/api/rotas.md, seção "Obras (jogos)".

import {
  exigirObjeto,
  camposNaoAceitos,
  lerPaginacao,
  lerIdDaQuery,
  ehId,
  lancarSeHouver,
} from "./validacao.js";

const PRECO_MAXIMO = 99999999.99; // DECIMAL(10,2)
const RAWG_ID_MAXIMO = 2147483647; // games.rawg_id INT
const BUSCA_MIN = 2;
const BUSCA_MAX = 100;
const OFERTAS = ["rental", "sale"];

// Campos que vêm do RAWG ou da sessão: quem chama não escolhe.
const CAMPOS_DO_RAWG = ["name", "released_at", "cover_url", "genres", "genre_ids"];
export const DESCRICAO_MAX = 5000; // a mesma do cliente do RAWG

// GET /rawg/games
export function validarBuscaRawg(query) {
  const problemas = camposNaoAceitos(query, ["search", "page"]);
  let search;
  if (typeof query.search !== "string" || query.search.trim().length < BUSCA_MIN) {
    problemas.push({ field: "search", message: `Obrigatório, com pelo menos ${BUSCA_MIN} caracteres.` });
  } else {
    search = query.search.trim();
    if (search.length > BUSCA_MAX) {
      problemas.push({ field: "search", message: `No máximo ${BUSCA_MAX} caracteres.` });
    }
  }
  const { page } = lerPaginacao({ page: query.page }, problemas);
  lancarSeHouver(problemas);
  return { search, page };
}

// GET /games
export function validarFiltrosLista(query) {
  const problemas = camposNaoAceitos(query, ["search", "genre_id", "offer", "owner_id", "page", "limit"]);

  let search = null;
  if (query.search !== undefined) {
    if (typeof query.search !== "string") {
      problemas.push({ field: "search", message: "Envie um único texto." });
    } else if (query.search.trim() !== "") {
      search = query.search.trim();
    }
  }
  const genreId = lerIdDaQuery(query.genre_id, "genre_id", problemas);
  const ownerId = lerIdDaQuery(query.owner_id, "owner_id", problemas);

  let offer = null;
  if (query.offer !== undefined) {
    if (!OFERTAS.includes(query.offer)) {
      problemas.push({ field: "offer", message: "Precisa ser rental ou sale." });
    } else {
      offer = query.offer;
    }
  }

  const paginacao = lerPaginacao(query, problemas);
  lancarSeHouver(problemas);
  return { search, genreId, ownerId, offer, ...paginacao };
}

// GET /games/ranking: sem filtros (a semana é sempre os últimos 7 dias).
export function validarRanking(query) {
  lancarSeHouver(camposNaoAceitos(query, []));
}

// POST /games: { rawg_id, rental_price?, sale_price?, description? }. Preço que não vem = não oferecido.
// description: o texto do anúncio (em português, escrito pelo admin). Sem ela (ou vazia),
// vale a descrição do RAWG, que vem em inglês.
export function validarAnuncio(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["rawg_id", "rental_price", "sale_price", "description"]).map(explicarCampo);

  let rawgId;
  if (!Number.isInteger(body.rawg_id) || body.rawg_id < 1 || body.rawg_id > RAWG_ID_MAXIMO) {
    problemas.push({ field: "rawg_id", message: "Obrigatório, número inteiro maior que 0." });
  } else {
    rawgId = body.rawg_id;
  }
  const precos = {
    rental_price: lerPreco(body.rental_price ?? null, "rental_price", problemas),
    sale_price: lerPreco(body.sale_price ?? null, "sale_price", problemas),
  };
  const description = lerDescricao(body.description ?? null, problemas);
  if (problemas.length === 0) {
    conferirRegrasDePreco(precos, problemas);
  }

  lancarSeHouver(problemas);
  return { rawgId, ...precos, description };
}

// PATCH /games/:id: { rental_price?, sale_price?, description? }, pelo menos um. Devolve só os enviados.
// As regras entre os dois preços dependem do que já está gravado: ver aplicarPrecos.
// description null (ou vazia) deixa o anúncio sem descrição.
export function validarAlteracaoAnuncio(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["rental_price", "sale_price", "description"]).map(explicarCampo);
  const alteracao = {};
  for (const campo of ["rental_price", "sale_price"]) {
    if (campo in body) {
      alteracao[campo] = lerPreco(body[campo], campo, problemas);
    }
  }
  if ("description" in body) {
    alteracao.description = lerDescricao(body.description, problemas);
  }
  if (Object.keys(alteracao).length === 0 && problemas.length === 0) {
    problemas.push({ field: "body", message: "Envie pelo menos um campo: rental_price, sale_price ou description." });
  }
  lancarSeHouver(problemas);
  return alteracao;
}

// Junta o que foi enviado com o que já está gravado e confere as regras de preço.
export function aplicarPrecos(atuais, alteracao) {
  const finais = {
    rental_price: "rental_price" in alteracao ? alteracao.rental_price : precoOuNulo(atuais.rental_price),
    sale_price: "sale_price" in alteracao ? alteracao.sale_price : precoOuNulo(atuais.sale_price),
  };
  const problemas = [];
  conferirRegrasDePreco(finais, problemas);
  lancarSeHouver(problemas);
  return finais;
}

// PUT /games/:id/genres: { genre_ids: [1, 2] }. Lista vazia deixa o jogo sem gênero.
export function validarGeneros(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["genre_ids"]);
  let ids;
  if (!Array.isArray(body.genre_ids)) {
    problemas.push({ field: "genre_ids", message: "Obrigatório: uma lista de ids de gênero (pode ser vazia)." });
  } else if (!body.genre_ids.every(ehId)) {
    problemas.push({ field: "genre_ids", message: "Cada item precisa ser um número inteiro maior que 0." });
  } else if (new Set(body.genre_ids).size !== body.genre_ids.length) {
    problemas.push({ field: "genre_ids", message: "A lista tem gênero repetido." });
  } else {
    ids = body.genre_ids;
  }
  lancarSeHouver(problemas);
  return ids;
}

// Um item do Top 10 da semana: o anúncio e quantas vezes foi comprado (ou alugado).
export function formatarItemRanking(linha, posicao) {
  return {
    position: posicao,
    total: Number(linha.total),
    game: {
      id: linha.id,
      name: linha.name,
      cover_url: linha.cover_url,
      rental_price: precoOuNulo(linha.rental_price),
      sale_price: precoOuNulo(linha.sale_price),
      owner: { id: linha.owner_id, name: linha.owner_name },
    },
  };
}

// O que sai nas respostas. generos: [{ id, name }].
export function formatarJogo(linha, generos = []) {
  return {
    id: linha.id,
    rawg_id: linha.rawg_id,
    name: linha.name,
    released_at: formatarData(linha.released_at),
    cover_url: linha.cover_url,
    description: linha.description ?? null,
    rental_price: precoOuNulo(linha.rental_price),
    sale_price: precoOuNulo(linha.sale_price),
    owner: { id: linha.owner_id, name: linha.owner_name },
    genres: generos.map((g) => ({ id: g.id, name: g.name })),
    created_at: linha.created_at,
  };
}

// O mysql2 devolve DECIMAL como texto ("9.90"). Na resposta vai como número.
function precoOuNulo(valor) {
  return valor === null || valor === undefined ? null : Number(valor);
}

// DATE do banco chega como Date à meia-noite UTC (a conexão é em UTC). Na resposta, "AAAA-MM-DD".
function formatarData(valor) {
  if (valor instanceof Date) {
    return valor.toISOString().slice(0, 10);
  }
  return valor ?? null;
}

// Texto da descrição: sem espaços nas pontas; vazio vira null.
function lerDescricao(valor, problemas) {
  if (valor === null) {
    return null;
  }
  if (typeof valor !== "string") {
    problemas.push({ field: "description", message: "Precisa ser um texto, ou null para ficar sem descrição." });
    return undefined;
  }
  const limpo = valor.trim();
  if (limpo.length > DESCRICAO_MAX) {
    problemas.push({ field: "description", message: `No máximo ${DESCRICAO_MAX} caracteres.` });
    return undefined;
  }
  return limpo === "" ? null : limpo;
}

function lerPreco(valor, campo, problemas) {
  if (valor === null) {
    return null;
  }
  const centavos = typeof valor === "number" ? valor * 100 : NaN;
  if (!Number.isFinite(valor) || valor <= 0 || valor > PRECO_MAXIMO || Math.abs(centavos - Math.round(centavos)) > 1e-6) {
    problemas.push({
      field: campo,
      message: "Precisa ser um número maior que 0, com até 2 casas decimais, ou null para não oferecer.",
    });
    return undefined;
  }
  return Math.round(centavos) / 100;
}

function conferirRegrasDePreco({ rental_price, sale_price }, problemas) {
  if (rental_price === null && sale_price === null) {
    problemas.push({
      field: "body",
      message: "Ofereça pelo menos uma modalidade: rental_price, sale_price ou os dois.",
    });
  } else if (rental_price !== null && sale_price !== null && sale_price <= rental_price) {
    problemas.push({ field: "sale_price", message: "Precisa ser maior que rental_price." });
  }
}

function explicarCampo(problema) {
  if (problema.field === "owner_id") {
    return { field: "owner_id", message: "O dono é sempre quem está logado." };
  }
  if (CAMPOS_DO_RAWG.includes(problema.field)) {
    return {
      field: problema.field,
      message: "Vem do RAWG. Os gêneros mudam em PUT /games/:id/genres; a capa, em PUT /games/:id/cover.",
    };
  }
  return problema;
}
