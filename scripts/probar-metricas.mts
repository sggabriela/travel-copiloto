// Pruebas de la etapa 14: métricas del link para el cliente (sin llamar a la IA, no cuesta nada).
// Uso: npm run probar:metricas   (necesita haber corrido supabase/06_compartir.sql y 07_metricas.sql)
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const opciones = { auth: { persistSession: false, autoRefreshToken: false } };
const asesor = createClient(url, clave, opciones);
const visitante = createClient(url, clave, opciones);

const { error: errLogin } = await asesor.auth.signInWithPassword({ email: process.env.PRUEBA_EMAIL!, password: process.env.PRUEBA_PASSWORD! });
if (errLogin) {
  console.error("No se pudo entrar con el usuario de prueba:", errLogin.message);
  process.exit(2);
}

let fallas = 0;
const registrar = (prueba: string, ok: boolean, detalle: string) => {
  if (!ok) fallas++;
  console.log(`${ok ? "PASÓ " : "FALLÓ"} · ${prueba} · ${detalle}`);
};
const rpc = async (codigo: string, vis: string, evento: string, vista: string | null = null, segundos = 0) =>
  await visitante.rpc("registrar_vista", { p_codigo: codigo, p_visitante: vis, p_evento: evento, p_vista: vista, p_segundos: segundos });
const A = "a".repeat(32);
const B = "b".repeat(32);

let consultaId: string | null = null;
try {
  const { data: c } = await asesor.from("consultas").insert({ conversacion: "prueba métricas", ficha: {} }).select("id").single();
  consultaId = c!.id;
  const { data: it } = await asesor.from("itinerarios").insert({ consulta_id: consultaId, version: 1, contenido: { titulo: "x", resumen: "x", total_usd: 1, por_persona_usd: null, dias: [], no_cubierto: [], notas_para_asesor: [], descartados: [] } }).select("id").single();
  const { data: l } = await asesor.from("compartidos").insert({ itinerario_id: it!.id }).select("id, codigo").single();
  const codigo = l!.codigo as string;
  const resumen = async () => (await asesor.from("resumen_compartidos").select("*").eq("compartido_id", l!.id).single()).data!;

  // sin aperturas
  let r = await resumen();
  registrar("sin visitas: todo en cero", r.aperturas === 0 && r.dispositivos === 0 && r.segundos_visibles === 0 && r.imprimio === false, JSON.stringify(r));

  // p1: abrir
  const { data: v1 } = await rpc(codigo, A, "abrir");
  r = await resumen();
  registrar("abrir registra una apertura", typeof v1 === "string" && r.aperturas === 1 && r.dispositivos === 1, `vista=${v1 ? "ok" : v1}, aperturas=${r.aperturas}, dispositivos=${r.dispositivos}`);

  // p5: otro visitante cuenta como otro dispositivo; el mismo, no
  await rpc(codigo, B, "abrir");
  await rpc(codigo, A, "abrir");
  r = await resumen();
  registrar("p5 dos visitantes = 2 dispositivos; el mismo dos veces = 1 dispositivo y 2 aperturas", r.dispositivos === 2 && r.aperturas === 3, `aperturas=${r.aperturas}, dispositivos=${r.dispositivos}`);

  // p6: el tiempo no puede superar el real
  await rpc(codigo, A, "latido", v1 as string, 3000);
  const { data: fila } = await asesor.from("vistas").select("segundos_visibles, avisos").eq("id", v1).single();
  registrar("p6 los segundos no superan el tiempo real", fila!.segundos_visibles <= 10 && fila!.avisos === 1, `pidió 3000 s, quedó ${fila!.segundos_visibles} s`);

  // un visitante no puede tocar la apertura de otro
  await rpc(codigo, B, "imprimir", v1 as string);
  r = await resumen();
  registrar("p6 un visitante no modifica la apertura de otro", r.imprimio === false, `imprimió=${r.imprimio}`);
  await rpc(codigo, A, "imprimir", v1 as string);
  r = await resumen();
  registrar("imprimir queda registrado", r.imprimio === true, `imprimió=${r.imprimio}`);

  // p6: tope de 10 por dispositivo
  const C = "c".repeat(32);
  const ids: unknown[] = [];
  for (let k = 0; k < 11; k++) ids.push((await rpc(codigo, C, "abrir")).data);
  const { count } = await asesor.from("vistas").select("id", { count: "exact", head: true }).eq("compartido_id", l!.id).like("visitante", "c%");
  const ultimoRepetido = ids[10] === ids[9];
  registrar("p6 máx. 10 aperturas por dispositivo; la 11 reusa la última", count === 10 && ultimoRepetido, `filas=${count}, la 11 reusa la 10: ${ultimoRepetido}`);

  // un dispositivo nuevo siempre se registra
  const { data: vn } = await rpc(codigo, "d".repeat(32), "abrir");
  registrar("un dispositivo nuevo se registra aunque otro llegó al tope", typeof vn === "string", `id=${vn ? "ok" : vn}`);

  // entradas inválidas
  const malos: [string, Promise<{ data: unknown }>][] = [
    ["visitante muy corto", rpc(codigo, "abc", "abrir")],
    ["código inexistente", rpc("0".repeat(32), A, "abrir")],
    ["evento desconocido", rpc(codigo, A, "borrar")],
  ];
  for (const [nombre, p] of malos) {
    const { data } = await p;
    registrar(`entrada inválida: ${nombre}`, data === null, `data=${JSON.stringify(data)}`);
  }

  // p4: el visitante no toca las tablas
  const lec = await visitante.from("vistas").select("id");
  registrar("p4 el visitante no puede leer vistas", !!lec.error || (lec.data?.length ?? 0) === 0, lec.error?.message ?? `${lec.data?.length} filas`);
  const esc = await visitante.from("vistas").insert({ compartido_id: l!.id, visitante: A });
  registrar("p4 el visitante no puede escribir vistas", !!esc.error, esc.error?.message ?? "escribió (mal)");
  const esc2 = await asesor.from("vistas").insert({ compartido_id: l!.id, visitante: A });
  registrar("p4 ni el asesor escribe vistas directamente", !!esc2.error, esc2.error?.message ?? "escribió (mal)");

  // revocado: deja de registrar
  await asesor.from("compartidos").update({ revocado_at: new Date().toISOString() }).eq("id", l!.id);
  const { data: trasRev } = await rpc(codigo, "e".repeat(32), "abrir");
  registrar("un link revocado no registra", trasRev === null, `data=${JSON.stringify(trasRev)}`);
} finally {
  if (consultaId) await asesor.from("consultas").delete().eq("id", consultaId);
}
console.log(fallas ? `\n${fallas} prueba(s) fallaron.` : "\nTodas las pruebas pasaron.");
process.exit(fallas ? 1 : 0);
