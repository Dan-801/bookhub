import type { ButtonHTMLAttributes } from "react";
import estilos from "./Botao.module.css";

export type Variante = "primario" | "secundario" | "perigo" | "compra" | "fantasma";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: Variante;
  carregando?: boolean;
};

// Botão padrão. Enquanto carregando, fica desativado e avisa o leitor de tela.
export function Botao({ variante = "primario", carregando = false, className, disabled, children, ...resto }: Props) {
  return (
    <button
      {...resto}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      className={[estilos.botao, estilos[variante], className].filter(Boolean).join(" ")}
    >
      {children}
    </button>
  );
}

// Mesmo visual para um <Link> ou <a> que parece botão.
export function classeDeBotao(variante: Variante = "primario") {
  return `${estilos.botao} ${estilos[variante]}`;
}
