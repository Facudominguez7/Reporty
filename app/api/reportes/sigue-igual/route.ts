/**
 * GET /api/reportes/sigue-igual?ids=1,2,3: cuántos vecinos dicen que cada reporte sigue igual y
 * qué puede hacer la persona (#285). Lo piden las tarjetas del listado y el popup del mapa, que
 * salen de respuestas compartidas. Depende de la sesión y del dispositivo, así que no se cachea. Nunca escribe.
 */
import { NextRequest, NextResponse } from "next/server"

import { obtenerUsuarioDeLectura } from "@/lib/auth/usuario-de-lectura"
import { getUserRoleContext } from "@/lib/authz/roles"
import { leerDispositivo } from "@/lib/reportes/dispositivo.server"
import { MAXIMO_REPORTES_SIGUE_IGUAL } from "@/lib/reportes/sigue-igual"
import { leerSigueIgual, participacionSigueIgual, vecinoQueMira } from "@/lib/use-cases/reportes/sigue-igual.server"
import { createAdminClient } from "@/utils/supabase/admin"
import { createClient } from "@/utils/supabase/server"

const SIN_CACHE = { "Cache-Control": "private, no-store" }

/** Lee `ids` como enteros positivos distintos; `null` si alguno es inválido o son demasiados. */
function leerIds(valor: string | null): number[] | null {
  const partes = (valor ?? "").split(",")
  if (partes.length > MAXIMO_REPORTES_SIGUE_IGUAL || !partes.every((parte) => /^[1-9]\d{0,14}$/.test(parte))) return null
  return [...new Set(partes.map(Number))]
}

/**
 * Devuelve `{ participacion, reportes }`, con los reportes visibles indexados por id.
 *
 * @param request - Pedido con `ids` separados por comas.
 */
export async function GET(request: NextRequest) {
  const ids = leerIds(request.nextUrl.searchParams.get("ids"))
  if (!ids) return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400, headers: SIN_CACHE })

  try {
    const supabase = await createClient()
    const usuario = await obtenerUsuarioDeLectura(supabase)
    const rol = usuario ? await getUserRoleContext(supabase, usuario.id) : null
    const participacion = participacionSigueIgual(usuario, rol?.data?.roleId ?? null)
    const vecino = vecinoQueMira(usuario, participacion, leerDispositivo(request.cookies))
    const reportes = await leerSigueIgual(createAdminClient(), ids, vecino)
    return NextResponse.json({ participacion, reportes }, { headers: SIN_CACHE })
  } catch (error) {
    console.error("Error en API /api/reportes/sigue-igual:", error)
    return NextResponse.json({ error: "No pudimos leer las verificaciones" }, { status: 500, headers: SIN_CACHE })
  }
}
