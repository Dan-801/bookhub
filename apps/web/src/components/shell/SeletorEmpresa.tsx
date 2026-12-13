"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { trocarEmpresaAction } from "@/app/actions/sessao";
import { useToast } from "@/components/ui/Toast";
import type { Empresa } from "@/lib/types";
import estilos from "./SeletorEmpresa.module.css";

// Troca a empresa ativa (PUT /auth/company). A última opção leva à página de
// escolher ou criar outra empresa.
export function SeletorEmpresa({ empresas, ativaId }: { empresas: Empresa[]; ativaId: number }) {
  const router = useRouter();
  const avisar = useToast();
  const [trocando, iniciar] = useTransition();

  function mudar(valor: string) {
    if (valor === "outra") {
      router.push("/empresa");
      return;
    }
    iniciar(async () => {
      const r = await trocarEmpresaAction(Number(valor));
      if (!r.ok) avisar(r.mensagem, "erro");
    });
  }

  return (
    <label className={estilos.seletor}>
      <span className="so-leitor">Empresa ativa</span>
      <select value={String(ativaId)} onChange={(e) => mudar(e.target.value)} disabled={trocando} aria-busy={trocando}>
        {empresas.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
        <option value="outra">Criar ou escolher outra…</option>
      </select>
    </label>
  );
}
