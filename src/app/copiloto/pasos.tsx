// Indicador de pasos del asistente: Conversación, Ficha, Itinerario.
// Queda fijo arriba al hacer scroll y cada paso lleva al tope de su sección.
const PASOS = ["Conversación", "Ficha", "Itinerario"];

export function Pasos({ actual, onIr }: { actual: 1 | 2 | 3; onIr: (paso: 1 | 2 | 3) => void }) {
  return (
    <ol aria-label="Pasos" className="sticky top-0 z-20 flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-sm">
      {PASOS.map((nombre, i) => {
        const n = i + 1;
        const hecho = n < actual;
        const activo = n === actual;
        return (
          <li key={nombre} className="flex flex-1 items-center gap-3 last:flex-none" aria-current={activo ? "step" : undefined}>
            <button type="button" onClick={() => onIr(n as 1 | 2 | 3)} className="flex items-center gap-3 rounded-lg py-1 text-left hover:bg-zinc-50">
              <span
                className={
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold " +
                  (hecho
                    ? "bg-teal-700 text-white"
                    : activo
                      ? "border-2 border-teal-700 bg-white text-teal-800"
                      : "bg-zinc-200 text-zinc-600")
                }
              >
                {hecho ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : (
                  n
                )}
              </span>
              <span className={"text-sm " + (activo ? "font-bold text-teal-900" : hecho ? "font-semibold text-zinc-900" : "text-zinc-600")}>
                {nombre}
                <span className="sr-only">{hecho ? " (listo)" : activo ? " (paso actual)" : " (pendiente)"}</span>
              </span>
            </button>
            {n < PASOS.length && <span aria-hidden="true" className={"h-0.5 min-w-4 flex-1 " + (hecho ? "bg-teal-700" : "bg-zinc-200")} />}
          </li>
        );
      })}
    </ol>
  );
}
