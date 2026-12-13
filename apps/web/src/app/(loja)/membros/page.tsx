import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LinhaMembro } from "@/components/membros/LinhaMembro";
import { NovoMembro } from "@/components/membros/NovoMembro";
import { Aviso } from "@/components/ui/Aviso";
import { Paginacao } from "@/components/ui/Paginacao";
import { getConta } from "@/lib/auth";
import { buscarMembros, carregar } from "@/lib/data";
import { plural } from "@/lib/format";
import estilos from "../loja.module.css";

export const metadata: Metadata = { title: "Membros" };

// Só admin: quem participa da empresa ativa, com qual papel, e adicionar pessoas.
export default async function PaginaMembros({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  const { conta } = await getConta();
  if (conta?.active_company?.role !== "admin") redirect("/vitrine");

  const membros = await carregar(() => buscarMembros({ page }));

  return (
    <>
      <header className={estilos.cabecalho}>
        <h1>Membros · {conta.active_company.name}</h1>
        {membros.dados && <p className="texto-suave">{plural(membros.dados.total, "pessoa", "pessoas")}</p>}
      </header>
      <div className={estilos.duasColunas}>
        <div>
          {membros.erro !== null ? (
            <Aviso tipo="erro">{membros.erro}</Aviso>
          ) : (
            <>
              <ul className={estilos.registros}>
                {membros.dados.data.map((m) => (
                  <LinhaMembro key={m.user_id} membro={m} souEu={m.user_id === conta.id} />
                ))}
              </ul>
              <Paginacao pagina={membros.dados.page} limite={membros.dados.limit} total={membros.dados.total} caminho="/membros" params={{}} />
            </>
          )}
        </div>
        <NovoMembro />
      </div>
    </>
  );
}
