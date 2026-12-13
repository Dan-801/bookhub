"use client";

import { useState, useTransition } from "react";
import { devolverAction, pagamentosAction, pagarAction } from "@/app/(loja)/actions";
import { Botao } from "@/components/ui/Botao";
import { BotaoConfirmar } from "@/components/ui/BotaoConfirmar";
import { useToast } from "@/components/ui/Toast";
import { data, plural, reais } from "@/lib/format";
import type { Acao, AcaoAluguel } from "@/lib/regras";
import type { Aluguel, Pagamento, Resultado } from "@/lib/types";
import estilos from "./AcoesAluguel.module.css";

type Props = { aluguel: Aluguel; acoes: Acao<AcaoAluguel>[]; usuarioId: number };

// Pagar o próximo mês (dono do jogo ou admin), devolver/cancelar (quem alugou ou admin)
// e abrir a lista de meses pagos.
export function AcoesAluguel({ aluguel, acoes, usuarioId }: Props) {
  const avisar = useToast();
  const [meses, setMeses] = useState<Pagamento[] | null>(null);
  const [abrindo, iniciar] = useTransition();
  const nomeJogo = aluguel.game.name;
  const qual = aluguel.months_paid === 0 ? "1º mês" : `${aluguel.months_paid + 1}º mês`;

  async function mostrar(promessa: Promise<Resultado>) {
    const r = await promessa;
    avisar(r.mensagem, r.ok ? "sucesso" : "erro");
    if (r.ok) setMeses(null);
  }

  function alternarMeses() {
    if (meses) {
      setMeses(null);
      return;
    }
    iniciar(async () => {
      const r = await pagamentosAction(aluguel.id);
      if (r.ok) setMeses(r.pagamentos);
      else avisar(r.mensagem, "erro");
    });
  }

  const nome = (p: { id: number; name: string }) => (p.id === usuarioId ? `${p.name} (você)` : p.name);

  return (
    <>
      <div className={estilos.acoes}>
        {acoes.map(({ acao, bloqueio }) =>
          acao === "pagar" ? (
            <BotaoConfirmar
              key={acao}
              texto={`Registrar pagamento do ${qual}`}
              textoConfirmar={`Confirmar ${reais(aluguel.rental_price)} recebido`}
              variante="compra"
              disabled={Boolean(bloqueio)}
              title={bloqueio ?? undefined}
              aoConfirmar={() => mostrar(pagarAction(aluguel.id, `Pagamento do ${qual} de ${nomeJogo} registrado.`))}
            />
          ) : (
            <BotaoConfirmar
              key={acao}
              texto={acao === "cancelar" ? "Cancelar inscrição" : "Devolver"}
              textoConfirmar={acao === "cancelar" ? "Confirmar cancelamento" : "Confirmar devolução"}
              aoConfirmar={() =>
                mostrar(devolverAction(aluguel.id, acao === "cancelar" ? `Inscrição em ${nomeJogo} cancelada.` : `${nomeJogo} devolvido.`))
              }
            />
          ),
        )}
        {aluguel.months_paid > 0 && (
          <Botao type="button" variante="fantasma" carregando={abrindo} aria-expanded={Boolean(meses)} onClick={alternarMeses}>
            {meses ? `Esconder meses (${plural(meses.length, "mês", "meses")})` : "Ver meses pagos"}
          </Botao>
        )}
      </div>
      {meses && (
        <ol className={estilos.meses}>
          {meses.map((p) => (
            <li key={p.id}>
              {p.period_number}º mês: {data(p.period_start)} a {data(p.period_end)} · {reais(p.amount)}
              <span className="texto-suave">
                {" "}
                · marcado por {nome(p.marked_by)} em {data(p.paid_at)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
