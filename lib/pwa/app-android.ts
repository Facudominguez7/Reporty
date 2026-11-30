/**
 * Detección de la app Android (TWA): Chrome abre la página con el paquete de la app como referrer.
 */

/** Paquete publicado en Google Play (`android/twa/twa-manifest.json`). */
const PAQUETE_APP = "com.reporty.app"

/** sessionStorage: la página se abrió desde la app. */
const CLAVE_APP_ANDROID = "reporty_app_android"

/**
 * Indica si la página corre dentro de la app Android. Lo recuerda en la sesión, porque el referrer
 * cambia al recargar o al volver del ingreso.
 *
 * @param referrer - `document.referrer`.
 * @param almacen - `sessionStorage` (inyectable en pruebas).
 */
export function detectarAppAndroid(referrer: string, almacen: Pick<Storage, "getItem" | "setItem">): boolean {
  const origen = `android-app://${PAQUETE_APP}`
  const abiertaPorApp = referrer === origen || referrer.startsWith(`${origen}/`)
  try {
    if (abiertaPorApp) almacen.setItem(CLAVE_APP_ANDROID, "1")
    return abiertaPorApp || almacen.getItem(CLAVE_APP_ANDROID) === "1"
  } catch {
    // Sin almacenamiento solo se conoce el referrer.
    return abiertaPorApp
  }
}
