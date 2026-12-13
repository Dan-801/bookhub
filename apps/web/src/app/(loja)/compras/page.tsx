import type { Metadata } from "next";
import Link from "next/link";
import { Aviso } from "@/components/ui/Aviso";
import { Etiqueta } from "@/components/ui/Etiqueta";
import { Paginacao } from "@/components/ui/Paginacao";
import { getConta } from "@/lib/auth";
import { buscarCompras, carregar, POR_PAGINA_LISTAS } from "@/lib/data";
import { data, plural, reais } from "@/lib/format";
import type { Pessoa } from "@/lib/types";
import estilos from "../loja.module.css";

export const metadata: Metadata = { title: "Compras" };

// A biblioteca de quem compra e as vendas de quem anuncia (o admin vê todas).
export default async function PaginaCompras({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  const { conta } = await getConta();
  if (!conta?.active_company) return null;

  const compras = await carregar(() => buscarCompras({ page }));
  const nome = (p: Pessoa) => (p.id === conta.id ? `${p.name} (você)` : p.name);

  return (
    <>
      <header className={estilos.cabecalho}>
        <h1>Compras</h1>
        {compras.dados && <p className="texto-suave">{plural(compras.dados.total, "compra", "compras")}</p>}
      </header>
      {compras.erro !== null ? (
        <Aviso tipo="erro">{compras.erro}</Aviso>
      ) : compras.dados.data.length === 0 ? (
        <Aviso>Nenhuma compra por aqui ainda.</Aviso>
      ) : (
        <>
          <ul className={estilos.registros}>
            {compras.dados.data.map((c) => (
              <li key={c.id} className={estilos.registro}>
                <div className={estilos.principal}>
                  <Link href={`/vitrine/${c.game.id}`}>{c.game.name}</Link>
                  <Etiqueta tom="comprado">Vitalício</Etiqueta>
                </div>
                <dl className={estilos.dados}>
                  <div>
                    <dt>Comprado por</dt>
                    <dd>{nome(c.user)}</dd>
                  </div>
                  <div>
                    <dt>Dono do jogo</dt>
                    <dd>{nome(c.owner)}</dd>
                  </div>
                  <div>
                    <dt>Valor</dt>
                    <dd>{reais(c.sale_price)}</dd>
                  </div>
                  <div>
                    <dt>Data</dt>
                    <dd>{data(c.purchased_at)}</dd>
                  </div>
                  {c.loan_id && (
                    <div>
                      <dt>Origem</dt>
                      <dd>Estava alugado: o aluguel foi encerrado na compra</dd>
                    </div>
                  )}
                </dl>
              </li>
            ))}
          </ul>
          <Paginacao pagina={compras.dados.page} limite={POR_PAGINA_LISTAS} total={compras.dados.total} caminho="/compras" params={{}} />
        </>
      )}
    </>
  );
}
