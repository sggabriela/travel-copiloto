import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { usuarioActual } from "@/lib/auth";
import { detalleConsulta } from "@/lib/consultas";
import { VistaItinerario } from "../../itinerario";
import { EtiquetaEstado, fechaHora, tiempo } from "../formato";
import { AccionesLink } from "./acciones-link";

export const metadata: Metadata = { title: "Consulta · Copiloto Travel Experience" };

export default function PaginaDetalle({ params }: PageProps<"/copiloto/consultas/[id]">) {
  return (
    <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
      <Detalle params={params} />
    </Suspense>
  );
}

function Dato({ titulo, valor, nota }: { titulo: string; valor: string; nota?: string }) {
  return (
    <div className="flex min-w-0 flex-[1_1_160px] flex-col gap-0.5 rounded-lg bg-zinc-50 px-4 py-3">
      <span className="text-xs text-zinc-600">{titulo}</span>
      <span className="text-2xl font-bold tabular-nums text-zinc-900">{valor}</span>
      {nota && <span className="text-xs text-zinc-500">{nota}</span>}
    </div>
  );
}

async function Detalle({ params }: { params: PageProps<"/copiloto/consultas/[id]">["params"] }) {
  await connection();
  await usuarioActual();
  const { id } = await params;
  const d = await detalleConsulta(id);
  if (!d) notFound();
  const m = d.metricas;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/copiloto/consultas" className="text-sm font-medium text-teal-800 hover:underline">
          ← Volver a Mis consultas
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold text-zinc-900">
            {d.destino ?? "Consulta sin destino"}
            {d.dias ? ` · ${d.dias} días` : ""} · versión {d.version}
          </h1>
          <EtiquetaEstado estado={d.estado} />
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <section className="flex min-w-0 flex-[1_1_560px] flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-5">
          <h2 className="font-semibold text-zinc-900">Qué hizo el cliente</h2>
          {!d.link ? (
            <p className="text-sm text-zinc-600">Esta consulta no tiene un link vigente. Creá uno desde Nueva consulta, con el itinerario armado.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-3">
                <Dato titulo="Aperturas" valor={String(m.aperturas)} nota={m.ultima_vez ? `última ${fechaHora(m.ultima_vez)}` : "todavía ninguna"} />
                <Dato titulo="Dispositivos" valor={String(m.dispositivos)} />
                <Dato titulo="Tiempo con la página visible" valor={tiempo(m.segundos_visibles)} nota="entre todas las aperturas" />
                <Dato titulo="Impresión" valor={m.imprimio ? "Sí" : "No"} nota={m.imprimio ? "guardó o imprimió el PDF" : undefined} />
              </div>

              {d.porDispositivo.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold text-zinc-900">Por dispositivo</h3>
                  <div className="overflow-x-auto rounded-lg border border-zinc-200">
                    <table className="w-full min-w-[460px] border-collapse text-sm">
                      <thead>
                        <tr className="bg-zinc-50 text-left text-xs font-semibold uppercase tracking-wider text-zinc-600">
                          <th className="px-4 py-2">Dispositivo</th>
                          <th className="px-4 py-2">Primera vez</th>
                          <th className="px-4 py-2">Aperturas</th>
                          <th className="px-4 py-2">Tiempo visible</th>
                        </tr>
                      </thead>
                      <tbody>
                        {d.porDispositivo.map((p) => (
                          <tr key={p.n} className="border-t border-zinc-100">
                            <td className="px-4 py-2.5 font-semibold">Dispositivo {p.n}</td>
                            <td className="px-4 py-2.5 text-zinc-700">{fechaHora(p.primera)}</td>
                            <td className="px-4 py-2.5 tabular-nums">{p.aperturas}</td>
                            <td className="px-4 py-2.5 tabular-nums">{tiempo(p.segundos)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <p className="text-sm text-zinc-600">
                {m.dispositivos >= 3
                  ? `Se abrió desde ${m.dispositivos} dispositivos: posiblemente compartido. `
                  : m.dispositivos === 2
                    ? "Se abrió desde 2 dispositivos: puede ser la misma persona con celular y computadora, o alguien más. "
                    : ""}
                El tiempo cuenta solo con la pestaña visible. Si el cliente abre el link en una ventana privada, cuenta como un dispositivo nuevo.
              </p>
            </>
          )}
        </section>

        <section className="flex min-w-0 flex-[1_1_340px] flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-5">
          <h2 className="font-semibold text-zinc-900">Link para el cliente</h2>
          {d.link ? (
            <>
              <AccionesLink codigo={d.link.codigo} />
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                <dt className="text-zinc-600">Presupuesto válido hasta</dt>
                <dd className="font-medium">{fechaHora(d.link.valido_hasta)}</dd>
                <dt className="text-zinc-600">El link se abre hasta</dt>
                <dd className="font-medium">{fechaHora(d.link.vence_at)}</dd>
              </dl>
            </>
          ) : (
            <p className="text-sm text-zinc-600">Sin link vigente.</p>
          )}
        </section>
      </div>

      <details className="rounded-xl border border-zinc-200 bg-white p-5">
        <summary className="cursor-pointer font-semibold text-zinc-900">Itinerario de la versión {d.version}</summary>
        <div className="mt-4">
          <VistaItinerario itinerario={d.itinerario} />
        </div>
      </details>
    </>
  );
}
