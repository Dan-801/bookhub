// RAWG falso para os testes: mesmos métodos de src/clients/rawg.client.js, sem rede.
// Os dados imitam o RAWG de verdade (ids, datas e gêneros conferidos em 02/12/2026).

import { AppError } from "../../src/errors/app-error.js";

export const FICHAS = {
  9767: {
    rawg_id: 9767,
    name: "Hollow Knight",
    released_at: "2017-02-23",
    cover_url: "https://media.rawg.io/media/games/4cf/hollow.jpg",
    description: "Forge your own path in Hollow Knight! An epic action adventure through a vast ruined kingdom of insects and heroes.",
    genres: [
      { rawg_id: 4, name: "Action" },
      { rawg_id: 51, name: "Indie" },
      { rawg_id: 83, name: "Platformer" },
    ],
  },
  654: {
    rawg_id: 654,
    name: "Stardew Valley",
    released_at: "2016-02-25",
    cover_url: "https://media.rawg.io/media/games/713/stardew.jpg",
    description: "You've inherited your grandfather's old farm plot in Stardew Valley.",
    genres: [
      { rawg_id: 5, name: "RPG" },
      { rawg_id: 14, name: "Simulation" },
      { rawg_id: 51, name: "Indie" },
    ],
  },
  22121: {
    rawg_id: 22121,
    name: "Celeste",
    released_at: "2018-01-25",
    cover_url: "https://media.rawg.io/media/games/594/celeste.jpg",
    description: "Help Madeline survive her inner demons on her journey to the top of Celeste Mountain.",
    genres: [
      { rawg_id: 51, name: "Indie" },
      { rawg_id: 83, name: "Platformer" },
    ],
  },
  // Gênero que não está no catálogo em memória (Adventure, 3): é criado com o nome em inglês.
  // Sem data, capa nem descrição: o RAWG às vezes não tem.
  777: {
    rawg_id: 777,
    name: "Jogo Sem Data",
    released_at: null,
    cover_url: null,
    description: null,
    genres: [{ rawg_id: 3, name: "Adventure" }],
  },
};

export function criarRawgFalso() {
  const estado = { fora: false, chamadas: 0 };

  function talvezFalhar() {
    estado.chamadas++;
    if (estado.fora) {
      throw new AppError(502, "RAWG_UNAVAILABLE", "O RAWG não respondeu. Tente de novo em instantes.");
    }
  }

  return {
    estado,
    async buscarJogos({ search, page }) {
      talvezFalhar();
      const achados = Object.values(FICHAS)
        .filter((f) => f.name.toLowerCase().includes(search.toLowerCase()))
        .map(({ genres, description, ...resumo }) => resumo); // a busca do RAWG não traz descrição
      const inicio = (page - 1) * 20;
      return { total: achados.length, jogos: achados.slice(inicio, inicio + 20) };
    },
    async buscarJogo(rawgId) {
      talvezFalhar();
      return FICHAS[rawgId] ? structuredClone(FICHAS[rawgId]) : null;
    },
  };
}
