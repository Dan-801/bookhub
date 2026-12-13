"use client";

import { useActionState, useEffect, useRef } from "react";
import { adicionarMembroAction } from "@/app/(loja)/actions";
import { Botao } from "@/components/ui/Botao";
import { Campo, Entrada, Selecao } from "@/components/ui/Campo";
import { useToast } from "@/components/ui/Toast";
import estilos from "./Membros.module.css";

// Adiciona à empresa uma pessoa que já tem conta (POST /members), pelo e-mail.
export function NovoMembro() {
  const avisar = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [estado, enviar, enviando] = useActionState(adicionarMembroAction, null);

  // Deu certo: aviso e formulário limpo. O erro fica junto do campo.
  useEffect(() => {
    if (estado?.ok) {
      avisar(estado.mensagem);
      form.current?.reset();
    }
  }, [estado, avisar]);

  const erroEmail = estado && !estado.ok ? (estado.campos?.email ?? estado.mensagem) : undefined;

  return (
    <form ref={form} action={enviar} className={`painel ${estilos.novo}`} noValidate>
      <h2>Adicionar pessoa</h2>
      <p className="texto-suave texto-pequeno">A pessoa precisa ter criado a conta na tela de entrada.</p>
      <Campo rotulo="E-mail da conta" id="membro-email" erro={erroEmail}>
        <Entrada id="membro-email" name="email" type="email" required invalido={Boolean(erroEmail)} />
      </Campo>
      <Campo rotulo="Papel" id="membro-papel" dica="Só admin anuncia jogos e gerencia membros.">
        <Selecao id="membro-papel" name="role" defaultValue="member">
          <option value="member">Membro</option>
          <option value="admin">Admin</option>
        </Selecao>
      </Campo>
      <Botao type="submit" carregando={enviando}>
        {enviando ? "Adicionando…" : "Adicionar"}
      </Botao>
    </form>
  );
}
