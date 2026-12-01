"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ENLACES = [
  { href: "/copiloto", texto: "Nueva consulta", activo: (ruta: string) => ruta === "/copiloto" },
  { href: "/copiloto/consultas", texto: "Mis consultas", activo: (ruta: string) => ruta.startsWith("/copiloto/consultas") },
];

export function Navegacion() {
  const ruta = usePathname();
  return (
    <nav aria-label="Secciones" className="flex flex-wrap gap-1 text-sm">
      {ENLACES.map((e) => {
        const activo = e.activo(ruta);
        return (
          <Link
            key={e.href}
            href={e.href}
            aria-current={activo ? "page" : undefined}
            className={
              "rounded-md px-3 py-2 " + (activo ? "bg-teal-50 font-semibold text-teal-900" : "text-zinc-600 hover:bg-zinc-100")
            }
          >
            {e.texto}
          </Link>
        );
      })}
    </nav>
  );
}
