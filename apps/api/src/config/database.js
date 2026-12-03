// Pool de conexões com o MySQL (ADR 0002 e ADR 0006).
//
// Um pool reaproveita conexões abertas em vez de abrir uma nova a cada
// requisição. As consultas usam placeholders (?) para os valores, nunca
// texto concatenado: é isso que impede SQL injection.

import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";

export function criarPool(db) {
  const pool = mysql.createPool({
    host: db.host,
    port: db.port,
    database: db.database,
    user: db.user,
    password: db.password,
    // A mesma collation padrão do MySQL 8.4, com que a view loans_status foi criada.
    // Só "utf8mb4" faria o mysql2 conectar em utf8mb4_general_ci, e comparar o status
    // da view com um texto daria "Illegal mix of collations".
    charset: "utf8mb4_0900_ai_ci",
    connectionLimit: 10,
    // As rotas usam datas em UTC. "Z" faz o mysql2 ler e gravar DATETIME como UTC...
    timezone: "Z",
    ssl: opcoesTls(db.sslCa),
  });

  // ...e cada conexão nova também calcula NOW() em UTC, no computador ou no EasyPanel.
  pool.on("connection", (conexao) => {
    conexao.query("SET time_zone = '+00:00'");
  });

  return pool;
}

// A conexão com o banco é sempre criptografada (TLS).
//
// Além de proteger a senha no caminho, isso é necessário no MySQL 8.4: o login
// padrão (caching_sha2_password) exige TLS no primeiro acesso de cada usuário
// depois que o servidor reinicia. Sem TLS, a API ficaria sem banco até alguém
// entrar por outro cliente.
//
// O MySQL gera sozinho um certificado próprio (sem autoridade certificadora).
// - Com DB_SSL_CA (caminho do ca.pem do servidor): a API confere que o certificado
//   é daquele servidor. O nome do host não é conferido porque o certificado gerado
//   pelo MySQL não traz nome de host.
// - Sem DB_SSL_CA: a conexão é criptografada, mas o certificado não é conferido.
//   Aceitável enquanto o banco fica na mesma máquina (127.0.0.1) ou na rede interna
//   do EasyPanel, sem porta exposta.
function opcoesTls(caminhoCa) {
  if (caminhoCa) {
    let ca;
    try {
      ca = readFileSync(caminhoCa);
    } catch {
      throw new Error(`DB_SSL_CA aponta para um arquivo que não consegui ler: ${caminhoCa}`);
    }
    return { ca, checkServerIdentity: () => undefined };
  }
  return { rejectUnauthorized: false };
}
