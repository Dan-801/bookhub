// Regras de tela: o que cada pessoa vê e pode fazer em cada jogo e aluguel.
//
// Sem DOM e sem HTTP, para dar para testar com node --test. A API confere tudo de
// novo: estas regras só evitam mostrar botões que dariam erro.

export const STATUS_ALUGUEL = {
  pending_payment: "Aguardando pagamento",
  active: "Ativo",
  payment_overdue: "Pagamento em atraso",
  returned: "Encerrado",
};

export const PAPEL = { admin: "Admin", member: "Membro" };

const MOTIVO_SUSPENSO = "Sua conta está suspensa nesta empresa: pague o mês em atraso ou devolva o jogo.";
const DIA_MS = 24 * 60 * 60 * 1000;

// Situação de quem está logado diante de um jogo da vitrine.
//   contexto.alugueisAbertos: Map(game_id -> aluguel em aberto da pessoa)
//   contexto.comprados: Set(game_id) dos jogos que a pessoa comprou
// Devolve { tipo, aluguel, acoes, gerenciar }. Cada ação é { acao, bloqueio },
// em que bloqueio é o motivo para o botão vir desativado (ou null).
export function situacaoDoJogo(jogo, { usuarioId, papel, suspenso, alugueisAbertos, comprados }) {
  const ehDono = jogo.owner.id === usuarioId;
  const gerenciar = ehDono || papel === "admin";
  const aluguel = alugueisAbertos.get(jogo.id) || null;
  const bloqueio = suspenso ? MOTIVO_SUSPENSO : null;
  const acoes = [];

  if (ehDono) {
    return { tipo: "dono", aluguel: null, acoes, gerenciar };
  }
  if (comprados.has(jogo.id)) {
    return { tipo: "comprado", aluguel: null, acoes, gerenciar };
  }
  if (aluguel) {
    acoes.push({ acao: aluguel.status === "pending_payment" ? "cancelar" : "devolver", bloqueio: null });
    if (jogo.sale_price !== null) {
      acoes.push({ acao: "comprar", bloqueio });
    }
    return { tipo: aluguel.status, aluguel, acoes, gerenciar };
  }

  if (jogo.rental_price !== null) {
    acoes.push({ acao: "alugar", bloqueio });
  }
  if (jogo.sale_price !== null) {
    acoes.push({ acao: "comprar", bloqueio });
  }
  return { tipo: "disponivel", aluguel: null, acoes, gerenciar };
}

// O que a pessoa pode fazer com um aluguel da lista.
// Pagar: o dono do jogo ou um admin, nunca quem alugou.
// Devolver ou cancelar: quem alugou ou um admin.
export function acoesDoAluguel(aluguel, { usuarioId, papel, agora = Date.now() }) {
  if (aluguel.status === "returned") {
    return [];
  }
  const acoes = [];
  const alugou = aluguel.user.id === usuarioId;
  const admin = papel === "admin";

  if (!alugou && (aluguel.owner.id === usuarioId || admin)) {
    // O mês mais recente começa 30 dias antes de paid_until. Se ele ainda não começou,
    // já há um mês pago adiantado, e a API não aceita mais um.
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

// Lê os preços digitados. Cada valor é null (modalidade não oferecida) ou o texto do campo.
// Devolve { ok: true, precos: { rental_price, sale_price } } ou { ok: false, campo, mensagem }.
// As regras são as mesmas da API (docs/api/rotas.md, "Regras de preço").
export function lerPrecos({ aluguel, venda }) {
  if (aluguel === null && venda === null) {
    return { ok: false, campo: "aluguel", mensagem: "Ofereça pelo menos uma modalidade: alugar ou vender." };
  }

  const precos = { rental_price: null, sale_price: null };
  const campos = [
    ["aluguel", aluguel, "rental_price", "do aluguel"],
    ["venda", venda, "sale_price", "da venda"],
  ];
  for (const [campo, texto, chave, nome] of campos) {
    if (texto === null) {
      continue;
    }
    const limpo = String(texto).trim().replace(",", ".");
    if (limpo === "") {
      return { ok: false, campo, mensagem: "Informe o valor " + nome + "." };
    }
    if (!/^\d+(\.\d{1,2})?$/.test(limpo) || Number(limpo) <= 0) {
      return { ok: false, campo, mensagem: "O valor " + nome + " precisa ser maior que zero, com até 2 casas decimais." };
    }
    if (Number(limpo) > 99999999.99) {
      return { ok: false, campo, mensagem: "O valor " + nome + " pode ir até R$ 99.999.999,99." };
    }
    precos[chave] = Number(limpo);
  }

  if (precos.rental_price !== null && precos.sale_price !== null && precos.sale_price <= precos.rental_price) {
    return { ok: false, campo: "venda", mensagem: "O valor da venda precisa ser maior que o do aluguel." };
  }
  return { ok: true, precos };
}

// Nomes dos campos da API para mostrar nas mensagens de validação.
const NOMES_DOS_CAMPOS = {
  name: "Nome",
  email: "E-mail",
  password: "Senha",
  search: "Busca",
  rental_price: "Aluguel",
  sale_price: "Venda",
  role: "Papel",
  company_id: "Empresa",
};

// Texto para mostrar na tela a partir de um erro da API (ou de um erro inesperado).
export function mensagemDoErro(erro) {
  if (!erro || erro.name !== "ErroApi") {
    return "Algo deu errado na página. Recarregue e tente de novo.";
  }
  if (erro.details.length === 0) {
    return erro.message;
  }
  const detalhes = erro.details.map((d) => (NOMES_DOS_CAMPOS[d.field] || d.field) + ": " + d.message);
  return erro.message + " " + detalhes.join(" ");
}
