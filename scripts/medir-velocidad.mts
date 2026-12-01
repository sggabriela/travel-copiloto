// Etapa 17: ¿cuánto se gana bajando el esfuerzo del modelo, y se pierde calidad?
// Uso: npm run medir:velocidad   (llama a la API de Claude con Opus: cuesta unos dólares)
// Para cada ejemplo arma el itinerario con esfuerzo "medium" y con "low", y compara segundos y calidad.
// Además mide un ajuste con cada esfuerzo. No guarda nada en la base.
import { createClient } from "@supabase/supabase-js";
import { armarFicha } from "../src/lib/ia/ficha";
import { cargarCatalogo } from "../src/lib/catalogo";
import { catalogoParaFicha, controlarItinerario, pedirConReintento, type Itinerario } from "../src/lib/ia/itinerario";
import { EJEMPLOS } from "../src/app/copiloto/ejemplos";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { error } = await supabase.auth.signInWithPassword({ email: process.env.PRUEBA_EMAIL!, password: process.env.PRUEBA_PASSWORD! });
if (error) {
  console.error("No se pudo entrar con el usuario de prueba:", error.message);
  process.exit(2);
}
const catalogo = await cargarCatalogo(supabase);
const AJUSTES: Record<string, string> = {
  "Pareja al norte": "Sacá la excursión más cara y mantené el resto",
  "Amigas a Mendoza": "Sacá el rafting y poné la bici por bodegas en su lugar",
  "Aventura en las sierras": "Cambiá una noche de alojamiento por una más económica",
};

type Medida = { esfuerzo: string; segundos: number; dias: number; pedidos: number | null; servicios: number; descartados: number; noCubierto: number; total: number };
function medir(it: Itinerario, ms: number, esfuerzo: string, pedidos: number | null): Medida {
  return {
    esfuerzo,
    segundos: Math.round(ms / 100) / 10,
    dias: it.dias.length,
    pedidos,
    servicios: it.dias.flatMap((d) => d.items).length,
    descartados: it.descartados.length,
    noCubierto: it.no_cubierto.length,
    total: it.total_usd,
  };
}
const fila = (m: Medida) =>
  `${m.esfuerzo.padEnd(6)} ${String(m.segundos).padStart(5)} s · ${m.dias}/${m.pedidos ?? "?"} días · ${m.servicios} servicios · ${m.descartados} descartados · ${m.noCubierto} no cubiertos · USD ${m.total}`;

const resumen: { ejemplo: string; tipo: string; medium: Medida; low: Medida }[] = [];
for (const ej of EJEMPLOS) {
  const { ficha } = await armarFicha(ej.texto);
  const entrada = { conversacion: ej.texto, ficha, catalogo };
  const cat = catalogoParaFicha(catalogo, ficha);
  console.log(`\n== ${ej.nombre} (${ficha.duracion_dias ?? "?"} días, región ${ficha.region}, ${cat.length} servicios en el catálogo que ve la IA)`);
  const por: Record<string, Medida> = {};
  let base: Itinerario | null = null;
  for (const esfuerzo of ["medium", "low"] as const) {
    const r = await pedirConReintento({ ...entrada, esfuerzo });
    const it = controlarItinerario(r.itinerario, catalogo, ficha);
    por[esfuerzo] = medir(it, r.ms, esfuerzo, ficha.duracion_dias);
    if (esfuerzo === "medium") base = it;
    console.log("  primera propuesta · " + fila(por[esfuerzo]));
  }
  resumen.push({ ejemplo: ej.nombre, tipo: "primera", medium: por.medium, low: por.low });
  // Ajuste sobre la misma propuesta base
  const pa: Record<string, Medida> = {};
  for (const esfuerzo of ["medium", "low"] as const) {
    const r = await pedirConReintento({ ...entrada, anterior: base!, ajuste: AJUSTES[ej.nombre], esfuerzo });
    const it = controlarItinerario(r.itinerario, catalogo, ficha);
    pa[esfuerzo] = medir(it, r.ms, esfuerzo, ficha.duracion_dias);
    console.log("  ajuste             · " + fila(pa[esfuerzo]));
  }
  resumen.push({ ejemplo: ej.nombre, tipo: "ajuste", medium: pa.medium, low: pa.low });
}

const prom = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
for (const tipo of ["primera", "ajuste"]) {
  const rs = resumen.filter((r) => r.tipo === tipo);
  const m = prom(rs.map((r) => r.medium.segundos));
  const l = prom(rs.map((r) => r.low.segundos));
  console.log(`\nPromedio ${tipo}: medium ${m} s · low ${l} s · se ahorra ${Math.round((1 - l / m) * 100)} %`);
}
const dif = resumen.filter((r) => r.low.dias < r.medium.dias || r.low.descartados > r.medium.descartados);
console.log(dif.length ? `\nCuidado: con esfuerzo bajo hay ${dif.length} caso(s) con menos días o más descartes.` : "\nCalidad: con esfuerzo bajo no hay menos días ni más servicios descartados en estos casos.");
