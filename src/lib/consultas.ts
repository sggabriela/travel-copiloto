import "server-only";
import { crearClienteSupabase } from "@/lib/supabase/server";
import type { Itinerario } from "@/lib/ia/itinerario";

// Consultas del asesor con el estado de su link y lo que hizo el cliente.
// Todo se lee con la sesión del asesor: la base solo devuelve lo suyo.

export type EstadoCliente = "sin_link" | "sin_abrir" | "abrio" | "vencido";

export type FilaConsulta = {
  id: string;
  creada: string;
  destino: string | null;
  dias: number | null;
  version: number | null;
  estado: EstadoCliente;
  aperturas: number;
  dispositivos: number;
  ultimaVez: string | null;
  imprimio: boolean;
  /** Horas desde que se creó el link (null si no hay link). */
  horasDesdeLink: number | null;
};

type LinkFila = { id: string; itinerario_id: string; codigo: string; vence_at: string; valido_hasta: string; revocado_at: string | null; created_at: string };

const HORA = 3600000;

function ficha(f: unknown): { destino: string | null; dias: number | null } {
  const o = (f ?? {}) as Record<string, unknown>;
  return {
    destino: typeof o.destino === "string" ? o.destino : null,
    dias: typeof o.duracion_dias === "number" ? o.duracion_dias : null,
  };
}

export function estadoDelLink(link: LinkFila | null, aperturas: number, ahora: number): EstadoCliente {
  if (!link || link.revocado_at) return "sin_link";
  if (new Date(link.valido_hasta).getTime() < ahora || new Date(link.vence_at).getTime() < ahora) return "vencido";
  return aperturas > 0 ? "abrio" : "sin_abrir";
}

export async function listarConsultas(): Promise<{ filas: FilaConsulta[]; paraSeguir: FilaConsulta[] }> {
  const supabase = await crearClienteSupabase();
  const { data: consultas } = await supabase.from("consultas").select("id, ficha, created_at").order("created_at", { ascending: false }).limit(50);
  const lista = consultas ?? [];
  if (!lista.length) return { filas: [], paraSeguir: [] };
  const ids = lista.map((c) => c.id as string);

  const { data: itins } = await supabase.from("itinerarios").select("id, consulta_id, version").in("consulta_id", ids);
  const itinerarios = (itins ?? []) as { id: string; consulta_id: string; version: number }[];
  const { data: links } = itinerarios.length
    ? await supabase
        .from("compartidos")
        .select("id, itinerario_id, codigo, vence_at, valido_hasta, revocado_at, created_at")
        .in("itinerario_id", itinerarios.map((i) => i.id))
    : { data: [] };
  const enlaces = (links ?? []) as LinkFila[];
  const { data: res } = enlaces.length
    ? await supabase.from("resumen_compartidos").select("compartido_id, aperturas, dispositivos, ultima_vez, imprimio").in("compartido_id", enlaces.map((l) => l.id))
    : { data: [] };
  const resumen = new Map((res ?? []).map((r) => [r.compartido_id as string, r]));

  const ahora = Date.now();
  const filas = lista.map((c): FilaConsulta => {
    const propias = itinerarios.filter((i) => i.consulta_id === c.id);
    const version = propias.length ? Math.max(...propias.map((i) => i.version)) : null;
    // El link más reciente que no fue revocado, de cualquier versión de esta consulta
    const vigente =
      enlaces
        .filter((l) => !l.revocado_at && propias.some((i) => i.id === l.itinerario_id))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
    const r = vigente ? resumen.get(vigente.id) : undefined;
    const aperturas = Number(r?.aperturas ?? 0);
    const versionDelLink = vigente ? (propias.find((i) => i.id === vigente.itinerario_id)?.version ?? version) : version;
    return {
      id: c.id as string,
      creada: c.created_at as string,
      ...ficha(c.ficha),
      version: versionDelLink,
      estado: estadoDelLink(vigente, aperturas, ahora),
      aperturas,
      dispositivos: Number(r?.dispositivos ?? 0),
      ultimaVez: (r?.ultima_vez as string | null) ?? null,
      imprimio: Boolean(r?.imprimio),
      horasDesdeLink: vigente ? (ahora - new Date(vigente.created_at).getTime()) / HORA : null,
    };
  });
  const paraSeguir = filas.filter((f) => f.estado === "sin_abrir" && (f.horasDesdeLink ?? 0) >= 24);
  return { filas, paraSeguir };
}

export type DetalleConsulta = {
  id: string;
  destino: string | null;
  dias: number | null;
  version: number;
  itinerario: Itinerario;
  link: { codigo: string; valido_hasta: string; vence_at: string } | null;
  estado: EstadoCliente;
  metricas: { aperturas: number; dispositivos: number; ultima_vez: string | null; segundos_visibles: number; imprimio: boolean };
  porDispositivo: { n: number; primera: string; aperturas: number; segundos: number }[];
};

export async function detalleConsulta(id: string): Promise<DetalleConsulta | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await crearClienteSupabase();
  const { data: c } = await supabase.from("consultas").select("id, ficha").eq("id", id).maybeSingle();
  if (!c) return null;
  const { data: itins } = await supabase.from("itinerarios").select("id, version, contenido").eq("consulta_id", id).order("version", { ascending: false });
  const itinerarios = (itins ?? []) as { id: string; version: number; contenido: Itinerario }[];
  if (!itinerarios.length) return null;
  const { data: links } = await supabase
    .from("compartidos")
    .select("id, itinerario_id, codigo, vence_at, valido_hasta, revocado_at, created_at")
    .in("itinerario_id", itinerarios.map((i) => i.id))
    .is("revocado_at", null)
    .order("created_at", { ascending: false })
    .limit(1);
  const link = ((links ?? []) as LinkFila[])[0] ?? null;
  const elegido = (link && itinerarios.find((i) => i.id === link.itinerario_id)) || itinerarios[0];

  let metricas = { aperturas: 0, dispositivos: 0, ultima_vez: null as string | null, segundos_visibles: 0, imprimio: false };
  let porDispositivo: DetalleConsulta["porDispositivo"] = [];
  if (link) {
    const { data: r } = await supabase.from("resumen_compartidos").select("aperturas, dispositivos, ultima_vez, segundos_visibles, imprimio").eq("compartido_id", link.id).maybeSingle();
    if (r)
      metricas = {
        aperturas: Number(r.aperturas),
        dispositivos: Number(r.dispositivos),
        ultima_vez: (r.ultima_vez as string | null) ?? null,
        segundos_visibles: Number(r.segundos_visibles),
        imprimio: Boolean(r.imprimio),
      };
    const { data: vs } = await supabase.from("vistas").select("visitante, inicio, segundos_visibles").eq("compartido_id", link.id).order("inicio", { ascending: true });
    const orden = new Map<string, { n: number; primera: string; aperturas: number; segundos: number }>();
    for (const v of vs ?? []) {
      const clave = v.visitante as string;
      const d = orden.get(clave) ?? { n: orden.size + 1, primera: v.inicio as string, aperturas: 0, segundos: 0 };
      d.aperturas += 1;
      d.segundos += Number(v.segundos_visibles);
      orden.set(clave, d);
    }
    porDispositivo = [...orden.values()];
  }
  return {
    id: c.id as string,
    ...ficha(c.ficha),
    version: elegido.version,
    itinerario: elegido.contenido,
    link: link ? { codigo: link.codigo, valido_hasta: link.valido_hasta, vence_at: link.vence_at } : null,
    estado: estadoDelLink(link, metricas.aperturas, Date.now()),
    metricas,
    porDispositivo,
  };
}
