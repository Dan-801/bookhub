import { AlertTriangle, Info } from "lucide-react";
import estilos from "./Aviso.module.css";

// Caixa de aviso na página: erro da API, lista vazia, sessão vencida...
// "Uma tela branca sem explicação é o pior caso."
export function Aviso({ tipo = "info", titulo, children }: { tipo?: "erro" | "info" | "alerta"; titulo?: string; children: React.ReactNode }) {
  const Icone = tipo === "info" ? Info : AlertTriangle;
  return (
    <div className={`${estilos.aviso} ${estilos[tipo]}`} role={tipo === "erro" ? "alert" : "status"}>
      <Icone size={18} aria-hidden />
      <div>
        {titulo && <strong className={estilos.titulo}>{titulo}</strong>}
        <div>{children}</div>
      </div>
    </div>
  );
}
