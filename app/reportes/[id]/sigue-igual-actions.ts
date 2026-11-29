"use server"

import { z } from "zod"

import { getUserRoleContext } from "@/lib/authz/roles"
import { puedeInformarReparacion } from "@/lib/use-cases/reportes/evidencia-reparacion"
import {
  MENSAJE_CUENTA_SIGUE_IGUAL,
  deshacerSigueIgualWorkflow,
  registrarSigueIgualWorkflow,
  type ResultadoSigueIgual,
} from "@/lib/use-cases/reportes/sigue-igual.server"
import { createAdminClient } from "@/utils/supabase/admin"
import { createClient } from "@/utils/supabase/server"

const esquemaReporteId = z.number().int().positive()

/** Valida el id y la sesión con Supabase Auth, y recién entonces ejecuta con service_role. */
async function conCuentaHabilitada(
  reporteId: number,
  ejecutar: typeof registrarSigueIgualWorkflow,
): Promise<ResultadoSigueIgual> {
  const id = esquemaReporteId.safeParse(reporteId)
  if (!id.success) return { success: false, error: "Reporte inválido." }
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "Tenés que iniciar sesión para verificar un reporte." }
    const { data: contextoRol, error } = await getUserRoleContext(supabase, user.id)
    if (error || !puedeInformarReparacion(user, contextoRol?.roleId)) {
      return { success: false, error: MENSAJE_CUENTA_SIGUE_IGUAL }
    }
    return await ejecutar(createAdminClient(), id.data, user.id)
  } catch (error) {
    console.error("Error en «Sigue igual»:", error)
    return { success: false, error: "No pudimos guardar tu verificación. Probá de nuevo." }
  }
}

/**
 * Registra que el reporte sigue igual (#285).
 *
 * @param reporteId - Reporte que la persona está viendo.
 */
export async function registrarSigueIgualAction(reporteId: number) {
  return conCuentaHabilitada(reporteId, registrarSigueIgualWorkflow)
}

/**
 * Deshace la verificación vigente de la persona.
 *
 * @param reporteId - Reporte verificado.
 */
export async function deshacerSigueIgualAction(reporteId: number) {
  return conCuentaHabilitada(reporteId, deshacerSigueIgualWorkflow)
}
