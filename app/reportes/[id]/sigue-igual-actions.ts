"use server"

import { cookies, headers } from "next/headers"
import { isAuthSessionMissingError, type AuthError } from "@supabase/supabase-js"
import { z } from "zod"

import { esRolOperador, getUserRoleContext } from "@/lib/authz/roles"
import { hashDeRed, leerDispositivo, obtenerOCrearDispositivo } from "@/lib/reportes/dispositivo.server"
import { OPINIONES_SIGUE_IGUAL, type OpinionSigueIgual } from "@/lib/reportes/sigue-igual"
import { puedeInformarReparacion } from "@/lib/use-cases/reportes/evidencia-reparacion"
import {
  MENSAJE_CUENTA_SIGUE_IGUAL,
  deshacerSigueIgualWorkflow,
  registrarSigueIgualWorkflow,
  type ResultadoSigueIgual,
  type VecinoSigueIgual,
} from "@/lib/use-cases/reportes/sigue-igual.server"
import { createAdminClient } from "@/utils/supabase/admin"
import { createClient } from "@/utils/supabase/server"

const esquemaReporteId = z.number().int().positive()
const esquemaOpinion = z.enum(OPINIONES_SIGUE_IGUAL)

/** Distingue no tener sesión vigente de una falla transitoria de Supabase Auth. */
function noHaySesion(error: AuthError): boolean {
  return isAuthSessionMissingError(error) || [400, 401, 403, 404].includes(error.status ?? 0)
}

/**
 * Valida el id y quién verifica, y recién entonces ejecuta con service_role. Una cuenta
 * habilitada verifica como tal; sin sesión, como invitado o con el correo sin confirmar cuenta el
 * dispositivo. El operador no verifica.
 */
async function conVecino(
  reporteId: number,
  dispositivoDe: (almacen: Awaited<ReturnType<typeof cookies>>) => string | null,
  ejecutar: (id: number, vecino: VecinoSigueIgual) => Promise<ResultadoSigueIgual>,
): Promise<ResultadoSigueIgual> {
  const id = esquemaReporteId.safeParse(reporteId)
  if (!id.success) return { success: false, error: "Reporte inválido." }
  try {
    const supabase = await createClient()
    const { data: { user }, error: errorSesion } = await supabase.auth.getUser()
    // Una falla de Auth no es «sin sesión»: el operador escribiría y la cuenta votaría sin su punto.
    if (errorSesion && !noHaySesion(errorSesion)) throw errorSesion
    const rol = user ? await getUserRoleContext(supabase, user.id) : null
    // Sin el rol no se sabe si es un operador: no se escribe.
    if (rol?.error || (user && esRolOperador(rol?.data?.roleId))) return { success: false, error: MENSAJE_CUENTA_SIGUE_IGUAL }
    const almacen = await cookies()
    const usuarioId = user && puedeInformarReparacion(user, rol?.data?.roleId) ? user.id : null
    // La cuenta guarda también su dispositivo: si cierra sesión sigue siendo el mismo vecino.
    return await ejecutar(id.data, { usuarioId, dispositivo: dispositivoDe(almacen) })
  } catch (error) {
    console.error("Error en «Sigue igual»:", error)
    return { success: false, error: "No pudimos guardar tu verificación. Probá de nuevo." }
  }
}

/**
 * Registra lo que dice un vecino (#285). «Sigue igual» vale con o sin cuenta, y una cuenta gana 1
 * punto en reportes ajenos. «Está reparado» es un aviso sin foto, solo sin cuenta, que nunca
 * cierra el reporte.
 *
 * @param reporteId - Reporte que la persona está viendo.
 * @param opinion - Lo que dice.
 */
export async function registrarSigueIgualAction(reporteId: number, opinion: OpinionSigueIgual = "igual"): Promise<ResultadoSigueIgual> {
  const valida = esquemaOpinion.safeParse(opinion)
  if (!valida.success) return { success: false, error: "Opción inválida." }
  return conVecino(reporteId, obtenerOCrearDispositivo, async (id, vecino) =>
    registrarSigueIgualWorkflow(createAdminClient(), id, vecino, hashDeRed(await headers()), valida.data))
}

/**
 * Deshace la verificación vigente de la cuenta o el dispositivo.
 *
 * @param reporteId - Reporte verificado.
 */
export async function deshacerSigueIgualAction(reporteId: number) {
  return conVecino(reporteId, leerDispositivo, (id, vecino) => deshacerSigueIgualWorkflow(createAdminClient(), id, vecino))
}
