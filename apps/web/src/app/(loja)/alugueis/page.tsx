import type { Metadata } from "next";
import Link from "next/link";
import { AcoesAluguel } from "@/components/alugueis/AcoesAluguel";
import { Aviso } from "@/components/ui/Aviso";
import { Etiqueta, type Tom } from "@/components/ui/Etiqueta";
import { Paginacao } from "@/components/ui/Paginacao";
import { getConta } from "@/lib/auth";
import { buscarAlugueis, carregar, POR_PAGINA_LISTAS } from "@/lib/data";
import { data, plural, reais } from "@/lib/format";
import { acoesDoAluguel, STATUS_ALUGUEL, type Status } from "@/lib/regras";
import type { Pessoa } from "@/lib/types";
import estilos from "../loja.module.css";

export const metadata: Metadata = { title: "Aluguéis" };

const TOM: Record<Status, Tom> = { pending_payment: "pendente", active: "alugado", payment_overdue: "atraso", returned: "encerrado" };
const FILTROS: [string, string][] = [["", "Todos"], ...(Object.entries(STATUS_ALUGUEL) as [string, string][])];

// Os aluguéis que a pessoa fez e os dos jogos que ela anuncia (o admin vê todos).
export default async function PaginaAlugueis({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const { status = "", page } = await searchParams;
  const { conta } = await getConta();
  const empresa = conta?.active_company;
  if (!conta || !empresa) return null;

  const alugueis = await carregar(() => buscarAlugueis({ status, page }));
  const nome = (p: Pessoa) => (p.id === conta.id ? `${p.name} (você)` : p.name);

  return (
    <>
      <header className={estilos.cabecalho}>
        <h1>Aluguéis</h1>
        {alugueis.dados && <p className="texto-suave">{plural(alugueis.dados.total, "aluguel", "aluguéis")}</p>}
      </header>

      <nav className={estilos.chips} aria-label="Filtrar por status">
        {FILTROS.map(([valor, texto]) => (
          <Link key={valor} href={valor ? `/alugueis?status=${valor}` : "/alugueis"} aria-current={status === valor ? "page" : undefined}>
            {texto}
          </Link>
        ))}
      </nav>

      {alugueis.erro !== null ? (
        <Aviso tipo="erro">{alugueis.erro}</Aviso>
      ) : alugueis.dados.data.length === 0 ? (
        <Aviso>{status ? "Nenhum aluguel com esse status." : "Nenhum aluguel por aqui ainda."}</Aviso>
      ) : (
        <>
          <ul className={estilos.registros}>
            {alugueis.dados.data.map((a) => (
              <li key={a.id} className={estilos.registro} data-alerta={a.status === "payment_overdue" || undefined}>
                <div className={estilos.principal}>
                  <Link href={`/vitrine/${a.game.id}`}>{a.game.name}</Link>
                  <Etiqueta tom={TOM[a.status]}>{STATUS_ALUGUEL[a.status]}</Etiqueta>
                </div>
                <dl className={estilos.dados}>
                  <Dado rotulo="Alugado por">{nome(a.user)}</Dado>
                  <Dado rotulo="Dono do jogo">{nome(a.owner)}</Dado>
                  <Dado rotulo="Mensalidade">{reais(a.rental_price)}</Dado>
                  <Dado rotulo="Inscrição">{data(a.loaned_at)}</Dado>
                  <Dado rotulo="Meses pagos">{a.months_paid}</Dado>
                  {a.paid_until && <Dado rotulo="Pago até">{data(a.paid_until)}</Dado>}
                  {(a.status === "active" || a.status === "payment_overdue") && (
                    <Dado rotulo="Pagar ou devolver até">{data(a.renewal_deadline)}</Dado>
                  )}
                  {a.returned_at && <Dado rotulo="Encerrado em">{data(a.returned_at)}</Dado>}
                </dl>
                <AcoesAluguel aluguel={a} acoes={acoesDoAluguel(a, { usuarioId: conta.id, papel: empresa.role })} usuarioId={conta.id} />
              </li>
            ))}
          </ul>
          <Paginacao pagina={alugueis.dados.page} limite={POR_PAGINA_LISTAS} total={alugueis.dados.total} caminho="/alugueis" params={{ status }} />
        </>
      )}
    </>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}
