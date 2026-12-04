// Formatação de valores para a tela, sempre em português do Brasil.

const formatoReais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const formatoData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

export function reais(valor) {
  return formatoReais.format(valor);
}

// "2026-12-29T12:24:58.000Z" -> "29/12/2026", no fuso de quem está vendo.
export function data(iso) {
  return iso ? formatoData.format(new Date(iso)) : "—";
}

// released_at vem como "2017-02-23" (só a data, sem fuso): basta o ano.
export function ano(releasedAt) {
  return releasedAt ? releasedAt.slice(0, 4) : "";
}

export function plural(quantidade, singular, pluralTexto) {
  return quantidade + " " + (quantidade === 1 ? singular : pluralTexto);
}
