/**
 * Reglas y textos de la confirmación rápida «Sigue igual» (#285), compartidos por el servidor
 * y el navegador. Sin acceso a datos.
 */
import { REPORT_STATE_IDS } from "@/lib/authz/catalog"
import { formatearFechaArgentina } from "@/lib/fechas/fecha-base"

/**
 * Qué puede hacer quien mira. «Sigue igual» no pide cuenta. «Está reparado» es una foto para «si»
 * y un aviso de un toque para «ingresar» y «confirmar», que necesitan cuenta o correo confirmado
 * para la foto. «no» (el operador, que cierra por su cuenta) no puede ninguna.
 */
export type ParticipacionSigueIgual = "si" | "ingresar" | "confirmar" | "no"

/** Lo que dice un vecino: cuenta la última de cada uno. «reparado» es el aviso sin foto. */
export const OPINIONES_SIGUE_IGUAL = ["igual", "reparado"] as const
export type OpinionSigueIgual = (typeof OPINIONES_SIGUE_IGUAL)[number]

/**
 * Conteos de un reporte, la opinión vigente de la persona y desde cuándo puede volver a verificarlo la persona (`null` = ya).
 * `deshacible` es falso si el dispositivo lo verificó con una cuenta y ahora no tiene sesión.
 */
export type ConteoSigueIgual = {
  vecinos: number
  reparados: number
  opinion: OpinionSigueIgual | null
  disponibleDesde: string | null
  deshacible: boolean
}

/** Lo que se lee de un reporte: el conteo y si hay una foto de reparación para confirmar. */
export type LecturaSigueIgual = ConteoSigueIgual & { fotoEnVerificacion: boolean }

/** Conteo después de verificar o deshacer, con los puntos que ganó la cuenta. */
export type VerificacionGuardada = ConteoSigueIgual & { puntos: number }

/** Estado completo que necesitan los botones. */
export type EstadoSigueIgual = LecturaSigueIgual & { participacion: ParticipacionSigueIgual }

/** Tope de reportes por consulta, igual que `estado_sigue_igual` en la base. */
export const MAXIMO_REPORTES_SIGUE_IGUAL = 100

/** Acción que la ficha abre desde un enlace; abrirla nunca escribe nada. */
export type AccionRapida = "verificar" | "reparado"

/** Nombres de los estados que ya no aceptan verificaciones. */
const ESTADOS_CERRADOS = ["reparado", "rechazado"]

/**
 * Texto con cuántos vecinos dicen que el problema sigue igual y cuántos que está reparado.
 *
 * @param conteo - Personas distintas según su última opinión.
 * @returns El texto en singular o plural, o el aviso de que nadie lo verificó.
 */
export function textoVecinos({ vecinos, reparados }: Pick<ConteoSigueIgual, "vecinos" | "reparados">): string {
  if (vecinos <= 0 && reparados <= 0) return "Todavía nadie lo verificó"
  const dice = (cantidad: number) => (cantidad === 1 ? "dice" : "dicen")
  const sujeto = (cantidad: number) => `${cantidad} ${cantidad === 1 ? "vecino" : "vecinos"} ${dice(cantidad)}`
  if (vecinos <= 0) return `${sujeto(reparados)} que está reparado`
  const igual = `${sujeto(vecinos)} que sigue igual`
  return reparados > 0 ? `${igual} · ${reparados} ${dice(reparados)} que está reparado` : igual
}

/**
 * Indica si «Está reparado» es un aviso de un toque: sin cuenta habilitada, en un
 * reporte Pendiente y sin una foto en verificación.
 *
 * @param estado - Estado de la persona.
 * @param aceptaReparacion - El reporte está Pendiente.
 */
export function avisaReparadoSinFoto(estado: EstadoSigueIgual | null, aceptaReparacion: boolean): boolean {
  return aceptaReparacion && !estado?.fotoEnVerificacion && (estado?.participacion === "ingresar" || estado?.participacion === "confirmar")
}

/** Agradecimiento según lo que dijo la persona. */
export function agradecimiento(opinion: OpinionSigueIgual | null): string {
  return opinion === "reparado" ? "Gracias por avisar" : "Gracias por verificarlo"
}

/** Resumen de lo que ya dijo la persona, en sus próximas visitas. */
export function textoYaOpino(opinion: OpinionSigueIgual | null): string {
  return opinion === "reparado" ? "Ya avisaste que está reparado" : "Ya dijiste que sigue igual"
}

/**
 * Día y mes en hora argentina, por ejemplo «6 de diciembre».
 *
 * @param fecha - Fecha ISO.
 */
export function diaYMes(fecha: string): string {
  return formatearFechaArgentina(fecha, { day: "numeric", month: "long" })
}

/** Estados que admiten «Sigue igual», también usados para la búsqueda cercana. */
export const ESTADOS_SIGUE_IGUAL: readonly number[] = [REPORT_STATE_IDS.PENDIENTE, REPORT_STATE_IDS.TOMADO_DEFENSORIA]

/** Indica si un reporte, por su id de estado, acepta «Sigue igual». */
export function aceptaSigueIgual(estadoId: number | null | undefined): boolean {
  return estadoId != null && ESTADOS_SIGUE_IGUAL.includes(estadoId)
}

/** Igual que `aceptaSigueIgual`, para las vistas que solo conocen el nombre del estado. */
export function aceptaSigueIgualPorNombre(estado: string): boolean {
  return estado !== "" && !ESTADOS_CERRADOS.includes(estado.trim().toLowerCase())
}

/** Solo un reporte Pendiente acepta una foto de reparación nueva. */
export function aceptaReparacionPorNombre(estado: string): boolean {
  return estado.trim().toLowerCase() === "pendiente"
}

/**
 * Enlace a la ficha que abre una acción rápida. Sirve para tarjetas, mapa y notificaciones.
 *
 * @param reporteId - Reporte.
 * @param accion - Hoja que abre la ficha.
 * @param returnTo - Listado al que vuelve la ficha, si corresponde.
 */
export function enlaceAccionRapida(reporteId: number, accion: AccionRapida, returnTo?: string): string {
  const parametros = new URLSearchParams(returnTo ? { returnTo, accion } : { accion })
  return `/reportes/${reporteId}?${parametros.toString()}`
}

/** Lee el parámetro `accion` de la ficha; cualquier otro valor se ignora. */
export function leerAccionRapida(valor: string | null): AccionRapida | null {
  return valor === "verificar" || valor === "reparado" ? valor : null
}

/** Enlace de ingreso que después vuelve a la ruta interna indicada. */
export function enlaceIngresar(destino: string): string {
  return `/auth?next=${encodeURIComponent(destino)}`
}
