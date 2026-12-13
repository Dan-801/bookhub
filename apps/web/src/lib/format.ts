// Formatação para a tela, sempre em português do Brasil.

const formatoReais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const formatoData = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo", // o servidor do Next pode estar em UTC
});

export function reais(valor: number) {
  return formatoReais.format(valor);
}

// "2026-12-29T12:24:58.000Z" -> "29/12/2026"
export function data(iso: string | null) {
  return iso ? formatoData.format(new Date(iso)) : "—";
}

// released_at vem como "2017-02-23" (só a data): basta o ano.
export function ano(releasedAt: string | null) {
  return releasedAt ? releasedAt.slice(0, 4) : "";
}

export function plural(quantidade: number, singular: string, pluralTexto: string) {
  return `${quantidade} ${quantidade === 1 ? singular : pluralTexto}`;
}
