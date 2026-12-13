"use client";

import { useSyncExternalStore } from "react";

// Menu lateral recolhido ou aberto, lembrado no navegador (localStorage).
// useSyncExternalStore lê o valor sem setState dentro de efeito, e no servidor
// (onde não há localStorage) o menu começa aberto.

const CHAVE = "stayvile_menu_recolhido";
const ouvintes = new Set<() => void>();

function assinar(aviso: () => void) {
  ouvintes.add(aviso);
  window.addEventListener("storage", aviso); // outra aba mudou
  return () => {
    ouvintes.delete(aviso);
    window.removeEventListener("storage", aviso);
  };
}

export function useMenuRecolhido(): [boolean, (valor: boolean) => void] {
  const recolhido = useSyncExternalStore(
    assinar,
    () => localStorage.getItem(CHAVE) === "1",
    () => false,
  );
  function definir(valor: boolean) {
    localStorage.setItem(CHAVE, valor ? "1" : "0");
    ouvintes.forEach((aviso) => aviso());
  }
  return [recolhido, definir];
}
