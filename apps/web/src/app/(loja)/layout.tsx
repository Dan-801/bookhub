import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { Aviso } from "@/components/ui/Aviso";
import { getConta } from "@/lib/auth";
import { buscarEmpresas, buscarGeneros, carregar } from "@/lib/data";
import estilos from "./loja.module.css";

// Layout de todas as páginas da loja (vitrine, aluguéis, compras, membros, anunciar).
// Confere na API quem está logado (GET /users/me) e se há empresa ativa.
export default async function LayoutLoja({ children }: { children: React.ReactNode }) {
  const { conta, erro } = await getConta();
  if (!conta) {
    // API desligada: aviso claro, em vez de uma tela branca.
    return (
      <main className={estilos.foraDoAr}>
        <Aviso tipo="erro" titulo="A API não respondeu">
          {erro} Suba a API com <code>npm run dev</code> na pasta <code>apps/api</code> e recarregue a página.
        </Aviso>
      </main>
    );
  }
  const empresa = conta.active_company;
  if (!empresa) redirect("/empresa");

  const [empresas, generos] = await Promise.all([carregar(buscarEmpresas), carregar(buscarGeneros)]);

  return (
    <AppShell conta={{ ...conta, active_company: empresa }} empresas={empresas.dados ?? []} generos={generos.dados ?? []}>
      {children}
    </AppShell>
  );
}
