// Testes de /games e /rawg/games com repositórios em memória e um RAWG falso.
// Cada caso segue uma linha das tabelas de status de docs/api/rotas.md.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarApi } from "./apoio/api.js";

let api;
beforeEach(async () => {
  api = await iniciarApi();
});
afterEach(() => api.fechar());

describe("exigências comuns", () => {
  it("401 sem login, 403 NO_ACTIVE_COMPANY sem empresa ativa", async () => {
    assert.equal((await api.chamar("GET", "/games")).status, 401);
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    for (const [metodo, caminho] of [
      ["GET", "/rawg/games?search=hollow"],
      ["GET", "/games"],
      ["POST", "/games"],
      ["GET", "/games/1"],
      ["PATCH", "/games/1"],
      ["PUT", "/games/1/genres"],
      ["DELETE", "/games/1"],
    ]) {
      const res = await api.chamar(metodo, caminho, { cookie });
      assert.equal(res.status, 403, `${metodo} ${caminho}`);
      assert.equal(res.corpo.error.code, "NO_ACTIVE_COMPANY");
    }
  });
});

describe("GET /rawg/games", () => {
  it("200: repassa a busca e marca already_listed para o que o usuário já anuncia nesta empresa", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    await api.mudarPapel(ana.cookie, bruno.usuario.id, "admin"); // só admin busca para anunciar
    await api.anunciar(ana.cookie, 9767);

    const daAna = await api.esperar(200, "GET", "/rawg/games?search=ll", { cookie: ana.cookie });
    assert.equal(daAna.corpo.page, 1);
    const hollow = daAna.corpo.data.find((j) => j.rawg_id === 9767);
    assert.deepEqual(Object.keys(hollow).sort(), ["already_listed", "cover_url", "name", "rawg_id", "released_at"]);
    assert.equal(hollow.already_listed, true);
    assert.equal(daAna.corpo.data.find((j) => j.rawg_id === 654).already_listed, false);

    // O anúncio é da Ana: para o Bruno, o mesmo jogo continua livre.
    const doBruno = await api.esperar(200, "GET", "/rawg/games?search=hollow", { cookie: bruno.cookie });
    assert.equal(doBruno.corpo.data[0].already_listed, false);
  });

  it("403: membro comum não busca no RAWG (só admin anuncia), e nem chama o RAWG", async () => {
    const { bruno } = await api.empresaComAdminEMembro();
    const res = await api.chamar("GET", "/rawg/games?search=hollow", { cookie: bruno.cookie });
    assert.equal(res.status, 403);
    assert.equal(res.corpo.error.code, "FORBIDDEN");
    assert.equal(api.rawg.estado.chamadas, 0);
  });

  it("200: lista vazia quando o RAWG não acha nada", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.esperar(200, "GET", "/rawg/games?search=zzzz", { cookie: ana.cookie });
    assert.deepEqual(res.corpo, { data: [], page: 1, total: 0 });
  });

  it("400: search faltando, curta demais, page inválida ou filtro desconhecido", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    for (const q of ["", "?search=a", "?search=%20%20x%20", "?search=hollow&page=0", "?search=hollow&genre=4"]) {
      assert.equal((await api.chamar("GET", `/rawg/games${q}`, { cookie: ana.cookie })).status, 400, q);
    }
    assert.equal(api.rawg.estado.chamadas, 0, "busca inválida nem chega ao RAWG");
  });

  it("502: o RAWG fora do ar", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    api.rawg.estado.fora = true;
    const res = await api.chamar("GET", "/rawg/games?search=hollow", { cookie: ana.cookie });
    assert.equal(res.status, 502);
    assert.equal(res.corpo.error.code, "RAWG_UNAVAILABLE");
  });
});

describe("POST /games", () => {
  it("201: grava a ficha do RAWG (com a descrição), o dono, a empresa e os gêneros em português", async () => {
    const { empresa, ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("POST", "/games", {
      cookie: ana.cookie,
      body: { rawg_id: 9767, rental_price: 9.9, sale_price: 79.9 },
    });
    assert.equal(res.status, 201);
    assert.equal(res.corpo.name, "Hollow Knight");
    assert.equal(res.corpo.released_at, "2017-02-23");
    assert.equal(res.corpo.rental_price, 9.9);
    assert.equal(res.corpo.sale_price, 79.9);
    assert.match(res.corpo.description, /^Forge your own path in Hollow Knight!/);
    assert.deepEqual(res.corpo.owner, { id: ana.usuario.id, name: "Ana" });
    assert.deepEqual(res.corpo.genres.map((g) => g.name), ["Ação", "Indie", "Plataforma"]);
    assert.equal(api.controle.jogos.get(res.corpo.id).company_id, empresa.id);
  });

  it("403: membro comum não anuncia; nada é gravado e o RAWG nem é chamado", async () => {
    const { bruno } = await api.empresaComAdminEMembro();
    const res = await api.chamar("POST", "/games", { cookie: bruno.cookie, body: { rawg_id: 9767, sale_price: 10 } });
    assert.equal(res.status, 403);
    assert.equal(res.corpo.error.code, "FORBIDDEN");
    assert.equal(api.controle.jogos.size, 0);
    assert.equal(api.rawg.estado.chamadas, 0);
  });

  it("201: só um preço; o outro vira null (modalidade não oferecida)", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const soAluga = await api.anunciar(ana.cookie, 654, { rental_price: 7.5 });
    assert.equal(soAluga.sale_price, null);
    const soVende = await api.anunciar(ana.cookie, 22121, { sale_price: 59.9, rental_price: null });
    assert.equal(soVende.rental_price, null);
  });

  it("201: gênero que o catálogo não tem é criado com o nome do RAWG; data, capa e descrição podem vir vazias", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 777, { sale_price: 10 });
    assert.deepEqual(jogo.genres.map((g) => g.name), ["Adventure"]);
    assert.equal(jogo.released_at, null);
    assert.equal(jogo.cover_url, null);
    assert.equal(jogo.description, null);
    assert.equal(api.controle.generos.size, 6);
  });

  it("o mesmo jogo pode ser anunciado por outro admin, ou pelo mesmo admin em outra empresa", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    await api.mudarPapel(ana.cookie, bruno.usuario.id, "admin");
    await api.anunciar(ana.cookie, 9767);
    await api.anunciar(bruno.cookie, 9767);
    await api.criarEmpresa(ana.cookie, "Clube do Cartucho");
    await api.anunciar(ana.cookie, 9767);
  });

  it("409: o dono já anuncia o jogo nesta empresa, inclusive anúncio retirado; e nem chama o RAWG", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    await api.esperar(204, "DELETE", `/games/${jogo.id}`, { cookie: ana.cookie });
    const chamadasAntes = api.rawg.estado.chamadas;

    const res = await api.chamar("POST", "/games", { cookie: ana.cookie, body: { rawg_id: 9767, sale_price: 50 } });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "GAME_ALREADY_LISTED");
    assert.equal(api.rawg.estado.chamadas, chamadasAntes);
  });

  it("400: rawg_id faltando ou inválido, preços inválidos e campos que vêm do RAWG ou da sessão", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const casos = [
      [{ rental_price: 5 }, ["rawg_id"]],
      [{ rawg_id: "9767", rental_price: 5 }, ["rawg_id"]],
      [{ rawg_id: 9767, rental_price: 0 }, ["rental_price"]],
      [{ rawg_id: 9767, rental_price: -1 }, ["rental_price"]],
      [{ rawg_id: 9767, rental_price: 9.999 }, ["rental_price"]],
      [{ rawg_id: 9767, rental_price: "9.90" }, ["rental_price"]],
      [{ rawg_id: 9767, sale_price: 100000000 }, ["sale_price"]],
      [{ rawg_id: 9767 }, ["body"]],
      [{ rawg_id: 9767, rental_price: null, sale_price: null }, ["body"]],
      [{ rawg_id: 9767, rental_price: 20, sale_price: 20 }, ["sale_price"]],
      [{ rawg_id: 9767, rental_price: 20, sale_price: 10 }, ["sale_price"]],
      [{ rawg_id: 9767, rental_price: 5, owner_id: 2, name: "X" }, ["name", "owner_id"]],
    ];
    for (const [body, campos] of casos) {
      const res = await api.chamar("POST", "/games", { cookie: ana.cookie, body });
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), campos, JSON.stringify(body));
    }
    assert.equal(api.rawg.estado.chamadas, 0);
  });

  it("aceita preço com 2 casas decimais sem erro de arredondamento (0.1 + 0.2)", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767, { rental_price: 0.1 + 0.2 });
    assert.equal(jogo.rental_price, 0.3);
  });

  it("404: rawg_id que não existe no RAWG", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("POST", "/games", { cookie: ana.cookie, body: { rawg_id: 123456, sale_price: 10 } });
    assert.equal(res.status, 404);
    assert.equal(api.controle.jogos.size, 0);
  });

  it("502: o RAWG fora do ar, e nada é gravado", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    api.rawg.estado.fora = true;
    const res = await api.chamar("POST", "/games", { cookie: ana.cookie, body: { rawg_id: 9767, sale_price: 10 } });
    assert.equal(res.status, 502);
    assert.equal(api.controle.jogos.size, 0);
  });
});

describe("GET /games", () => {
  async function vitrine() {
    const base = await api.empresaComAdminEMembro();
    await api.anunciar(base.ana.cookie, 9767, { rental_price: 9.9, sale_price: 79.9 }); // Hollow Knight
    await api.anunciar(base.ana.cookie, 654, { rental_price: 7.5 }); // Stardew: só aluga
    // Celeste: só vende, do Bruno (anunciou quando era admin; hoje é membro)
    await api.comoAdminTemporario(base.ana.cookie, base.bruno, () => api.anunciar(base.bruno.cookie, 22121, { sale_price: 59.9 }));
    return base;
  }

  it("200: lista os jogos da empresa ativa, em ordem de nome, com dono, preços e gêneros", async () => {
    const { bruno } = await vitrine();
    const res = await api.esperar(200, "GET", "/games", { cookie: bruno.cookie });
    assert.equal(res.corpo.total, 3);
    assert.deepEqual(res.corpo.data.map((j) => j.name), ["Celeste", "Hollow Knight", "Stardew Valley"]);
    assert.equal(res.corpo.data[1].owner.name, "Ana");
    assert.deepEqual(res.corpo.data[0].genres.map((g) => g.name), ["Indie", "Plataforma"]);
  });

  it("filtra por search, genre_id, offer e owner_id, e pagina", async () => {
    const { ana, bruno } = await vitrine();
    const nomes = async (q) => (await api.esperar(200, "GET", `/games${q}`, { cookie: ana.cookie })).corpo.data.map((j) => j.name);
    assert.deepEqual(await nomes("?search=KNI"), ["Hollow Knight"]);
    assert.deepEqual(await nomes("?genre_id=4"), ["Stardew Valley"]); // RPG
    assert.deepEqual(await nomes("?genre_id=3"), ["Celeste", "Hollow Knight"]); // Plataforma
    assert.deepEqual(await nomes("?offer=rental"), ["Hollow Knight", "Stardew Valley"]);
    assert.deepEqual(await nomes("?offer=sale"), ["Celeste", "Hollow Knight"]);
    assert.deepEqual(await nomes(`?owner_id=${bruno.usuario.id}`), ["Celeste"]);
    const pagina = await api.esperar(200, "GET", "/games?limit=1&page=3", { cookie: ana.cookie });
    assert.deepEqual([pagina.corpo.total, pagina.corpo.data.map((j) => j.name)], [3, ["Stardew Valley"]]);
  });

  it("isolamento: outra empresa tem a sua vitrine, e anúncio retirado some", async () => {
    const { ana } = await vitrine();
    const carla = await api.pessoa("Carla", "carla@email.com");
    await api.criarEmpresa(carla.cookie, "Clube do Cartucho");
    assert.equal((await api.esperar(200, "GET", "/games", { cookie: carla.cookie })).corpo.total, 0);

    const [primeiro] = (await api.esperar(200, "GET", "/games", { cookie: ana.cookie })).corpo.data;
    await api.esperar(204, "DELETE", `/games/${primeiro.id}`, { cookie: ana.cookie });
    assert.equal((await api.esperar(200, "GET", "/games", { cookie: ana.cookie })).corpo.total, 2);
  });

  it("400: filtros inválidos", async () => {
    const { ana } = await vitrine();
    const res = await api.chamar("GET", "/games?genre_id=abc&owner_id=0&offer=troca&limit=500&cor=azul", {
      cookie: ana.cookie,
    });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["cor", "genre_id", "limit", "offer", "owner_id"]);
  });
});

describe("GET /games/:id", () => {
  it("200: a ficha completa", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 654, { rental_price: 7.5 });
    const res = await api.esperar(200, "GET", `/games/${jogo.id}`, { cookie: bruno.cookie });
    assert.deepEqual(res.corpo, jogo);
  });

  it("404: jogo de outra empresa responde igual a jogo inexistente", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 654, { rental_price: 7.5 });
    const carla = await api.pessoa("Carla", "carla@email.com");
    await api.criarEmpresa(carla.cookie, "Clube do Cartucho");
    const alheio = await api.chamar("GET", `/games/${jogo.id}`, { cookie: carla.cookie });
    const inexistente = await api.chamar("GET", "/games/999", { cookie: carla.cookie });
    assert.equal(alheio.status, 404);
    assert.deepEqual(alheio.corpo, inexistente.corpo);
  });

  it("400: id inválido", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    assert.equal((await api.chamar("GET", "/games/abc", { cookie: ana.cookie })).status, 400);
  });
});

describe("PATCH /games/:id", () => {
  it("200: o dono muda um preço; o outro fica como estava (mesmo sem ser mais admin)", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const jogo = await api.comoAdminTemporario(ana.cookie, bruno, () =>
      api.anunciar(bruno.cookie, 9767, { rental_price: 9.9, sale_price: 79.9 })
    );
    const res = await api.esperar(200, "PATCH", `/games/${jogo.id}`, { cookie: bruno.cookie, body: { sale_price: 69.9 } });
    assert.equal(res.corpo.sale_price, 69.9);
    assert.equal(res.corpo.rental_price, 9.9);
  });

  it("200: null deixa de oferecer a modalidade; o admin da empresa também pode alterar", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const jogo = await api.comoAdminTemporario(ana.cookie, bruno, () =>
      api.anunciar(bruno.cookie, 9767, { rental_price: 9.9, sale_price: 79.9 })
    );
    const res = await api.esperar(200, "PATCH", `/games/${jogo.id}`, { cookie: ana.cookie, body: { rental_price: null } });
    assert.equal(res.corpo.rental_price, null);
  });

  it("400: o resultado final quebra as regras de preço (contando o que já está gravado)", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767, { rental_price: 9.9, sale_price: 79.9 });
    const venda = await api.chamar("PATCH", `/games/${jogo.id}`, { cookie: ana.cookie, body: { rental_price: 80 } });
    assert.equal(venda.status, 400);
    assert.equal(venda.corpo.error.details[0].field, "sale_price");
    const nenhum = await api.chamar("PATCH", `/games/${jogo.id}`, {
      cookie: ana.cookie,
      body: { rental_price: null, sale_price: null },
    });
    assert.equal(nenhum.status, 400);
  });

  it("400: body vazio, preço inválido ou campo não aceito", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    for (const body of [{}, { rental_price: "10" }, { name: "Outro" }, { rawg_id: 1 }]) {
      assert.equal((await api.chamar("PATCH", `/games/${jogo.id}`, { cookie: ana.cookie, body })).status, 400, JSON.stringify(body));
    }
  });

  it("403: membro que não é o dono nem admin", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    const res = await api.chamar("PATCH", `/games/${jogo.id}`, { cookie: bruno.cookie, body: { sale_price: 99 } });
    assert.equal(res.status, 403);
  });

  it("404: jogo de outra empresa ou retirado", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    await api.esperar(204, "DELETE", `/games/${jogo.id}`, { cookie: ana.cookie });
    assert.equal((await api.chamar("PATCH", `/games/${jogo.id}`, { cookie: ana.cookie, body: { sale_price: 99 } })).status, 404);
  });
});

describe("PUT /games/:id/genres", () => {
  it("200: a lista enviada substitui a anterior; lista vazia deixa sem gênero", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    const res = await api.esperar(200, "PUT", `/games/${jogo.id}/genres`, { cookie: ana.cookie, body: { genre_ids: [4, 5] } });
    assert.deepEqual(res.corpo.genres.map((g) => g.name), ["RPG", "Simulação"]);
    const vazio = await api.esperar(200, "PUT", `/games/${jogo.id}/genres`, { cookie: ana.cookie, body: { genre_ids: [] } });
    assert.deepEqual(vazio.corpo.genres, []);
  });

  it("400: genre_ids faltando, fora do formato ou com repetição", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    for (const body of [{}, { genre_ids: "4" }, { genre_ids: ["4"] }, { genre_ids: [0] }, { genre_ids: [4, 4] }]) {
      assert.equal((await api.chamar("PUT", `/games/${jogo.id}/genres`, { cookie: ana.cookie, body })).status, 400, JSON.stringify(body));
    }
  });

  it("403: membro que não é o dono nem admin", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    const res = await api.chamar("PUT", `/games/${jogo.id}/genres`, { cookie: bruno.cookie, body: { genre_ids: [1] } });
    assert.equal(res.status, 403);
  });

  it("404: algum gênero da lista não existe, e nada muda", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    const res = await api.chamar("PUT", `/games/${jogo.id}/genres`, { cookie: ana.cookie, body: { genre_ids: [1, 999] } });
    assert.equal(res.status, 404);
    assert.match(res.corpo.error.message, /999/);
    assert.deepEqual(api.controle.generosDoJogo.get(jogo.id), [1, 2, 3]);
  });
});

describe("DELETE /games/:id", () => {
  it("204: retira o anúncio sem apagar o registro", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    await api.esperar(204, "DELETE", `/games/${jogo.id}`, { cookie: ana.cookie });
    assert.ok(api.controle.jogos.get(jogo.id).deleted_at);
    assert.equal((await api.chamar("GET", `/games/${jogo.id}`, { cookie: ana.cookie })).status, 404);
  });

  it("204: o admin retira o anúncio de outro membro", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const jogo = await api.comoAdminTemporario(ana.cookie, bruno, () => api.anunciar(bruno.cookie, 9767));
    await api.esperar(204, "DELETE", `/games/${jogo.id}`, { cookie: ana.cookie });
  });

  it("403: membro que não é o dono nem admin", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    assert.equal((await api.chamar("DELETE", `/games/${jogo.id}`, { cookie: bruno.cookie })).status, 403);
  });

  it("404: já retirado", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    await api.esperar(204, "DELETE", `/games/${jogo.id}`, { cookie: ana.cookie });
    assert.equal((await api.chamar("DELETE", `/games/${jogo.id}`, { cookie: ana.cookie })).status, 404);
  });

  it("409: jogo com aluguel em aberto", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    api.controle.abrirAluguelDoJogo(jogo.id);
    const res = await api.chamar("DELETE", `/games/${jogo.id}`, { cookie: ana.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "HAS_OPEN_LOAN");
  });
});

describe("jogos e a saída de membros", () => {
  it("quem sai da empresa tem os anúncios dela retirados da vitrine", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    await api.comoAdminTemporario(ana.cookie, bruno, () => api.anunciar(bruno.cookie, 9767));
    await api.anunciar(ana.cookie, 654, { rental_price: 7.5 });
    await api.esperar(204, "DELETE", `/members/${bruno.usuario.id}`, { cookie: ana.cookie });
    const res = await api.esperar(200, "GET", "/games", { cookie: ana.cookie });
    assert.deepEqual(res.corpo.data.map((j) => j.name), ["Stardew Valley"]);
  });
});
