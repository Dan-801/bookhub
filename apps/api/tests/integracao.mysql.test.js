// Teste de integração: as rotas de /users e /auth com o MySQL de verdade.
//
// Confere o SQL dos repositórios, que os outros testes (em memória) não alcançam.
// Só roda com `npm run test:mysql`, que lê o .env da raiz. No `npm test` e no CI
// ele é pulado, porque lá não há banco.
//
// Precisa do banco local com o schema.sql e o seed.sql (apps/api/db/README.md).
// Cria contas com e-mail integ-...@teste.local e apaga todas no fim. Os dados do
// seed são só lidos: os testes de bloqueio usam contas do seed, mas param no 409.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { carregarConfig } from "../src/config/env.js";
import { criarPool } from "../src/config/database.js";
import { criarApp } from "../src/app.js";
import { criarSenhaService } from "../src/services/senha.service.js";
import { hashDoToken } from "../src/services/auth.service.js";

const temBanco = Boolean(process.env.DB_HOST);
const SENHA = "senha-forte-123";
const sufixo = randomBytes(4).toString("hex");
const email = (nome) => `integ-${nome}-${sufixo}@teste.local`;

describe("integração com MySQL: /users e /auth", { skip: !temBanco && "sem DB_HOST (rode npm run test:mysql)" }, () => {
  let pool;
  let servidor;
  let url;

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

  async function criarEEntrar(nome) {
    const criado = await chamar("POST", "/users", { body: { name: nome, email: email(nome), password: SENHA } });
    assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
    const login = await chamar("POST", "/auth/login", { body: { email: email(nome), password: SENHA } });
    assert.equal(login.status, 200, JSON.stringify(login.corpo));
    return { usuario: criado.corpo, cookie: login.cookie };
  }

  async function idDoSeed(emailSeed) {
    const [linhas] = await pool.query("SELECT id FROM users WHERE email = ?", [emailSeed]);
    return linhas[0]?.id ?? null;
  }

  before(async () => {
    pool = criarPool(carregarConfig().db);
    await pool.query("SELECT 1 FROM users LIMIT 1"); // falha aqui = banco desligado ou sem schema
    const senha = criarSenhaService({ custo: { N: 2 ** 10, r: 8, p: 1 } });
    servidor = criarApp({ db: pool, senha }).listen(0, "127.0.0.1");
    await new Promise((resolve) => servidor.once("listening", resolve));
    url = `http://127.0.0.1:${servidor.address().port}`;
  });

  after(async () => {
    servidor?.close();
    if (pool) {
      // As sessões saem junto (ON DELETE CASCADE). As contas de teste não têm jogos nem aluguéis.
      await pool.query("DELETE FROM users WHERE email LIKE ?", [`integ-%-${sufixo}@teste.local`]);
      await pool.end();
    }
  });

  it("cadastro grava UUID v4, hash scrypt e role member", async () => {
    const { usuario } = await criarEEntrar("cadastro");
    const [[linha]] = await pool.query("SELECT id, password_hash, role FROM users WHERE id = ?", [usuario.id]);
    assert.match(linha.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4/);
    assert.match(linha.password_hash, /^scrypt\$/);
    assert.equal(linha.role, "member");
  });

  it("login grava só o hash do token, e a sessão vence 3 horas depois", async () => {
    const { usuario, cookie } = await criarEEntrar("sessao");
    const token = cookie.split("=")[1];
    const [[sessao]] = await pool.query(
      "SELECT token_hash, TIMESTAMPDIFF(MINUTE, created_at, expires_at) AS minutos FROM sessions WHERE user_id = ?",
      [usuario.id]
    );
    assert.equal(sessao.token_hash, hashDoToken(token));
    assert.equal(Number(sessao.minutos), 180);

    const me = await chamar("GET", "/users/me", { cookie });
    assert.equal(me.status, 200);
    assert.equal(me.corpo.is_suspended, false);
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

  describe("como admin", () => {
    let adm;
    before(async () => {
      adm = await criarEEntrar("admin");
      await pool.query("UPDATE users SET role = 'admin' WHERE id = ?", [adm.usuario.id]);
    });

    it("lista com busca, paginação e is_suspended calculado pela view loans_status", async () => {
      const bruno = await chamar("GET", "/users?search=bruno@example.com", { cookie: adm.cookie });
      assert.equal(bruno.status, 200);
      if (bruno.corpo.total === 0) {
        return; // banco sem seed: o resto deste teste não se aplica
      }
      assert.equal(bruno.corpo.data[0].is_suspended, true, "Bruno tem aluguel payment_overdue no seed");

      const carla = await chamar("GET", "/users?search=carla@example.com", { cookie: adm.cookie });
      assert.equal(carla.corpo.data[0].is_suspended, false, "Carla tem aluguel active, não atrasado");

      const pagina = await chamar("GET", "/users?limit=2&page=1&role=member", { cookie: adm.cookie });
      assert.equal(pagina.corpo.data.length, 2);
      assert.ok(pagina.corpo.total >= 2);
    });

    it("% na busca é texto, não curinga", async () => {
      const res = await chamar("GET", "/users?search=%25", { cookie: adm.cookie });
      assert.equal(res.status, 200);
      assert.equal(res.corpo.total, 0);
    });

    it("não desativa quem tem aluguel em aberto nem quem tem jogo alugado agora (seed)", async () => {
      const eva = await idDoSeed("eva@example.com");
      const dani = await idDoSeed("dani@example.com");
      if (!eva || !dani) {
        return; // banco sem seed
      }
      const resEva = await chamar("DELETE", `/users/${eva}`, { cookie: adm.cookie });
      assert.equal(resEva.status, 409);
      assert.equal(resEva.corpo.error.code, "HAS_OPEN_LOAN");

      const resDani = await chamar("DELETE", `/users/${dani}`, { cookie: adm.cookie });
      assert.equal(resDani.status, 409);
      assert.equal(resDani.corpo.error.code, "GAME_CURRENTLY_LOANED");
    });

    it("admin troca a senha de outro: as sessões dele somem do banco", async () => {
      const alvo = await criarEEntrar("alvo");
      const res = await chamar("PATCH", `/users/${alvo.usuario.id}`, {
        cookie: adm.cookie,
        body: { password: "redefinida-789" },
      });
      assert.equal(res.status, 200);
      const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", [alvo.usuario.id]);
      assert.equal(Number(n), 0);
    });
  });

  it("troca da própria senha mantém só a sessão atual (transação)", async () => {
    const { usuario, cookie } = await criarEEntrar("troca");
    await chamar("POST", "/auth/login", { body: { email: email("troca"), password: SENHA } }); // 2ª sessão
    const res = await chamar("PATCH", `/users/${usuario.id}`, {
      cookie,
      body: { password: "nova-senha-456", current_password: SENHA },
    });
    assert.equal(res.status, 200);
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", [usuario.id]);
    assert.equal(Number(n), 1);
  });

  it("desativar preenche deleted_at, mantém o registro e apaga as sessões", async () => {
    const { usuario, cookie } = await criarEEntrar("desativar");
    assert.equal((await chamar("DELETE", `/users/${usuario.id}`, { cookie })).status, 204);
    const [[linha]] = await pool.query(
      "SELECT deleted_at, (SELECT COUNT(*) FROM sessions WHERE user_id = u.id) AS sessoes FROM users AS u WHERE id = ?",
      [usuario.id]
    );
    assert.ok(linha.deleted_at);
    assert.equal(Number(linha.sessoes), 0);
  });
});
