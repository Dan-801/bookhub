import Link from "next/link";
import { notFound } from "next/navigation";
import { AcoesJogo } from "@/components/jogos/AcoesJogo";
import { EditarAnuncio } from "@/components/jogos/EditarAnuncio";
import { Precos } from "@/components/jogos/Precos";
import { statusDoJogo } from "@/components/jogos/statusDoJogo";
import { Aviso } from "@/components/ui/Aviso";
import { Capa } from "@/components/ui/Capa";
import { Etiqueta } from "@/components/ui/Etiqueta";
import { getConta } from "@/lib/auth";
import { buscarJogo, buscarMinhaSituacao, carregar } from "@/lib/data";
import { ano, data } from "@/lib/format";
import { situacaoDoJogo } from "@/lib/regras";
import estilos from "./ficha.module.css";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ anunciado?: string }> };

// Ficha do jogo: capa, descrição inteira, gêneros, preços, a situação de quem está
// logado e, para o dono do anúncio ou admin, a edição de preços e descrição.
export default async function PaginaJogo({ params, searchParams }: Props) {
  const [{ id }, { anunciado }] = await Promise.all([params, searchParams]);
  if (!/^\d+$/.test(id)) notFound();
  const { conta } = await getConta();
  const empresa = conta?.active_company;
  if (!conta || !empresa) return null;

  const [jogo, situacao] = await Promise.all([carregar(() => buscarJogo(Number(id))), carregar(() => buscarMinhaSituacao(conta.id))]);

  if (jogo.erro !== null) {
    return (
      <div className={estilos.voltar}>
        <Aviso tipo="erro" titulo="Não deu para abrir este jogo">
          {jogo.erro}
        </Aviso>
        <Link href="/vitrine">← Voltar para a vitrine</Link>
      </div>
    );
  }

  const j = jogo.dados;
  const sit = situacaoDoJogo(j, {
    usuarioId: conta.id,
    papel: empresa.role,
    suspenso: empresa.is_suspended,
    alugueisAbertos: new Map(situacao.dados?.alugueisAbertos ?? []),
    comprados: new Set(situacao.dados?.comprados ?? []),
  });
  const status = statusDoJogo(sit);
  const lancamento = ano(j.released_at);

  return (
    <article className={estilos.ficha}>
      <Link href="/vitrine" className={estilos.migalha}>
        ← Vitrine
      </Link>
      {anunciado && <Aviso titulo="Anúncio publicado">O jogo já aparece na vitrine da empresa.</Aviso>}

      <div className={estilos.topo}>
        <Capa nome={j.name} url={j.cover_url} className={estilos.capa} tamanhos="(max-width: 900px) 100vw, 560px" prioridade />
        <div className={`painel ${estilos.resumo}`}>
          <h1>{j.name}</h1>
          <p className="texto-suave">
            {lancamento ? `Lançado em ${lancamento}` : "Sem data de lançamento"} · anunciado por {j.owner.name} em {data(j.created_at)}
          </p>
          <ul className={estilos.generos} aria-label="Gêneros">
            {j.genres.length === 0 && <li>Sem gênero</li>}
            {j.genres.map((g) => (
              <li key={g.id}>
                <Link href={`/vitrine?genre_id=${g.id}`}>{g.name}</Link>
              </li>
            ))}
          </ul>
          <Precos aluguel={j.rental_price} venda={j.sale_price} />
          <Etiqueta tom={status.tom}>{status.texto}</Etiqueta>
          <AcoesJogo jogo={{ id: j.id, name: j.name, sale_price: j.sale_price }} acoes={sit.acoes} aluguelId={sit.aluguel?.id ?? null} />
          {sit.acoes.some((a) => a.acao === "alugar") && (
            <p className="texto-suave texto-pequeno">
              O aluguel é por mês: a inscrição começa a valer quando o dono registra o 1º pagamento.
            </p>
          )}
        </div>
      </div>

      <section className={`painel ${estilos.descricao}`} aria-labelledby="titulo-descricao">
        <h2 id="titulo-descricao">Sobre o jogo</h2>
        {j.description ? <p>{j.description}</p> : <p className="texto-suave">Este anúncio ainda não tem descrição.</p>}
      </section>

      {sit.gerenciar && <EditarAnuncio jogo={j} />}
    </article>
  );
}
