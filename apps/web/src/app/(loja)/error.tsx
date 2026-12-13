"use client";

import { Aviso } from "@/components/ui/Aviso";
import { Botao } from "@/components/ui/Botao";

// Erro inesperado numa página da loja. Os erros da API já aparecem na própria página;
// este é o último recurso. Em produção o Next não mostra a mensagem original.
export default function ErroDaLoja({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 560 }}>
      <Aviso tipo="erro" titulo="Algo deu errado nesta página">
        Tente de novo. Se continuar, confira se a API está ligada.
        {digest && <span className="texto-pequeno"> (código {digest})</span>}
      </Aviso>
      <div>
        <Botao type="button" onClick={() => retry()}>
          Tentar de novo
        </Botao>
      </div>
    </div>
  );
}
