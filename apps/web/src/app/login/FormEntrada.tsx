"use client";

import { useActionState, useState } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { Botao } from "@/components/ui/Botao";
import { Campo, Entrada } from "@/components/ui/Campo";
import { cadastrarAction, entrarAction, type EstadoEntrada } from "./actions";
import estilos from "./login.module.css";

const INICIAL: EstadoEntrada = {};

// Duas abas: Entrar e Criar conta. useActionState liga cada <form> à sua Server Action
// e devolve o estado (erro e campos) que ela retornou.
export function FormEntrada() {
  const [aba, setAba] = useState<"entrar" | "cadastro">("entrar");
  const [entrada, entrar, entrando] = useActionState(entrarAction, INICIAL);
  const [cadastro, cadastrar, cadastrando] = useActionState(cadastrarAction, INICIAL);

  return (
    <div className={`painel ${estilos.cartao}`}>
      <div className={estilos.abas} role="tablist">
        <button type="button" role="tab" aria-selected={aba === "entrar"} onClick={() => setAba("entrar")}>
          Entrar
        </button>
        <button type="button" role="tab" aria-selected={aba === "cadastro"} onClick={() => setAba("cadastro")}>
          Criar conta
        </button>
      </div>

      {aba === "entrar" ? (
        <form action={entrar} className={estilos.form} noValidate>
          <Campo rotulo="E-mail" id="entrar-email">
            <Entrada id="entrar-email" name="email" type="email" autoComplete="email" required defaultValue={entrada.email} />
          </Campo>
          <Campo rotulo="Senha" id="entrar-senha">
            <Entrada id="entrar-senha" name="password" type="password" autoComplete="current-password" required />
          </Campo>
          {entrada.erro && <Aviso tipo="erro">{entrada.erro}</Aviso>}
          <Botao type="submit" carregando={entrando}>
            {entrando ? "Entrando…" : "Entrar"}
          </Botao>
        </form>
      ) : (
        <form action={cadastrar} className={estilos.form} noValidate>
          <Campo rotulo="Nome" id="cad-nome" erro={cadastro.campos?.name}>
            <Entrada id="cad-nome" name="name" autoComplete="name" required invalido={Boolean(cadastro.campos?.name)} />
          </Campo>
          <Campo rotulo="E-mail" id="cad-email" erro={cadastro.campos?.email}>
            <Entrada
              id="cad-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              defaultValue={cadastro.email}
              invalido={Boolean(cadastro.campos?.email)}
            />
          </Campo>
          <Campo rotulo="Senha" id="cad-senha" erro={cadastro.campos?.password} dica="Pelo menos 8 caracteres.">
            <Entrada
              id="cad-senha"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              invalido={Boolean(cadastro.campos?.password)}
            />
          </Campo>
          {cadastro.erro && <Aviso tipo="erro">{cadastro.erro}</Aviso>}
          <Botao type="submit" carregando={cadastrando}>
            {cadastrando ? "Criando…" : "Criar conta e entrar"}
          </Botao>
        </form>
      )}
    </div>
  );
}
