// GET /health: diz se a API está no ar e se consegue falar com o banco.
// Serve para o EasyPanel (ou quem estiver testando) saber se está tudo de pé.

export function criarHealthController({ db }) {
  return {
    async verificar(req, res) {
      try {
        await db.query("SELECT 1");
      } catch (err) {
        console.error("Banco indisponível no /health:", err.message);
        return res.status(503).json({
          error: { code: "DB_UNAVAILABLE", message: "A API está no ar, mas não conseguiu falar com o banco." },
        });
      }
      return res.json({ status: "ok", db: "ok" });
    },
  };
}
