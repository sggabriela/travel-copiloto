"use server";

import Anthropic from "@anthropic-ai/sdk";
import { crearClienteSupabase } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/auth";
import { armarFicha, ErrorFicha, FichaSchema, type Ficha } from "@/lib/ia/ficha";
import { ErrorItinerario } from "@/lib/ia/itinerario";
import { FORMATO_CODIGO } from "@/lib/compartir";
import { crearVersion, ErrorVersion, listarVersiones, type VersionItinerario } from "@/lib/versiones";

// Tope de tamaño para la ficha que manda el navegador (una ficha real ocupa ~1.000 caracteres).
const TAMANO_MAXIMO_FICHA = 6000;
function fichaValida(ficha: unknown) {
  const r = FichaSchema.safeParse(ficha);
  if (!r.success || JSON.stringify(r.data).length > TAMANO_MAXIMO_FICHA) return null;
  return r.data;
}

export type ResultadoFicha =
  | { ok: true; consultaId: string; ficha: Ficha; ms: number }
  | { ok: false; error: string };

function mensajeDeError(error: unknown): string {
  if (error instanceof ErrorFicha || error instanceof ErrorItinerario || error instanceof ErrorVersion) return error.message;
  if (error instanceof Anthropic.AuthenticationError) {
    return "La clave de la IA no es válida. Avisale a quien administra la app.";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "La IA está recibiendo muchos pedidos. Esperá un minuto y probá de nuevo.";
  }
  if (error instanceof Anthropic.APIError) {
    return "La IA no respondió. Probá de nuevo en unos segundos.";
  }
  return "Algo salió mal. Probá de nuevo.";
}

/** Genera la ficha con IA y guarda la consulta. */
export async function generarFicha(conversacion: string): Promise<ResultadoFicha> {
  await usuarioActual();
  try {
    const { ficha, ms } = await armarFicha(conversacion);
    const supabase = await crearClienteSupabase();
    const { data, error } = await supabase
      .from("consultas")
      .insert({ conversacion: conversacion.trim(), ficha })
      .select("id")
      .single();
    if (error) {
      console.error("No se pudo guardar la consulta:", error.message);
      return { ok: false, error: "La ficha se generó pero no se pudo guardar. Probá de nuevo." };
    }
    return { ok: true, consultaId: data.id, ficha, ms };
  } catch (error) {
    console.error("generarFicha:", error);
    return { ok: false, error: mensajeDeError(error) };
  }
}

/** Guarda la ficha corregida por el asesor. */
export async function guardarFicha(
  consultaId: string,
  ficha: Ficha,
): Promise<{ ok: boolean; error?: string }> {
  await usuarioActual();
  const valida = fichaValida(ficha);
  if (!valida || typeof consultaId !== "string") return { ok: false, error: "Hay datos de la ficha con un formato inválido o muy largos." };
  const supabase = await crearClienteSupabase();
  const { error } = await supabase.from("consultas").update({ ficha: valida }).eq("id", consultaId);
  if (error) return { ok: false, error: "No se pudieron guardar los cambios de la ficha." };
  return { ok: true };
}

const LARGO_MAXIMO_AJUSTE = 1000;

export type { VersionItinerario };
export type ResultadoItinerario = { ok: true; nueva: VersionItinerario } | { ok: false; error: string };

/**
 * Guarda la ficha (por si el asesor la corrigió), arma el itinerario con IA solo con
 * servicios de la base, lo guarda como nueva versión y registra lo que no se pudo cubrir.
 */
export async function generarItinerario(consultaId: string, ficha: Ficha): Promise<ResultadoItinerario> {
  await usuarioActual();
  const valida = fichaValida(ficha);
  if (!valida || typeof consultaId !== "string") return { ok: false, error: "Hay datos de la ficha con un formato inválido o muy largos." };
  const supabase = await crearClienteSupabase();
  const { data: consulta, error } = await supabase
    .from("consultas")
    .update({ ficha: valida })
    .eq("id", consultaId)
    .select("conversacion")
    .single();
  if (error || !consulta) return { ok: false, error: "No se encontró la consulta. Generá la ficha de nuevo." };
  try {
    const nueva = await crearVersion(supabase, { consultaId, conversacion: consulta.conversacion, ficha: valida, ajuste: null });
    return { ok: true, nueva };
  } catch (e) {
    console.error("generarItinerario:", e);
    return { ok: false, error: mensajeDeError(e) };
  }
}

/** Aplica un ajuste pedido por el asesor sobre la última versión y guarda una versión nueva. */
export async function ajustarItinerario(consultaId: string, ajuste: string): Promise<ResultadoItinerario> {
  await usuarioActual();
  if (typeof ajuste !== "string" || typeof consultaId !== "string") return { ok: false, error: "Pedido inválido." };
  const texto = ajuste.trim();
  if (!texto) return { ok: false, error: "Escribí qué querés cambiar del itinerario." };
  if (texto.length > LARGO_MAXIMO_AJUSTE) return { ok: false, error: "El ajuste es muy largo. Resumilo en pocas líneas." };
  const supabase = await crearClienteSupabase();
  const { data: consulta, error } = await supabase.from("consultas").select("conversacion, ficha").eq("id", consultaId).single();
  if (error || !consulta) return { ok: false, error: "No se encontró la consulta." };
  const ficha = fichaValida(consulta.ficha);
  if (!ficha) return { ok: false, error: "La ficha guardada tiene un formato inválido. Generala de nuevo." };
  try {
    const nueva = await crearVersion(supabase, { consultaId, conversacion: consulta.conversacion, ficha, ajuste: texto });
    return { ok: true, nueva };
  } catch (e) {
    console.error("ajustarItinerario:", e);
    return { ok: false, error: mensajeDeError(e) };
  }
}

/** Versiones guardadas de una consulta (de la más nueva a la más vieja). */
export async function versionesDeConsulta(consultaId: string): Promise<VersionItinerario[]> {
  await usuarioActual();
  if (typeof consultaId !== "string") return [];
  try {
    return await listarVersiones(await crearClienteSupabase(), consultaId);
  } catch (e) {
    console.error("versionesDeConsulta:", e);
    return [];
  }
}

/**
 * Crea el link para el cliente de una versión (o devuelve el que ya existe y sigue vigente).
 * Devuelve solo el código: la pantalla arma la dirección completa.
 */
export async function crearLink(consultaId: string, version: number): Promise<{ ok: true; codigo: string } | { ok: false; error: string }> {
  await usuarioActual();
  if (typeof consultaId !== "string" || !Number.isInteger(version)) return { ok: false, error: "Pedido inválido." };
  const supabase = await crearClienteSupabase();
  const { data: fila } = await supabase.from("itinerarios").select("id").eq("consulta_id", consultaId).eq("version", version).maybeSingle();
  if (!fila) return { ok: false, error: "No se encontró esa versión." };
  const { data: existente } = await supabase
    .from("compartidos")
    .select("codigo")
    .eq("itinerario_id", fila.id)
    .is("revocado_at", null)
    .gt("vence_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existente) return { ok: true, codigo: existente.codigo };
  const { data, error } = await supabase.from("compartidos").insert({ itinerario_id: fila.id }).select("codigo").single();
  if (error || !data) {
    console.error("crearLink:", error?.message);
    return { ok: false, error: "No se pudo crear el link. Probá de nuevo." };
  }
  return { ok: true, codigo: data.codigo };
}

/** Revoca un link: deja de abrirse de inmediato. */
export async function revocarLink(codigo: string): Promise<{ ok: boolean }> {
  await usuarioActual();
  if (typeof codigo !== "string" || !FORMATO_CODIGO.test(codigo)) return { ok: false };
  const supabase = await crearClienteSupabase();
  const { data, error } = await supabase
    .from("compartidos")
    .update({ revocado_at: new Date().toISOString() })
    .eq("codigo", codigo)
    .select("id");
  return { ok: !error && (data?.length ?? 0) > 0 };
}

export type MetricasLink = {
  aperturas: number;
  dispositivos: number;
  ultima_vez: string | null;
  segundos_visibles: number;
  imprimio: boolean;
};

/** Link vigente de una versión (null si no hay) con sus métricas de apertura. */
export async function linkDeVersion(consultaId: string, version: number): Promise<{ codigo: string; metricas: MetricasLink } | null> {
  await usuarioActual();
  if (typeof consultaId !== "string" || !Number.isInteger(version)) return null;
  const supabase = await crearClienteSupabase();
  const { data: fila } = await supabase.from("itinerarios").select("id").eq("consulta_id", consultaId).eq("version", version).maybeSingle();
  if (!fila) return null;
  const { data: link } = await supabase
    .from("compartidos")
    .select("id, codigo")
    .eq("itinerario_id", fila.id)
    .is("revocado_at", null)
    .gt("vence_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!link) return null;
  return { codigo: link.codigo, metricas: await leerMetricas(supabase, link.id) };
}

/** Métricas de un link por su código (solo de links propios). */
export async function metricasDeLink(codigo: string): Promise<MetricasLink | null> {
  await usuarioActual();
  if (typeof codigo !== "string" || !FORMATO_CODIGO.test(codigo)) return null;
  const supabase = await crearClienteSupabase();
  const { data: link } = await supabase.from("compartidos").select("id").eq("codigo", codigo).maybeSingle();
  return link ? leerMetricas(supabase, link.id) : null;
}

async function leerMetricas(supabase: Awaited<ReturnType<typeof crearClienteSupabase>>, compartidoId: string): Promise<MetricasLink> {
  const { data } = await supabase
    .from("resumen_compartidos")
    .select("aperturas, dispositivos, ultima_vez, segundos_visibles, imprimio")
    .eq("compartido_id", compartidoId)
    .maybeSingle();
  return {
    aperturas: Number(data?.aperturas ?? 0),
    dispositivos: Number(data?.dispositivos ?? 0),
    ultima_vez: (data?.ultima_vez as string | null) ?? null,
    segundos_visibles: Number(data?.segundos_visibles ?? 0),
    imprimio: Boolean(data?.imprimio),
  };
}
