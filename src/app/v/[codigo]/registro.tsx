"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@supabase/supabase-js";

// Registra la visita del cliente: apertura, tiempo con la pestaña visible e impresión.
// Solo corre en un navegador (los robots de vista previa de WhatsApp no ejecutan esto).
// Guarda un número al azar en el navegador para distinguir dispositivos. Sin IP ni ubicación.

const CLAVE = "te-visitante";

function idDeVisitante(): string {
  const nuevo = () => crypto.randomUUID().replace(/-/g, "");
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado && guardado.length >= 8 && guardado.length <= 64) return guardado;
    const id = nuevo();
    localStorage.setItem(CLAVE, id);
    return id;
  } catch {
    return nuevo(); // sin almacenamiento (ventana privada): cuenta como dispositivo nuevo
  }
}

export function RegistroVisita({ codigo }: { codigo: string }) {
  const iniciado = useRef(false);

  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const visitante = idDeVisitante();
    let vista: string | null = null;
    let segundos = 0;

    const enviar = async (evento: "abrir" | "latido" | "imprimir") => {
      try {
        const { data } = await supabase.rpc("registrar_vista", {
          p_codigo: codigo,
          p_visitante: visitante,
          p_evento: evento,
          p_vista: vista,
          p_segundos: segundos,
        });
        if (evento === "abrir" && typeof data === "string") vista = data;
      } catch {
        // El registro nunca debe molestar al cliente.
      }
    };

    void enviar("abrir");
    const id = setInterval(() => {
      if (document.visibilityState !== "visible" || !vista) return;
      segundos += 10;
      void enviar("latido");
    }, 10000);
    const alImprimir = () => void enviar("imprimir");
    window.addEventListener("beforeprint", alImprimir);
    return () => {
      clearInterval(id);
      window.removeEventListener("beforeprint", alImprimir);
    };
  }, [codigo]);

  return null;
}
