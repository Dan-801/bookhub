"use client";

import { useTransition } from "react";
import { alugarAction, comprarAction, devolverAction } from "@/app/(loja)/actions";
import { Botao } from "@/components/ui/Botao";
import { BotaoConfirmar } from "@/components/ui/BotaoConfirmar";
import { useToast } from "@/components/ui/Toast";
import { reais } from "@/lib/format";
import type { Acao, AcaoJogo } from "@/lib/regras";
import type { Resultado } from "@/lib/types";
import estilos from "./AcoesJogo.module.css";

type Props = {
  jogo: { id: number; name: string; sale_price: number | null };
  acoes: Acao<AcaoJogo>[];
  aluguelId: number | null; // o aluguel em aberto de quem está logado, para devolver/cancelar
};

// Botões de alugar, comprar, devolver e cancelar de um jogo. A situação (quais
// botões aparecem e quais vêm bloqueados) já vem calculada por lib/regras.ts.
export function AcoesJogo({ jogo, acoes, aluguelId }: Props) {
  const avisar = useToast();
  const [alugando, iniciar] = useTransition();

  async function mostrar(promessa: Promise<Resultado>) {
    const r = await promessa;
    avisar(r.mensagem, r.ok ? "sucesso" : "erro");
  }

  if (acoes.length === 0) return null;

  return (
    <div className={estilos.acoes}>
      {acoes.map(({ acao, bloqueio }) => {
        const comum = { disabled: Boolean(bloqueio), title: bloqueio ?? undefined };
        switch (acao) {
          case "alugar":
            return (
              <Botao
                key={acao}
                {...comum}
                type="button"
                variante="secundario"
                carregando={alugando}
                onClick={() => iniciar(() => mostrar(alugarAction(jogo.id, jogo.name)))}
              >
                {alugando ? "Inscrevendo…" : "Alugar"}
              </Botao>
            );
          case "comprar":
            return (
              <BotaoConfirmar
                key={acao}
                {...comum}
                texto="Comprar"
                textoConfirmar={`Confirmar compra (${reais(jogo.sale_price ?? 0)})`}
                variante="compra"
                aoConfirmar={() => mostrar(comprarAction(jogo.id, jogo.name))}
              />
            );
          case "cancelar":
            return (
              <BotaoConfirmar
                key={acao}
                {...comum}
                texto="Cancelar inscrição"
                textoConfirmar="Confirmar cancelamento"
                aoConfirmar={() => mostrar(devolverAction(aluguelId!, `Inscrição em ${jogo.name} cancelada.`))}
              />
            );
          default:
            return (
              <BotaoConfirmar
                key={acao}
                {...comum}
                texto="Devolver"
                textoConfirmar="Confirmar devolução"
                aoConfirmar={() => mostrar(devolverAction(aluguelId!, `${jogo.name} devolvido.`))}
              />
            );
        }
      })}
    </div>
  );
}
