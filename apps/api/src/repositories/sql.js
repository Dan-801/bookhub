// Ajudantes de SQL usados por mais de um repositório.

// No LIKE, % e _ são curingas. Quem busca "100%" quer o texto "100%", não "100 e qualquer coisa".
export function escaparLike(texto) {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}

// "?, ?, ?" para um IN (...) com n valores. n precisa ser maior que 0.
export function marcadores(n) {
  return Array.from({ length: n }, () => "?").join(", ");
}
