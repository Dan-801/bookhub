"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import type { Genero } from "@/lib/types";
import estilos from "./FiltrosVitrine.module.css";

type Valores = { search: string; genre_id: string; offer: string };

// Busca, gênero e oferta. Os filtros ficam no endereço (/vitrine?genre_id=3), com os
// mesmos nomes que a API aceita em GET /games: a página só repassa.
export function FiltrosVitrine({ generos, valores }: { generos: Genero[]; valores: Valores }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);

  function aplicar() {
    const dados = new FormData(form.current!);
    const params = new URLSearchParams();
    for (const nome of ["search", "genre_id", "offer"]) {
      const valor = String(dados.get(nome) ?? "").trim();
      if (valor) params.set(nome, valor);
    }
    const texto = params.toString();
    router.push(texto ? `/vitrine?${texto}` : "/vitrine");
  }

  return (
    <form
      ref={form}
      className={estilos.filtros}
      onSubmit={(e) => {
        e.preventDefault();
        aplicar();
      }}
      // key: quando o endereço muda (ex.: clique no menu lateral), os campos voltam aos valores dele
      key={`${valores.search}|${valores.genre_id}|${valores.offer}`}
    >
      <label className={estilos.campo}>
        <span>Nome</span>
        <input name="search" type="search" defaultValue={valores.search} placeholder="Ex.: Hollow" />
      </label>
      <label className={estilos.campo}>
        <span>Gênero</span>
        <select name="genre_id" defaultValue={valores.genre_id} onChange={aplicar}>
          <option value="">Todos os gêneros</option>
          {generos.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <label className={estilos.campo}>
        <span>Oferta</span>
        <select name="offer" defaultValue={valores.offer} onChange={aplicar}>
          <option value="">Alugar ou comprar</option>
          <option value="rental">Para alugar</option>
          <option value="sale">Para comprar</option>
        </select>
      </label>
      <button type="submit" className={estilos.buscar}>
        Filtrar
      </button>
    </form>
  );
}
