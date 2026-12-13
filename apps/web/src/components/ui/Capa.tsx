"use client";

import Image from "next/image";
import { useState } from "react";
import estilos from "./Capa.module.css";

// prioridade: a imagem principal da página (pré-carregada). visivelDeCara: aparece sem
// rolar a página, então não espera o carregamento preguiçoso (lazy).
type Props = {
  nome: string;
  url: string | null;
  tamanhos?: string;
  className?: string;
  prioridade?: boolean;
  visivelDeCara?: boolean;
};

// Capa do jogo. As do RAWG passam pelo <Image> do Next (redimensionadas).
// Sem capa, ou se a imagem não carregar: um degradê azul com a inicial do jogo.
export function Capa({ nome, url, tamanhos = "(max-width: 700px) 100vw, 320px", className, prioridade, visivelDeCara }: Props) {
  const [falhou, setFalhou] = useState(false);
  const classe = [estilos.capa, className].filter(Boolean).join(" ");

  if (!url || falhou || !url.startsWith("https://media.rawg.io/")) {
    return (
      <div className={`${classe} ${estilos.reserva}`} style={{ background: degrade(nome) }} role="img" aria-label={`Capa de ${nome}`}>
        <span>{nome.charAt(0).toUpperCase()}</span>
      </div>
    );
  }
  return (
    <div className={classe}>
      <Image
        src={url}
        alt={`Capa de ${nome}`}
        fill
        sizes={tamanhos}
        preload={prioridade}
        loading={prioridade || visivelDeCara ? "eager" : undefined}
        onError={() => setFalhou(true)}
      />
    </div>
  );
}

// A cor sai do próprio nome: o mesmo jogo tem sempre o mesmo tom de azul.
function degrade(nome: string) {
  let soma = 0;
  for (let i = 0; i < nome.length; i++) soma += nome.charCodeAt(i);
  const tom = 200 + (soma % 45);
  return `linear-gradient(135deg, hsl(${tom}, 85%, 60%), hsl(${tom + 25}, 70%, 22%))`;
}
