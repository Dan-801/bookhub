import estilos from "./Logo.module.css";

// Marca da STAYVILE: uma estrela de quatro pontas e o nome.
export function Logo({ compacto = false }: { compacto?: boolean }) {
  return (
    <span className={estilos.logo}>
      <svg className={estilos.estrela} viewBox="0 0 24 24" aria-hidden>
        <path d="M12 1.5 14.6 9.4 22.5 12 14.6 14.6 12 22.5 9.4 14.6 1.5 12 9.4 9.4Z" />
      </svg>
      {!compacto && <span className={estilos.nome}>STAYVILE</span>}
    </span>
  );
}
