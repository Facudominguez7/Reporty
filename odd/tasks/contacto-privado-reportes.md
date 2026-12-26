# Contacto del autor en una tabla privada

Mover el email y el teléfono que el autor deja al avisar a un organismo desde `public.reportes` a una
tabla que solo lee `service_role`. Referencia: advisory GHSA-7g9m-gm65-3998.

## Specs
- **S1** `anon` y `authenticated` no pueden leer el contacto por ninguna vía de la API.
- **S2** No se pierde ningún contacto ya cargado.
- **S3** La versión publicada de la app sigue pudiendo avisar a los organismos entre la migración y el deploy.
- **S4** El mapa (`reportes_en_zona`) y los listados siguen leyendo `reportes` como antes.
- **S5** «una prueba SQL que confirme que `anon` ya no puede leer el contacto»
- **S6** «dejo las alertas de CodeQL en un PR aparte»

## Tasks
- [x] T1 (tabla privada, redirección y prueba SQL) — S1–S5 — inline — `Risk: item 1 y 2`
- [x] T2 (la app escribe en la tabla privada) — S1, S3 — inline
- [x] T3 (fase 1 en producción, PR y deploy) — S1–S3 — PR #339
- [x] T4 (fase 2 en producción: borrar las columnas viejas) — S1, S4
- [x] T5 (alertas de CodeQL en otro PR) — S6 — PR #340

## Log
- **L1** Pedido original: «mira las security and quality». Respuesta a «¿Avanzo con la fuga primero, incluida una prueba SQL que confirme que `anon` ya no puede leer el contacto, y dejo las alertas de CodeQL en un PR aparte?»: «si».
- **L2** Decisión: tabla privada en vez de permisos por columna, porque `reportes_en_zona` devuelve `SETOF reportes` con los permisos de quien llama y un grant parcial la rompería.
- **L3** Decisión: un trigger transitorio redirige las escrituras de la versión publicada, así el contacto queda privado sin esperar el deploy. La fase 2 lo elimina junto con las columnas.
- **L4** Verificación independiente: S1–S5 pasan. Señaló una carrera (escritura de la app durante la fase 1) que se descartó: su reproducción revertía la migración. Con `commit` real en una base descartable, la escritura espera el bloqueo de `create trigger` y termina en `contactos_reporte`, también si había empezado antes.
- **L5** Fase 1 aplicada en producción el 26/12/2026. La revisión nativa no pudo correr (`managed_assets_outdated`, aunque `sync` informa que no hay nada que actualizar).
- **L6** Fase 2 aplicada en producción el 26/12/2026, con la versión del PR #339 al 100 % del tráfico. Verificado: 55 contactos conservados, columnas viejas eliminadas, `anon` y `authenticated` sin permisos y el mapa público completo.
