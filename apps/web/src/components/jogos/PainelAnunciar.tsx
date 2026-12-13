"use client";

import { useState, useTransition } from "react";
import { anunciarAction, buscarNoRawgAction } from "@/app/(loja)/actions";
import { Aviso } from "@/components/ui/Aviso";
import { Botao } from "@/components/ui/Botao";
import { Campo, Entrada } from "@/components/ui/Campo";
import { Capa } from "@/components/ui/Capa";
import { ano } from "@/lib/format";
import type { BuscaRawg, ResultadoRawg } from "@/lib/types";
import { CamposAnuncio, errosDaApi, lerAnuncio, type ErrosAnuncio, type ValoresAnuncio } from "./CamposAnuncio";
import estilos from "./PainelAnuncio.module.css";

const POR_PAGINA_RAWG = 20; // fixo no RAWG
const INICIAL: ValoresAnuncio = { alugar: true, aluguel: "", vender: false, venda: "", descricao: "" };

// Anunciar (só admin): 1) busca no RAWG, pela nossa API, que guarda a chave;
// 2) escolha do jogo; 3) preços e descrição. Nome, capa, data e gêneros vêm do RAWG.
export function PainelAnunciar() {
  const [termo, setTermo] = useState("");
  const [busca, setBusca] = useState<{ termo: string; page: number; dados: BuscaRawg } | null>(null);
  const [erroBusca, setErroBusca] = useState("");
  const [buscando, iniciarBusca] = useTransition();

  const [escolhido, setEscolhido] = useState<ResultadoRawg | null>(null);
  const [valores, setValores] = useState<ValoresAnuncio>(INICIAL);
  const [erros, setErros] = useState<ErrosAnuncio>({});
  const [enviando, iniciarEnvio] = useTransition();

  function buscar(texto: string, page: number) {
    if (texto.trim().length < 2) {
      setErroBusca("Digite pelo menos 2 letras do nome.");
      return;
    }
    setErroBusca("");
    iniciarBusca(async () => {
      const r = await buscarNoRawgAction(texto.trim(), page);
      if (!r.ok) {
        setErroBusca(r.mensagem);
        return;
      }
      setBusca({ termo: texto.trim(), page, dados: r.dados });
      if (r.dados.data.length === 0) setErroBusca("Nenhum jogo encontrado no RAWG com esse nome.");
    });
  }

  function anunciar(e: React.FormEvent) {
    e.preventDefault();
    if (!escolhido) return;
    const lido = lerAnuncio(valores);
    if (!lido.ok) {
      setErros(lido.erros);
      return;
    }
    setErros({});
    iniciarEnvio(async () => {
      // Deu certo: a action abre a ficha do jogo anunciado.
      const r = await anunciarAction({ rawg_id: escolhido.rawg_id, ...lido.precos, description: lido.descricao });
      if (!r.ok) setErros(errosDaApi(r.campos, r.mensagem));
    });
  }

  if (escolhido) {
    const lancamento = ano(escolhido.released_at);
    return (
      <form className={`painel ${estilos.painel}`} onSubmit={anunciar} noValidate>
        <h2>2. Preços e descrição</h2>
        <div className={estilos.escolhido}>
          <Capa nome={escolhido.name} url={escolhido.cover_url} className={estilos.capaEscolhido} tamanhos="160px" />
          <div>
            <strong>{escolhido.name}</strong>
            <p className="texto-suave texto-pequeno">{lancamento ? `Lançado em ${lancamento}` : "Sem data de lançamento"}</p>
            <Botao type="button" variante="fantasma" onClick={() => setEscolhido(null)}>
              ← Trocar de jogo
            </Botao>
          </div>
        </div>
        <CamposAnuncio
          valores={valores}
          aoMudar={setValores}
          erros={erros}
          dicaDescricao="Opcional. Vazio, o anúncio usa a descrição do RAWG, que vem em inglês. Dá para mudar depois."
        />
        {erros.geral && <Aviso tipo="erro">{erros.geral}</Aviso>}
        <div className={estilos.botoes}>
          <Botao type="submit" carregando={enviando}>
            {enviando ? "Anunciando…" : "Anunciar na vitrine"}
          </Botao>
        </div>
      </form>
    );
  }

  const paginas = busca ? Math.max(1, Math.ceil(busca.dados.total / POR_PAGINA_RAWG)) : 1;

  return (
    <section className={`painel ${estilos.painel}`} aria-labelledby="titulo-busca-rawg">
      <h2 id="titulo-busca-rawg">1. Escolha o jogo no RAWG</h2>
      <form
        className={estilos.busca}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          buscar(termo, 1);
        }}
      >
        <Campo rotulo="Nome do jogo" id="busca-rawg" erro={erroBusca || undefined}>
          <Entrada
            id="busca-rawg"
            type="search"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Ex.: Stardew Valley"
            invalido={Boolean(erroBusca)}
          />
        </Campo>
        <Botao type="submit" carregando={buscando}>
          Buscar
        </Botao>
      </form>

      {buscando && (
        <p className={estilos.carregando} role="status">
          Buscando no RAWG…
        </p>
      )}

      {busca && busca.dados.data.length > 0 && (
        <div aria-busy={buscando}>
          <ul className={estilos.resultados}>
            {busca.dados.data.map((jogo) => (
              <li key={jogo.rawg_id}>
                <button
                  type="button"
                  className={estilos.resultado}
                  disabled={jogo.already_listed}
                  title={jogo.already_listed ? "Você já anuncia (ou já anunciou) este jogo nesta empresa." : undefined}
                  onClick={() => setEscolhido(jogo)}
                >
                  <Capa nome={jogo.name} url={jogo.cover_url} className={estilos.capaResultado} tamanhos="200px" />
                  <strong>{jogo.name}</strong>
                  <small>{jogo.already_listed ? "Você já anuncia" : ano(jogo.released_at) || "Sem data"}</small>
                </button>
              </li>
            ))}
          </ul>
          {paginas > 1 && (
            <div className={estilos.botoes} style={{ justifyContent: "center", marginTop: 14 }}>
              <Botao type="button" variante="secundario" disabled={busca.page <= 1 || buscando} onClick={() => buscar(busca.termo, busca.page - 1)}>
                ← Anterior
              </Botao>
              <span className="texto-suave">
                Página {busca.page} de {paginas}
              </span>
              <Botao type="button" variante="secundario" disabled={busca.page >= paginas || buscando} onClick={() => buscar(busca.termo, busca.page + 1)}>
                Próxima →
              </Botao>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
