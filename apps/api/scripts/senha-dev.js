// Dá uma senha de teste às contas do seed, que nascem sem login ("seed-sem-login"),
// para dar para entrar com elas pelo site. Só funciona com o banco no próprio computador.
//
// Uso (na pasta apps/api):
//   npm run senha-dev                      -> todas as contas que ainda estão sem login
//   npm run senha-dev -- dani@example.com  -> só as contas indicadas (troca a senha)
//
// Cada conta ganha uma senha aleatória, mostrada uma única vez no terminal.

import { randomBytes } from "node:crypto";
import { carregarConfig } from "../src/config/env.js";
import { criarPool } from "../src/config/database.js";
import { criarSenhaService } from "../src/services/senha.service.js";

const HOSTS_LOCAIS = ["127.0.0.1", "localhost", "::1"];

const config = carregarConfig();
if (!HOSTS_LOCAIS.includes(config.db.host)) {
  console.error(`DB_HOST é ${config.db.host}: este script só mexe no banco do próprio computador.`);
  process.exit(1);
}

const db = criarPool(config.db);
const senha = criarSenhaService();

try {
  const emails = process.argv.slice(2).map((email) => email.trim().toLowerCase());
  const [contas] =
    emails.length > 0
      ? await db.query("SELECT id, email FROM users WHERE email IN (?) AND deleted_at IS NULL ORDER BY id", [emails])
      : await db.query(
          "SELECT id, email FROM users WHERE password_hash = 'seed-sem-login' AND deleted_at IS NULL ORDER BY id"
        );

  const achados = new Set(contas.map((conta) => conta.email));
  for (const email of emails.filter((email) => !achados.has(email))) {
    console.warn(`Sem conta ativa com o e-mail ${email}.`);
  }
  if (contas.length === 0) {
    console.log("Nenhuma conta para mudar.");
  }

  for (const conta of contas) {
    const nova = randomBytes(9).toString("base64url"); // 12 caracteres
    await db.query("UPDATE users SET password_hash = ? WHERE id = ?", [await senha.gerarHash(nova), conta.id]);
    console.log(`${conta.email.padEnd(24)} ${nova}`);
  }
} finally {
  await db.end();
}
