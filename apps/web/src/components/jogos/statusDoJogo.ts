import type { Tom } from "@/components/ui/Etiqueta";
import { data } from "@/lib/format";
import type { SituacaoJogo } from "@/lib/regras";

// Texto e cor da etiqueta de situação de um jogo para quem está logado.
export function statusDoJogo({ tipo, aluguel }: SituacaoJogo): { texto: string; tom: Tom } {
  switch (tipo) {
    case "dono":
      return { texto: "Seu anúncio", tom: "dono" };
    case "comprado":
      return { texto: "Seu (vitalício)", tom: "comprado" };
    case "pending_payment":
      return { texto: "Inscrito · aguardando o 1º pagamento", tom: "pendente" };
    case "active":
      return { texto: `Alugado por você até ${data(aluguel?.paid_until ?? null)}`, tom: "alugado" };
    case "payment_overdue":
      return { texto: "Pagamento em atraso", tom: "atraso" };
    default:
      return { texto: "Disponível", tom: "disponivel" };
  }
}
