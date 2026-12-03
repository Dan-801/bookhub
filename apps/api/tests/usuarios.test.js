// Testes de /users e /auth com repositórios em memória: rodam sem MySQL.
// Cada caso segue uma linha das tabelas de status de docs/api/rotas.md.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { criarApp } from "../src/app.js";
import { criarRepositoriosEmMemoria } from "./apoio/repositorios-memoria.js";
import { criarSenhaService } from "../src/services/senha.service.js";

const SENHA = "senha-forte-123";
// Custo baixo só para os testes rodarem rápido. O custo de produção é testado em senha.test.js.
const senha = criarSenhaService({ custo: { N: 2 ** 10, r: 8, p: 1 } });

let api;
let controle;

beforeEach(async () => {
  const memoria = criarRepositoriosEmMemoria();
  controle = memoria.controle;
  const servidor = criarApp({ db: null, repositorios: memoria.repositorios, senha }).listen(0, "127.0.0.1");
  await new Promise((resolve) => servidor.once("listening", resolve));
  api = { servidor, url: `http://127.0.0.1:${servidor.address().port}` };
});

afterEach(() => api.servidor.close());

// Faz a requisição e devolve { status, corpo, cookie, setCookie }.
async function chamar(metodo, caminho, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${api.url}${caminho}`, {
    method: metodo,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const texto = await res.text();
  const setCookie = res.headers.get("set-cookie");
  return {
    status: res.status,
    corpo: texto ? JSON.parse(texto) : null,
    setCookie,
    cookie: setCookie ? setCookie.split(";")[0] : null, // "stayvile_sessao=<token>"
  };
}

async function cadastrar(name, email, password = SENHA) {
  const res = await chamar("POST", "/users", { body: { name, email, password } });
  assert.equal(res.status, 201, JSON.stringify(res.corpo));
  return res.corpo;
}

async function entrar(email, password = SENHA) {
  const res = await chamar("POST", "/auth/login", { body: { email, password } });
  assert.equal(res.status, 200, JSON.stringify(res.corpo));
  return res.cookie;
}

// Cria a conta e já entra. Devolve { usuario, cookie }.
async function membro(name = "Ana Souza", email = "ana@email.com") {
  const usuario = await cadastrar(name, email);
  return { usuario, cookie: await entrar(email) };
}

async function admin() {
  const usuario = await cadastrar("Admin", "admin@email.com");
  controle.tornarAdmin(usuario.id);
  return { usuario: { ...usuario, role: "admin" }, cookie: await entrar("admin@email.com") };
}

const UUID_INEXISTENTE = "00000000-0000-4000-8000-000000000000";

describe("POST /users", () => {
  it("201: cria conta member, sem password_hash, e-mail em minúsculas e nome sem espaços nas pontas", async () => {
    const res = await chamar("POST", "/users", {
      body: { name: "  Ana Souza ", email: " Ana@Email.COM ", password: SENHA },
    });
    assert.equal(res.status, 201);
    assert.match(res.corpo.id, /^[0-9a-f-]{36}$/);
    assert.equal(res.corpo.name, "Ana Souza");
    assert.equal(res.corpo.email, "ana@email.com");
    assert.equal(res.corpo.role, "member");
    assert.equal(res.corpo.is_suspended, false);
    assert.ok(res.corpo.created_at);
    assert.equal("password_hash" in res.corpo, false);
    assert.equal("password" in res.corpo, false);
  });

  it("guarda só o hash da senha, nunca a senha", async () => {
    const { id } = await cadastrar("Ana", "ana@email.com");
    const hash = controle.usuarios.get(id).password_hash;
    assert.notEqual(hash, SENHA);
    assert.match(hash, /^scrypt\$/);
  });

  it("400: lista todos os campos obrigatórios que faltam", async () => {
    const res = await chamar("POST", "/users", { body: {} });
    assert.equal(res.status, 400);
    assert.equal(res.corpo.error.code, "VALIDATION_ERROR");
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["email", "name", "password"]);
  });

  it("400: nome só com espaços, e-mail inválido e senha curta", async () => {
    const res = await chamar("POST", "/users", { body: { name: "   ", email: "ana@", password: "1234567" } });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["email", "name", "password"]);
  });

  it("400: nome acima de 100 caracteres", async () => {
    const res = await chamar("POST", "/users", { body: { name: "a".repeat(101), email: "a@b.com", password: SENHA } });
    assert.equal(res.status, 400);
    assert.equal(res.corpo.error.details[0].field, "name");
  });

  it("400: role não é aceito no cadastro", async () => {
    const res = await chamar("POST", "/users", {
      body: { name: "Ana", email: "ana@email.com", password: SENHA, role: "admin" },
    });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details, [
      { field: "role", message: "Ninguém escolhe o próprio papel no cadastro." },
    ]);
  });

  it("400: body que não é JSON", async () => {
    const res = await fetch(`${api.url}/users`, { method: "POST", body: "name=Ana" });
    assert.equal(res.status, 400);
  });

  it("409: e-mail já usado, sem diferença de maiúsculas", async () => {
    await cadastrar("Ana", "ana@email.com");
    const res = await chamar("POST", "/users", { body: { name: "Outra", email: "ANA@email.com", password: SENHA } });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "EMAIL_ALREADY_USED");
  });

  it("409: e-mail de conta desativada continua ocupado", async () => {
    const { usuario, cookie } = await membro();
    await chamar("DELETE", `/users/${usuario.id}`, { cookie });
    const res = await chamar("POST", "/users", { body: { name: "Ana", email: "ana@email.com", password: SENHA } });
    assert.equal(res.status, 409);
  });
});

describe("POST /auth/login", () => {
  it("200: devolve o usuário e o cookie HttpOnly, Secure, SameSite=Lax, de 3 horas", async () => {
    await cadastrar("Ana", "ana@email.com");
    const res = await chamar("POST", "/auth/login", { body: { email: " ANA@email.com", password: SENHA } });
    assert.equal(res.status, 200);
    assert.equal(res.corpo.email, "ana@email.com");
    assert.match(res.cookie, /^stayvile_sessao=[0-9a-f]{64}$/);
    assert.match(res.setCookie, /HttpOnly/);
    assert.match(res.setCookie, /Secure/);
    assert.match(res.setCookie, /SameSite=Lax/);
    assert.match(res.setCookie, /Max-Age=10800/);
  });

  it("guarda no banco só o hash do token, não o token", async () => {
    await cadastrar("Ana", "ana@email.com");
    const cookie = await entrar("ana@email.com");
    const token = cookie.split("=")[1];
    const [sessao] = controle.sessoes.values();
    assert.notEqual(sessao.token_hash, token);
    assert.match(sessao.token_hash, /^[0-9a-f]{64}$/);
  });

  it("401: senha errada e e-mail inexistente dão a mesma resposta", async () => {
    await cadastrar("Ana", "ana@email.com");
    const senhaErrada = await chamar("POST", "/auth/login", { body: { email: "ana@email.com", password: "errada-123" } });
    const semConta = await chamar("POST", "/auth/login", { body: { email: "zzz@email.com", password: SENHA } });
    assert.equal(senhaErrada.status, 401);
    assert.deepEqual(senhaErrada.corpo, semConta.corpo);
    assert.equal(senhaErrada.corpo.error.code, "INVALID_CREDENTIALS");
    assert.equal(senhaErrada.setCookie, null);
  });

  it("401: conta desativada não entra", async () => {
    const { usuario, cookie } = await membro();
    await chamar("DELETE", `/users/${usuario.id}`, { cookie });
    const res = await chamar("POST", "/auth/login", { body: { email: "ana@email.com", password: SENHA } });
    assert.equal(res.status, 401);
  });

  it("400: e-mail ou senha faltando", async () => {
    const res = await chamar("POST", "/auth/login", { body: { email: "ana@email.com" } });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field), ["password"]);
  });
});

describe("POST /auth/logout", () => {
  it("204: apaga a sessão, limpa o cookie, e o cookie antigo deixa de valer", async () => {
    const { cookie } = await membro();
    const res = await chamar("POST", "/auth/logout", { cookie });
    assert.equal(res.status, 204);
    assert.match(res.setCookie, /stayvile_sessao=;/);
    assert.equal(controle.sessoes.size, 0);
    assert.equal((await chamar("GET", "/users/me", { cookie })).status, 401);
  });

  it("401: sem login", async () => {
    const res = await chamar("POST", "/auth/logout");
    assert.equal(res.status, 401);
    assert.equal(res.corpo.error.code, "UNAUTHORIZED");
  });
});

describe("GET /users/me", () => {
  it("200: devolve quem está logado", async () => {
    const { usuario, cookie } = await membro();
    const res = await chamar("GET", "/users/me", { cookie });
    assert.equal(res.status, 200);
    assert.deepEqual(res.corpo, usuario);
  });

  it("traz is_suspended = true para quem tem aluguel em atraso", async () => {
    const { usuario, cookie } = await membro();
    controle.suspensos.add(usuario.id);
    const res = await chamar("GET", "/users/me", { cookie });
    assert.equal(res.corpo.is_suspended, true);
  });

  it("401: sem cookie, com cookie inventado e com sessão vencida (3h)", async () => {
    const { usuario, cookie } = await membro();
    assert.equal((await chamar("GET", "/users/me")).status, 401);
    assert.equal((await chamar("GET", "/users/me", { cookie: `stayvile_sessao=${"a".repeat(64)}` })).status, 401);
    assert.equal((await chamar("GET", "/users/me", { cookie: "stayvile_sessao=x'; DROP TABLE users" })).status, 401);
    controle.vencerSessoesDe(usuario.id);
    assert.equal((await chamar("GET", "/users/me", { cookie })).status, 401);
  });

  it("acha o cookie da sessão no meio de outros cookies", async () => {
    const { cookie } = await membro();
    const res = await chamar("GET", "/users/me", { cookie: `tema=escuro; ${cookie}; outro=1` });
    assert.equal(res.status, 200);
  });
});

describe("GET /users", () => {
  it("403: membro não lista usuários", async () => {
    const { cookie } = await membro();
    const res = await chamar("GET", "/users", { cookie });
    assert.equal(res.status, 403);
    assert.equal(res.corpo.error.code, "FORBIDDEN");
  });

  it("401: sem login", async () => {
    assert.equal((await chamar("GET", "/users")).status, 401);
  });

  it("200: admin lista paginado, em ordem de nome, sem contas desativadas", async () => {
    const adm = await admin();
    await cadastrar("Carla", "carla@email.com");
    const bruno = await membro("Bruno", "bruno@email.com");
    await chamar("DELETE", `/users/${bruno.usuario.id}`, { cookie: bruno.cookie });

    const res = await chamar("GET", "/users?limit=1&page=2", { cookie: adm.cookie });
    assert.equal(res.status, 200);
    assert.equal(res.corpo.page, 2);
    assert.equal(res.corpo.limit, 1);
    assert.equal(res.corpo.total, 2); // Admin e Carla
    assert.deepEqual(res.corpo.data.map((u) => u.name), ["Carla"]);
  });

  it("filtra por role e por search (nome ou e-mail)", async () => {
    const adm = await admin();
    await cadastrar("Carla", "carla@email.com");
    await cadastrar("Bruno", "bruno@outro.com");

    const admins = await chamar("GET", "/users?role=admin", { cookie: adm.cookie });
    assert.deepEqual(admins.corpo.data.map((u) => u.name), ["Admin"]);

    const busca = await chamar("GET", "/users?search=outro", { cookie: adm.cookie });
    assert.deepEqual(busca.corpo.data.map((u) => u.name), ["Bruno"]);
  });

  it("400: role inválido, limit acima de 100, page zero e filtro desconhecido", async () => {
    const adm = await admin();
    const res = await chamar("GET", "/users?role=dono&limit=101&page=0&cor=azul", { cookie: adm.cookie });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["cor", "limit", "page", "role"]);
  });
});

describe("GET /users/:id", () => {
  it("200: o dono vê a própria conta e o admin vê qualquer uma", async () => {
    const ana = await membro();
    const adm = await admin();
    assert.equal((await chamar("GET", `/users/${ana.usuario.id}`, { cookie: ana.cookie })).status, 200);
    const res = await chamar("GET", `/users/${ana.usuario.id}`, { cookie: adm.cookie });
    assert.equal(res.status, 200);
    assert.equal(res.corpo.email, "ana@email.com");
  });

  it("400: id com formato inválido", async () => {
    const { cookie } = await membro();
    const res = await chamar("GET", "/users/123", { cookie });
    assert.equal(res.status, 400);
    assert.equal(res.corpo.error.details[0].field, "id");
  });

  it("403: membro vendo outro usuário (mesmo que não exista)", async () => {
    const ana = await membro();
    const bruno = await cadastrar("Bruno", "bruno@email.com");
    assert.equal((await chamar("GET", `/users/${bruno.id}`, { cookie: ana.cookie })).status, 403);
    assert.equal((await chamar("GET", `/users/${UUID_INEXISTENTE}`, { cookie: ana.cookie })).status, 403);
  });

  it("404: usuário não existe", async () => {
    const adm = await admin();
    const res = await chamar("GET", `/users/${UUID_INEXISTENTE}`, { cookie: adm.cookie });
    assert.equal(res.status, 404);
  });
});

describe("PATCH /users/:id", () => {
  it("200: o dono muda o nome e o e-mail", async () => {
    const { usuario, cookie } = await membro();
    const res = await chamar("PATCH", `/users/${usuario.id}`, {
      cookie,
      body: { name: "Ana S.", email: "NOVA@email.com" },
    });
    assert.equal(res.status, 200);
    assert.equal(res.corpo.name, "Ana S.");
    assert.equal(res.corpo.email, "nova@email.com");
  });

  it("400: body vazio, campo não aceito e current_password sem password", async () => {
    const { usuario, cookie } = await membro();
    assert.equal((await chamar("PATCH", `/users/${usuario.id}`, { cookie, body: {} })).status, 400);
    const naoAceito = await chamar("PATCH", `/users/${usuario.id}`, { cookie, body: { name: "A", id: "x" } });
    assert.deepEqual(naoAceito.corpo.error.details, [{ field: "id", message: "Campo não aceito." }]);
    const soAtual = await chamar("PATCH", `/users/${usuario.id}`, { cookie, body: { current_password: SENHA } });
    assert.equal(soAtual.status, 400);
  });

  it("400: trocar a própria senha sem current_password", async () => {
    const { usuario, cookie } = await membro();
    const res = await chamar("PATCH", `/users/${usuario.id}`, { cookie, body: { password: "nova-senha-456" } });
    assert.equal(res.status, 400);
    assert.equal(res.corpo.error.details[0].field, "current_password");
  });

  it("401: current_password errada", async () => {
    const { usuario, cookie } = await membro();
    const res = await chamar("PATCH", `/users/${usuario.id}`, {
      cookie,
      body: { password: "nova-senha-456", current_password: "errada-123" },
    });
    assert.equal(res.status, 401);
    assert.equal(res.corpo.error.code, "WRONG_CURRENT_PASSWORD");
  });

  it("troca de senha: encerra as outras sessões, mantém a atual, e a senha nova passa a valer", async () => {
    const { usuario, cookie } = await membro();
    const outroAparelho = await entrar("ana@email.com");

    const res = await chamar("PATCH", `/users/${usuario.id}`, {
      cookie,
      body: { password: "nova-senha-456", current_password: SENHA },
    });
    assert.equal(res.status, 200);
    assert.equal((await chamar("GET", "/users/me", { cookie })).status, 200);
    assert.equal((await chamar("GET", "/users/me", { cookie: outroAparelho })).status, 401);

    const senhaAntiga = await chamar("POST", "/auth/login", { body: { email: "ana@email.com", password: SENHA } });
    assert.equal(senhaAntiga.status, 401);
    await entrar("ana@email.com", "nova-senha-456");
  });

  it("admin troca a senha de outro sem current_password, e todas as sessões dele caem", async () => {
    const ana = await membro();
    const adm = await admin();
    const res = await chamar("PATCH", `/users/${ana.usuario.id}`, {
      cookie: adm.cookie,
      body: { password: "redefinida-789" },
    });
    assert.equal(res.status, 200);
    assert.equal((await chamar("GET", "/users/me", { cookie: ana.cookie })).status, 401);
    assert.equal((await chamar("GET", "/users/me", { cookie: adm.cookie })).status, 200);
  });

  it("400: admin enviando current_password ao trocar a senha de outro", async () => {
    const ana = await membro();
    const adm = await admin();
    const res = await chamar("PATCH", `/users/${ana.usuario.id}`, {
      cookie: adm.cookie,
      body: { password: "redefinida-789", current_password: SENHA },
    });
    assert.equal(res.status, 400);
  });

  it("403: membro alterando outro usuário", async () => {
    const ana = await membro();
    const bruno = await cadastrar("Bruno", "bruno@email.com");
    const res = await chamar("PATCH", `/users/${bruno.id}`, { cookie: ana.cookie, body: { name: "Hacker" } });
    assert.equal(res.status, 403);
  });

  it("403: membro enviando role, mesmo na própria conta", async () => {
    const { usuario, cookie } = await membro();
    const res = await chamar("PATCH", `/users/${usuario.id}`, { cookie, body: { role: "admin" } });
    assert.equal(res.status, 403);
  });

  it("admin promove outro usuário, mas não tira o próprio papel de admin", async () => {
    const ana = await membro();
    const adm = await admin();
    const promovida = await chamar("PATCH", `/users/${ana.usuario.id}`, { cookie: adm.cookie, body: { role: "admin" } });
    assert.equal(promovida.status, 200);
    assert.equal(promovida.corpo.role, "admin");

    const rebaixar = await chamar("PATCH", `/users/${adm.usuario.id}`, { cookie: adm.cookie, body: { role: "member" } });
    assert.equal(rebaixar.status, 403);
  });

  it("404: usuário não existe", async () => {
    const adm = await admin();
    const res = await chamar("PATCH", `/users/${UUID_INEXISTENTE}`, { cookie: adm.cookie, body: { name: "X" } });
    assert.equal(res.status, 404);
  });

  it("409: novo e-mail já é de outra conta", async () => {
    const { usuario, cookie } = await membro();
    await cadastrar("Bruno", "bruno@email.com");
    const res = await chamar("PATCH", `/users/${usuario.id}`, { cookie, body: { email: "bruno@email.com" } });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "EMAIL_ALREADY_USED");
  });
});

describe("DELETE /users/:id", () => {
  it("204: desativa a própria conta, limpa o cookie, encerra as sessões e retira os anúncios", async () => {
    const { usuario, cookie } = await membro();
    const outroAparelho = await entrar("ana@email.com");

    const res = await chamar("DELETE", `/users/${usuario.id}`, { cookie });
    assert.equal(res.status, 204);
    assert.match(res.setCookie, /stayvile_sessao=;/);
    assert.ok(controle.usuarios.get(usuario.id).deleted_at, "o registro continua, só desativado");
    assert.equal(controle.sessoes.size, 0);
    assert.equal((await chamar("GET", "/users/me", { cookie: outroAparelho })).status, 401);
    assert.ok(controle.jogosRetirados.has(usuario.id));
  });

  it("admin desativa outra conta sem perder a própria sessão", async () => {
    const ana = await membro();
    const adm = await admin();
    const res = await chamar("DELETE", `/users/${ana.usuario.id}`, { cookie: adm.cookie });
    assert.equal(res.status, 204);
    assert.equal(res.setCookie, null);
    assert.equal((await chamar("GET", "/users/me", { cookie: adm.cookie })).status, 200);
  });

  it("403: membro desativando outro usuário", async () => {
    const ana = await membro();
    const bruno = await cadastrar("Bruno", "bruno@email.com");
    assert.equal((await chamar("DELETE", `/users/${bruno.id}`, { cookie: ana.cookie })).status, 403);
  });

  it("404: usuário já desativado", async () => {
    const ana = await membro();
    const adm = await admin();
    await chamar("DELETE", `/users/${ana.usuario.id}`, { cookie: adm.cookie });
    assert.equal((await chamar("DELETE", `/users/${ana.usuario.id}`, { cookie: adm.cookie })).status, 404);
  });

  it("409: conta com aluguel em aberto", async () => {
    const { usuario, cookie } = await membro();
    controle.comAluguelEmAberto.add(usuario.id);
    const res = await chamar("DELETE", `/users/${usuario.id}`, { cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "HAS_OPEN_LOAN");
  });

  it("409: um jogo da conta está alugado agora por outra pessoa", async () => {
    const { usuario, cookie } = await membro();
    controle.comJogoAlugadoPorOutro.add(usuario.id);
    const res = await chamar("DELETE", `/users/${usuario.id}`, { cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "GAME_CURRENTLY_LOANED");
    assert.equal(controle.usuarios.get(usuario.id).deleted_at, null);
  });
});
