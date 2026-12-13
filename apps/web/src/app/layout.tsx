import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "STAYVILE", template: "%s · STAYVILE" },
  description: "Biblioteca de jogos: anuncie, alugue por mês ou compre para sempre.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
