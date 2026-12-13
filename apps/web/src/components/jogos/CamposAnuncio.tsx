"use client";

import { AreaTexto, Campo, Entrada } from "@/components/ui/Campo";
import { lerPrecos, type Precos } from "@/lib/regras";
import estilos from "./CamposAnuncio.module.css";

export type ValoresAnuncio = {
  alugar: boolean;
  aluguel: string;
  vender: boolean;
  venda: string;
  descricao: string;
};
export type ErrosAnuncio = { aluguel?: string; venda?: string; descricao?: string; geral?: string };

export const DESCRICAO_MAX = 5000;

// Lê o formulário com as mesmas regras da API. Devolve os dados para enviar ou os erros por campo.
export function lerAnuncio(v: ValoresAnuncio): { ok: true; precos: Precos; descricao: string } | { ok: false; erros: ErrosAnuncio } {
  if (v.descricao.trim().length > DESCRICAO_MAX) {
    return { ok: false, erros: { descricao: `No máximo ${DESCRICAO_MAX} caracteres.` } };
  }
  const lido = lerPrecos({ aluguel: v.alugar ? v.aluguel : null, venda: v.vender ? v.venda : null });
  if (!lido.ok) return { ok: false, erros: { [lido.campo]: lido.mensagem } };
  return { ok: true, precos: lido.precos, descricao: v.descricao };
}

// Erros de validação que vieram da API (400), com os nomes de campo dela.
export function errosDaApi(campos: Record<string, string> | undefined, mensagem: string): ErrosAnuncio {
  if (!campos) return { geral: mensagem };
  return {
    aluguel: campos.rental_price,
    venda: campos.sale_price,
    descricao: campos.description,
    geral: campos.body ?? (campos.rental_price || campos.sale_price || campos.description ? undefined : mensagem),
  };
}

type Props = {
  valores: ValoresAnuncio;
  aoMudar: (v: ValoresAnuncio) => void;
  erros: ErrosAnuncio;
  dicaDescricao: string;
};

// Modalidades (alugar por mês e/ou vender) com os valores, e a descrição em português.
export function CamposAnuncio({ valores, aoMudar, erros, dicaDescricao }: Props) {
  const mudar = (parcial: Partial<ValoresAnuncio>) => aoMudar({ ...valores, ...parcial });

  return (
    <div className={estilos.campos}>
      <fieldset className={estilos.modalidades}>
        <legend>Como você oferece este jogo?</legend>
        <div className={estilos.modalidade}>
          <label className={estilos.marcar}>
            <input type="checkbox" checked={valores.alugar} onChange={(e) => mudar({ alugar: e.target.checked })} />
            Alugar por mês (30 dias)
          </label>
          <Campo rotulo="Mensalidade (R$)" id="valor-aluguel" erro={erros.aluguel}>
            <Entrada
              id="valor-aluguel"
              inputMode="decimal"
              placeholder="9,90"
              value={valores.aluguel}
              disabled={!valores.alugar}
              invalido={Boolean(erros.aluguel)}
              onChange={(e) => mudar({ aluguel: e.target.value })}
            />
          </Campo>
        </div>
        <div className={estilos.modalidade}>
          <label className={estilos.marcar}>
            <input type="checkbox" checked={valores.vender} onChange={(e) => mudar({ vender: e.target.checked })} />
            Vender (vitalício)
          </label>
          <Campo rotulo="Preço de venda (R$)" id="valor-venda" erro={erros.venda} dica="Precisa ser maior que a mensalidade.">
            <Entrada
              id="valor-venda"
              inputMode="decimal"
              placeholder="79,90"
              value={valores.venda}
              disabled={!valores.vender}
              invalido={Boolean(erros.venda)}
              onChange={(e) => mudar({ venda: e.target.value })}
            />
          </Campo>
        </div>
      </fieldset>

      <Campo rotulo="Descrição em português" id="descricao" erro={erros.descricao} dica={dicaDescricao}>
        <AreaTexto
          id="descricao"
          value={valores.descricao}
          maxLength={DESCRICAO_MAX}
          invalido={Boolean(erros.descricao)}
          onChange={(e) => mudar({ descricao: e.target.value })}
          placeholder="Conte sobre o jogo para quem vai alugar ou comprar."
        />
      </Campo>
      <p className={estilos.contador}>
        {valores.descricao.trim().length} / {DESCRICAO_MAX}
      </p>
    </div>
  );
}
