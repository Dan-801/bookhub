import estilos from "./Etiqueta.module.css";

export type Tom = "disponivel" | "pendente" | "alugado" | "atraso" | "comprado" | "dono" | "encerrado" | "neutro";

// Etiqueta de status: Disponível, Alugado, Em atraso...
export function Etiqueta({ tom = "neutro", children }: { tom?: Tom; children: React.ReactNode }) {
  return <span className={`${estilos.etiqueta} ${estilos[tom]}`}>{children}</span>;
}
