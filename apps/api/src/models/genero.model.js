// Gênero: o catálogo do RAWG, igual para todas as empresas (ADR 0009).
// Regras de docs/api/rotas.md, seção "Categorias (gêneros)".

export function formatarGenero(linha) {
  return { id: linha.id, rawg_id: linha.rawg_id, name: linha.name };
}
