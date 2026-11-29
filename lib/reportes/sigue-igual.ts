/**
 * Reglas y textos de la confirmación rápida «Sigue igual» (#285), compartidos por el servidor
 * y el navegador. Sin acceso a datos.
 */
import { REPORT_STATE_IDS } from "@/lib/authz/catalog"
import { formatearFechaArgentina } from "@/lib/fechas/fecha-base"

/**
 * Qué puede hacer quien mira. «Sigue igual» no pide cuenta; «Está reparado» sí: «si» puede las
 * dos, «ingresar» y «confirmar» necesitan cuenta o correo confirmado para la segunda, y «no» (el
 * operador, que cierra por su cuenta) ninguna.
 */
export type ParticipacionSigueIgual = "si" | "ingresar" | "confirmar" | "no"

/**
 * Conteo de un reporte y desde cuándo puede volver a verificarlo la persona (`null` = ya).
 * `deshacible` es falso si el dispositivo lo verificó con una cuenta y ahora no tiene sesión.
 */
export type ConteoSigueIgual = { vecinos: number; disponibleDesde: string | null; deshacible: boolean }

/** Conteo después de verificar o deshacer, con los puntos que ganó la cuenta. */
export type VerificacionGuardada = ConteoSigueIgual & { puntos: number }

/** Estado completo que necesitan los botones. */
export type EstadoSigueIgual = ConteoSigueIgual & { participacion: ParticipacionSigueIgual }

/** Tope de reportes por consulta, igual que `estado_sigue_igual` en la base. */
export const MAXIMO_REPORTES_SIGUE_IGUAL = 100

/** Acción que la ficha abre desde un enlace; abrirla nunca escribe nada. */
export type AccionRapida = "verificar" | "reparado"

/** Nombres de los estados que ya no aceptan verificaciones. */
const ESTADOS_CERRADOS = ["reparado", "rechazado"]

/**
 * Texto con la cantidad de vecinos que dicen que el problema sigue igual.
 *
 * @param vecinos - Personas distintas que lo verificaron.
 * @returns El texto en singular o plural, o el aviso de que nadie lo verificó.
 */
export function textoVecinos(vecinos: number): string {
  if (vecinos <= 0) return "Todavía nadie lo verificó"
  return vecinos === 1 ? "1 vecino dice que sigue igual" : `${vecinos} vecinos dicen que sigue igual`
}

/**
 * Día y mes en hora argentina, por ejemplo «6 de diciembre».
 *
 * @param fecha - Fecha ISO.
 */
export function diaYMes(fecha: string): string {
  return formatearFechaArgentina(fecha, { day: "numeric", month: "long" })
}

/** Indica si un reporte, por su id de estado, acepta «Sigue igual». */
export function aceptaSigueIgual(estadoId: number | null | undefined): boolean {
  return estadoId === REPORT_STATE_IDS.PENDIENTE || estadoId === REPORT_STATE_IDS.TOMADO_DEFENSORIA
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
