"use client";

import { useEffect, useRef, useState } from "react";
import { Botao, type Variante } from "./Botao";

type Props = {
  texto: string;
  textoConfirmar: string;
  variante?: Variante;
  title?: string;
  disabled?: boolean;
  aoConfirmar: () => Promise<void>;
};

// Para ação sem volta (comprar, devolver, retirar...): o 1º clique pede confirmação,
// e só o 2º clique, em até 5 segundos, executa. Evita a caixa de diálogo do navegador.
export function BotaoConfirmar({ texto, textoConfirmar, variante = "secundario", title, disabled, aoConfirmar }: Props) {
  const [confirmando, setConfirmando] = useState(false);
  const [executando, setExecutando] = useState(false);
  const prazo = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (prazo.current) clearTimeout(prazo.current);
  }, []);

  async function clicar() {
    if (!confirmando) {
      setConfirmando(true);
      prazo.current = setTimeout(() => setConfirmando(false), 5000);
      return;
    }
    if (prazo.current) clearTimeout(prazo.current);
    setConfirmando(false);
    setExecutando(true);
    try {
      await aoConfirmar();
    } finally {
      setExecutando(false);
    }
  }

  return (
    <Botao
      type="button"
      variante={confirmando ? "primario" : variante}
      carregando={executando}
      disabled={disabled}
      title={title}
      onClick={clicar}
    >
      {executando ? "Enviando…" : confirmando ? textoConfirmar : texto}
    </Botao>
  );
}
