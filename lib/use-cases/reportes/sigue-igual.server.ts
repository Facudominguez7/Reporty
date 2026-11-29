/**
 * Casos de uso de «Sigue igual» (#285). Las tablas y RPC solo aceptan service_role: quien
 * escribe llega acá con la cuenta ya validada por `auth.getUser()` o, sin cuenta, con el hash de
 * su dispositivo.
 */
import "server-only"

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js"

import { canParticipateInCommunity, esRolOperador } from "@/lib/authz/roles"
import type { UsuarioDeLectura } from "@/lib/auth/usuario-de-lectura"
import type { ConteoSigueIgual, ParticipacionSigueIgual, VerificacionGuardada } from "@/lib/reportes/sigue-igual"

import { mostrarParticipacionReparacion } from "./evidencia-reparacion"

export const MENSAJE_CUENTA_SIGUE_IGUAL = "Tu cuenta no puede verificar reportes."

/** Quién verifica: una cuenta habilitada, un dispositivo o los dos. */
export type VecinoSigueIgual = { usuarioId: string | null; dispositivo: string | null }

/** Resultado de registrar o deshacer, con el error en español que se muestra. */
export type ResultadoSigueIgual =
  | { success: true; data: VerificacionGuardada }
  | { success: false; error: string }

/** Traduce los códigos propios de las RPC; cualquier otro error queda en el log. */
function mensajeDeError(error: PostgrestError): string {
  if (error.code === "PSI01") return "Este reporte ya está cerrado o no está disponible."
  if (error.code === "PSI02") return MENSAJE_CUENTA_SIGUE_IGUAL
  if (error.code === "PSI03") return "Hubo demasiadas verificaciones desde tu red. Probá de nuevo más tarde."
  console.error("Error en «Sigue igual»:", { code: error.code, message: error.message })
  return "No pudimos guardar tu verificación. Probá de nuevo."
}

/**
 * Registra que el reporte sigue igual. Repetirlo antes de 7 días no duplica.
 *
 * @param servicio - Cliente de service_role.
 * @param reporteId - Reporte verificado.
 * @param vecino - Cuenta validada o dispositivo.
 * @param red - Hash de la red, para el tope contra abuso sin cuenta.
 */
export async function registrarSigueIgualWorkflow(
  servicio: SupabaseClient,
  reporteId: number,
  vecino: VecinoSigueIgual,
  red: string,
): Promise<ResultadoSigueIgual> {
  const { data, error } = await servicio
    .rpc("registrar_sigue_igual", {
      p_reporte_id: reporteId,
      p_usuario_id: vecino.usuarioId,
      p_dispositivo: vecino.dispositivo,
      p_red: red,
    })
    .single<{ vecinos: number; disponible_desde: string; puntos: number; deshacible: boolean }>()
  if (error) return { success: false, error: mensajeDeError(error) }
  return { success: true, data: { vecinos: data.vecinos, disponibleDesde: data.disponible_desde, puntos: data.puntos, deshacible: data.deshacible } }
}

/**
 * Deshace la verificación vigente de la persona; si no hay ninguna no cambia nada.
 *
 * @param servicio - Cliente de service_role.
 * @param reporteId - Reporte verificado.
 * @param vecino - Cuenta validada o dispositivo.
 */
export async function deshacerSigueIgualWorkflow(
  servicio: SupabaseClient,
  reporteId: number,
  vecino: VecinoSigueIgual,
): Promise<ResultadoSigueIgual> {
  const { data, error } = await servicio
    .rpc("deshacer_sigue_igual", {
      p_reporte_id: reporteId,
      p_usuario_id: vecino.usuarioId,
      p_dispositivo: vecino.dispositivo,
    })
    .single<{ vecinos: number }>()
  if (error) return { success: false, error: mensajeDeError(error) }
  return { success: true, data: { vecinos: data.vecinos, disponibleDesde: null, puntos: 0, deshacible: true } }
}

/**
 * Lee el conteo de varios reportes; los eliminados no vienen en el resultado.
 *
 * @param servicio - Cliente de service_role.
 * @param reportes - Ids de reportes, hasta 100.
 * @param vecino - Cuenta y dispositivo de quien mira; sin ninguno lee solo el conteo.
 */
export async function leerSigueIgual(
  servicio: SupabaseClient,
  reportes: number[],
  vecino: VecinoSigueIgual,
): Promise<Record<number, ConteoSigueIgual>> {
  const { data, error } = await servicio.rpc("estado_sigue_igual", {
    p_reportes: reportes,
    p_usuario_id: vecino.usuarioId,
    p_dispositivo: vecino.dispositivo,
  })
  if (error) throw error
  const filas = (data ?? []) as Array<{ reporte_id: number; vecinos: number; disponible_desde: string | null; deshacible: boolean }>
  return Object.fromEntries(
    filas.map((fila) => [fila.reporte_id, { vecinos: fila.vecinos, disponibleDesde: fila.disponible_desde, deshacible: fila.deshacible }]),
  )
}

/**
 * Quién mira, con la misma regla que la acción: solo una cuenta habilitada cuenta como tal.
 *
 * @param usuario - Usuario de los claims verificados, o `null` sin sesión.
 * @param participacion - Lo que puede hacer.
 * @param dispositivo - Hash del dispositivo.
 */
export function vecinoQueMira(
  usuario: UsuarioDeLectura | null,
  participacion: ParticipacionSigueIgual,
  dispositivo: string | null,
): VecinoSigueIgual {
  return { usuarioId: participacion === "si" ? usuario?.id ?? null : null, dispositivo }
}

/**
 * Qué botones ve la persona. Es solo para la vista: la acción revalida con `auth.getUser()`.
 *
 * @param usuario - Usuario de los claims verificados, o `null` sin sesión.
 * @param rolId - Rol leído de la base.
 */
export function participacionSigueIgual(
  usuario: UsuarioDeLectura | null,
  rolId: number | null,
): ParticipacionSigueIgual {
  if (usuario && esRolOperador(rolId)) return "no"
  if (mostrarParticipacionReparacion(usuario, rolId)) return "si"
  // Una cuenta con sesión que vuelve a /auth rebota acá: lo que falta es confirmar el correo.
  return canParticipateInCommunity(usuario, rolId) ? "confirmar" : "ingresar"
}
