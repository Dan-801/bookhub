import type { Metadata } from "next";
import { Logo } from "@/components/shell/Logo";
import { Aviso } from "@/components/ui/Aviso";
import { getConta } from "@/lib/auth";
import { buscarEmpresas, carregar } from "@/lib/data";
import { EscolhaEmpresa } from "./EscolhaEmpresa";
import estilos from "./empresa.module.css";

export const metadata: Metadata = { title: "Escolha a empresa" };

// Logado, mas sem empresa ativa (ou trocando de empresa): escolher uma ou criar outra.
export default async function PaginaEmpresa() {
  const { conta, erro } = await getConta();
  if (!conta) {
    return (
      <main className={estilos.pagina}>
        <Aviso tipo="erro" titulo="A API não respondeu">
          {erro}
        </Aviso>
      </main>
    );
  }
  const empresas = await carregar(buscarEmpresas);

  return (
    <main className={estilos.pagina}>
      <Logo />
      <div className={`painel ${estilos.cartao}`}>
        <h1>Olá, {conta.name}.</h1>
        <p className="texto-suave">Em qual empresa você quer trabalhar?</p>
        {empresas.erro !== null ? (
          <Aviso tipo="erro">{empresas.erro}</Aviso>
        ) : (
          <EscolhaEmpresa empresas={empresas.dados} ativaId={conta.active_company?.id ?? null} />
        )}
      </div>
    </main>
  );
}
