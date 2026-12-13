import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PainelAnunciar } from "@/components/jogos/PainelAnunciar";
import { getConta } from "@/lib/auth";
import estilos from "../loja.module.css";

export const metadata: Metadata = { title: "Anunciar jogo" };

// Só admin da empresa anuncia. A API confere de novo (POST /games responde 403 para membro).
export default async function PaginaAnunciar() {
  const { conta } = await getConta();
  if (conta?.active_company?.role !== "admin") redirect("/vitrine");

  return (
    <>
      <header className={estilos.cabecalho}>
        <h1>Anunciar jogo</h1>
        <p className="texto-suave">em {conta.active_company.name}</p>
      </header>
      <PainelAnunciar />
    </>
  );
}
