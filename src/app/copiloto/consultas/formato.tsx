import type { EstadoCliente } from "@/lib/consultas";

const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
export const fechaHora = (iso: string | null) => (iso ? fecha.format(new Date(iso)) : "—");

export function tiempo(segundos: number): string {
  if (segundos < 60) return `${segundos} s`;
  return `${Math.floor(segundos / 60)} min ${segundos % 60} s`;
}

const ESTADOS: Record<EstadoCliente, { texto: string; clase: string }> = {
  abrio: { texto: "Abrió el link", clase: "bg-teal-50 text-teal-900" },
  sin_abrir: { texto: "Link sin abrir", clase: "bg-amber-100 text-amber-900" },
  sin_link: { texto: "Sin link", clase: "bg-zinc-100 text-zinc-700" },
  vencido: { texto: "Presupuesto vencido", clase: "bg-red-100 text-red-900" },
};

export function EtiquetaEstado({ estado }: { estado: EstadoCliente }) {
  const e = ESTADOS[estado];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${e.clase}`}>{e.texto}</span>;
}

export const ESTADOS_FILTRO: { clave: EstadoCliente | "todas"; texto: string }[] = [
  { clave: "todas", texto: "Todas" },
  { clave: "sin_link", texto: "Sin link" },
  { clave: "sin_abrir", texto: "Link sin abrir" },
  { clave: "abrio", texto: "Abiertas" },
  { clave: "vencido", texto: "Vencidas" },
];
