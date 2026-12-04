import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { carregarConfig } from "../src/config/env.js";

const MINIMO = { DB_HOST: "127.0.0.1", DB_NAME: "danidev", DB_USER: "danidev", DB_PASSWORD: "x" };

describe("carregarConfig", () => {
  it("usa os padrões: 127.0.0.1:3000 e banco na 3306", () => {
    const config = carregarConfig(MINIMO);
    assert.equal(config.host, "127.0.0.1");
    assert.equal(config.port, 3000);
    assert.equal(config.db.port, 3306);
    assert.equal(config.db.database, "danidev");
  });

  it("aceita HOST, PORT e DB_PORT informados", () => {
    const config = carregarConfig({ ...MINIMO, HOST: "0.0.0.0", PORT: "8080", DB_PORT: "3307" });
    assert.equal(config.host, "0.0.0.0");
    assert.equal(config.port, 8080);
    assert.equal(config.db.port, 3307);
  });

  it("falha listando todas as variáveis obrigatórias que faltam", () => {
    assert.throws(() => carregarConfig({ DB_HOST: "127.0.0.1" }), /DB_NAME, DB_USER, DB_PASSWORD/);
  });

  it("RAWG_API_KEY é opcional: vazia vira null, preenchida passa adiante", () => {
    assert.equal(carregarConfig(MINIMO).rawg.apiKey, null);
    assert.equal(carregarConfig({ ...MINIMO, RAWG_API_KEY: "abc" }).rawg.apiKey, "abc");
  });

  it("falha com porta inválida", () => {
    assert.throws(() => carregarConfig({ ...MINIMO, PORT: "abc" }), /PORT precisa ser um número/);
    assert.throws(() => carregarConfig({ ...MINIMO, DB_PORT: "70000" }), /DB_PORT precisa ser um número/);
  });
});
