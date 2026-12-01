import type { Metadata } from "next";
import { Suspense } from "react";
import { usuarioActual } from "@/lib/auth";
import { Copiloto } from "./copiloto";

export const metadata: Metadata = { title: "Copiloto · Travel Experience" };

export default function PaginaCopiloto() {
  return (
    <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  await usuarioActual();
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-zinc-900">Nueva consulta</h1>
        <p className="text-sm text-zinc-600">
          Pegá la conversación, revisá la ficha y después armamos el itinerario.
        </p>
      </div>
      <Copiloto />
    </>
  );
}
