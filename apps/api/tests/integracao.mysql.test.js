// Teste de integração: as rotas e os repositórios com o MySQL de verdade.
//
// Confere o SQL dos repositórios, que os outros testes (em memória) não alcançam.
// Só roda com `npm run test:mysql`, que lê o .env da raiz. No `npm test` e no CI
// ele é pulado, porque lá não há banco.
//
// Precisa do banco local com o schema.sql e o seed.sql (apps/api/db/README.md).
// Cria contas com e-mail integ-...@teste.local e empresas com nome integ-...,
// e apaga tudo no fim. Os dados do seed são só lidos, direto pelos repositórios.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { carregarConfig } from "../src/config/env.js";
import { criarPool } from "../src/config/database.js";
import { criarApp } from "../src/app.js";
import { criarRepositorios } from "../src/repositories/index.js";
import { criarSenhaService } from "../src/services/senha.service.js";
import { hashDoToken } from "../src/services/auth.service.js";

const temBanco = Boolean(process.env.DB_HOST);
const SENHA = "senha-forte-123";
const sufixo = randomBytes(4).toString("hex");
const email = (nome) => `integ-${nome}-${sufixo}@teste.local`;
const nomeEmpresa = (nome) => `integ-${sufixo} ${nome}`;

describe("integração com MySQL", { skip: !temBanco && "sem DB_HOST (rode npm run test:mysql)" }, () => {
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

  async function criarEEntrar(nome) {
    const criado = await esperar(201, "POST", "/users", { body: { name: nome, email: email(nome), password: SENHA } });
    const login = await esperar(200, "POST", "/auth/login", { body: { email: email(nome), password: SENHA } });
    return { usuario: criado.corpo, cookie: login.cookie };
  }

  // Uma pessoa com uma empresa nova, já ativa na sessão.
  async function adminDeEmpresaNova(nome) {
    const adm = await criarEEntrar(nome);
    const empresa = (await esperar(201, "POST", "/companies", { cookie: adm.cookie, body: { name: nomeEmpresa(nome) } }))
      .corpo;
    await esperar(200, "PUT", "/auth/company", { cookie: adm.cookie, body: { company_id: empresa.id } });
    return { ...adm, empresa };
  }

  async function idDoSeed(emailSeed) {
    const [linhas] = await pool.query("SELECT id FROM users WHERE email = ?", [emailSeed]);
    return linhas[0]?.id ?? null;
  }

  before(async () => {
    pool = criarPool(carregarConfig().db);
    await pool.query("SELECT 1 FROM company_users LIMIT 1"); // falha aqui = banco desligado ou schema antigo
    repositorios = criarRepositorios(pool);
    const senha = criarSenhaService({ custo: { N: 2 ** 10, r: 8, p: 1 } });
    servidor = criarApp({ db: pool, repositorios, senha }).listen(0, "127.0.0.1");
    await new Promise((resolve) => servidor.once("listening", resolve));
    url = `http://127.0.0.1:${servidor.address().port}`;
  });

  after(async () => {
    servidor?.close();
    if (pool) {
      // Ordem do RESTRICT: sessões, vínculos, empresas e contas. Os testes não criam jogos nem aluguéis.
      const contas = "SELECT id FROM users WHERE email LIKE ?";
      const padraoEmail = `integ-%-${sufixo}@teste.local`;
      const padraoEmpresa = `integ-${sufixo} %`;
      await pool.query(`DELETE FROM sessions WHERE user_id IN (${contas})`, [padraoEmail]);
      await pool.query(
        `DELETE FROM company_users
         WHERE user_id IN (${contas}) OR company_id IN (SELECT id FROM companies WHERE name LIKE ?)`,
        [padraoEmail, padraoEmpresa]
      );
      await pool.query("DELETE FROM companies WHERE name LIKE ?", [padraoEmpresa]);
      await pool.query("DELETE FROM users WHERE email LIKE ?", [padraoEmail]);
      await pool.end();
    }
  });

  it("cadastro: id inteiro gerado pelo banco, hash scrypt e nenhum vínculo", async () => {
    const { usuario } = await criarEEntrar("cadastro");
    assert.ok(Number.isInteger(usuario.id) && usuario.id > 0);
    const [[linha]] = await pool.query(
      "SELECT password_hash, (SELECT COUNT(*) FROM company_users WHERE user_id = u.id) AS vinculos FROM users AS u WHERE id = ?",
      [usuario.id]
    );
    assert.match(linha.password_hash, /^scrypt\$/);
    assert.equal(Number(linha.vinculos), 0);
  });

  it("criar empresa grava companies + company_users admin; a sessão guarda a empresa ativa e vence em 3h", async () => {
    const { usuario, cookie, empresa } = await adminDeEmpresaNova("empresa");
    const [[vinculo]] = await pool.query("SELECT role FROM company_users WHERE company_id = ? AND user_id = ?", [
      empresa.id,
      usuario.id,
    ]);
    assert.equal(vinculo.role, "admin");

    const token = cookie.split("=")[1];
    const [[sessao]] = await pool.query(
      "SELECT token_hash, company_id, TIMESTAMPDIFF(MINUTE, created_at, expires_at) AS minutos FROM sessions WHERE user_id = ?",
      [usuario.id]
    );
    assert.equal(sessao.token_hash, hashDoToken(token));
    assert.equal(sessao.company_id, empresa.id);
    assert.equal(Number(sessao.minutos), 180);

    const me = await esperar(200, "GET", "/users/me", { cookie });
    assert.deepEqual(me.corpo.active_company, { id: empresa.id, name: empresa.name, role: "admin", is_suspended: false });
  });

  it("login com uma empresa só entra direto nela; com company_id alheio, 403", async () => {
    const { empresa } = await adminDeEmpresaNova("login");
    const login = await esperar(200, "POST", "/auth/login", { body: { email: email("login"), password: SENHA } });
    assert.equal(login.corpo.active_company.id, empresa.id);

    const alheio = await chamar("POST", "/auth/login", {
      body: { email: email("login"), password: SENHA, company_id: 1 }, // Locadora Pixel do seed
    });
    assert.equal(alheio.status, 403);
    assert.equal(alheio.corpo.error.code, "NOT_A_MEMBER");
  });

  it("sessão vencida no banco não vale", async () => {
    const { usuario, cookie } = await criarEEntrar("vencida");
    await pool.query("UPDATE sessions SET created_at = NOW() - INTERVAL 4 HOUR WHERE user_id = ?", [usuario.id]);
    assert.equal((await chamar("GET", "/users/me", { cookie })).status, 401);
  });

  it("e-mail repetido vira 409 pelo UNIQUE do banco", async () => {
    await criarEEntrar("repetido");
    const res = await chamar("POST", "/users", { body: { name: "Outro", email: email("repetido"), password: SENHA } });
    assert.equal(res.status, 409);
  });

  it("membros: adicionar, listar, promover, remover e voltar reaproveitando a mesma linha", async () => {
    const adm = await adminDeEmpresaNova("adm-membros");
    const membro = await criarEEntrar("membro");

    await esperar(201, "POST", "/members", { cookie: adm.cookie, body: { email: email("membro") } });
    await esperar(200, "PUT", "/auth/company", { cookie: membro.cookie, body: { company_id: adm.empresa.id } });
    const [[{ id: idVinculo }]] = await pool.query("SELECT id FROM company_users WHERE company_id = ? AND user_id = ?", [
      adm.empresa.id,
      membro.usuario.id,
    ]);

    const lista = await esperar(200, "GET", "/members?limit=1&page=2", { cookie: adm.cookie });
    assert.equal(lista.corpo.total, 2);
    assert.equal(lista.corpo.data.length, 1);

    const promovido = await esperar(200, "PATCH", `/members/${membro.usuario.id}`, {
      cookie: adm.cookie,
      body: { role: "admin" },
    });
    assert.equal(promovido.corpo.role, "admin");

    await esperar(204, "DELETE", `/members/${membro.usuario.id}`, { cookie: membro.cookie });
    const [[depois]] = await pool.query(
      `SELECT cu.deleted_at, (SELECT company_id FROM sessions WHERE user_id = cu.user_id LIMIT 1) AS empresa_da_sessao
       FROM company_users AS cu WHERE cu.id = ?`,
      [idVinculo]
    );
    assert.ok(depois.deleted_at, "o vínculo fica, com deleted_at");
    assert.equal(depois.empresa_da_sessao, null, "a sessão fica sem empresa ativa");

    await esperar(201, "POST", "/members", { cookie: adm.cookie, body: { email: email("membro"), role: "member" } });
    const [[voltou]] = await pool.query(
      "SELECT id, role, deleted_at FROM company_users WHERE company_id = ? AND user_id = ?",
      [adm.empresa.id, membro.usuario.id]
    );
    assert.deepEqual({ ...voltou }, { id: idVinculo, role: "member", deleted_at: null });
  });

  it("isolamento: o admin de uma empresa não vê nem mexe nos membros de outra", async () => {
    const a = await adminDeEmpresaNova("iso-a");
    const b = await adminDeEmpresaNova("iso-b");
    const lista = await esperar(200, "GET", "/members", { cookie: a.cookie });
    assert.deepEqual(lista.corpo.data.map((m) => m.user_id), [a.usuario.id]);
    assert.equal((await chamar("GET", `/members/${b.usuario.id}`, { cookie: a.cookie })).status, 404);
    assert.equal((await chamar("PATCH", `/companies/${b.empresa.id}`, { cookie: a.cookie, body: { name: "X" } })).status, 404);
  });

  it("% na busca é texto, não curinga", async () => {
    const adm = await adminDeEmpresaNova("busca");
    const res = await esperar(200, "GET", "/members?search=%25", { cookie: adm.cookie });
    assert.equal(res.corpo.total, 0);
  });

  it("troca da própria senha mantém só a sessão atual (transação)", async () => {
    const { usuario, cookie } = await criarEEntrar("troca");
    await esperar(200, "POST", "/auth/login", { body: { email: email("troca"), password: SENHA } }); // 2ª sessão
    await esperar(200, "PATCH", "/users/me", { cookie, body: { password: "nova-senha-456", current_password: SENHA } });
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", [usuario.id]);
    assert.equal(Number(n), 1);
  });

  it("desativar a empresa: deleted_at e as sessões nela ficam sem empresa ativa", async () => {
    const { usuario, cookie, empresa } = await adminDeEmpresaNova("desativa-empresa");
    await esperar(204, "DELETE", `/companies/${empresa.id}`, { cookie });
    const [[linha]] = await pool.query(
      "SELECT c.deleted_at, (SELECT company_id FROM sessions WHERE user_id = ?) AS empresa_da_sessao FROM companies AS c WHERE c.id = ?",
      [usuario.id, empresa.id]
    );
    assert.ok(linha.deleted_at);
    assert.equal(linha.empresa_da_sessao, null);
  });

  it("desativar a conta: deleted_at, o registro fica e as sessões somem", async () => {
    const { usuario, cookie } = await criarEEntrar("desativar");
    await esperar(204, "DELETE", "/users/me", { cookie });
    const [[linha]] = await pool.query(
      "SELECT deleted_at, (SELECT COUNT(*) FROM sessions WHERE user_id = u.id) AS sessoes FROM users AS u WHERE id = ?",
      [usuario.id]
    );
    assert.ok(linha.deleted_at);
    assert.equal(Number(linha.sessoes), 0);
  });

  describe("regras por empresa com os dados do seed (só leitura)", () => {
    let ids;
    before(async () => {
      ids = {
        admin: await idDoSeed("admin@stayvile.dev"),
        dani: await idDoSeed("dani@example.com"),
        bruno: await idDoSeed("bruno@example.com"),
        carla: await idDoSeed("carla@example.com"),
        eva: await idDoSeed("eva@example.com"),
      };
    });
    const PIXEL = 1;
    const CARTUCHO = 2;

    it("is_suspended é por empresa: Bruno suspenso na Pixel, livre no Cartucho", async (t) => {
      if (!ids.bruno) return t.skip("banco sem seed");
      assert.equal(Boolean((await repositorios.membros.buscar(PIXEL, ids.bruno)).is_suspended), true);
      assert.equal(Boolean((await repositorios.membros.buscar(CARTUCHO, ids.bruno)).is_suspended), false);
      assert.equal(Boolean((await repositorios.empresas.buscarVinculo(PIXEL, ids.bruno)).is_suspended), true);
    });

    it("papel por empresa: Carla é member na Pixel e admin no Cartucho; Eva não é do Cartucho", async (t) => {
      if (!ids.carla) return t.skip("banco sem seed");
      const daCarla = await repositorios.empresas.listarDoUsuario(ids.carla);
      assert.deepEqual(daCarla.map((c) => [c.name, c.role]), [
        ["Clube do Cartucho", "admin"],
        ["Locadora Pixel", "member"],
      ]);
      assert.equal(await repositorios.membros.buscar(CARTUCHO, ids.eva), null);
    });

    it("aluguel em aberto e jogo alugado, por empresa e no total", async (t) => {
      if (!ids.eva) return t.skip("banco sem seed");
      const { usuarios } = repositorios;
      assert.equal(await usuarios.temAluguelEmAberto(ids.eva, PIXEL), true);
      assert.equal(await usuarios.temAluguelEmAberto(ids.eva, CARTUCHO), false);
      assert.equal(await usuarios.temAluguelEmAberto(ids.eva), true);
      assert.equal(await usuarios.temJogoAlugadoPorOutro(ids.dani, CARTUCHO), true); // Celeste do Cartucho, com Bruno
      assert.equal(await usuarios.temJogoAlugadoPorOutro(ids.carla), false);
      assert.equal(await repositorios.empresas.temAluguelEmAberto(CARTUCHO), true);
    });

    it("único admin: com a Dani admin nas duas empresas (ela anuncia), ninguém é o único", async (t) => {
      if (!ids.admin) return t.skip("banco sem seed");
      const { usuarios, membros } = repositorios;
      assert.equal(await usuarios.ehUnicoAdminDeAlgumaEmpresa(ids.admin), false);
      assert.equal(await usuarios.ehUnicoAdminDeAlgumaEmpresa(ids.carla), false);
      assert.equal(await usuarios.ehUnicoAdminDeAlgumaEmpresa(ids.dani), false);
      assert.equal(await membros.contarAdmins(PIXEL), 2);
    });

    it("lista de membros da Pixel: 5, em ordem de nome, filtrando por papel", async (t) => {
      if (!ids.admin) return t.skip("banco sem seed");
      const todos = await repositorios.membros.listar({ companyId: PIXEL, limit: 20, offset: 0 });
      assert.equal(todos.total, 5);
      assert.deepEqual(todos.linhas.map((m) => m.name), ["Admin STAYVILE", "Bruno", "Carla", "Dani", "Eva"]);
      const admins = await repositorios.membros.listar({ companyId: PIXEL, role: "admin", limit: 20, offset: 0 });
      assert.deepEqual(admins.linhas.map((m) => m.name), ["Admin STAYVILE", "Dani"]);
    });
  });
});
