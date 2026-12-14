// Teste de integração: /loans e /purchases com o MySQL de verdade (e o RAWG falso).
//
// Confere o que só o banco faz: a view loans_status, o period_end gerado, a trava
// FOR UPDATE dos pagamentos, os UNIQUE contra corrida e a compra que encerra o
// aluguel na mesma transação.
//
// Só roda com `npm run test:mysql`. Cria contas integ-...@teste.local, empresas
// integ-... e os jogos, aluguéis, pagamentos e compras delas, e apaga tudo no fim.
// Os dados do seed são só lidos.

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
const DIA_MS = 24 * 60 * 60 * 1000;

describe("integração com MySQL: aluguéis e compras", { skip: !temBanco && "sem DB_HOST (rode npm run test:mysql)" }, () => {
  let pool;
  let servidor;
  let url;
  let repositorios;
  // Pessoas e jogos da empresa de teste
  let ana; // admin
  let carla; // dona dos jogos
  let bruno; // aluga e compra
  let dani; // outro membro
  let empresa;
  let hollow;
  let stardew;
  let celeste;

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

  async function cadastrar(nome) {
    return (await esperar(201, "POST", "/users", { body: { name: nome, email: email(nome), password: SENHA } })).corpo;
  }

  async function entrar(nome, usuario) {
    const { cookie } = await esperar(200, "POST", "/auth/login", { body: { email: email(nome), password: SENHA } });
    return { usuario, cookie };
  }

  // Faz o tempo passar `dias` para um aluguel, mexendo direto nas datas do banco.
  async function envelhecer(loanId, dias) {
    await pool.query("UPDATE loans SET loaned_at = loaned_at - INTERVAL ? DAY WHERE id = ?", [dias, loanId]);
    await pool.query(
      `UPDATE loan_payments
       SET period_start = period_start - INTERVAL ? DAY, paid_at = paid_at - INTERVAL ? DAY
       WHERE loan_id = ?`,
      [dias, dias, loanId]
    );
  }

  before(async () => {
    pool = criarPool(carregarConfig().db);
    await pool.query("SELECT 1 FROM loans LIMIT 1");
    repositorios = criarRepositorios(pool);
    const senha = criarSenhaService({ custo: { N: 2 ** 10, r: 8, p: 1 } });
    servidor = criarApp({ db: pool, repositorios, senha, rawg: criarRawgFalso() }).listen(0, "127.0.0.1");
    await new Promise((resolve) => servidor.once("listening", resolve));
    url = `http://127.0.0.1:${servidor.address().port}`;

    ana = await entrar("ana", await cadastrar("ana"));
    empresa = (await esperar(201, "POST", "/companies", { cookie: ana.cookie, body: { name: `integ-${sufixo} Locadora` } })).corpo;
    await esperar(200, "PUT", "/auth/company", { cookie: ana.cookie, body: { company_id: empresa.id } });
    const contas = {};
    for (const nome of ["carla", "bruno", "dani"]) {
      contas[nome] = await cadastrar(nome);
      await esperar(201, "POST", "/members", { cookie: ana.cookie, body: { email: email(nome) } });
    }
    // Uma empresa só: o login já entra nela.
    carla = await entrar("carla", contas.carla);
    bruno = await entrar("bruno", contas.bruno);
    dani = await entrar("dani", contas.dani);
    // Só admin anuncia: Carla vira admin, anuncia e volta a ser membro, dona dos jogos.
    const papel = (role) =>
      esperar(200, "PATCH", `/members/${contas.carla.id}`, { cookie: ana.cookie, body: { role } });
    const anunciar = async (rawgId, precos) =>
      (await esperar(201, "POST", "/games", { cookie: carla.cookie, body: { rawg_id: rawgId, ...precos } })).corpo;
    await papel("admin");
    hollow = await anunciar(9767, { rental_price: 9.9, sale_price: 79.9 });
    stardew = await anunciar(654, { rental_price: 7.5 });
    celeste = await anunciar(22121, { sale_price: 59.9 });
    await papel("member");
  });

  after(async () => {
    servidor?.close();
    if (pool) {
      const daEmpresa = "SELECT id FROM companies WHERE name LIKE ?";
      const padrao = `integ-${sufixo} %`;
      const padraoEmail = `integ-%-${sufixo}@teste.local`;
      // Ordem do RESTRICT: compras, pagamentos, aluguéis, jogos, sessões, vínculos, empresa, contas.
      for (const tabela of ["purchases", "loan_payments", "loans", "games"]) {
        await pool.query(`DELETE FROM ${tabela} WHERE company_id IN (${daEmpresa})`, [padrao]);
      }
      await pool.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE ?)", [padraoEmail]);
      await pool.query(`DELETE FROM company_users WHERE company_id IN (${daEmpresa})`, [padrao]);
      await pool.query("DELETE FROM companies WHERE name LIKE ?", [padrao]);
      await pool.query("DELETE FROM users WHERE email LIKE ?", [padraoEmail]);
      await pool.end();
    }
  });

  it("inscrição: grava a mensalidade do dia, e a view diz pending_payment", async () => {
    const aluguel = (await esperar(201, "POST", "/loans", { cookie: bruno.cookie, body: { game_id: hollow.id } })).corpo;
    const [[linha]] = await pool.query(
      `SELECT l.company_id, l.rental_price, l.open_flag, ls.status
       FROM loans AS l JOIN loans_status AS ls ON ls.loan_id = l.id WHERE l.id = ?`,
      [aluguel.id]
    );
    assert.deepEqual({ ...linha }, { company_id: empresa.id, rental_price: "9.90", open_flag: 1, status: "pending_payment" });
    await esperar(200, "POST", `/loans/${aluguel.id}/return`, { cookie: bruno.cookie }); // limpa para os próximos
  });

  it("pagamentos: o banco calcula +30 dias; o 2º começa no fim do 1º; o 3º adiantado é barrado", async () => {
    const aluguel = (await esperar(201, "POST", "/loans", { cookie: dani.cookie, body: { game_id: hollow.id } })).corpo;
    const p1 = (await esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie })).corpo;
    assert.equal(new Date(p1.payment.period_end) - new Date(p1.payment.period_start), 30 * DIA_MS);
    assert.equal(p1.loan.status, "active");

    const p2 = (await esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: ana.cookie })).corpo;
    assert.equal(p2.payment.period_start, p1.payment.period_end);
    assert.equal(p2.loan.months_paid, 2);
    assert.equal(p2.loan.paid_until, p2.payment.period_end);

    const p3 = await chamar("POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });
    assert.equal(p3.corpo.error.code, "ALREADY_PAID_AHEAD");

    const [linhas] = await pool.query(
      "SELECT period_number, marked_by, amount FROM loan_payments WHERE loan_id = ? ORDER BY period_number",
      [aluguel.id]
    );
    assert.deepEqual(linhas.map((l) => ({ ...l })), [
      { period_number: 1, marked_by: carla.usuario.id, amount: "9.90" },
      { period_number: 2, marked_by: ana.usuario.id, amount: "9.90" },
    ]);
    await esperar(200, "POST", `/loans/${aluguel.id}/return`, { cookie: dani.cookie });
  });

  it("concorrência: dois pagamentos ao mesmo tempo esperam um pelo outro (FOR UPDATE): um passa, o outro é 409", async () => {
    const aluguel = (await esperar(201, "POST", "/loans", { cookie: bruno.cookie, body: { game_id: stardew.id } })).corpo;
    await esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });
    const respostas = await Promise.all([
      chamar("POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie }),
      chamar("POST", `/loans/${aluguel.id}/payments`, { cookie: ana.cookie }),
    ]);
    assert.deepEqual(respostas.map((r) => r.status).sort(), [201, 409]);
    const [[{ meses }]] = await pool.query("SELECT COUNT(*) AS meses FROM loan_payments WHERE loan_id = ?", [aluguel.id]);
    assert.equal(Number(meses), 2);
    await esperar(200, "POST", `/loans/${aluguel.id}/return`, { cookie: bruno.cookie });
  });

  it("concorrência: duas inscrições do mesmo jogo ao mesmo tempo, o UNIQUE barra a segunda", async () => {
    const respostas = await Promise.all([
      chamar("POST", "/loans", { cookie: dani.cookie, body: { game_id: stardew.id } }),
      chamar("POST", "/loans", { cookie: dani.cookie, body: { game_id: stardew.id } }),
    ]);
    assert.deepEqual(respostas.map((r) => r.status).sort(), [201, 409]);
    assert.ok(respostas.some((r) => r.corpo.error?.code === "GAME_ALREADY_LOANED"));
    const aberto = respostas.find((r) => r.status === 201).corpo;
    await esperar(200, "POST", `/loans/${aberto.id}/return`, { cookie: dani.cookie });
  });

  it("atraso pela view: suspende só nesta empresa; pagar atrasado continua do vencimento e tira a suspensão", async () => {
    const aluguel = (await esperar(201, "POST", "/loans", { cookie: bruno.cookie, body: { game_id: stardew.id } })).corpo;
    const p1 = (await esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie })).corpo.payment;
    await envelhecer(aluguel.id, 40); // o mês venceu há 10 dias

    assert.equal((await esperar(200, "GET", `/loans/${aluguel.id}`, { cookie: bruno.cookie })).corpo.status, "payment_overdue");
    assert.equal((await esperar(200, "GET", "/users/me", { cookie: bruno.cookie })).corpo.active_company.is_suspended, true);
    const bloqueado = await chamar("POST", "/purchases", { cookie: bruno.cookie, body: { game_id: celeste.id } });
    assert.equal(bloqueado.corpo.error.code, "USER_SUSPENDED");
    const naLista = await esperar(200, "GET", "/loans?status=payment_overdue", { cookie: ana.cookie });
    assert.deepEqual(naLista.corpo.data.map((a) => a.id), [aluguel.id]);

    const p2 = (await esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie })).corpo;
    assert.equal(new Date(p2.payment.period_start).getTime(), new Date(p1.period_end).getTime() - 40 * DIA_MS);
    assert.equal(p2.loan.status, "active");
    assert.equal((await esperar(200, "GET", "/users/me", { cookie: bruno.cookie })).corpo.active_company.is_suspended, false);
    await esperar(200, "POST", `/loans/${aluguel.id}/return`, { cookie: bruno.cookie });
  });

  it("compra que vem do aluguel: encerra o aluguel e grava o loan_id na mesma transação", async () => {
    const aluguel = (await esperar(201, "POST", "/loans", { cookie: bruno.cookie, body: { game_id: hollow.id } })).corpo;
    await esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });
    const compra = (await esperar(201, "POST", "/purchases", { cookie: bruno.cookie, body: { game_id: hollow.id } })).corpo;
    assert.equal(compra.loan_id, aluguel.id);
    assert.equal(compra.sale_price, 79.9);

    const [[linha]] = await pool.query(
      `SELECT p.loan_id, p.sale_price, ls.status, l.returned_at IS NOT NULL AS encerrado
       FROM purchases AS p JOIN loans AS l ON l.id = p.loan_id JOIN loans_status AS ls ON ls.loan_id = l.id
       WHERE p.id = ?`,
      [compra.id]
    );
    assert.deepEqual({ ...linha }, { loan_id: aluguel.id, sale_price: "79.90", status: "returned", encerrado: 1 });

    // Comprou: não compra de novo nem aluga. E o UNIQUE do banco barraria a compra repetida.
    assert.equal((await chamar("POST", "/purchases", { cookie: bruno.cookie, body: { game_id: hollow.id } })).corpo.error.code, "GAME_ALREADY_OWNED");
    assert.equal((await chamar("POST", "/loans", { cookie: bruno.cookie, body: { game_id: hollow.id } })).corpo.error.code, "GAME_ALREADY_OWNED");
    await assert.rejects(
      repositorios.compras.inserir({ companyId: empresa.id, userId: bruno.usuario.id, gameId: hollow.id, loanId: null, salePrice: 1 }),
      (erro) => erro.code === "ER_DUP_ENTRY"
    );
  });

  it("listas: o membro vê só os seus e os dos jogos que anuncia; o admin vê todos", async () => {
    await esperar(201, "POST", "/purchases", { cookie: dani.cookie, body: { game_id: celeste.id } });
    const compras = async (cookie) =>
      (await esperar(200, "GET", "/purchases", { cookie })).corpo.data.map((c) => `${c.user.id}:${c.game.id}`).sort();
    assert.deepEqual(await compras(dani.cookie), [`${dani.usuario.id}:${celeste.id}`]);
    assert.equal((await compras(carla.cookie)).length, 2);
    assert.equal((await compras(ana.cookie)).length, 2);

    const alugueisDani = (await esperar(200, "GET", "/loans", { cookie: dani.cookie })).corpo;
    assert.ok(alugueisDani.data.every((a) => a.user.id === dani.usuario.id));
    const todos = (await esperar(200, "GET", "/loans?limit=100", { cookie: ana.cookie })).corpo;
    assert.equal(todos.total, todos.data.length);
    const datas = todos.data.map((a) => new Date(a.loaned_at).getTime());
    assert.deepEqual(datas, [...datas].sort((a, b) => b - a), "do mais recente para o mais antigo");
  });

  it("isolamento: aluguel e compra do seed (Locadora Pixel) não existem para esta empresa", async () => {
    const [[seed]] = await pool.query("SELECT COUNT(*) AS n FROM loans WHERE company_id = 1");
    if (Number(seed.n) === 0) return;
    for (const caminho of ["/loans/2", "/loans/2/payments", "/purchases/1"]) {
      assert.equal((await chamar("GET", caminho, { cookie: ana.cookie })).status, 404, caminho);
    }
    assert.equal((await chamar("POST", "/loans/2/payments", { cookie: ana.cookie })).status, 404);
  });

  describe("dados do seed (só leitura)", () => {
    // O banco é usado de verdade (o site cria aluguéis e compras), então o teste não espera
    // listas fechadas: confere que os casos do seed estão lá e que cada consulta do
    // repositório bate com uma consulta direta ao banco, feita aqui.
    it("Locadora Pixel: os status do seed estão lá, e as listas batem com o banco", async (t) => {
      const [[seed]] = await pool.query("SELECT COUNT(*) AS n FROM loans WHERE company_id = 1");
      if (Number(seed.n) === 0) return t.skip("banco sem seed");
      const contar = async (sql, valores) => Number((await pool.query(sql, valores))[0][0].n);

      const { linhas, total } = await repositorios.alugueis.listar({ companyId: 1, limit: 100, offset: 0 });
      const status = new Set(linhas.map((l) => l.status));
      for (const esperado of ["active", "payment_overdue", "pending_payment", "returned"]) {
        assert.ok(status.has(esperado), `o seed tem um aluguel ${esperado} na Pixel`);
      }
      assert.equal(total, await contar("SELECT COUNT(*) AS n FROM loans WHERE company_id = 1"));
      const [daView] = await pool.query("SELECT loan_id, status FROM loans_status WHERE company_id = 1");
      const statusDaView = new Map(daView.map((v) => [v.loan_id, v.status]));
      for (const l of linhas) assert.equal(l.status, statusDaView.get(l.id), `aluguel ${l.id}: status igual ao da view`);

      const dani = await repositorios.alugueis.listar({ companyId: 1, visivelPara: 2, limit: 100, offset: 0 });
      assert.equal(
        dani.total,
        await contar(
          `SELECT COUNT(*) AS n FROM loans AS l JOIN games AS g ON g.id = l.game_id
           WHERE l.company_id = 1 AND (l.user_id = 2 OR g.owner_id = 2)`
        ),
        "a Dani vê os aluguéis que fez e os dos jogos que anuncia"
      );

      const compras = await repositorios.compras.listar({ companyId: 1, limit: 100, offset: 0 });
      const origens = compras.linhas.map((c) => (c.loan_id === null ? "direta" : "do aluguel"));
      assert.ok(origens.includes("direta") && origens.includes("do aluguel"), "o seed tem compra direta e compra vinda de aluguel");
      assert.equal(compras.total, await contar("SELECT COUNT(*) AS n FROM purchases WHERE company_id = 1"));
    });
  });
});
