import Link from "next/link";
import { Flame, Repeat } from "lucide-react";
import { Capa } from "@/components/ui/Capa";
import { plural } from "@/lib/format";
import type { ItemRanking, Ranking } from "@/lib/types";
import estilos from "./FeedTop10.module.css";

// Destaque do topo da vitrine: o Top 10 da semana (últimos 7 dias, por anúncio),
// em duas colunas: mais comprados e mais alugados (inscrições).
export function FeedTop10({ ranking }: { ranking: Ranking }) {
  return (
    <section className={estilos.feed} aria-labelledby="titulo-top10">
      <header className={estilos.cabecalho}>
        <h2 id="titulo-top10">Top 10 da semana</h2>
        <p className="texto-suave texto-pequeno">Os anúncios mais procurados nesta empresa nos últimos {ranking.days} dias.</p>
      </header>
      <div className={estilos.colunas}>
        <Lista
          titulo="Mais comprados"
          icone={<Flame size={18} aria-hidden />}
          itens={ranking.most_purchased}
          unidade={["compra", "compras"]}
          vazio="Nenhuma compra nos últimos 7 dias."
        />
        <Lista
          titulo="Mais alugados"
          icone={<Repeat size={18} aria-hidden />}
          itens={ranking.most_rented}
          unidade={["aluguel", "aluguéis"]}
          vazio="Nenhum aluguel nos últimos 7 dias."
        />
      </div>
    </section>
  );
}

type PropsLista = {
  titulo: string;
  icone: React.ReactNode;
  itens: ItemRanking[];
  unidade: [string, string];
  vazio: string;
};

function Lista({ titulo, icone, itens, unidade, vazio }: PropsLista) {
  return (
    <div className={estilos.lista}>
      <h3 className={estilos.tituloLista}>
        {icone} {titulo}
      </h3>
      {itens.length === 0 ? (
        <p className="texto-suave texto-pequeno">{vazio}</p>
      ) : (
        <ol className={estilos.itens}>
          {itens.map((item) => (
            <li key={item.game.id}>
              <span className={estilos.posicao} data-podio={item.position <= 3 || undefined}>
                {item.position}
              </span>
              <Capa nome={item.game.name} url={item.game.cover_url} tamanhos="64px" className={estilos.miniatura} />
              <span className={estilos.texto}>
                <Link href={`/vitrine/${item.game.id}`}>{item.game.name}</Link>
                <small>de {item.game.owner.name}</small>
              </span>
              <span className={estilos.total}>{plural(item.total, ...unidade)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
