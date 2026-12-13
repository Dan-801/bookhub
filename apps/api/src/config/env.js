// Lê as variáveis de ambiente uma vez, na subida da API.
// Se faltar alguma obrigatória, a API nem sobe: é melhor falhar cedo
// do que descobrir no meio de uma requisição.
//
// Em desenvolvimento os valores vêm do .env da raiz do repositório
// (npm run dev usa --env-file-if-exists). No EasyPanel, vêm das
// variáveis do serviço da API.

const OBRIGATORIAS = ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD"];

export function carregarConfig(env = process.env) {
  const faltando = OBRIGATORIAS.filter((nome) => !env[nome]);
  if (faltando.length > 0) {
    throw new Error(
      `Variáveis de ambiente faltando: ${faltando.join(", ")}. Veja o .env.example na raiz do repositório.`
    );
  }

  return {
    // 127.0.0.1 no computador (ninguém da rede acessa). No container do EasyPanel, HOST=0.0.0.0.
    host: env.HOST || "127.0.0.1",
    port: lerPorta(env.PORT, 3000, "PORT"),
    db: {
      host: env.DB_HOST,
      port: lerPorta(env.DB_PORT, 3306, "DB_PORT"),
      database: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      // Opcional: caminho do ca.pem do MySQL, para a API conferir o certificado do banco.
      sslCa: env.DB_SSL_CA || null,
    },
    rawg: {
      // Opcional para a API subir: sem ela, só as rotas que consultam o RAWG
      // (buscar e anunciar jogo) respondem 502. O resto funciona normalmente.
      apiKey: env.RAWG_API_KEY || null,
    },
    // Endereços do frontend liberados no CORS, separados por vírgula.
    // Exatamente como aparecem no navegador: protocolo + domínio + porta, sem barra no fim.
    corsOrigins: lerOrigens(env.CORS_ORIGINS),
  };
}

function lerOrigens(valor) {
  if (valor === undefined || valor.trim() === "") {
    return ["http://localhost:3001"];
  }
  const origens = valor.split(",").map((origem) => origem.trim()).filter(Boolean);
  for (const origem of origens) {
    if (!/^https?:\/\/[^/\s]+$/.test(origem)) {
      throw new Error(
        `CORS_ORIGINS tem uma origem inválida: "${origem}". Use protocolo, domínio e porta, sem barra no fim (ex.: http://localhost:3001).`
      );
    }
  }
  return origens;
}

function lerPorta(valor, padrao, nome) {
  if (valor === undefined || valor === "") {
    return padrao;
  }
  const porta = Number(valor);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    throw new Error(`${nome} precisa ser um número de porta entre 1 e 65535 (veio "${valor}").`);
  }
  return porta;
}
