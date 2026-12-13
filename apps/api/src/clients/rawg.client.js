// Cliente da API do RAWG (https://rawg.io/apidocs): busca jogos e a ficha de um jogo.
//
// A chave fica só no servidor: o frontend nunca fala direto com o RAWG. Qualquer
// falha (sem chave, sem resposta, demora, erro 5xx, resposta que não é JSON) vira
// 502 RAWG_UNAVAILABLE para quem chamou, e o motivo vai só para o log, sem a chave.
//
// O cliente é injetado na aplicação (criarApp({ rawg })). Os testes usam um RAWG
// falso (tests/apoio/rawg-falso.js), sem rede.

import { AppError } from "../errors/app-error.js";

const BASE_URL = "https://api.rawg.io/api";
const TEMPO_MAXIMO_MS = 8000;
export const ITENS_POR_PAGINA = 20;

export function criarRawgClient({ apiKey, fetch: buscar = globalThis.fetch, baseUrl = BASE_URL, timeoutMs = TEMPO_MAXIMO_MS } = {}) {
  // Devolve o JSON da resposta, ou null quando o RAWG responde 404.
  async function pedir(caminho, parametros = {}) {
    if (!apiKey) {
      console.error("RAWG: RAWG_API_KEY não configurada.");
      throw rawgIndisponivel();
    }
    const url = new URL(`${baseUrl}${caminho}`);
    for (const [nome, valor] of Object.entries(parametros)) {
      url.searchParams.set(nome, String(valor));
    }
    url.searchParams.set("key", apiKey);

    let resposta;
    try {
      resposta = await buscar(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (erro) {
      console.error(`RAWG: sem resposta em ${caminho} (${erro.name}).`);
      throw rawgIndisponivel();
    }
    if (resposta.status === 404) {
      return null;
    }
    if (!resposta.ok) {
      console.error(`RAWG: respondeu ${resposta.status} em ${caminho}.`);
      throw rawgIndisponivel();
    }
    try {
      return await resposta.json();
    } catch {
      console.error(`RAWG: resposta que não é JSON em ${caminho}.`);
      throw rawgIndisponivel();
    }
  }

  return {
    // { total, jogos: [{ rawg_id, name, released_at, cover_url }] }.
    // Página depois da última: o RAWG responde 404, e aqui vira lista vazia.
    async buscarJogos({ search, page }) {
      const corpo = await pedir("/games", { search, page, page_size: ITENS_POR_PAGINA });
      if (!corpo) {
        return { total: 0, jogos: [] };
      }
      return { total: Number(corpo.count) || 0, jogos: (corpo.results ?? []).map(resumo) };
    },

    // Ficha com a descrição e os gêneros, ou null se o jogo não existe no RAWG.
    async buscarJogo(rawgId) {
      const corpo = await pedir(`/games/${rawgId}`);
      if (!corpo) {
        return null;
      }
      return {
        ...resumo(corpo),
        description: descricao(corpo.description_raw),
        genres: (corpo.genres ?? []).map((g) => ({ rawg_id: g.id, name: g.name })),
      };
    },
  };
}

function resumo(jogo) {
  return {
    rawg_id: jogo.id,
    name: jogo.name,
    released_at: jogo.released || null, // "AAAA-MM-DD", ou vazio quando o RAWG não sabe
    cover_url: jogo.background_image || null,
  };
}

// A descrição em texto puro (description_raw), sem HTML. O RAWG só tem em inglês.
// Vazia vira null; muito longa é cortada, para caber folgada no TEXT do banco.
export const DESCRICAO_MAX = 5000;

function descricao(texto) {
  if (typeof texto !== "string" || texto.trim() === "") {
    return null;
  }
  const limpo = texto.trim();
  return limpo.length > DESCRICAO_MAX ? limpo.slice(0, DESCRICAO_MAX - 1).trimEnd() + "…" : limpo;
}

function rawgIndisponivel() {
  return new AppError(502, "RAWG_UNAVAILABLE", "O RAWG não respondeu. Tente de novo em instantes.");
}
