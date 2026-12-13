"use client";

import { useState } from "react";
import { ProvedorToast } from "@/components/ui/Toast";
import type { Conta, Empresa, EmpresaAtiva, Genero } from "@/lib/types";
import { BarraTopo } from "./BarraTopo";
import { MenuLateral } from "./MenuLateral";
import { useMenuRecolhido } from "./preferenciaMenu";
import estilos from "./AppShell.module.css";

type Props = {
  conta: Conta & { active_company: EmpresaAtiva };
  empresas: Empresa[];
  generos: Genero[];
  children: React.ReactNode;
};

// Moldura da loja: barra de cima, menu lateral retrátil e o conteúdo da página.
// No computador, o botão ☰ recolhe o menu (fica só com os ícones). No celular,
// o menu abre por cima da página.
export function AppShell({ conta, empresas, generos, children }: Props) {
  const [recolhido, setRecolhido] = useMenuRecolhido();
  const [abertoNoCelular, setAbertoNoCelular] = useState(false);
  const empresa = conta.active_company;

  function alternarMenu() {
    if (window.matchMedia("(max-width: 900px)").matches) setAbertoNoCelular((v) => !v);
    else setRecolhido(!recolhido);
  }

  return (
    <ProvedorToast>
      <div className={estilos.shell} data-recolhido={recolhido} data-celular-aberto={abertoNoCelular}>
        <BarraTopo conta={conta} empresas={empresas} aoAlternarMenu={alternarMenu} menuAberto={!recolhido} />
        <MenuLateral
          papel={empresa.role}
          generos={generos}
          recolhido={recolhido && !abertoNoCelular}
          aoNavegar={() => setAbertoNoCelular(false)}
        />
        {abertoNoCelular && <div className={estilos.veu} onClick={() => setAbertoNoCelular(false)} aria-hidden />}
        <main className={estilos.conteudo} id="conteudo">
          {empresa.is_suspended && (
            <p className={estilos.suspensao} role="alert">
              Sua conta está suspensa em {empresa.name}: há aluguel com pagamento em atraso. Pague o mês ou devolva o
              jogo para voltar a alugar e comprar.
            </p>
          )}
          {children}
        </main>
      </div>
    </ProvedorToast>
  );
}
