// Regras de tela: o que cada pessoa vê e pode fazer em cada jogo e aluguel.
//
// Sem React e sem HTTP, para dar para testar com node --test (tests/regras.test.ts).
// A API confere tudo de novo: estas regras só evitam mostrar botões que dariam erro.
// Este arquivo não importa nada, para o Node conseguir rodar os testes direto do .ts.

export type PapelNaEmpresa = "admin" | "member";
export type Status = "pending_payment" | "active" | "payment_overdue" | "returned";

export const STATUS_ALUGUEL: Record<Status, string> = {
  pending_payment: "Aguardando pagamento",
  active: "Ativo",
  payment_overdue: "Pagamento em atraso",
  returned: "Encerrado",
};

export const PAPEL: Record<PapelNaEmpresa, string> = { admin: "Admin", member: "Membro" };

const MOTIVO_SUSPENSO = "Sua conta está suspensa nesta empresa: pague o mês em atraso ou devolva o jogo.";
const DIA_MS = 24 * 60 * 60 * 1000;

type JogoParaRegra = { id: number; owner: { id: number }; rental_price: number | null; sale_price: number | null };
type AluguelAberto = { id: number; status: Status; paid_until?: string | null };

export type AcaoJogo = "alugar" | "comprar" | "cancelar" | "devolver";
export type TipoSituacao = "dono" | "comprado" | "disponivel" | Status;
export type Acao<T> = { acao: T; bloqueio: string | null };

export type SituacaoJogo = {
  tipo: TipoSituacao;
  aluguel: AluguelAberto | null;
  acoes: Acao<AcaoJogo>[];
  gerenciar: boolean; // pode mudar preço, descrição e retirar
};

export type Contexto = {
  usuarioId: number;
  papel: PapelNaEmpresa;
  suspenso: boolean;
  alugueisAbertos: Map<number, AluguelAberto>; // game_id -> aluguel em aberto da pessoa
  comprados: Set<number>; // game_id dos jogos que a pessoa comprou
};

// Situação de quem está logado diante de um jogo da vitrine. Cada ação traz o
// motivo do bloqueio (botão desativado), ou null.
export function situacaoDoJogo(jogo: JogoParaRegra, ctx: Contexto): SituacaoJogo {
  const ehDono = jogo.owner.id === ctx.usuarioId;
  const gerenciar = ehDono || ctx.papel === "admin";
  const aluguel = ctx.alugueisAbertos.get(jogo.id) ?? null;
  const bloqueio = ctx.suspenso ? MOTIVO_SUSPENSO : null;
  const acoes: Acao<AcaoJogo>[] = [];

  if (ehDono) return { tipo: "dono", aluguel: null, acoes, gerenciar };
  if (ctx.comprados.has(jogo.id)) return { tipo: "comprado", aluguel: null, acoes, gerenciar };

  if (aluguel) {
    acoes.push({ acao: aluguel.status === "pending_payment" ? "cancelar" : "devolver", bloqueio: null });
    if (jogo.sale_price !== null) acoes.push({ acao: "comprar", bloqueio });
    return { tipo: aluguel.status, aluguel, acoes, gerenciar };
  }

  if (jogo.rental_price !== null) acoes.push({ acao: "alugar", bloqueio });
  if (jogo.sale_price !== null) acoes.push({ acao: "comprar", bloqueio });
  return { tipo: "disponivel", aluguel: null, acoes, gerenciar };
}

type AluguelParaRegra = {
  status: Status;
  user: { id: number };
  owner: { id: number };
  paid_until: string | null;
};
export type AcaoAluguel = "pagar" | "cancelar" | "devolver";

// O que a pessoa pode fazer com um aluguel da lista.
// Pagar: o dono do jogo ou um admin, nunca quem alugou.
// Devolver ou cancelar: quem alugou ou um admin.
export function acoesDoAluguel(
  aluguel: AluguelParaRegra,
  { usuarioId, papel, agora = Date.now() }: { usuarioId: number; papel: PapelNaEmpresa; agora?: number },
): Acao<AcaoAluguel>[] {
  if (aluguel.status === "returned") return [];
  const acoes: Acao<AcaoAluguel>[] = [];
  const alugou = aluguel.user.id === usuarioId;
  const admin = papel === "admin";

  if (!alugou && (aluguel.owner.id === usuarioId || admin)) {
    // O mês mais recente começa 30 dias antes de paid_until. Se ele ainda não começou,
    // já há um mês pago adiantado, e a API não aceita outro.
    const adiantado = aluguel.paid_until !== null && Date.parse(aluguel.paid_until) - 30 * DIA_MS > agora;
    acoes.push({
      acao: "pagar",
      bloqueio: adiantado ? "Já há um mês pago adiantado. O próximo pode ser registrado quando ele começar." : null,
    });
  }
  if (alugou || admin) {
    acoes.push({ acao: aluguel.status === "pending_payment" ? "cancelar" : "devolver", bloqueio: null });
  }
  return acoes;
}

export type Precos = { rental_price: number | null; sale_price: number | null };
export type LeituraPrecos = { ok: true; precos: Precos } | { ok: false; campo: "aluguel" | "venda"; mensagem: string };

// Lê os preços digitados. Cada valor é null (modalidade não oferecida) ou o texto do campo.
// As regras são as mesmas da API (docs/api/rotas.md, "Regras de preço").
export function lerPrecos({ aluguel, venda }: { aluguel: string | null; venda: string | null }): LeituraPrecos {
  if (aluguel === null && venda === null) {
    return { ok: false, campo: "aluguel", mensagem: "Ofereça pelo menos uma modalidade: alugar ou vender." };
  }
  const precos: Precos = { rental_price: null, sale_price: null };
  const campos = [
    ["aluguel", aluguel, "rental_price", "do aluguel"],
    ["venda", venda, "sale_price", "da venda"],
  ] as const;
  for (const [campo, texto, chave, nome] of campos) {
    if (texto === null) continue;
    const limpo = texto.trim().replace(",", ".");
    if (limpo === "") return { ok: false, campo, mensagem: `Informe o valor ${nome}.` };
    if (!/^\d+(\.\d{1,2})?$/.test(limpo) || Number(limpo) <= 0) {
      return { ok: false, campo, mensagem: `O valor ${nome} precisa ser maior que zero, com até 2 casas decimais.` };
    }
    if (Number(limpo) > 99999999.99) return { ok: false, campo, mensagem: `O valor ${nome} pode ir até R$ 99.999.999,99.` };
    precos[chave] = Number(limpo);
  }
  if (precos.rental_price !== null && precos.sale_price !== null && precos.sale_price <= precos.rental_price) {
    return { ok: false, campo: "venda", mensagem: "O valor da venda precisa ser maior que o do aluguel." };
  }
  return { ok: true, precos };
}

// Nomes dos campos da API para as mensagens de validação.
export const NOMES_DOS_CAMPOS: Record<string, string> = {
  name: "Nome",
  email: "E-mail",
  password: "Senha",
  search: "Busca",
  rental_price: "Aluguel",
  sale_price: "Venda",
  description: "Descrição",
  role: "Papel",
  company_id: "Empresa",
};
