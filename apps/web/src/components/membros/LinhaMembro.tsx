"use client";

import { useTransition } from "react";
import { mudarPapelAction, removerMembroAction } from "@/app/(loja)/actions";
import { BotaoConfirmar } from "@/components/ui/BotaoConfirmar";
import { Etiqueta } from "@/components/ui/Etiqueta";
import { useToast } from "@/components/ui/Toast";
import { data } from "@/lib/format";
import { PAPEL } from "@/lib/regras";
import type { Membro, Papel } from "@/lib/types";
import estilos from "./Membros.module.css";

// Uma pessoa da empresa: papel (admin ou membro) e remover. O próprio admin não muda o
// próprio papel, mas pode sair da empresa.
export function LinhaMembro({ membro, souEu }: { membro: Membro; souEu: boolean }) {
  const avisar = useToast();
  const [mudando, iniciar] = useTransition();

  function mudarPapel(role: Papel) {
    iniciar(async () => {
      const r = await mudarPapelAction(membro.user_id, role, membro.name);
      avisar(r.mensagem, r.ok ? "sucesso" : "erro");
    });
  }

  return (
    <li className={estilos.linha}>
      <div className={estilos.quem}>
        <strong>{souEu ? `${membro.name} (você)` : membro.name}</strong>
        <span className="texto-suave texto-pequeno">
          {membro.email} · desde {data(membro.joined_at)}
        </span>
        {membro.is_suspended && <Etiqueta tom="atraso">Suspensão: pagamento em atraso</Etiqueta>}
      </div>
      <div className={estilos.acoes}>
        <label>
          <span className="so-leitor">Papel de {membro.name}</span>
          <select
            value={membro.role}
            disabled={souEu || mudando}
            title={souEu ? "Um admin não tira o próprio papel de admin." : undefined}
            onChange={(e) => mudarPapel(e.target.value as Papel)}
          >
            {(Object.keys(PAPEL) as Papel[]).map((p) => (
              <option key={p} value={p}>
                {PAPEL[p]}
              </option>
            ))}
          </select>
        </label>
        <BotaoConfirmar
          texto={souEu ? "Sair da empresa" : "Remover"}
          textoConfirmar="Confirmar"
          variante="perigo"
          aoConfirmar={async () => {
            const r = await removerMembroAction(membro.user_id, membro.name, souEu);
            avisar(r.mensagem, r.ok ? "sucesso" : "erro");
          }}
        />
      </div>
    </li>
  );
}
