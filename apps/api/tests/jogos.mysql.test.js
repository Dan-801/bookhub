// Teste de integração: /games e /genres com o MySQL de verdade (e o RAWG falso, sem rede).
//
// Só roda com `npm run test:mysql`. Precisa do banco local com o schema.sql e o seed.sql.
// Cria contas integ-...@teste.local, empresas integ-..., os jogos delas e um gênero de
// teste, e apaga tudo no fim. Os dados do seed são só lidos.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { carregarConfig } from "../src/config/env.js";
import { criarPool } from "../src/config/database.js";
import { criarApp } from "../src/app.js";
import { criarRepositorios } from "../src/repositories/index.js";
import { criarSenhaService } from "../src/services/senha.service.js";
import { criarRawgFalso } from "./apoio/rawg-falso.js";

const temBanco = Boolean(process.env.DB_HOST);
const SENHA = "senha-forte-123";
const sufixo = randomBytes(4).toString("hex");
const email = (nome) => `integ-${nome}-${sufixo}@teste.local`;
const nomeEmpresa = (nome) => `integ-${sufixo} ${nome}`;
// Um gênero que o seed não tem, para conferir a criação automática. rawg_id alto, longe dos reais.
const GENERO_NOVO = { rawg_id: 900000 + parseInt(sufixo.slice(0, 4), 16), name: `Integ ${sufixo}` };
const RAWG_ID_COM_GENERO_NOVO = 999001;

describe("integração com MySQL: jogos e gêneros", { skip: !temBanco && "sem DB_HOST (rode npm run test:mysql)" }, () => {
  let pool;
  let servidor;
  let url;
  let repositorios;

  async function chamar(metodo, caminho, { body, cookie } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(`${url}${caminho}`, {
      method: metodo,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const texto = await res.text();
    const setCookie = res.headers.get("set-cookie");
    return { status: res.status, corpo: texto ? JSON.parse(texto) : null, cookie: setCookie?.split(";")[0] ?? null };
  }

  async function esperar(status, metodo, caminho, opcoes) {
    const res = await chamar(metodo, caminho, opcoes);
    assert.equal(res.status, status, `${metodo} ${caminho}: ${JSON.stringify(res.corpo)}`);
    return res;
  }

  // Conta nova, com uma empresa nova já ativa na sessão.
  async function adminDeEmpresaNova(nome) {
    const criado = await esperar(201, "POST", "/users", { body: { name: nome, email: email(nome), password: SENHA } });
    const { cookie } = await esperar(200, "POST", "/auth/login", { body: { email: email(nome), password: SENHA } });
    const empresa = (await esperar(201, "POST", "/companies", { cookie, body: { name: nomeEmpresa(nome) } })).corpo;
    await esperar(200, "PUT", "/auth/company", { cookie, body: { company_id: empresa.id } });
    return { usuario: criado.corpo, cookie, empresa };
  }

  before(async () => {
    pool = criarPool(carregarConfig().db);
    await pool.query("SELECT 1 FROM games LIMIT 1");
    repositorios = criarRepositorios(pool);
    const rawg = criarRawgFalso();
    const buscarJogo = rawg.buscarJogo;
    rawg.buscarJogo = async (rawgId) =>
      rawgId === RAWG_ID_COM_GENERO_NOVO
        ? { rawg_id: rawgId, name: "Jogo do Gênero Novo", released_at: null, cover_url: null, genres: [GENERO_NOVO] }
        : buscarJogo(rawgId);
    const senha = criarSenhaService({ custo: { N: 2 ** 10, r: 8, p: 1 } });
    servidor = criarApp({ db: pool, repositorios, senha, rawg }).listen(0, "127.0.0.1");
    await new Promise((resolve) => servidor.once("listening", resolve));
    url = `http://127.0.0.1:${servidor.address().port}`;
  });

  after(async () => {
    servidor?.close();
    if (pool) {
      const empresas = "SELECT id FROM companies WHERE name LIKE ?";
      const contas = "SELECT id FROM users WHERE email LIKE ?";
      const padraoEmpresa = `integ-${sufixo} %`;
      const padraoEmail = `integ-%-${sufixo}@teste.local`;
      // Ordem do RESTRICT: compras e aluguéis (do teste do ranking), jogos (game_genres sai junto,
      // CASCADE), sessões, vínculos, empresas, contas, gênero.
      for (const tabela of ["purchases", "loans", "games"]) {
        await pool.query(`DELETE FROM ${tabela} WHERE company_id IN (${empresas})`, [padraoEmpresa]);
      }
      await pool.query(`DELETE FROM sessions WHERE user_id IN (${contas})`, [padraoEmail]);
      await pool.query(`DELETE FROM company_users WHERE company_id IN (${empresas}) OR user_id IN (${contas})`, [
        padraoEmpresa,
        padraoEmail,
      ]);
      await pool.query("DELETE FROM companies WHERE name LIKE ?", [padraoEmpresa]);
      await pool.query("DELETE FROM users WHERE email LIKE ?", [padraoEmail]);
      await pool.query("DELETE FROM genres WHERE rawg_id = ?", [GENERO_NOVO.rawg_id]);
      await pool.end();
    }
  });

  it("anunciar grava company_id, preços DECIMAL, data DATE, a descrição e liga os gêneros do seed (nome em português)", async () => {
    const adm = await adminDeEmpresaNova("anuncia");
    const jogo = (
      await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 9767, rental_price: 9.9, sale_price: 79.9 } })
    ).corpo;
    assert.equal(jogo.released_at, "2017-02-23");
    assert.equal(jogo.rental_price, 9.9);
    assert.deepEqual(jogo.genres.map((g) => g.name), ["Ação", "Indie", "Plataforma"]);

    const [[linha]] = await pool.query(
      "SELECT company_id, owner_id, rental_price, sale_price, DATE_FORMAT(released_at, '%Y-%m-%d') AS lancamento, description FROM games WHERE id = ?",
      [jogo.id]
    );
    assert.deepEqual({ ...linha }, {
      company_id: adm.empresa.id,
      owner_id: adm.usuario.id,
      rental_price: "9.90",
      sale_price: "79.90",
      lancamento: "2017-02-23",
      description: jogo.description,
    });
    assert.match(jogo.description, /Hollow Knight/);
  });

  it("gênero existente mantém o nome em português; gênero novo do RAWG é criado com o nome dele", async () => {
    const adm = await adminDeEmpresaNova("generos");
    const [[{ antes }]] = await pool.query("SELECT COUNT(*) AS antes FROM genres");
    const jogo = (
      await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: RAWG_ID_COM_GENERO_NOVO, sale_price: 10 } })
    ).corpo;
    assert.deepEqual(jogo.genres.map((g) => g.name), [GENERO_NOVO.name]);
    const [[{ depois }]] = await pool.query("SELECT COUNT(*) AS depois FROM genres");
    assert.equal(Number(depois), Number(antes) + 1);

    // Stardew traz "RPG", "Simulation" e "Indie" do RAWG: os nomes do seed não mudam.
    await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 654, rental_price: 7.5 } });
    const [[simulacao]] = await pool.query("SELECT name FROM genres WHERE rawg_id = 14");
    assert.equal(simulacao.name, "Simulação");
  });

  it("409 pelo banco: o UNIQUE (company_id, owner_id, rawg_id) vale também para anúncio retirado", async () => {
    const adm = await adminDeEmpresaNova("repetido");
    const jogo = (await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 22121, sale_price: 59.9 } })).corpo;
    await esperar(204, "DELETE", `/games/${jogo.id}`, { cookie: adm.cookie });
    const res = await chamar("POST", "/games", { cookie: adm.cookie, body: { rawg_id: 22121, sale_price: 59.9 } });
    assert.equal(res.status, 409);
    // E se a checagem da API falhasse, o banco barraria do mesmo jeito.
    await assert.rejects(
      repositorios.jogos.inserir({
        companyId: adm.empresa.id,
        ownerId: adm.usuario.id,
        rawgId: 22121,
        name: "Celeste",
        releasedAt: null,
        coverUrl: null,
        rentalPrice: null,
        salePrice: 59.9,
      }),
      (erro) => erro.code === "ER_DUP_ENTRY"
    );
  });

  it("lista com filtros, paginação, % literal na busca e isolamento", async () => {
    const adm = await adminDeEmpresaNova("lista");
    await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 9767, rental_price: 9.9, sale_price: 79.9 } });
    await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 654, rental_price: 7.5 } });
    await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 22121, sale_price: 59.9 } });
    const [[rpg]] = await pool.query("SELECT id FROM genres WHERE rawg_id = 5");

    const nomes = async (q) => (await esperar(200, "GET", `/games${q}`, { cookie: adm.cookie })).corpo.data.map((j) => j.name);
    assert.deepEqual(await nomes(""), ["Celeste", "Hollow Knight", "Stardew Valley"], "só os desta empresa, nada do seed");
    assert.deepEqual(await nomes(`?genre_id=${rpg.id}`), ["Stardew Valley"]);
    assert.deepEqual(await nomes("?offer=sale"), ["Celeste", "Hollow Knight"]);
    assert.deepEqual(await nomes("?search=%25"), []);
    const pagina = await esperar(200, "GET", "/games?limit=2&page=2", { cookie: adm.cookie });
    assert.deepEqual([pagina.corpo.total, pagina.corpo.data.length], [3, 1]);

    // Jogo 4 do seed é do Clube do Cartucho: para esta empresa, não existe.
    assert.equal((await chamar("GET", "/games/4", { cookie: adm.cookie })).status, 404);
    assert.equal((await chamar("PATCH", "/games/4", { cookie: adm.cookie, body: { sale_price: 1 } })).status, 404);
  });

  it("preços e gêneros alterados ficam gravados", async () => {
    const adm = await adminDeEmpresaNova("altera");
    const jogo = (await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 9767, rental_price: 9.9, sale_price: 79.9 } })).corpo;
    await esperar(200, "PATCH", `/games/${jogo.id}`, { cookie: adm.cookie, body: { rental_price: null, sale_price: 69.9 } });
    const [rpg, sim] = (await pool.query("SELECT id FROM genres WHERE rawg_id IN (5, 14) ORDER BY rawg_id"))[0];
    await esperar(200, "PUT", `/games/${jogo.id}/genres`, { cookie: adm.cookie, body: { genre_ids: [rpg.id, sim.id] } });

    const [[linha]] = await pool.query("SELECT rental_price, sale_price FROM games WHERE id = ?", [jogo.id]);
    assert.deepEqual({ ...linha }, { rental_price: null, sale_price: "69.90" });
    const [ligacoes] = await pool.query("SELECT genre_id FROM game_genres WHERE game_id = ? ORDER BY genre_id", [jogo.id]);
    assert.deepEqual(ligacoes.map((l) => l.genre_id), [rpg.id, sim.id].sort((a, b) => a - b));

    // O CHECK do banco também barra venda menor que aluguel, se a API deixasse passar.
    await assert.rejects(
      pool.query("UPDATE games SET rental_price = 100 WHERE id = ?", [jogo.id]),
      (erro) => erro.code === "ER_CHECK_CONSTRAINT_VIOLATED"
    );
  });

  it("ranking da semana: o SQL conta compras e inscrições dos últimos 7 dias, por anúncio", async () => {
    const adm = await adminDeEmpresaNova("ranking");
    const hollow = (await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 9767, rental_price: 9.9, sale_price: 79.9 } })).corpo;
    const celeste = (await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 22121, sale_price: 59.9 } })).corpo;
    const membros = [];
    for (const nome of ["rk1", "rk2"]) {
      await esperar(201, "POST", "/users", { body: { name: nome, email: email(nome), password: SENHA } });
      await esperar(201, "POST", "/members", { cookie: adm.cookie, body: { email: email(nome) } });
      membros.push((await esperar(200, "POST", "/auth/login", { body: { email: email(nome), password: SENHA } })).cookie);
    }
    await esperar(201, "POST", "/purchases", { cookie: membros[0], body: { game_id: celeste.id } });
    const antiga = (await esperar(201, "POST", "/purchases", { cookie: membros[1], body: { game_id: celeste.id } })).corpo;
    await esperar(201, "POST", "/purchases", { cookie: membros[1], body: { game_id: hollow.id } });
    await esperar(201, "POST", "/loans", { cookie: membros[0], body: { game_id: hollow.id } });

    const antes = (await esperar(200, "GET", "/games/ranking", { cookie: adm.cookie })).corpo;
    assert.deepEqual(antes.most_purchased.map((i) => [i.game.name, i.total]), [["Celeste", 2], ["Hollow Knight", 1]]);
    assert.deepEqual(antes.most_rented.map((i) => [i.game.name, i.total]), [["Hollow Knight", 1]]);
    assert.equal(antes.most_purchased[0].game.sale_price, 59.9);

    await pool.query("UPDATE purchases SET purchased_at = NOW() - INTERVAL 8 DAY WHERE id = ?", [antiga.id]);
    const depois = (await esperar(200, "GET", "/games/ranking", { cookie: adm.cookie })).corpo;
    assert.deepEqual(depois.most_purchased.map((i) => [i.game.name, i.total]), [["Celeste", 1], ["Hollow Knight", 1]]);
  });

  it("descrição: o PATCH grava no TEXT do banco, e null limpa", async () => {
    const adm = await adminDeEmpresaNova("descricao");
    const jogo = (await esperar(201, "POST", "/games", { cookie: adm.cookie, body: { rawg_id: 654, rental_price: 7.5 } })).corpo;
    const texto = "Cuide da fazenda do seu avô em Pelican Town. ".repeat(50).trim();
    await esperar(200, "PATCH", `/games/${jogo.id}`, { cookie: adm.cookie, body: { description: texto } });
    const [[linha]] = await pool.query("SELECT description FROM games WHERE id = ?", [jogo.id]);
    assert.equal(linha.description, texto);
    await esperar(200, "PATCH", `/games/${jogo.id}`, { cookie: adm.cookie, body: { description: null } });
    const [[limpa]] = await pool.query("SELECT description FROM games WHERE id = ?", [jogo.id]);
    assert.equal(limpa.description, null);
  });

  describe("dados do seed (só leitura)", () => {
    it("GET /genres é pública e traz os 19 gêneros em português", async () => {
      const res = await esperar(200, "GET", "/genres");
      const doSeed = res.corpo.data.filter((g) => g.rawg_id < 900000);
      assert.equal(doSeed.length, 19);
      assert.ok(doSeed.some((g) => g.name === "Quebra-cabeça"));
    });

    // O banco é usado de verdade (anúncios, aluguéis e compras novos entram pelo site), então
    // este teste não espera uma lista fechada: confere que os jogos do seed estão lá e que
    // cada consulta do repositório bate com uma consulta direta ao banco, feita aqui.
    it("jogos da Locadora Pixel: os do seed estão lá, e filtros e aluguel em aberto batem com o banco", async (t) => {
      const [[pixel]] = await pool.query("SELECT COUNT(*) AS n FROM games WHERE company_id = 1");
      if (Number(pixel.n) === 0) return t.skip("banco sem seed");
      const { jogos } = repositorios;
      const contar = async (sql, valores) => Number((await pool.query(sql, valores))[0][0].n);

      const todos = await jogos.listar({ companyId: 1, limit: 100, offset: 0 });
      const nomes = todos.linhas.map((j) => j.name);
      for (const doSeed of ["Celeste", "Hollow Knight", "Stardew Valley"]) {
        assert.ok(nomes.includes(doSeed), `${doSeed} (do seed) está na vitrine da Pixel`);
      }
      assert.equal(todos.total, await contar("SELECT COUNT(*) AS n FROM games WHERE company_id = 1 AND deleted_at IS NULL"));

      const soAluga = await jogos.listar({ companyId: 1, offer: "rental", limit: 100, offset: 0 });
      assert.ok(soAluga.linhas.every((j) => j.rental_price !== null), "o filtro só traz jogos que alugam");
      assert.ok(soAluga.linhas.some((j) => j.name === "Hollow Knight") && soAluga.linhas.some((j) => j.name === "Stardew Valley"));
      assert.equal(
        soAluga.total,
        await contar("SELECT COUNT(*) AS n FROM games WHERE company_id = 1 AND deleted_at IS NULL AND rental_price IS NOT NULL")
      );

      const abertos = "SELECT COUNT(*) AS n FROM loans WHERE company_id = ? AND game_id = ? AND returned_at IS NULL";
      for (const gameId of [1, 2, 3]) {
        assert.equal(await jogos.temAluguelEmAberto(1, gameId), (await contar(abertos, [1, gameId])) > 0, `jogo ${gameId}`);
      }
      assert.equal(await jogos.temAluguelEmAberto(2, 2), false, "o jogo 2 é da Pixel, não do Cartucho");

      const anunciados = [...(await jogos.rawgIdsAnunciados(1, 2, [9767, 654, 1]))].sort((a, b) => a - b);
      const [linhas] = await pool.query(
        "SELECT DISTINCT rawg_id FROM games WHERE company_id = 1 AND owner_id = 2 AND rawg_id IN (9767, 654, 1) ORDER BY rawg_id"
      );
      assert.deepEqual(anunciados, linhas.map((l) => l.rawg_id));
      assert.ok(anunciados.includes(654) && anunciados.includes(9767), "a Dani anuncia Stardew e Hollow Knight (seed)");
    });
  });
});
