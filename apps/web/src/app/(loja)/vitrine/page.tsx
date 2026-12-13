import type { Metadata } from "next";
import { CartaoJogo } from "@/components/jogos/CartaoJogo";
import { FeedTop10 } from "@/components/jogos/FeedTop10";
import { FiltrosVitrine } from "@/components/jogos/FiltrosVitrine";
import { Aviso } from "@/components/ui/Aviso";
import { Paginacao } from "@/components/ui/Paginacao";
import { getConta } from "@/lib/auth";
import {
  buscarGeneros,
  buscarJogos,
  buscarMinhaSituacao,
  buscarRanking,
  carregar,
  POR_PAGINA_VITRINE,
  type FiltrosVitrine as Filtros,
} from "@/lib/data";
import { plural } from "@/lib/format";
import { situacaoDoJogo } from "@/lib/regras";
import estilos from "../loja.module.css";

export const metadata: Metadata = { title: "Vitrine" };

type Busca = Promise<Record<string, string | string[] | undefined>>;
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

// Vitrine da empresa ativa: Top 10 da semana, filtros e os jogos anunciados.
// Server Component: busca tudo no servidor (GET /games, /games/ranking, /loans,
// /purchases) e entrega a página pronta.
export default async function PaginaVitrine({ searchParams }: { searchParams: Busca }) {
  const sp = await searchParams;
  const filtros: Filtros = { search: um(sp.search), genre_id: um(sp.genre_id), offer: um(sp.offer), page: um(sp.page) };
  const { conta } = await getConta();
  const empresa = conta?.active_company;
  if (!conta || !empresa) return null; // o layout já mostra o aviso ou redireciona

  const filtrando = Boolean(filtros.search || filtros.genre_id || filtros.offer);
  const primeiraPagina = !filtros.page || filtros.page === "1";

  const [jogos, situacao, ranking, generos] = await Promise.all([
    carregar(() => buscarJogos(filtros)),
    carregar(() => buscarMinhaSituacao(conta.id)),
    !filtrando && primeiraPagina ? carregar(buscarRanking) : null,
    carregar(buscarGeneros),
  ]);

  const contexto = {
    usuarioId: conta.id,
    papel: empresa.role,
    suspenso: empresa.is_suspended,
    alugueisAbertos: new Map(situacao.dados?.alugueisAbertos ?? []),
    comprados: new Set(situacao.dados?.comprados ?? []),
  };
  const nomeDoGenero = generos.dados?.find((g) => String(g.id) === filtros.genre_id)?.name;

  return (
    <>
      {ranking?.dados && <FeedTop10 ranking={ranking.dados} />}
      {ranking?.erro && <Aviso tipo="erro" titulo="Não deu para carregar o Top 10">{ranking.erro}</Aviso>}

      <header className={estilos.cabecalho}>
        <h1>{nomeDoGenero ? `Jogos de ${nomeDoGenero}` : `Vitrine · ${empresa.name}`}</h1>
        {jogos.dados && <p className="texto-suave">{plural(jogos.dados.total, "jogo", "jogos")}</p>}
      </header>

      <FiltrosVitrine
        generos={generos.dados ?? []}
        valores={{ search: filtros.search ?? "", genre_id: filtros.genre_id ?? "", offer: filtros.offer ?? "" }}
      />

      {situacao.erro && <Aviso tipo="alerta">Não deu para saber o que você já alugou ou comprou: {situacao.erro}</Aviso>}

      {jogos.erro !== null ? (
        <Aviso tipo="erro" titulo="Não deu para carregar a vitrine">
          {jogos.erro}
        </Aviso>
      ) : jogos.dados.data.length === 0 ? (
        <Aviso>
          {filtrando
            ? "Nenhum jogo encontrado com esses filtros."
            : empresa.role === "admin"
              ? "Nenhum jogo anunciado nesta empresa ainda. Use “Anunciar jogo”, lá em cima."
              : "Nenhum jogo anunciado nesta empresa ainda."}
        </Aviso>
      ) : (
        <>
          <ul className={estilos.grade}>
            {jogos.dados.data.map((jogo, i) => (
              <CartaoJogo key={jogo.id} jogo={jogo} situacao={situacaoDoJogo(jogo, contexto)} visivelDeCara={i < 4} />
            ))}
          </ul>
          <Paginacao
            pagina={jogos.dados.page}
            limite={POR_PAGINA_VITRINE}
            total={jogos.dados.total}
            caminho="/vitrine"
            params={{ search: filtros.search, genre_id: filtros.genre_id, offer: filtros.offer }}
          />
        </>
      )}
    </>
  );
}
