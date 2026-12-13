"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, CalendarClock, Repeat, ShoppingBag, Store, Tag, Users } from "lucide-react";
import type { Genero, Papel } from "@/lib/types";
import estilos from "./MenuLateral.module.css";

type Props = {
  papel: Papel;
  generos: Genero[];
  recolhido: boolean;
  aoNavegar: () => void;
};

// Menu lateral retrátil, em grupos: a loja, os gêneros (como etiquetas), o tipo de
// oferta e a empresa. Recolhido, mostra só os ícones (e esconde os gêneros).
export function MenuLateral({ papel, generos, recolhido, aoNavegar }: Props) {
  const caminho = usePathname();

  const secoes = [
    { href: "/vitrine", rotulo: "Vitrine", Icone: Store },
    { href: "/alugueis", rotulo: "Aluguéis", Icone: CalendarClock },
    { href: "/compras", rotulo: "Compras", Icone: ShoppingBag },
    ...(papel === "admin" ? [{ href: "/membros", rotulo: "Membros", Icone: Users }] : []),
  ];
  const ofertas = [
    { href: "/vitrine?offer=rental", rotulo: "Para alugar", Icone: Repeat },
    { href: "/vitrine?offer=sale", rotulo: "Para comprar", Icone: Tag },
  ];

  return (
    <nav id="menu-lateral" className={estilos.menu} data-recolhido={recolhido} aria-label="Menu principal">
      <Grupo titulo="Loja" recolhido={recolhido}>
        {secoes.map(({ href, rotulo, Icone }) => (
          <Item key={href} href={href} rotulo={rotulo} recolhido={recolhido} atual={caminho.startsWith(href)} aoNavegar={aoNavegar}>
            <Icone size={18} aria-hidden />
          </Item>
        ))}
      </Grupo>

      {!recolhido && generos.length > 0 && (
        <Grupo titulo="Gêneros" recolhido={false}>
          <ul className={estilos.generos}>
            {generos.map((g) => (
              <li key={g.id}>
                <Link href={`/vitrine?genre_id=${g.id}`} onClick={aoNavegar}>
                  {g.name}
                </Link>
              </li>
            ))}
          </ul>
        </Grupo>
      )}

      <Grupo titulo="Por oferta" recolhido={recolhido}>
        {ofertas.map(({ href, rotulo, Icone }) => (
          <Item key={href} href={href} rotulo={rotulo} recolhido={recolhido} atual={false} aoNavegar={aoNavegar}>
            <Icone size={18} aria-hidden />
          </Item>
        ))}
      </Grupo>

      <Grupo titulo="Empresa" recolhido={recolhido}>
        <Item href="/empresa" rotulo="Trocar de empresa" recolhido={recolhido} atual={false} aoNavegar={aoNavegar}>
          <Building2 size={18} aria-hidden />
        </Item>
      </Grupo>
    </nav>
  );
}

function Grupo({ titulo, recolhido, children }: { titulo: string; recolhido: boolean; children: React.ReactNode }) {
  return (
    <div className={estilos.grupo}>
      <h2 className={recolhido ? "so-leitor" : estilos.titulo}>{titulo}</h2>
      {children}
    </div>
  );
}

type PropsItem = {
  href: string;
  rotulo: string;
  recolhido: boolean;
  atual: boolean;
  aoNavegar: () => void;
  children: React.ReactNode;
};

function Item({ href, rotulo, recolhido, atual, aoNavegar, children }: PropsItem) {
  return (
    <Link
      href={href}
      className={estilos.item}
      aria-current={atual ? "page" : undefined}
      title={recolhido ? rotulo : undefined}
      onClick={aoNavegar}
    >
      {children}
      <span className={recolhido ? "so-leitor" : undefined}>{rotulo}</span>
    </Link>
  );
}
