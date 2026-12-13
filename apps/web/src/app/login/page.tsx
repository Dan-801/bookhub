import type { Metadata } from "next";
import { Logo } from "@/components/shell/Logo";
import { Aviso } from "@/components/ui/Aviso";
import { FormEntrada } from "./FormEntrada";
import estilos from "./login.module.css";

export const metadata: Metadata = { title: "Entrar" };

// Tela de entrada: entrar ou criar conta. A loja só abre depois do login.
export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ expirou?: string }> }) {
  const { expirou } = await searchParams;
  return (
    <main className={estilos.pagina}>
      <section className={estilos.chamada}>
        <Logo />
        <h1>Sua biblioteca de jogos, sob as estrelas.</h1>
        <p>Alugue por mês, compre para sempre ou anuncie os jogos da sua empresa. Tudo num lugar só.</p>
      </section>
      <section className={estilos.area}>
        {expirou && (
          <Aviso tipo="alerta" titulo="Sua sessão terminou">
            Entre de novo para continuar. A sessão dura 3 horas.
          </Aviso>
        )}
        <FormEntrada />
      </section>
    </main>
  );
}
