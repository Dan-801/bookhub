import { reais } from "@/lib/format";
import estilos from "./Precos.module.css";

// Os dois preços do anúncio: aluguel por mês e compra vitalícia.
export function Precos({ aluguel, venda }: { aluguel: number | null; venda: number | null }) {
  return (
    <div className={estilos.precos}>
      {aluguel !== null && (
        <span className={`${estilos.preco} ${estilos.aluguel}`}>
          <small>Alugar</small>
          <strong>{reais(aluguel)} / mês</strong>
        </span>
      )}
      {venda !== null && (
        <span className={`${estilos.preco} ${estilos.venda}`}>
          <small>Comprar</small>
          <strong>{reais(venda)}</strong>
        </span>
      )}
    </div>
  );
}
