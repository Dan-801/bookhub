import Link from "next/link";
import estilos from "./Paginacao.module.css";

type Props = {
  pagina: number;
  limite: number;
  total: number;
  // Endereço de cada página, mantendo os filtros: (p) => "/vitrine?genre_id=3&page=2"
  caminho: string;
  params: Record<string, string | undefined>;
};

function hrefDa(caminho: string, params: Props["params"], pagina: number) {
  const busca = new URLSearchParams();
  for (const [nome, valor] of Object.entries(params)) if (valor) busca.set(nome, valor);
  if (pagina > 1) busca.set("page", String(pagina));
  else busca.delete("page");
  const texto = busca.toString();
  return texto ? `${caminho}?${texto}` : caminho;
}

// "Anterior / Página X de Y / Próxima" com links: a página fica no endereço (?page=2).
export function Paginacao({ pagina, limite, total, caminho, params }: Props) {
  const paginas = Math.max(1, Math.ceil(total / limite));
  if (paginas <= 1) return null;
  return (
    <nav className={estilos.paginacao} aria-label="Páginas">
      {pagina > 1 ? (
        <Link href={hrefDa(caminho, params, pagina - 1)}>← Anterior</Link>
      ) : (
        <span aria-disabled>← Anterior</span>
      )}
      <span className={estilos.texto}>
        Página {pagina} de {paginas}
      </span>
      {pagina < paginas ? (
        <Link href={hrefDa(caminho, params, pagina + 1)}>Próxima →</Link>
      ) : (
        <span aria-disabled>Próxima →</span>
      )}
    </nav>
  );
}
