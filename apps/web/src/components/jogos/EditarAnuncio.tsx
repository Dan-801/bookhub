"use client";

import { useState, useTransition } from "react";
import { editarAnuncioAction, retirarAction } from "@/app/(loja)/actions";
import { Aviso } from "@/components/ui/Aviso";
import { Botao } from "@/components/ui/Botao";
import { BotaoConfirmar } from "@/components/ui/BotaoConfirmar";
import { useToast } from "@/components/ui/Toast";
import type { Jogo } from "@/lib/types";
import { CamposAnuncio, errosDaApi, lerAnuncio, type ErrosAnuncio, type ValoresAnuncio } from "./CamposAnuncio";
import estilos from "./PainelAnuncio.module.css";

const paraTexto = (valor: number | null) => (valor === null ? "" : valor.toFixed(2).replace(".", ","));

// Dono do anúncio ou admin: muda preços e descrição (PATCH /games/:id) ou retira o anúncio.
export function EditarAnuncio({ jogo }: { jogo: Jogo }) {
  const avisar = useToast();
  const [salvando, iniciar] = useTransition();
  const [erros, setErros] = useState<ErrosAnuncio>({});
  const [valores, setValores] = useState<ValoresAnuncio>({
    alugar: jogo.rental_price !== null,
    aluguel: paraTexto(jogo.rental_price),
    vender: jogo.sale_price !== null,
    venda: paraTexto(jogo.sale_price),
    descricao: jogo.description ?? "",
  });

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const lido = lerAnuncio(valores);
    if (!lido.ok) {
      setErros(lido.erros);
      return;
    }
    setErros({});
    iniciar(async () => {
      const r = await editarAnuncioAction(jogo.id, { ...lido.precos, description: lido.descricao });
      if (r.ok) avisar(r.mensagem);
      else setErros(errosDaApi(r.campos, r.mensagem));
    });
  }

  return (
    <form id="editar" className={`painel ${estilos.painel}`} onSubmit={salvar} noValidate>
      <h2>Editar anúncio</h2>
      <CamposAnuncio
        valores={valores}
        aoMudar={setValores}
        erros={erros}
        dicaDescricao="Apague o texto para deixar o anúncio sem descrição."
      />
      {erros.geral && <Aviso tipo="erro">{erros.geral}</Aviso>}
      <div className={estilos.botoes}>
        <Botao type="submit" carregando={salvando}>
          {salvando ? "Salvando…" : "Salvar alterações"}
        </Botao>
        <BotaoConfirmar
          texto="Retirar anúncio"
          textoConfirmar="Confirmar retirada"
          variante="perigo"
          aoConfirmar={async () => {
            const r = await retirarAction(jogo.id, jogo.name);
            avisar(r.mensagem, r.ok ? "sucesso" : "erro");
          }}
        />
      </div>
    </form>
  );
}
