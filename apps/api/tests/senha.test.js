// Hash de senha com o custo de produção (o mesmo que a API usa de verdade).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { criarSenhaService, CUSTO_PADRAO } from "../src/services/senha.service.js";

const senha = criarSenhaService();

describe("serviço de senha (scrypt)", () => {
  it("gera um hash com os parâmetros de produção e confere a senha certa", async () => {
    const hash = await senha.gerarHash("senha-forte-123");
    assert.match(hash, new RegExp(`^scrypt\\$${CUSTO_PADRAO.N}\\$${CUSTO_PADRAO.r}\\$${CUSTO_PADRAO.p}\\$`));
    assert.ok(hash.length <= 255, "cabe em users.password_hash VARCHAR(255)");
    assert.equal(await senha.conferirSenha("senha-forte-123", hash), true);
    assert.equal(await senha.conferirSenha("senha-forte-124", hash), false);
  });

  it("a mesma senha gera hashes diferentes (sal aleatório)", async () => {
    const barato = criarSenhaService({ custo: { N: 2 ** 10, r: 8, p: 1 } });
    assert.notEqual(await barato.gerarHash("igual-123"), await barato.gerarHash("igual-123"));
  });

  it("confere hash gerado com outro custo, lendo os parâmetros gravados nele", async () => {
    const hashAntigo = await criarSenhaService({ custo: { N: 2 ** 10, r: 8, p: 1 } }).gerarHash("antiga-123");
    assert.equal(await senha.conferirSenha("antiga-123", hashAntigo), true);
  });

  it("hash em formato desconhecido (como o marcador do seed) só não confere, sem lançar", async () => {
    assert.equal(await senha.conferirSenha("qualquer", "seed-sem-login"), false);
    assert.equal(await senha.conferirSenha("qualquer", "scrypt$abc$8$1$xx$yy"), false);
    assert.equal(await senha.conferirSenha("qualquer", null), false);
  });
});
