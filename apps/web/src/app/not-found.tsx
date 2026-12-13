import Link from "next/link";
import { Aviso } from "@/components/ui/Aviso";

export default function NaoEncontrado() {
  return (
    <main style={{ maxWidth: 560, margin: "15vh auto 0", padding: "0 16px", display: "flex", flexDirection: "column", gap: 14 }}>
      <Aviso titulo="Página não encontrada">Esse endereço não existe na STAYVILE.</Aviso>
      <Link href="/vitrine">← Ir para a vitrine</Link>
    </main>
  );
}
