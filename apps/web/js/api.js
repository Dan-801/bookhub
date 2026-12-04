// Todas as chamadas HTTP para a API da STAYVILE.
//
// A página é servida pela própria API, no mesmo endereço. Por isso o cookie de
// sessão (HttpOnly, que o JavaScript nem consegue ler) vai junto sozinho em cada
// chamada, e não há CORS para configurar.

// Erro devolvido pela API, no formato { error: { code, message, details } }.
export class ErroApi extends Error {
  constructor(status, corpo) {
    const erro = (corpo && corpo.error) || {};
    super(erro.message || "A API respondeu com o status " + status + ".");
    this.name = "ErroApi";
    this.status = status;
    this.code = erro.code || null;
    this.details = erro.details || [];
  }
}

// Monta a query string sem os filtros vazios: { search: "x", page: 1 } -> "?search=x&page=1".
export function consulta(filtros = {}) {
  const params = new URLSearchParams();
  for (const [nome, valor] of Object.entries(filtros)) {
    if (valor !== undefined && valor !== null && valor !== "") {
      params.set(nome, String(valor));
    }
  }
  const texto = params.toString();
  return texto ? "?" + texto : "";
}

// fetch chega por parâmetro para os testes trocarem por um falso.
export function criarApi({ fetch = (...args) => globalThis.fetch(...args) } = {}) {
  async function chamar(metodo, caminho, corpo) {
    const opcoes = { method: metodo, headers: { Accept: "application/json" }, credentials: "same-origin" };
    if (corpo !== undefined) {
      opcoes.headers["Content-Type"] = "application/json";
      opcoes.body = JSON.stringify(corpo);
    }

    let resposta;
    try {
      resposta = await fetch(caminho, opcoes);
    } catch {
      throw new ErroApi(0, {
        error: { code: "NETWORK_ERROR", message: "Não consegui falar com a API. Ela está ligada?" },
      });
    }

    if (resposta.status === 204) {
      return null;
    }
    const json = await resposta.json().catch(() => null);
    if (!resposta.ok) {
      throw new ErroApi(resposta.status, json);
    }
    return json;
  }

  // Junta todas as páginas de uma lista (100 por vez). Usado para saber o que a
  // pessoa já alugou e comprou, que a vitrine precisa ver inteiro.
  async function todas(caminho, filtros = {}) {
    const itens = [];
    for (let page = 1; ; page++) {
      const pagina = await chamar("GET", caminho + consulta({ ...filtros, limit: 100, page }));
      itens.push(...pagina.data);
      if (pagina.data.length === 0 || itens.length >= pagina.total) {
        return itens;
      }
    }
  }

  return {
    chamar,
    todas,

    // Conta e login
    minhaConta: () => chamar("GET", "/users/me"),
    cadastrar: (dados) => chamar("POST", "/users", dados),
    entrar: (dados) => chamar("POST", "/auth/login", dados),
    sair: () => chamar("POST", "/auth/logout"),
    trocarEmpresa: (companyId) => chamar("PUT", "/auth/company", { company_id: companyId }),

    // Empresas e membros
    minhasEmpresas: () => chamar("GET", "/companies"),
    criarEmpresa: (name) => chamar("POST", "/companies", { name }),
    membros: (filtros) => chamar("GET", "/members" + consulta(filtros)),
    adicionarMembro: (email, role) => chamar("POST", "/members", { email, role }),
    mudarPapel: (userId, role) => chamar("PATCH", "/members/" + userId, { role }),
    removerMembro: (userId) => chamar("DELETE", "/members/" + userId),

    // Jogos e gêneros
    generos: () => chamar("GET", "/genres"),
    jogos: (filtros) => chamar("GET", "/games" + consulta(filtros)),
    buscarNoRawg: (search, page) => chamar("GET", "/rawg/games" + consulta({ search, page })),
    anunciar: (dados) => chamar("POST", "/games", dados),
    alterarPrecos: (gameId, precos) => chamar("PATCH", "/games/" + gameId, precos),
    retirar: (gameId) => chamar("DELETE", "/games/" + gameId),

    // Aluguéis e compras
    alugueis: (filtros) => chamar("GET", "/loans" + consulta(filtros)),
    alugar: (gameId) => chamar("POST", "/loans", { game_id: gameId }),
    pagar: (loanId) => chamar("POST", "/loans/" + loanId + "/payments"),
    pagamentos: (loanId) => chamar("GET", "/loans/" + loanId + "/payments"),
    devolver: (loanId) => chamar("POST", "/loans/" + loanId + "/return"),
    compras: (filtros) => chamar("GET", "/purchases" + consulta(filtros)),
    comprar: (gameId) => chamar("POST", "/purchases", { game_id: gameId }),
  };
}
