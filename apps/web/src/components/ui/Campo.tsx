import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import estilos from "./Campo.module.css";

type PropsCampo = { rotulo: string; id: string; erro?: string; dica?: ReactNode; children: ReactNode };

// Rótulo + controle + dica + erro. O erro da API (400) aparece aqui, junto do campo.
export function Campo({ rotulo, id, erro, dica, children }: PropsCampo) {
  return (
    <div className={estilos.campo}>
      <label htmlFor={id} className={estilos.rotulo}>
        {rotulo}
      </label>
      {children}
      {dica && !erro && <p className={estilos.dica}>{dica}</p>}
      {erro && (
        <p className={estilos.erro} id={`${id}-erro`} role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}

export function Entrada({ invalido, className, ...resto }: InputHTMLAttributes<HTMLInputElement> & { invalido?: boolean }) {
  return <input {...resto} aria-invalid={invalido || undefined} className={[estilos.controle, className].filter(Boolean).join(" ")} />;
}

export function AreaTexto({ invalido, ...resto }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalido?: boolean }) {
  return <textarea {...resto} aria-invalid={invalido || undefined} className={`${estilos.controle} ${estilos.area}`} />;
}

export function Selecao(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={estilos.controle} />;
}
