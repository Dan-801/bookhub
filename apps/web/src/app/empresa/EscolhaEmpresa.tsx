"use client";

import Link from "next/link";
import { useActionState, useTransition } from "react";
import { Building2, ChevronRight } from "lucide-react";
import { criarEmpresaAction, sairAction, trocarEmpresaAction } from "@/app/actions/sessao";
import { Aviso } from "@/components/ui/Aviso";
import { Botao, classeDeBotao } from "@/components/ui/Botao";
import { Campo, Entrada } from "@/components/ui/Campo";
import { useToast, ProvedorToast } from "@/components/ui/Toast";
import { PAPEL } from "@/lib/regras";
import type { Empresa } from "@/lib/types";
import estilos from "./empresa.module.css";

export function EscolhaEmpresa(props: { empresas: Empresa[]; ativaId: number | null }) {
  return (
    <ProvedorToast>
      <Conteudo {...props} />
    </ProvedorToast>
  );
}

function Conteudo({ empresas, ativaId }: { empresas: Empresa[]; ativaId: number | null }) {
  const avisar = useToast();
  const [escolhendo, iniciar] = useTransition();
  const [criacao, criar, criando] = useActionState(criarEmpresaAction, null);

  function escolher(id: number) {
    iniciar(async () => {
      const r = await trocarEmpresaAction(id); // deu certo: vai para a vitrine
      if (!r.ok) avisar(r.mensagem, "erro");
    });
  }

  return (
    <>
      {empresas.length === 0 ? (
        <Aviso>Você ainda não participa de nenhuma empresa. Crie a sua abaixo ou peça a um admin para te adicionar.</Aviso>
      ) : (
        <ul className={estilos.lista}>
          {empresas.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className={estilos.empresa}
                aria-current={e.id === ativaId || undefined}
                disabled={escolhendo}
                onClick={() => escolher(e.id)}
              >
                <Building2 size={20} aria-hidden />
                <span>
                  <strong>{e.name}</strong>
                  <small>{PAPEL[e.role]}</small>
                </span>
                <ChevronRight size={18} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form action={criar} className={estilos.criar} noValidate>
        <Campo rotulo="Criar uma empresa" id="empresa-nome" erro={criacao && !criacao.ok ? criacao.mensagem : undefined} dica="Quem cria vira admin.">
          <Entrada id="empresa-nome" name="name" placeholder="Ex.: Locadora Estrela" invalido={Boolean(criacao && !criacao.ok)} />
        </Campo>
        <Botao type="submit" carregando={criando} variante="secundario">
          {criando ? "Criando…" : "Criar e entrar"}
        </Botao>
      </form>

      <div className={estilos.rodape}>
        {ativaId && (
          <Link href="/vitrine" className={classeDeBotao("fantasma")}>
            ← Voltar para a vitrine
          </Link>
        )}
        <form action={sairAction}>
          <button type="submit" className={classeDeBotao("fantasma")}>
            Sair da conta
          </button>
        </form>
      </div>
    </>
  );
}
