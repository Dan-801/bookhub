"use client";

import Form from "next/form";
import Link from "next/link";
import { LogOut, Menu, PlusCircle, Search } from "lucide-react";
import { sairAction } from "@/app/actions/sessao";
import { classeDeBotao } from "@/components/ui/Botao";
import { PAPEL } from "@/lib/regras";
import type { Conta, Empresa, EmpresaAtiva } from "@/lib/types";
import { Logo } from "./Logo";
import { SeletorEmpresa } from "./SeletorEmpresa";
import estilos from "./BarraTopo.module.css";

type Props = {
  conta: Conta & { active_company: EmpresaAtiva };
  empresas: Empresa[];
  menuAberto: boolean;
  aoAlternarMenu: () => void;
};

// Barra de cima: menu, marca, busca na vitrine, "Anunciar jogo" (só admin),
// empresa ativa, quem está logado e Sair.
export function BarraTopo({ conta, empresas, menuAberto, aoAlternarMenu }: Props) {
  const empresa = conta.active_company;
  return (
    <header className={estilos.barra}>
      <button
        type="button"
        className={estilos.menu}
        onClick={aoAlternarMenu}
        aria-label={menuAberto ? "Recolher o menu" : "Abrir o menu"}
        aria-controls="menu-lateral"
      >
        <Menu size={22} aria-hidden />
      </button>

      <Link href="/vitrine" className={estilos.marca} aria-label="STAYVILE: ir para a vitrine">
        <Logo />
      </Link>

      {/* next/form: um formulário GET que navega para /vitrine?search=... sem recarregar a página */}
      <Form action="/vitrine" className={estilos.busca} role="search">
        <label htmlFor="busca-topo" className="so-leitor">
          Buscar jogos na vitrine
        </label>
        <input id="busca-topo" name="search" type="search" placeholder="Buscar jogos na vitrine…" autoComplete="off" />
        <button type="submit" aria-label="Buscar">
          <Search size={18} aria-hidden />
        </button>
      </Form>

      {empresa.role === "admin" && (
        <Link href="/anunciar" className={`${classeDeBotao("primario")} ${estilos.anunciar}`}>
          <PlusCircle size={18} aria-hidden />
          <span>Anunciar jogo</span>
        </Link>
      )}

      <div className={estilos.direita}>
        <SeletorEmpresa empresas={empresas} ativaId={empresa.id} />
        <span className={estilos.usuario} title={conta.email}>
          {conta.name}
          <small>{PAPEL[empresa.role]}</small>
        </span>
        <form action={sairAction}>
          <button type="submit" className={classeDeBotao("fantasma")} title="Sair da conta">
            <LogOut size={18} aria-hidden />
            <span className={estilos.textoSair}>Sair</span>
          </button>
        </form>
      </div>
    </header>
  );
}
