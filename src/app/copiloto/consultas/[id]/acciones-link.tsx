"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { revocarLink } from "../../acciones";

export function AccionesLink({ codigo }: { codigo: string }) {
  const router = useRouter();
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const direccion = typeof window === "undefined" ? `/v/${codigo}` : `${window.location.origin}/v/${codigo}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(direccion);
      setAviso("Link copiado.");
    } catch {
      setAviso("No se pudo copiar solo: seleccioná el link y copialo.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <input
        readOnly
        value={direccion}
        aria-label="Link para el cliente"
        onFocus={(e) => e.currentTarget.select()}
        className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copiar} className="min-h-10 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800">
          Copiar link
        </button>
        <a
          href={direccion}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-10 items-center rounded-lg border border-teal-700 px-4 text-sm font-semibold text-teal-800 hover:bg-teal-50"
        >
          Abrir como cliente
        </a>
      </div>
      <button
        type="button"
        disabled={ocupado}
        onClick={() =>
          iniciar(async () => {
            const r = await revocarLink(codigo);
            if (r.ok) router.refresh();
            else setAviso("No se pudo revocar. Probá de nuevo.");
          })
        }
        className="min-h-10 self-start rounded-lg border border-red-300 px-4 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50"
      >
        {ocupado ? "Revocando…" : "Revocar link"}
      </button>
      {aviso && (
        <p role="status" className="text-xs text-zinc-700">
          {aviso}
        </p>
      )}
    </div>
  );
}
