import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { usuarioActual } from "@/lib/auth";
import { listarConsultas, type EstadoCliente } from "@/lib/consultas";
import { ESTADOS_FILTRO, EtiquetaEstado, fechaHora } from "./formato";

export const metadata: Metadata = { title: "Mis consultas · Copiloto Travel Experience" };

export default function PaginaConsultas({ searchParams }: PageProps<"/copiloto/consultas">) {
  return (
    <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
      <Lista searchParams={searchParams} />
    </Suspense>
  );
}

async function Lista({ searchParams }: { searchParams: PageProps<"/copiloto/consultas">["searchParams"] }) {
  await connection();
  await usuarioActual();
  const q = await searchParams;
  const pedido = Array.isArray(q.estado) ? q.estado[0] : q.estado;
  const filtro = ESTADOS_FILTRO.some((e) => e.clave === pedido) ? (pedido as EstadoCliente | "todas") : "todas";
  const { filas, paraSeguir } = await listarConsultas();
  const visibles = filtro === "todas" ? filas : filas.filter((f) => f.estado === filtro);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-zinc-900">Mis consultas</h1>
        <p className="text-sm text-zinc-600">Qué hizo cada cliente con el link que le mandaste. Los números se actualizan al recargar la página.</p>
      </div>

      {paraSeguir.length > 0 && (
        <div className="flex flex-col gap-1 rounded-xl bg-amber-50 px-5 py-3 text-sm text-amber-950">
          <p className="font-semibold text-amber-900">Para seguir hoy</p>
          {paraSeguir.map((f) => (
            <p key={f.id}>
              <Link href={`/copiloto/consultas/${f.id}`} className="font-medium underline">
                {f.destino ?? "Consulta sin destino"}
              </Link>
              : el link se creó hace {Math.floor(f.horasDesdeLink ?? 0)} h y todavía no lo abrieron.
            </p>
          ))}
        </div>
      )}

      <div role="group" aria-label="Filtrar por estado del cliente" className="flex flex-wrap gap-2">
        {ESTADOS_FILTRO.map((e) => (
          <Link
            key={e.clave}
            href={e.clave === "todas" ? "/copiloto/consultas" : `/copiloto/consultas?estado=${e.clave}`}
            aria-current={filtro === e.clave ? "true" : undefined}
            className={
              "min-h-9 rounded-full border px-4 py-1.5 text-sm font-medium " +
              (filtro === e.clave ? "border-teal-700 bg-teal-700 text-white" : "border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100")
            }
          >
            {e.texto}
          </Link>
        ))}
      </div>

      {filas.length === 0 ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600">
          Todavía no tenés consultas. Armá un itinerario en{" "}
          <Link href="/copiloto" className="font-medium text-teal-800 underline">
            Nueva consulta
          </Link>{" "}
          y creá su link.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead>
              <tr className="bg-zinc-50 text-left text-xs font-semibold uppercase tracking-wider text-zinc-600">
                <th className="px-4 py-2.5">Consulta</th>
                <th className="px-4 py-2.5">Versión</th>
                <th className="px-4 py-2.5">Qué hizo el cliente</th>
                <th className="px-4 py-2.5">Aperturas</th>
                <th className="px-4 py-2.5">Dispositivos</th>
                <th className="px-4 py-2.5">Última vez</th>
                <th className="px-4 py-2.5">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={f.id} className="border-t border-zinc-100 align-top">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-zinc-900">{f.destino ?? "Sin destino"}</p>
                    <p className="text-xs text-zinc-500">
                      {f.dias ? `${f.dias} días · ` : ""}creada {fechaHora(f.creada)}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-zinc-700">{f.version ?? "—"}</td>
                  <td className="px-4 py-3">
                    <EtiquetaEstado estado={f.estado} />
                    {f.imprimio && <span className="ml-2 text-xs text-zinc-600">imprimió</span>}
                    {f.dispositivos >= 3 && <p className="mt-1 text-xs text-zinc-500">Se abrió desde {f.dispositivos} dispositivos: posiblemente compartido</p>}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{f.estado === "sin_link" ? "—" : f.aperturas}</td>
                  <td className="px-4 py-3 tabular-nums">{f.estado === "sin_link" ? "—" : f.dispositivos}</td>
                  <td className="px-4 py-3 text-zinc-700">{fechaHora(f.ultimaVez)}</td>
                  <td className="px-4 py-3 text-right">
                    {f.version ? (
                      <Link href={`/copiloto/consultas/${f.id}`} className="inline-flex min-h-9 items-center rounded-lg border border-zinc-300 px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
                        Abrir
                      </Link>
                    ) : (
                      <span className="text-xs text-zinc-500">Sin itinerario</span>
                    )}
                  </td>
                </tr>
              ))}
              {visibles.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-zinc-500">
                    No hay consultas con ese estado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
