import Link from "next/link";
import { Etiqueta } from "@/components/ui/Etiqueta";
import { Capa } from "@/components/ui/Capa";
import { ano } from "@/lib/format";
import type { SituacaoJogo } from "@/lib/regras";
import type { Jogo } from "@/lib/types";
import { AcoesJogo } from "./AcoesJogo";
import { Precos } from "./Precos";
import { statusDoJogo } from "./statusDoJogo";
import estilos from "./CartaoJogo.module.css";

// Cartão da vitrine: capa, nome, gêneros, um trecho da descrição, preços,
// a situação de quem está logado e os botões que fazem sentido para ela.
// visivelDeCara: os primeiros cartões aparecem sem rolar; a capa deles carrega na hora.
export function CartaoJogo({ jogo, situacao, visivelDeCara }: { jogo: Jogo; situacao: SituacaoJogo; visivelDeCara?: boolean }) {
  const generos = jogo.genres.map((g) => g.name).join(", ") || "Sem gênero";
  const lancamento = ano(jogo.released_at);
  const status = statusDoJogo(situacao);

  return (
    <li className={estilos.cartao}>
      <Link href={`/vitrine/${jogo.id}`} className={estilos.linkCapa} tabIndex={-1} aria-hidden>
        <Capa nome={jogo.name} url={jogo.cover_url} className={estilos.capa} visivelDeCara={visivelDeCara} />
      </Link>
      <div className={estilos.corpo}>
        <h3 className={estilos.nome}>
          <Link href={`/vitrine/${jogo.id}`}>{jogo.name}</Link>
        </h3>
        <p className={estilos.meta}>{lancamento ? `${lancamento} · ${generos}` : generos}</p>
        <p className={estilos.descricao}>{jogo.description ?? "Sem descrição."}</p>
        {situacao.tipo !== "dono" && <p className={estilos.meta}>Anunciado por {jogo.owner.name}</p>}
        <Precos aluguel={jogo.rental_price} venda={jogo.sale_price} />
        <Etiqueta tom={status.tom}>{status.texto}</Etiqueta>
        <div className={estilos.rodape}>
          <AcoesJogo
            jogo={{ id: jogo.id, name: jogo.name, sale_price: jogo.sale_price }}
            acoes={situacao.acoes}
            aluguelId={situacao.aluguel?.id ?? null}
          />
          {situacao.gerenciar && (
            <Link href={`/vitrine/${jogo.id}#editar`} className={estilos.editar}>
              Editar anúncio
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}
