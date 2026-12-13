import estilos from "./loja.module.css";

// Enquanto a página busca os dados no servidor, aparece isto (Suspense do Next).
export default function Carregando() {
  return (
    <p className={estilos.carregando} role="status">
      <span className={estilos.brilho} aria-hidden>
        ✦
      </span>{" "}
      Carregando…
    </p>
  );
}
