"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import estilos from "./Toast.module.css";

type Tipo = "sucesso" | "erro";
type Mensagem = { texto: string; tipo: Tipo } | null;

const ContextoToast = createContext<(texto: string, tipo?: Tipo) => void>(() => {});

// Aviso flutuante no canto da tela, depois de cada ação (alugar, comprar, pagar...).
// O erro fica mais tempo na tela que o sucesso.
export function ProvedorToast({ children }: { children: React.ReactNode }) {
  const [mensagem, setMensagem] = useState<Mensagem>(null);
  const prazo = useRef<ReturnType<typeof setTimeout> | null>(null);

  const avisar = useCallback((texto: string, tipo: Tipo = "sucesso") => {
    if (prazo.current) clearTimeout(prazo.current);
    setMensagem({ texto, tipo });
    prazo.current = setTimeout(() => setMensagem(null), tipo === "erro" ? 8000 : 5000);
  }, []);

  return (
    <ContextoToast.Provider value={avisar}>
      {children}
      <div className={estilos.area} aria-live="polite">
        {mensagem && (
          <div className={`${estilos.toast} ${estilos[mensagem.tipo]}`} role={mensagem.tipo === "erro" ? "alert" : "status"}>
            {mensagem.texto}
            <button type="button" className={estilos.fechar} onClick={() => setMensagem(null)} aria-label="Fechar aviso">
              ×
            </button>
          </div>
        )}
      </div>
    </ContextoToast.Provider>
  );
}

// const avisar = useToast(); avisar(r.mensagem, r.ok ? "sucesso" : "erro");
export function useToast() {
  return useContext(ContextoToast);
}
