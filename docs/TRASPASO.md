# Traspaso de sesión (actualizado 2026-11-08)

Nota para retomar Conidolly en una sesión nueva. Leer entera antes de tocar nada.

## Qué es esto

- **`~/Projects/estudio-coni`** (repo privado `WAV-WaAreVision/estudio-coni`, rama `main`): la app **Conidolly** (Next.js 16, Supabase, Trigger.dev v4). Coni del Rosario aprueba y publica los reels de su avatar IA con dos puertas humanas.
- **`~/Projects/conidolly-ingesta`** (repo privado `WAV-WaAreVision/conidolly-ingesta`, rama `main`): app aparte para subir material (Soy Coni / Soy WAV), con las pantallas Materiales, Autores, Temas y Semana. Misma base, R2 y Trigger.
- **`~/Projects/coni-heygen`** (rama `contenido/banco-ideas`, sin push): diseño original, curso, `coni.config.json`, modelo de costos.
- Modo de trabajo con Federico: rápido; **subagent-driven development** (un implementador Sonnet por tarea + revisión con `caveman:cavecrew-reviewer`, spec primero y calidad después, y una revisión final Opus por fase); respuestas en **caveman**; mirroring (Orden/Alcance/Supuestos) antes de órdenes no triviales; merge local a `main` con `--no-ff`; push y producción solo cuando Federico lo pide.

## Producción (todo vivo)

| Pieza | Dónde |
|---|---|
| App | **https://conidolly.vercel.app** (Vercel Hobby, equipo `federico-1787s-projects`, proyecto `estudio-coni`). **Cada merge a `main` se publica solo en producción** (Vercel conectado al repo; los PR generan vistas previas que usan staging, rama de Supabase `omvvgywjyuoqjjfpbpsy` con datos de prueba: ver `docs/staging.md`). Por eso una migración se aplica con `supabase db push` **antes** del merge que la usa. **Después de cada merge, comprobar que existe el deploy de producción de ese commit** (`gh api "repos/WAV-WaAreVision/estudio-coni/commits/<sha>/statuses"` o `vercel ls`): el 16-12-2026 el merge de #176 nunca llegó a Vercel (sin estado ni deploy cancelado; el aviso de GitHub se perdió) y producción siguió con la versión anterior hasta un deploy a mano, que necesita el OK de Federico. Deploy a mano, si hace falta: `vercel deploy --prod --yes` desde la raíz con `main` limpia (CLI 65 o más nueva). |
| Ingesta | **https://conidolly-ingesta.vercel.app** (proyecto Vercel `conidolly-ingesta`, mismo equipo; deploy igual, a mano). |
| Base | Supabase `estudio-coni`, ref `mvfytttfxmzzjajecsch`, sa-east-1. Migraciones aplicadas hasta **`20261230000100`** (la `20261230000100` son los lotes, las huellas de archivo y los repetidos, 8a-1; la `20261229000100` son los pares de debate, 2a; la `20261228000100` conserva el corte de «Territorio nuevo» al aplicar otro modelo de vectores, #179; la `20261223000100` son las colecciones del buscador, 1-C; las `20261222000100` a `300` son los filtros compartidos, las conexiones nuevas y la perilla del buscador, 1-B; las `20261221000100` y `200` son el buscador y su registro, 1-A; las `20261219000100`, `150` y `200` son el ritmo, las anclas, el peso del interés y las preguntas que se apagan, 3c; las `20261218000100`, `150` y `200` son la adivinanza de interés, el «acerté» y las preguntas semanales, 3b; las `20261217000100` y `200` son el interés por tema y red, 3a; las `20261208000600` a `800` son las sugerencias del Taller, 21b; las `20261208000100` a `500`, el Taller de combinaciones, 21a; la `20261113000100` es la guía v5 con el cierre «Soy Constanza del Rosario.», A8, 10-11-2026; las `20261112000100` a `500` son las fusiones con registro y deshacer, #22; la `20261111000200`: el modelo de vectores y los umbrales pasan a ser datos, `calibraciones_de_parecido`, con prueba, aplicar y revertir, #19, 09-11-2026; la `20261110000200` borra `recordatorios_linkedin`, #125; la `20261110000100` es el importador del Excel de LinkedIn, #124). `supabase/pendientes/20261003000350_borrar_vinculos.sql` sigue sin aplicar (a propósito). |
| Tareas | Trigger.dev org WAV, proyecto **`proj_spcwrflbtedwehbvsmhv`** (estudio-coni), versión **`20261228.2`** (desde la `20261228.2`, del 28-12-2026, la tarea `procesar-material-de-lote`, cambio 8a-1, #27; desde la `20261228.1`, del 28-12-2026, las tareas manuales `probar-debates` y `borrar-pares-de-debate` y el paso nocturno `debates`, que parte apagado, cambio 2a, #26; desde la `20261221.1`, del 21-12-2026, el mantenimiento nocturno suma el paso `busquedas` después de `huella`, que borra las búsquedas y las frases guardadas de más de 365 días y anota el borrado, cambio 1-A, #28; desde la `20261219.1`, del 19-12-2026, el motor semanal ordena «Qué subir después» por el interés vigente con su peso y marca el interés más fuerte, cambio 3c, #25; desde la `20261216.1`, del 16-12-2026, el respaldo que se congela al producir un reel o un carrusel lleva el evento de cada afirmación, cambio 5d-2, #20; desde la `20261215.1`, del 15-12-2026, YouTube se procesa solo con la transcripción pegada con sus marcas de tiempo, separada por orador con los nombres que da la descripción del video, y la transcripción con Gemini de 5c ya no corre, #166; desde la `20261214.1`, del 14-12-2026, las tres tareas manuales de 5e: `probar-atribucion`, `aplicar-atribucion` y `revertir-atribucion`, que atribuyen minuto y orador a las afirmaciones del simposio leyendo los subtítulos de YouTube, #20; desde la `20261213.1`, del 13-12-2026, la transcripción de YouTube con Gemini y los nombres en pantalla de 5c; desde la `20261209.1`, del 09-12-2026, un reintento desde el subtitulado ya no reserva otra vez el video de HeyGen y confirma la reserva abierta de un intento anterior, #144; desde la `20261208.4`, del 08-12-2026, la producción, el carrusel y el acortado sueltan la reserva de la ronda sin cobro ante toda falla que no sea un rechazo, un tiempo agotado se anota como posible cobro y el barrido de 24 h ya no deja la marca de rechazo, #153; desde la `20261208.3`, lo que Claude cobra por una respuesta inservible en la producción, el carrusel, el acortado y la lectura de imágenes queda anotado, y las tareas no reintentan una respuesta cobrada, #151; desde la `20261208.2`, todo paso pagado con Claude anota lo cobrado por una respuesta inservible, #147; desde la `20261208.1`, del 08-12-2026, la tarea `taller-combinar` del Taller, 21a; 21b no cambió Trigger; desde la `20261110.2`, del 10-11-2026, las instrucciones a Claude ya no dicen «sexóloga» y el guion cierra con «Soy Constanza del Rosario.», A8; desde la `20261110.1`, la fusión nocturna pide tres veredictos (mismo, parte de, distintos), aplica sola las claras y deja las delicadas como propuesta para Coni, #22; desde la `20261109.2`, del 09-11-2026, los temas, la fusión y el motor leen sus umbrales de la calibración vigente, todo vector sale con el modelo vigente, y hay tres tareas manuales: `probar-modelo-de-huellas`, `aplicar-modelo-de-huellas` y `revertir-modelo-de-huellas`; desde la `20261109.1`, del 09-11-2026, el mantenimiento nocturno ya no le manda a WAV el correo semanal de los números de LinkedIn: Coni sube el Excel e Inicio se lo recuerda (#124); desde la `20261108.4`, del 08-11-2026, `metricas-diarias` le manda a WAV un correo cada mañana mientras Métricas diga que ningún reel tiene números (#111); desde la `20261108.3`, del 08-11-2026, `mantenimiento-frecuente` suma el paso `corridas_muertas` después de `abandonados`, que devuelve con motivo «Toca Reintentar» los materiales en `procesando` cuya corrida lleva más de 2 h (#114); desde la `20261108.2`, del 08-11-2026, ninguna `*_BASE_URL` ni `R2_ENDPOINT` se acepta dentro de Trigger (#112); desde la `20261108.1`, del 08-11-2026, `mantenimiento-frecuente` suma el paso `abandonados` después de `borrado`, que borra fila y carpeta de R2 de los materiales que llevan más de 6 h en cola sin confirmar (#63); desde la `20261107.3`, del 07-11-2026, las tareas abren una pausa de proveedor ante un error de pago, saldo o llave de ElevenLabs, HeyGen, Claude o Voyage, y `mantenimiento-frecuente` parte con el paso `pausas`, que chequea cada pausa abierta y la cierra; desde la `20261107.2`, del 07-11-2026, `motor-manual` corre la semana que validó «Proponer ahora» en vez de recalcularla al arrancar; desde la `20261107.1`, del 07-11-2026, `procesar-material` ya no se detiene a confirmar el costo: anota el estimado de todo material y sigue, y lo frena solo el límite duro; desde la `20261106.1`, del 06-11-2026, `mantenimiento-frecuente` parte con el paso `borrado`, que borra de verdad lo marcado hace más de un minuto y sus carpetas de R2, y `procesar-material` se detiene ante un material marcado; con Chromium para `armar-carrusel`; desde el 01-11-2026 el mantenimiento nocturno corre `huella` antes de `respaldo` y el aviso de revisión anual; desde la `20261102.1` el motor y las fusiones respetan sus interruptores y las tareas entienden el límite duro). Deploy: `TRIGGER_PROJECT_REF=proj_spcwrflbtedwehbvsmhv pnpm dlx trigger.dev@4.6.4 deploy --env prod --skip-update-check` (antes `pnpm install`). |
| Videos y archivos | Cloudflare R2, bucket privado `estudio-coni`, con CORS para la ingesta. |
| Correo | Resend, remitente `Conidolly <avisos@wearevision.cl>`. |
| Usuarios | `federico@wearevision.cl` = cuenta de **Coni** (para probar). `hola@wearevision.cl` = mantenedor. Al lanzar: la cuenta de Coni vuelve a `constanzadelrosario@gmail.com` y `CORREO_CONI` a ese correo. |
| Meta | Instagram **sin conectar a propósito**; rige el modo "subir a mano". |
| Guía para Coni | Artifact privado https://claude.ai/artifact/SLsDP9jQeGJ1vSjQwBQeL9. |

Llaves: nunca leerlas ni imprimirlas, tampoco en la terminal de Federico. Las carga Federico **desde la Terminal de macOS** (pegadas en la terminal de la app de Claude quedaron inválidas dos veces). Después de cambiar una llave: redeploy y verificar con una llamada real, no confiar en "updated".

## Lo que está hecho

- Planes 1 a 6, Plan A (editor y voz), Plan B1 (ingesta) y B2 en producción.
- **C1, base de conocimiento** (spec `docs/superpowers/specs/2026-10-03-conidolly-base-de-conocimiento-design.md`, plan `docs/superpowers/plans/2026-10-03-c1-base-de-conocimiento.md`): autores con alias, roles de material, afirmaciones con cita textual y vector Voyage `voyage-3.5`, temas que se organizan solos (promedio de enlaces, umbral 0.80; calibración en `docs/superpowers/notas/calibracion-c1.md`). En prod: 5 materiales, 385 afirmaciones, 41 temas.
- **C2, motor semanal** (plan `docs/superpowers/plans/2026-10-03-c2-motor-semanal.md`): domingo 20:00 (America/Santiago) más "Proponer ahora" en la pantalla Semana de la ingesta. Elige cruces entre pilares sin IA, Opus escribe teorías en tandas de 3 cruces (cliente propio, 180 s, sin reintentos; `maxDuration` 900), hasta 10 ideas por semana al banco con "Por qué" y descarte con motivo; archiva a las 6 semanas. Primera corrida real (2026-10-03): 8 teorías, 10 ideas, **US$ 0.40**, 3 min.
- Banco viejo de 126 ideas borrado; respaldo en `respaldos/ideas-banco-2026-10-03.json` (excluido de git).
- Arreglos del 2026-10-03: descartar una pieza en error ya funciona; el mensaje de HeyGen sin créditos dice que hay que recargar.
- **Llave de Trigger de Conidolly corregida** (2026-10-03): desde el 1 de octubre apuntaba al proyecto "WAV Ingest v2", así que todo partía 15 a 25 min tarde por la red del mantenimiento. Los 10 runs huérfanos de allá se cancelaron.
- **Aprobar, grabar la voz y grabar el video en tres pasos** (spec `docs/superpowers/specs/2026-10-04-conidolly-aprobar-voz-video-design.md`, plan `docs/superpowers/plans/2026-10-04-aprobar-voz-video.md`, en producción desde 2026-10-04, merge `c6d7d70`): aprobar la puerta 1 ya no gasta nada y deja la pieza en `guion_aprobado`; "Grabar voz" la pasa a `grabando_voz` y corre la tarea `grabar-voz` (ElevenLabs, máquina `small-1x`, cola propia); "Grabar video" arma el render con esa voz. La voz se guarda por texto (`voces/<pieza>/t-<huella>-<toma>.mp3`), así que el mismo guion con la misma voz no se paga dos veces, y el render solo acepta una voz que sea toma del guion aprobado (o la clave antigua de esa misma aprobación). Las pantallas se refrescan solas mientras la pieza trabaja (Guion 4 s, Inicio 8 s). Los saldos de ElevenLabs (caracteres) y de la billetera de API de HeyGen se ven junto a los botones y en Ajustes; si no se pueden leer, no bloquean nada. Mantenimiento: devuelve las voces trabadas (15 min) y solo confirma una reserva de voz cuando existe la voz. Detalle de despliegue en la sección "Production checklist" del plan.
- **La voz en la puerta 1 y el video que parte solo** (spec `docs/superpowers/specs/2026-10-15-conidolly-voz-en-la-puerta-1-design.md`, plan `docs/superpowers/plans/2026-10-15-voz-en-la-puerta-1.md`, en producción desde el 16-10-2026): **dos visitas por pieza**. El escritor entrega el guion con la voz de Coni (si ElevenLabs o el tope fallan, llega sin voz y con «No pude preparar tu voz. Vuelve a intentarlo con Preparar mi voz.»). Editar el guion vuelve a pedir la voz en la misma acción (volver a un texto anterior reusa su toma); editar solo el texto de la publicación o el de LinkedIn no la toca. En la puerta 1 Coni escucha su voz completa y firma con «Desliza para aprobar y grabar»: la firma aprueba guion y voz y deja la pieza en `en_render`, y `grabar-pieza` parte con 10 s de retraso. **Regla de gasto:** ningún video sin la firma de Coni; la voz (unos US$ 0,20) es un borrador barato que se hace con el guion y cuenta para el tope. **Ventana para deshacer:** 8 s («Firmaste. Grabo el video en 8 s.» con «Deshacer»). **El render reclama la pieza antes de gastar:** `grabar-pieza` espera la ventana más 2 s de margen, vuelve a leer la pieza y comprueba que sigue en `en_render` con el mismo `intento` (el deshacer lo sube) y la misma firma; solo entonces reserva el gasto (la clave lleva el intento) y llama a HeyGen, así que un deshacer o una segunda firma nunca pagan HeyGen dos veces. `grabar_video` y `reabrir_guion` ya no existen; `guion_aprobado` quedó inalcanzable (el enum no se puede borrar). Migraciones `20261016000200` (la voz antes de la firma) y `20261016000210` (sin aviso de «guion listo» por la ida y vuelta de la voz o por un deshacer de Coni), aplicadas el 16-10-2026.
- **C3, fuentes en el guion** (plan `docs/superpowers/plans/2026-10-03-c3-fuentes-en-el-guion.md`, en producción): el guion de una idea del motor recibe su teoría y afirmaciones como inspiración, sin nombres de autores; avisos `copia_de_fuente` (8+ palabras de una cita ajena) y `nombra_autor` (nombre completo o apellido de persona); el respaldo se congela en `piezas.respaldo` y entra al hash de la puerta 1 (fórmula 3).
- **Extracción tolerante** (2026-10-04): el SDK de Anthropic saca los `enum` del JSON schema (quedan solo en la descripción), así que la API no los fuerza. Los enums de afirmaciones, ideas y teorías se normalizan; evidencia desconocida cuenta como "opinion". "Mentora de éxito" (Carmen) quedó lista con 581 afirmaciones.
- **Voz con Eleven v4** (2026-10-04, en `ajustes.produccion.elevenlabs`): `model_id` `eleven_v4` y solo `stability` 0.5 (Natural). Antes: `eleven_multilingual_v2` con estabilidad 0.5, similitud 0.75, estilo 0, refuerzo y velocidad 1. A Federico le gustó: suena con inflexiones. La estimación de costo de voz aún usa la tarifa por carácter de v2.
- **Marcas de tono** (plan `2026-10-04-etiquetas-de-emocion`, en rama `feat/etiquetas-de-emocion`, sin desplegar): el guion trae 3 a 6 marcas `[warm]`... de una lista cerrada (`lib/dominio/etiquetas.ts`). Llegan a ElevenLabs solo con `eleven_v3*`/`eleven_v4*`; nunca a subtítulos, texto de la publicación, conteos ni revisión de Claude. Sin mayúsculas de énfasis: solo puntos suspensivos y `[pause]`. En el texto de la publicación solo bloquea una marca de la lista; otro texto entre corchetes sigue como antes. Puerta 1 incluye las marcas; la huella de voz hashea el texto enviado.
- **Rediseño «Calma suiza»** (2026-10-05, reemplazado por Soft UI v6 el 17-10-2026): Geist, neutros cálidos, frambuesa `#a8285a` como único resaltado (errores y avisos incluidos), solo modo claro, botón «Aprobar» además del deslizador, cuentas en `/ajustes/cuentas`, referencias visuales en `tests/e2e/visual.spec.ts`.
- **Soft UI v6** (spec `docs/superpowers/specs/2026-10-16-conidolly-soft-ui-design.md`, plan `docs/superpowers/plans/2026-10-16-soft-ui.md`, merge `883c5ab`, en producción desde el 17-10-2026, deploy `estudio-coni-delw36045`; critique 27/40 con dos críticos, detector 0): paleta gris neutro (piedra `#ebebea`, tinta `#262626`, magenta `#b5137a` solo para errores, frambuesa `#a8285a` solo para firmar), el relieve significa que se toca, texto sobre el cuerpo de iOS (17 px fuera del iPhone). Un solo control de firma: deslizar, o tocar para armar y tocar otra vez; el botón «Aprobar» ya no existe. Letra grande: el script de `<head>` (`lib/diseno/letra.ts`) pone `data-letra="grande"` en `<html>` cuando caben menos de 18 rem a lo ancho, y la barra de firma y la de secciones pasan al final de la página. Capturas: 32 en `tests/e2e/visual.spec.ts-snapshots/`; para regenerarlas, `pnpm test:e2e tests/e2e/visual.spec.ts`, revisar cada diff en `pnpm exec playwright show-report` y repetir con `--update-snapshots`. La hoja contra v6: `VISUAL_FINALES=<carpeta> pnpm test:e2e tests/e2e/visual.spec.ts` y `VISUAL_FINALES=<carpeta> pnpm comparar`.
- **LinkedIn como destino a mano** (2026-10-06, en producción; spec `docs/superpowers/specs/2026-10-06-conidolly-linkedin-design.md`): texto propio de LinkedIn escrito y revisado con las reglas de `~/Projects/coni-heygen/reports/Marca personal en LinkedIn.md`, destinos elegidos en la puerta 2 (fórmula 2), subir a mano y marcar por red, «Dónde se publica» en Ajustes. Fase 2 (publicación directa por la API) en la sección «LinkedIn fase 2».
- **Pilares de LinkedIn y fuentes visibles, parte 1** (spec `docs/superpowers/specs/2026-10-17-conidolly-logica-design.md`, plan `docs/superpowers/plans/2026-10-17-pilares-linkedin.md`, merge `9a1afed`, en producción desde el 17-10-2026: base, Trigger `20261017.1`, ingesta y app; la reclasificación con CSV queda pendiente): pilares como datos en `categorias` (`lib/datos/pilares.ts` es el único lector; test que prohíbe slugs en el código), `ideas.pilar` con FK y trigger de pilar activo, ideas del banco de pilares viejos descartadas con `pilar_retirado`, `materiales.anio` (lo llena WAV en Studio), línea «Fuente:» en la tarjeta y la puerta 1, LinkedIn cita y la publicación de Instagram lleva la línea, emojis numerados bloquean, guía editorial v2 como migración, `pnpm reclasificar:pilares` (CSV para WAV, `--aplicar`). Migraciones aplicadas el 17-10-2026: `20261017000100` (pilares como datos), `20261017000105` (ideas con pilar de datos), `20261017000110` (fuente en el respaldo) y `20261017000120` (guía editorial de LinkedIn). Ingesta: merge `ad86f8d` (filtro de Temas sin categorías inactivas). coni-heygen: merge `d083078` en main (línea editorial). Reclasificación aplicada el 17-10-2026 (19 elementos, US$ 0,023; el estimado se queda corto en ~1,6x). Pendiente: smoke con la cuenta de Federico.
- **Gasto honesto de la voz, parte 2** (spec `docs/superpowers/specs/2026-10-17-conidolly-logica-design.md`, decisiones 11 a 14; plan `docs/superpowers/plans/2026-10-17-voz-sin-doble-cobro.md`, merge `e54300e`, en producción desde el 17-10-2026: base `20261017000200`/`210`, Trigger `20261017.2` y app): `generarVoz` dice si ElevenLabs respondió y con qué estado. Un 4xx (incluidos 401, 402, 403, 422 y 429) libera la reserva al tiro y la marca `gastos.sin_cobro`; un 5xx, un corte de red, un audio vacío o cortado quedan reservados y el barrido los libera a la hora sin toma (sin marca: no se sabe si se cobró). La subida a R2 se reintenta 3 veces con el audio en memoria; si igual falla, la reserva se confirma (se pagó). Si la confirmación falla, se reintenta una vez; si vuelve a fallar, el error lleva las dos causas. Un reintento de Trigger reabre su propia clave solo si quedó liberada con `sin_cobro` (`reservar_gasto(..., p_reabrir => true)`, solo la voz). Cada intento reserva con un token propio (`gastos.reservado_por`, bajo el candado del mes): si la clave vuelve con otro token (otra corrida, o un resultado desconocido), la liberó el barrido o se confirmó sin toma, pasa a la siguiente `:r<n>`, así cada llamada a ElevenLabs queda contada y dos corridas simultáneas no comparten clave. Se detiene tras 4 tomas pagadas que no se pudieron guardar o tras revisar 12 claves. Antes de pagar otra clave revisa si otra corrida ya guardó la toma, y si la toma ya existe confirma las reservas abiertas de ese intento. El barrido lee las claves `:r<n>` y ya no confirma una clave antigua por "cualquier voz guardada": espera las 24 h. En la puerta 1, el bloque de falla dice «Este intento no se cobró.» solo si todas las reservas del intento actual de la pieza están liberadas con `sin_cobro`; si no se puede leer, la línea no sale y la puerta abre igual. Los documentos de ElevenLabs no dicen si un error se cobra (ver el plan): un 5xx se trata como desconocido. Además: el estimado de la reclasificación cuenta el mensaje (`pedidoDeReclasificacion`) y ~110 tokens de salida por elemento, calibrado con la corrida del 17-10-2026. Con letra grande, la etiqueta de un botón ya no corta palabras: el precio baja a su propia línea. Migraciones `20261017000200` (liberar sin cobro) y `20261017000210` (reabrir reserva y `reservado_por`).
- **Métricas y ritmo, parte 3** (spec `docs/superpowers/specs/2026-10-17-conidolly-logica-design.md`, decisiones 15 a 22; plan `docs/superpowers/plans/2026-10-17-metricas-linkedin.md`, merge `a7d24aa`, en producción desde el 17-10-2026: base `20261017000300`, Trigger `20261017.3` y app): lo publicado sale de `publicaciones` (`publicado` o `subido_a_mano`), una vez por red; la hora que cuenta es la firmada en la puerta 2. El encabezado dice «Este mes: N reels en Instagram · N posts en LinkedIn» y debajo consultas y toques del mes. «Lo que sirvió» y «Semana a semana» dicen «Últimas 12 semanas» y cuentan lo mismo; «Lo que sirvió» va en dos grupos: Instagram (guardados cada 1.000, como antes) y LinkedIn (impresiones). Lo subido a mano y los posts sin números dicen «sin números». Solo se muestran y comparan pilares activos. Tablas `metricas_linkedin` y `metricas_linkedin_cuenta` (lectura Coni y WAV; escritura `manual` desde la sesión de Coni o del mantenedor, porque WAV trabaja en la sesión de Coni; `api` y `metricool` solo el servicio; quién anotó lo sella un trigger) y la vista `metricas_linkedin_ultima`. WAV anota cada semana en Métricas, «Para WAV»: los posts de LinkedIn de las últimas 4 semanas (impresiones, reacciones, comentarios, compartidos) y los seguidores; lo que ya anotó esta semana sale con sus números y se puede corregir (guardar de nuevo el mismo día reemplaza). Posts y seguidores se guardan en una sola transacción (`anotar_numeros_linkedin`, con los permisos de quien llama); los seguidores solo se envían si cambiaron. El mantenimiento nocturno, solo los lunes y si hay posts sin números de esta semana, le escribe a WAV «Anota los números de LinkedIn (N posts)», una vez por semana (`recordatorios_linkedin` guarda la semana avisada y la devuelve si el correo falla). Ritmo, antes de la primera publicación, explica el horario con enlace a Ajustes; la Agenda muestra los próximos 3 espacios libres y luego «y N libres más» por semana. Migración `20261017000300` (métricas de LinkedIn). Pendiente sin código (decisión 21): Federico pide `r_member_postAnalytics` para la app de LinkedIn; WAV pregunta a Metricool si su API da estadísticas de perfil personal y en qué plan. Límite conocido: una fila `api` o `metricool` no se corrige a mano (RLS: las correcciones solo tocan filas `manual`), así que guardar a mano un post que ya tiene una fila automática ese día falla. La pantalla lo evita: un post con fila automática esta semana sale de la lista y los seguidores automáticos se muestran sin poder cambiarlos. Hoy no pasa porque todavía no existe ingreso por API. Desde el cambio 13a (Excel de LinkedIn) el correo del lunes a WAV ya no existe y «Para WAV» de Métricas pasó a «Más opciones» › «Anotar a mano».
- **Acciones en lote, parte 4** (spec `docs/superpowers/specs/2026-10-17-conidolly-logica-design.md`, decisiones 23 a 26; plan `docs/superpowers/plans/2026-10-17-lote.md`, merge `8fefbd3`, en producción desde el 17-10-2026: base `20261017000400` y app; sin cambios en Trigger): en Ideas, «Elegir varias» muestra las ideas libres con casillas (hasta 5) y una barra con «Hacer los guiones (N)» y «Descartar (N)». Antes de escribir revisa el tope para todo el lote (US$ 1,10 por guion: Claude más la voz del guion más largo); si alcanza para menos, pregunta «Alcanza para N este mes. ¿Hago esos?» y no parte nada sin su toque. Cada guion pasa por su propia puerta 1. Descartar en lote usa un solo motivo y deja 8 s para «Deshacer» (`restaurar_ideas`: solo Coni, solo lo que ella descartó, menos de 8 s por el reloj de la base, nunca `pilar_retirado` ni a un pilar retirado). `ideas` guarda `descartada_en` y `descartada_por`. En la Agenda, «Repartir fechas» guarda como propuesta el lugar que la Agenda ya mostraba a cada pieza sin la puerta 2 (lo más cerca de publicarse primero); las propuestas dicen «propuesta» y se cambian con «Cambiar» (tres espacios libres); lo programado o publicado no se toca. La puerta 2 parte en la propuesta si sigue libre, y la puerta 1 la muestra como «Si lo firmas hoy, sale el ...»; ninguna de las dos ofrece ni estima la hora que guarda la propuesta viva de otra pieza (firmarla igual se puede: lo firmado gana y esa propuesta se corre al leer). Las propuestas viven en `fechas_propuestas` (no en `piezas`: no mueven la versión ni entran a ninguna firma, y `docs/metricas-friccion.sql` no cambia), se escriben solo con `proponer_fechas` (bajo un candado: rechaza una hora a menos de 2 h, la de una pieza programada, la de la propuesta viva de otra pieza o dos piezas en la misma hora) y quedan en `eventos`. Después de «Repartir fechas» o «Cambiar» la Agenda vuelve a su propia dirección con `&v=<marca>` (`components/use-redibujar.ts`): con Next 16.2.6, `revalidatePath` y `router.refresh()` dejaban la Agenda vieja porque el navegador abortaba la lectura nueva (lo cubre `tests/e2e/calendario.spec.ts`, entrando por la pestaña). Migración `20261017000400` (lote). Sin cambios en Trigger.dev.
- **Ronda de consenso de interfaz** (merge `ea7445b`, en producción desde el 26-10-2026, deploy `estudio-coni-9yjulxgoq`, solo app): letra grande con «Firmar» corto y el costo en su línea, nav en una fila con piso de 15,9 px, «o toca dos veces» / «o pulsa Enter» bajo la firma, proveedores y tope solo en «Para WAV», LinkedIn aparte bajo «Opcional», nombre corto del pilar en lo compacto, carta de idea con 2 acciones más «Más», Agenda y Ritmo con los libres resumidos, error en su propio token (`--error` `#a8200d`, siempre con ícono; la frambuesa queda solo para firmar). Capturas: 36, regeneradas completas; la semana de Inicio se fija a un mes y las fechas de ambas puertas van enmascaradas. Critique final 26/40 con dos críticos: se cierra la etapa de puntaje. Pendiente para la fase 3 (con uso real de Coni): botón real «Avisar a Federico», un solo nombre de pilar en todas las pantallas, un verbo por puerta («grabar · US$» y «programar · fecha»).
- **Carruseles de LinkedIn, parte 1** (spec `docs/superpowers/specs/2026-10-26-conidolly-carrusel-linkedin-design.md`, plan `docs/superpowers/plans/2026-10-26-carrusel-parte-1.md`, merge `7621569`, en producción desde el 27-10-2026: base `20261026000140`, Trigger `20261027.1`, deploy `estudio-coni-d4uclscrg`): `piezas.tipo` (`reel` o `carrusel`), tabla `carruseles` (una fila por versión del texto, `hash_texto` de las palabras, máximo 8 láminas), checks que dejan al carrusel fuera de la voz, el avatar, el video e Instagram. En Ideas: «Formato» y «Hacer el carrusel». Claude escribe láminas y texto (zod, revisión automática, caché del sistema); puerta 1 con láminas numeradas, «Pedir cambio» (máximo 3, con una frase; el contador es `piezas.cambios_de_texto`) y «Desliza para firmar». La firma de la puerta 1 tiene que coincidir con el hash de la última versión escrita, y pedir un cambio borra `puerta1_*`. Si la revisión rechaza un cambio pedido, el carrusel vuelve a `guion_por_aprobar` con «No pude hacer ese cambio. Puedes pedir otro o firmarlo como está.» La Agenda, los recordatorios y el reintento hablan del carrusel por su tipo. **Un carrusel firmado queda en `armando_carrusel`** («Texto firmado · falta el diseño») hasta la parte 2 (armado con Playwright y puerta 2). Migraciones `20261026000100` a `20261026000140` (cinco; la última deja a «Repartir» y «Cambiar» proponer fecha a un carrusel antes de la puerta 2 y exige `guion_por_aprobar` para firmarlo). Despliegue: base, después Trigger.dev, después la app (Task 23 del plan). coni-heygen: commit `8c880e7` en `main` (los reels con avatar mantienen el aviso; los carruseles van firmados «Constanza del Rosario», sin mencionar avatar).
- **Carruseles de LinkedIn, parte 2** (plan `docs/superpowers/plans/2026-10-27-carrusel-parte-2.md`, merge `799d0b5`, en producción desde el 27-10-2026: base `20261027000150`, Trigger `20261027.2`, deploy `estudio-coni-p2kn0bcbe`; no había carruseles de la parte 1 esperando; prueba en producción: la pieza heredada del pilar bienestar se descartó desde la app; falta el primer armado real con Chromium): tarea `armar-carrusel` (Chromium de Playwright vía la extensión `playwright()` de Trigger.dev, `playwright@1.59.1`, máquina `medium-1x`, `concurrencyLimit` 1, 2 reintentos) que arma la última versión con la plantilla `lib/carrusel/plantilla` (Newsreader, OFL, en `assets/fuentes/carrusel`; variantes crema, piedra y oscura), mide el desborde, acorta una vez con Claude (vuelve a la puerta 1) y sube un PNG por lámina y el PDF a R2 (`carruseles/<pieza>/<carrusel>/`). Puerta 2 del carrusel: riel de láminas, texto, «Pedir cambio» (el texto o el diseño, acotado), fecha y «Desliza para programar». A su hora el carrusel queda **para subir a mano** (Descargar PDF, Copiar texto, Ya lo subí): la parte 2 nunca llama a LinkedIn por un carrusel. «Descartar esta pieza» en la puerta 1 (reels y carruseles). `mantenimiento-frecuente` (cada 10 min) arma los carruseles firmados en la parte 1, y la conciliación pasa a error un carrusel cuyo armado empezó hace más de una hora, o que se pidió hace más de un día y nunca empezó (nunca se mide por `piezas.actualizada_en`). Migraciones `20261027000100` (armado), `20261027000110` (funciones del armado), `20261027000120` (diseño y archivos), `20261027000130` (diseño que no cabe), `20261027000140` (acortado pagado) y `20261027000150` (tiempos del armado: `armado_pedido_en` y `armado_empezo_en` en `carruseles`). Orden de despliegue: `db push`, después `pnpm install` y deploy de Trigger.dev, después Vercel desde una copia limpia con `git archive`.
- **Carruseles de LinkedIn, parte 3** (plan `docs/superpowers/plans/2026-10-27-carrusel-parte-3.md`, merge `0509327`, en producción desde el 28-10-2026: base `20261028000100`, Trigger `20261028.1`, deploy `estudio-coni-rjfq17l3f`; falta la primera publicación real, que confirma si LinkedIn acepta documentos desde la app (F3); si la rechaza, queda para subir a mano y se lee el error): a su hora el
  carrusel se publica solo en el perfil de Coni con la Documents API (`subirDocumento`, `estadoDelDocumento`,
  `crearPost` con documento y título = la portada, cortado a 100 caracteres en un límite de palabra, en una sola línea y sin partir un emoji), desde `resolverLinkedinCarrusel`
  (archivo nuevo `lib/publicacion/linkedin-carrusel.ts`). Sube el PDF de la versión firmada una sola vez (`documento_urn`), espera
  `AVAILABLE`, vuelve a revisar versión, texto y media hora, reserva (`reservar_envio_linkedin` acepta documento desde la
  migración `20261028000100_linkedin_documento.sql`) y nunca reenvía. La URL de subida que devuelve LinkedIn solo se usa si es https y de `linkedin.com` o `licdn.com`. Todo lo que no puede salir queda para subir a mano con la razón: sin
  conexión o token vencido, fuera de la media hora, LinkedIn rechazó el PDF o falló tres veces, o envío en duda. La puerta
  2 dice "Se publica solo en LinkedIn a esa hora." o "LinkedIn no está conectado: te lo dejo para subir a mano.". La pantalla del carrusel muestra el estado publicado, la línea de publicación y por qué se fue a mano, e Inicio dice que salió en LinkedIn. El asunto del aviso a WAV nombra el tipo, y un envío en duda dice "LinkedIn quizá publicó …: revisa el perfil" (también para reels).
  Verificado contra la documentación de LinkedIn (202609) el 2026-10-27; sin probar en real hasta el primer carrusel: F3 para documentos (flujo por `/rest` para una app de miembro) sigue sin confirmar hasta ese primer carrusel real.
  Tests inestables que ya fallaban en `main` (no son de esta parte): E2E `tests/e2e/linkedin.spec.ts:63` (falla 2 de 6 veces también en main) y el unit de `tests/unit/cuentas-conectadas.test.tsx` "says the key was saved but could not be checked".
- **Fecha y hora exacta en la puerta 2** (spec `2026-10-28-conidolly-fecha-y-hora-exacta-design.md`, plan `2026-10-28-fecha-y-hora-exacta.md`, merge `ef1513b`, en producción desde el 01-11-2026; primer carrusel publicado a la hora exacta): «Otra fecha y hora» en reels y carruseles; regla `horaElegida`; el servidor exige 15 minutos (`exigirAnticipacion`); sin migración ni cambios en Trigger; una fecha que falta ya no bloquea, es «elegir la fecha».
- **Registro de datos personales y página de IA** (spec `2026-11-01-conidolly-registro-de-datos-y-transparencia-design.md`, plan `2026-11-01-registro-de-datos-y-transparencia.md`, merge `ace75d5`, base `20261101000100` y app en producción desde el 01-11-2026; Trigger `20261101.1`; Ingesta (PR #4, merge `a46b510`) en producción el mismo día; plazo legal 1-12-2026): migración `20261101000100` (inventario de 11 filas con países por confirmar, `registro_de_borrados`, revisión anual, versiones de la página con el borrador de WAV como versión 0); los plazos que la app borra viven en `REGLAS_DE_BORRADO` (`lib/datos-personales/reglas.ts`); WAV no puede borrar filas del inventario que tienen regla de borrado; el mantenimiento nocturno suma `huella` (borra `visitas_clic` de antes de ayer aunque nadie haga clic y anota el borrado en `registro_de_borrados`; corre antes de `respaldo`, así el respaldo de la noche guarda solo las de ayer) y el aviso anual `revision_de_inventario` (30 días antes, una vez por fecha); `huella` es el único paso del mantenimiento que borra `visitas_clic` y anota el borrado; `registrar_clic` también borra con el mismo corte en cada clic, sin anotarlo (pendiente decidir si se anota); las métricas diarias ya no las tocan; Ajustes › Datos personales y Ajustes › Página de IA (errores de publicar: `texto_fuera_de_largo`, `falta_motivo`, `motivo_largo`; de volver: `version_desconocida`, `no_publicada`); `/l/ia` pública con la llave anónima (404 propio en español hasta la primera publicación, página de error si falla la base, enlace en el pie de `/l` solo mientras hay una versión publicada; el nombre público es «Constanza del Rosario» en `/l` y `/l/ia`); Ingesta › Datos solo para WAV. Despliegue: `db push`, Trigger, Vercel de las dos apps (checklist en el paso 8 de la tarea 16 del plan); en la primera noche, la salida de `mantenimiento-nocturno` debe listar `huella` antes de `respaldo`, y `revisionDeInventario`.
- **Nombre público de `/l` y `/l/ia`** (rama `feat/registro-de-datos`): las dos páginas públicas dicen «Constanza del Rosario» (`NOMBRE_PUBLICO` en `lib/enlaces/perfil.ts`, decisión de Federico del 01-11-2026). El cierre de los reels, los guiones y las firmas de LinkedIn no cambian.
- Verde (main `ea7445b`, 26-10-2026): estudio-coni 2693 unit, 1380 integración (1 timeout conocido de procesar-medios con la máquina cargada), 174 E2E.
- Verde (main `a7d24aa`, 17-10-2026): estudio-coni 2619 unit, 1333 integración, 158 E2E; conidolly-ingesta 353 unit, 131 integración, 28 E2E.
- **Presupuesto: el tope pasa a alarma y el límite duro frena** (cambio 12a del pedido de Coni, decisión A1; spec `2026-11-02-conidolly-presupuesto-design.md`, plan `2026-11-02-presupuesto.md`, PR #48, merge `5ce69e1`, base `20261103000100`, app y Trigger `20261102.1` en producción desde el 01-11-2026, tablero #14): migración `20261103000100` (`ajustes.limite_duro_usd`, nulo es el doble del tope y nunca baja del tope; `limites_del_mes`, que solo escribe `fijar_limite_del_mes` de Coni (rechazos: `solo_coni`, `limite_bajo`, `limite_bajo_el_tope`, `limite_alto`, `ajustes_faltantes`); `limite_del_mes()`; `reservar_gasto` con `p_firmado`: lo nuevo frena con `limite_alcanzado` al llegar al límite del mes de Santiago y lo firmado siempre reserva; aviso `limite_alcanzado`). Lo firmado que nunca frena: la voz de una pieza ya firmada en la puerta 1 (`vozFirmada`: `en_render` con `puerta1_hash`), el video y el acortado de un carrusel firmado (`reservarGastoFirmado`); la voz del borrador, «Preparar mi voz» y las tomas nuevas en la puerta 1 son gasto nuevo y frenan, y la puerta 1 cierra sus botones de voz en el límite. Frenan el guion, el carrusel, la revisión del guion, la idea propia, el lote (que mira el límite), el material, el motor y los temas; los caminos de Trigger avisan con `avisarLimite` (un aviso urgente al mes a Coni con clave `limite_alcanzado:AAAA-MM`, que abre Ajustes › Presupuesto, y un correo a WAV la primera vez); las acciones de Vercel solo muestran el texto en pantalla. Interruptores `motor_semanal_activo` y `fusiones_nocturnas_activas` (apagados responden «apagado», no fallan; «Proponer ahora» de Ingesta no los mira). Ajustes › Presupuesto: barra con marcas en 50, 80 y 100 % del tope y en el límite, pasos de tope y límite (subir el tope sobre el límite propio lo vuelve al doble y lo dice), «Reactivar» con el límite más el tope, gasto por proveedor y «Lo que gasta solo». Ajustes muestra la fila «Presupuesto · US$ X de Y» y ya no tiene el tope en «Para WAV»; `Medidor` se fue. Despliegue: `db push`, merge (Vercel publica solo), Trigger con OK de Federico (checklist en la tarea 17 del plan).

- **Errores de proveedor, parte 1** (#96; spec `docs/superpowers/specs/2026-11-07-errores-de-proveedor-design.md` con enmiendas A1-A10, plan `docs/superpowers/plans/2026-11-07-errores-de-proveedor-parte-1.md`, PR #97, merge `9e5313d`, en producción desde el 07-11-2026: base `20261107000100`, Trigger `20261107.3`): un error de pago, saldo o llave de ElevenLabs, HeyGen, Claude o Voyage es una `PausaDeProveedor` (sin reintentos); queda en `pausas_de_proveedor` (una abierta por proveedor), WAV recibe un correo por pausa y la pieza el texto de la pausa. Mientras está abierta se desactivan los botones de ese proveedor y sus acciones rechazan; Inicio muestra una línea de «Atención» con el motivo (Voyage no muestra nada a Coni). El paso `pausas` de `mantenimiento-frecuente` hace un chequeo mínimo por pausa (Claude: un token de Sonnet 5.5) y al cerrarla le avisa a Coni. Inicio en escritorio pasa a dos columnas.
- **Errores de proveedor, parte 2** (#96, enmienda A11; plan `docs/superpowers/plans/2026-11-07-errores-de-proveedor-parte-2.md`, PR #99, merge `cb5a62d`, en producción desde el 07-11-2026: base `20261108000100`, sin cambio de Trigger): «Avisar a Federico» es un botón en 4 lugares (voz para firmar, video detenido, material con falla y panel de la Biblioteca en escritorio). Manda un solo correo por falla: la clave junta entidad, explicación y ocurrencia (intento de la pieza o huella de la ficha) y la tabla `avisos_a_federico` reclama, marca o suelta el envío (`reclamar_aviso_a_federico` devuelve `tuyo`, `enviado` o `en_curso`); Resend recibe además un `Idempotency-Key`. No hay botón en una pausa, en el límite del mes ni sin explicación. `RESEND_BASE_URL` se rechaza en Vercel y dentro de Trigger. Siguen como texto (fuera de A11): sin saldo de voz o video y «Todavía no hay avatares para elegir».
- **Sobras de #96** (#101; spec `docs/superpowers/specs/2026-11-07-sobras-96-design.md`, PR #102, merge `5a2f9d0`, en producción desde el 08-11-2026, sin migraciones ni cambio de Trigger): los textos de sin saldo de voz o video ya no dicen «Avísale a Federico» y llevan el botón «Avisar a Federico» (motivo `saldo_voz` o `saldo_video`, el servidor recalcula el bloqueo con `leerBotonesDeLaPieza`). Sin avatares dice «Aún no hay avatares. Cuando WAV los agregue, los eliges aquí.» Una voz guardada sin voz conectada le manda a WAV un correo automático (clave `sin-voz:` + sha256) y le dice a Coni «Guardada. WAV va a conectar tu voz.» `tests/unit/sin-avisos-a-mano.test.ts` impide nuevos «avísale» a mano; quedan 4 permitidos (pantalla de error, avisos de Instagram y LinkedIn en Ajustes, modelo de Métricas).
- **Materiales abandonados** (#63; PR #108, merge `385263b`, en producción desde el 08-11-2026: base `20261109000100`, Trigger `20261108.1`): `materiales.en_cola_desde` (default `now()`) lo sellan el insert, la confirmación (`poner_material_en_cola`, que `confirmarMaterial` llama antes de iniciar la corrida), `reintentar_material` y `reprocesar_material`. El paso `abandonados` borra lo que lleva más de 6 h en `procesando` sin motivo, sin corrida, sin costo y sin marca de borrado. Posibles issues: la confirmación de Ingesta no sella; una corrida que muere sin `onFailure` deja `corrida_id` puesto para siempre.
- **Escritorio usa todo el ancho** (#103; spec `docs/superpowers/specs/2026-11-08-escritorio-ancho-design.md`, en producción desde el 08-11-2026, solo UI): grupo A (PR #104, `fdc0d7d`) `EstadoSencillo` en dos columnas para todos los estados de reel, video y carrusel que no son puerta (reemplaza `PantallaDeVideoDetenido`); grupo B (PR #105, `362d31b`) Ideas, Métricas, Calendario y Ajustes con `data-ancho="pagina"` (70rem) y `components/pagina-en-columnas.ts`; grupo C (PR #106, `e1c5248`) autor, tema, Borradores, formularios de borrador con panel «Al guardar» y Aprobar pilar con tabla de pesos (la tabla y su panel solo desde `xl`; Borradores lado a lado desde `lg`). El teléfono no cambia. Pruebas de escritorio en `tests/e2e/*.escritorio.ts`, ayudas en `tests/e2e/medidas-de-escritorio.ts`, con chequeos a 768, 1024 y 1280.

- **Sobras del 08-11-2026** (todas en producción ese día):
  - #112 (PR #116, `ac5e5d2c`, Trigger `20261108.2`): `baseDe` rechaza toda `*_BASE_URL` en Vercel y donde exista `TRIGGER_SECRET_KEY` (Trigger), y las `LINKEDIN_*` en producción; `R2_ENDPOINT` igual. Supone que Trigger inyecta esa llave en los workers.
  - conidolly-ingesta #7 (PR #8, `e66585ef`, deploy a mano): `confirmarMaterial` llama `poner_material_en_cola`, así que la confirmación de Ingesta también sella `en_cola_desde`.
  - #117 (PR #118, `fa779bb2`, base `20261109000200`): `poner_material_en_cola` además limpia `motivo_fallo`.
  - #114 (PR #119, `42d33596`, Trigger `20261108.3`): paso `corridas_muertas` (`lib/mantenimiento/corridas-muertas.ts`): material en `procesando` con `corrida_desde` de más de 2 h y sin marca de borrado vuelve con «El procesamiento se cortó antes de terminar. Toca Reintentar.» y suelta la corrida.
  - #111 (PR #120, `d6b652d3`, Trigger `20261108.4`): no queda ningún «avísale a Federico» a mano (`sin-avisos-a-mano` ya no tiene excepciones). Los cuatro son avisos automáticos con `aWav` y la pantalla dice «Le avisé a Federico.» solo si el correo salió: conexión de Instagram o LinkedIn (`sin_app`, `fallo`; el callback agrega `federico=avisado`), pantalla de error (acción `avisarErrorDePantallaAccion`, un correo al día por pantalla) y Métricas sin números (`lib/metricas/sin-numeros.ts`).
  - #115 (PR #121, `5b2c0665`, solo UI): el refresco cada 4 s se salta la ronda mientras el último redibujo no llega a la pantalla (`hayRedibujoEnVuelo()` en `components/use-redibujar.ts`, leído de la dirección, con tope de 15 s).

## Biblioteca desde Conidolly (cambio 29a, en producción desde el 2026-11-02)

- Publicado: Ingesta PR conidolly-ingesta#5 (merge `39f9887`, deploy manual verificado con los dos curls) y Conidolly PR #57 (merge `86d199a`). Sin migración ni Trigger. Variables puestas en Vercel producción: `CONIDOLLY_URL` (Ingesta) e `INGESTA_URL` (Conidolly). `conidolly.wearevision.cl` redirige 308 a `conidolly.vercel.app`, así que el `Origin` es uno solo.
- Pendiente: Federico prueba la pestaña con su cuenta (es la de Coni) y Coni la prueba en su iPhone (si usa Conidolly instalada, la Biblioteca abre fuera de la app: revisar que la sesión dure y qué hace «Volver a Conidolly»). El escritorio de Ingesta (tabla con panel lateral de la maqueta de Coni) queda para la etapa 2 (#17).

- (Histórico, retirado en el lote 7) **Variable `INGESTA_URL`** (Conidolly, Vercel producción y vista previa): `https://conidolly-ingesta.vercel.app`, sin barra final. En producción tiene que ser https. Ingesta necesita a su vez `CONIDOLLY_URL` (`https://conidolly.vercel.app`), que es el único `Origin` que su `/ingreso/puente` acepta.
- (Histórico, retirado en el lote 7) **`/ir-a-biblioteca`** (pestaña «Biblioteca»): solo para Coni. Genera un enlace de un solo uso con `generateLink` (no manda correo) y responde una página que lo lleva por POST a `/ingreso/puente` de Ingesta (`no-store`, `Referrer-Policy: strict-origin`). Sin sesión va a `/ingreso`; otra persona vuelve a `/`.
- (Histórico, retirado en el lote 7) **`/biblioteca-no-abrio`**: la página simple de fallo. Llega ahí si falta `INGESTA_URL`, si falta `SUPABASE_SERVICE_ROLE_KEY` o si el enlace no se pudo generar; el log de Vercel dice la causa (solo el nombre de la variable, nunca el token).
- (Histórico, retirado en el lote 7) **`pnpm test:e2e:biblioteca`**: la prueba de punta a punta con las dos apps (config propia, `playwright.biblioteca.config.ts`; `pnpm test:e2e` no la corre ni Vitest tampoco). Necesita `E2E_INGESTA_DIR` con la ruta de un checkout de conidolly-ingesta que tenga el puente y `pnpm install` hecho, `openssl` en el PATH (arma certificados https desechables) y la base local arriba (`pnpm db:start`). Ejemplo: `E2E_INGESTA_DIR=/Users/fede/Projects/conidolly-ingesta/.worktrees/biblioteca-sesion pnpm test:e2e:biblioteca`.
- Publicación: tarea 22 del plan `2026-11-02-biblioteca-misma-sesion.md`. Ingesta sale primero y se comprueba con sus dos curls antes del merge de Conidolly. En un preview de Conidolly la pestaña termina en `/ingreso` de Ingesta (su origin no es `CONIDOLLY_URL`): es lo esperado.
- **Retirado en el lote 7 de la etapa 2 (#17):** la pestaña abre `/biblioteca` de Conidolly y `/ir-a-biblioteca` solo redirige ahí. El puente, `/biblioteca-no-abrio` y `pnpm test:e2e:biblioteca` ya no existen, e `INGESTA_URL` ya no se lee (se puede borrar de Vercel después de publicar).

## Biblioteca en Conidolly, lote 1: cimientos y Materiales (cambio 29b, lote 1 de 7, en producción desde el 2026-11-03)

- Publicado: PR #59 (merge `180d0bd`). Sin migración, sin deploy de Trigger y sin variables nuevas. Spec `2026-11-02-biblioteca-materiales-design.md`, plan `2026-11-02-biblioteca-materiales.md`. El tablero deja #17 En Curso; los pendientes menores están en #60.
- Pendiente: Federico abre `https://conidolly.vercel.app/biblioteca` con la cuenta de Coni en el celular y en el computador (lista, un detalle, el panel lateral, una descarga del texto) y confirma que la pestaña «Biblioteca» de la barra sigue abriendo Ingesta.

- **`/biblioteca`**: solo para Coni y solo por su dirección (la pestaña de la barra sigue abriendo Ingesta hasta el lote 7). Filtros de un toque y «Más filtros», tarjetas en el celular, tabla con panel lateral (`?m=<id>`) en el computador. En `md:` la columna es de 76rem (`data-ancho="biblioteca"` en `app/(app)/layout.tsx`); las cuatro puertas de firma usan 70rem en dos columnas (`data-ancho="puerta"`, `components/puerta-en-columnas.ts`, issue #75); las demás pantallas siguen en 560 px hasta su revisión.
- **`/biblioteca/materiales/[id]`**: autor y «¿Quién es para ti?», ficha o mapa de ideas, «Reprocesar» y «Reintentar» con pregunta. En el computador, columna de lectura y columna lateral fija con las acciones. «Descargar texto original» responde un 302 a una URL firmada de R2 (solo `texto-original.txt`, `no-store`).
- **Disparos**: cada reintento dispara `procesar-material` con su propia llave (`procesar-material:<id>:<uuid>`); `motor-manual` queda listo para el lote 5.
- **Redibujo** (`components/use-redibujar.ts`, también en `RefrescoAutomatico`): navega a la misma dirección con `?v=` en vez de `router.refresh` (que pelea con los prefetch de Next 16 en producción). Vuelve a pedir la pantalla solo si de verdad se perdió y nunca después de un toque de Coni.
- **E2E**: un S3 falso en el puerto 3203 (`R2_ENDPOINT`, solo loopback, Vercel lo rechaza) y un proyecto `escritorio` (`tests/e2e/*.escritorio.ts`). `tocarHastaLlegar` repite un toque cuando Next 16.2.6 descarta una navegación (pasa también en el producto, de vez en cuando).
- Siguiente: lote 2, Subir.

## Biblioteca en Conidolly, lote 2: Subir (cambio 29b, lote 2 de 7, en producción desde el 2026-11-03)

- Publicado: PR #62 (merge `376892d`). Sin migración y sin deploy de Trigger. Spec `2026-11-03-biblioteca-subir-design.md`. Comprobado en producción el 2026-11-03: se subió un docx real y quedó en estado `listo` en ~1 min. Deuda conocida: #63 (un material queda en `procesando` si la subida se corta a medias).

- **`/biblioteca/subir`**: solo para Coni; se entra por el botón «Subir» del encabezado de Materiales y del estado vacío. Un solo campo que reconoce el tipo (`lib/dominio/biblioteca/subir.ts`: `detectarTipo`, `leerEntrada`, `normalizarEnlace`). En el computador, dos columnas con el panel de acciones fijo.
- **Flujo** (`lib/acciones/biblioteca.ts`): `crearMaterial` devuelve URLs firmadas, el navegador sube por PUT directo a R2 (`app/(app)/biblioteca/subir/subida-cliente.ts`) y luego `confirmarMaterial` revisa los tamaños y dispara `procesar-material`; si algo falla, `descartarMaterial`.
- **CORS de R2**: regla `conidolly-subidas` para `https://conidolly.vercel.app` en el bucket `estudio-coni` (la de Ingesta, `conidolly-ingesta-subidas`, sigue). Las vistas previas de Vercel no pueden subir (no tienen CORS); el E2E usa el S3 falso.
- Siguiente: lote 3.

## Biblioteca en Conidolly, lote 3: Autores y Temas (cambio 29b, lote 3 de 7, en producción desde el 2026-11-04)

- **Publicado:** PR #65 (merge `31677a8`). Sin migración, sin deploy de Trigger y sin variables nuevas.
  - Spec: `2026-11-04-biblioteca-autores-temas-design.md`.
  - Plan: `2026-11-04-biblioteca-autores-temas.md`, con los desvíos 1 a 15 en `...-desvios.md`.
- **Pendiente:** Federico abre `/biblioteca/autores` y `/biblioteca/temas` con la cuenta de Coni, por la dirección. Revisa:
  - en el celular y en el computador, la lista, un autor, un tema y el panel lateral;
  - unir dos autores de prueba solo si hay un duplicado real, porque no se puede deshacer.
- **`/biblioteca/autores`:**
  - Tarjetas en el celular; tabla con panel lateral (`?a=<id>`) en el computador.
  - Búsqueda por nombre o alias.
  - Detalle con las ideas por tema y las ocultas plegadas.
  - «Unir con otro autor» llama a `fusionar_autores`. Coni nunca es la que desaparece. Tras unir, la acción redirige en el servidor al autor que quedó (desvío 15).
- **`/biblioteca/temas`:**
  - Filtros de cobertura (`?cobertura=`) y pilar en «Más filtros» (`?pilar=`).
  - Detalle con las ideas por autor y «Ocultar». «Mostrar» está en la página del autor.
  - Ocultar y Mostrar (`excluir_afirmacion`) redirigen en el servidor y dicen una sola nota viva (desvío 14).
  - Ocultar la última idea borra el tema (`recalcular_tema`) y lleva a la lista.
  - La dirección de un tema fusionado lleva al que quedó.
- **Pestañas compactas (`Pestanas compacta`):** una sola fila que se desliza dentro de la píldora (`components/ui/pista-de-pestanas.tsx`).
- **Los filtros de Temas ya quedaron viejos.** Coni respondió el 2026-11-04 con otro diseño (`docs/pedido-coni-2026-10-31/respuesta-coni-temas-pilares-2026-11-04.md`, resumen en #18):
  - una fila con «Sin tratar» por red, «Instagram ▾» y «LinkedIn ▾» con sus pilares, y «+ Agregar red»;
  - pilares fusionados, con ángulos.
  - Se rehace con el cambio 15. La fusión de pilares reescribe datos en producción y necesita el OK de Federico.
- **Siguiente:** lote 4 (borrar un autor con «Deshacer»).

## LinkedIn fase 2 (en producción: merge `4e6e32b`, desplegado; publica reels por la API)

- Estado: Coni conectó su LinkedIn el 2026-10-07 (token de ~60 días, vence cerca del 2026-12-06). Todavía no ha salido ningún post por la API.

- Código: `lib/publicacion/linkedin.ts` (`resolverLinkedin`, corre primero dentro de `procesar` de `lib/publicacion/publicar.ts`), `lib/proveedores/linkedin.ts` y `linkedin-oauth.ts`, rutas `/api/linkedin/conectar` y `/api/linkedin/callback`, `lib/mantenimiento/token-linkedin.ts`. El token de 60 días vive en Vault (`linkedin`); no hay refresh, Coni renueva desde Ajustes (aviso a los 14 y 3 días).
- La versión de la API es la constante `VERSION_DE_LINKEDIN` (`lib/proveedores/linkedin.ts`); el mantenimiento nocturno avisa a WAV cuando tiene 10 meses.
- Regla de duda: si se reservó el envío (`enviado_en`) y no volvió el id del post, o falló algo después de enviar, la fila pasa a mano con «revisa tu LinkedIn» y **nunca se reenvía**. Fuera de la media hora aprobada tampoco se reintenta: queda para subir a mano.
- Supuestos sin confirmar en la documentación oficial, que revisa el smoke con el primer post real: F3 (flujo de video por `/rest` para una app de miembro), F9 (enlace `feed/update/urn:li:share:`) y F10 (`sub` del userinfo como id de persona). Si alguno falla, la fila cae a mano (seguro).
- Pasos de Federico (app de LinkedIn, variables de Vercel, `db push`, deploy, smoke): spec `docs/superpowers/specs/2026-10-07-conidolly-linkedin-fase-2-design.md`, secciones «Federico's manual steps» y «Production».

## Excel de LinkedIn (issue 15, cambio 13a, mitad LinkedIn)

Spec `docs/superpowers/specs/2026-11-09-excel-linkedin-design.md`, plan `docs/superpowers/plans/2026-11-09-excel-linkedin.md`.
Coni sube en Métricas, sección «Números de LinkedIn», el Excel que LinkedIn le deja descargar (Estadísticas, Contenido,
Exportar, últimos 30 días; solo en español). El servidor lo lee con `read-excel-file` (9.3.12, fijado), cruza cada post
con su pieza por el número de la URN (`publicaciones.post_urn`) y, para lo subido a mano, por el día (si ese día hay
exactamente una pieza a mano y un post libre del Excel; lo demás lo elige Coni en la misma pantalla, con los posts de
ese día y del día antes y después). Guarda con `importar_excel_linkedin` (solo Coni, una transacción, origen `excel`,
nunca toca filas `api` ni `metricool`, un número que el Excel no trae conserva el guardado) con `medido_en` = último día
del período y la semana de ese día para los seguidores. Por post solo hay impresiones e interacciones; donde no hay
desglose la línea dice «N interacciones». Inicio muestra «Sube el Excel de LinkedIn» mientras algún post de LinkedIn de
las últimas 4 semanas no tenga lectura esta semana; una lectura `excel` fechada el domingo anterior cuenta como de esta
semana (el período del Excel puede terminar el día antes de la descarga), y si Inicio no puede leer esos datos igual se
abre, sin recordatorio, y el error queda en el registro. Las elecciones de los posts dudosos se revisan en el servidor:
la pieza debe ser una de LinkedIn de Coni y el día de importación de las últimas 4 semanas. El formulario a mano sigue,
plegado en «Más opciones» › «Anotar a mano». El correo semanal a WAV (`numerosLinkedin`) ya no existe;
`recordatorios_linkedin` se borró con OK de Federico (migración `20261110000200`, #125). Para revisar un Excel real sin
guardar nada: `pnpm revisar:excel-linkedin <ruta>`. El fixture sintético se regenera con `pnpm fixture:excel-linkedin`.
Migración `20261110000100`.

## Listas cerradas y marcas (issue 21, cambio 6, entrega 6a)

Spec `docs/superpowers/specs/2026-11-25-etiquetas-6a-design.md`, plan `docs/superpowers/plans/2026-11-25-etiquetas-6a.md`.
Coni no ve nada nuevo todavía: 6b (Biblioteca de ganchos), 6c (ver y corregir, confirmaciones, informe mensual, pilar
provisorio) y 6d (editar las listas en Ajustes) vienen después; traducir las etiquetas antiguas va en el reprocesamiento
del cambio 7. Las listas viven como datos en `versiones_de_vocabulario` (una vigente por lista y red; tipo, evidencia,
emoción y gancho son una sola lista para ambas redes, público y dolor una por red), sembradas con las de Coni: 22
emociones de `emociones.md` con grupo y activación, 12 ganchos, público y dolor del texto del pedido (no de los
manuales v27 y v2, que aún no llegan). La extracción arma su instrucción desde las listas vigentes
(`guiaDeAfirmaciones`) y guarda por afirmación sus marcas por red en `afirmacion_marcas` (valor de la lista, frase
libre, certeza, por qué, versión de la lista) y su gancho en `ganchos` (frase exacta comprobada literal contra el
tramo, frase sin gancho, tipo). Un valor fuera de lista queda «otro» («otra» en emociones) con su por qué; un tipo o
evidencia dudosa queda `sin_clasificar` (ya no «opinión» ni tramo fallido). Las columnas de texto libre siguen
llenándose. `versionDeExtraccion` = hash de la instrucción más las versiones de las listas: editar una lista cambia la
huella, y reprocesar un material vuelve a pagar su extracción. «Guía o consenso» cuenta como evidencia fuerte y «sin
clasificar» como débil en teorías, `deEvidencia`, `respaldo_de_idea`, `motor_afirmaciones_de_tema` y `motor_temas`
(las firmas no cambian: la huella es sobre la copia congelada en la pieza). Reserva por tramo medida en staging
(US$ 0,062 un tramo de 13 afirmaciones; la reserva cubre 15 con 50% de margen). Migraciones `20261114000100` a
`20261114000600`.

## Biblioteca de ganchos (issue 21, cambio 6, entrega 6b)

Spec `docs/superpowers/specs/2026-11-26-ganchos-6b-design.md`, plan `docs/superpowers/plans/2026-11-26-ganchos-6b.md`.
Quinta sección de la Biblioteca, `/biblioteca/ganchos`: tabla con panel lateral en el computador (`?g=<afirmacion_id>`;
Autor y Tema aparecen desde 1024 px) y tarjetas con página propia `/biblioteca/ganchos/[id]` en el celular. Lee la vista
`biblioteca_de_ganchos` (`security_invoker`), que junta los ganchos de `ganchos` con los antiguos de texto libre de
`afirmaciones.gancho` (estos como «Sin clasificar», solo la frase), sin ideas ocultas ni lo borrado con Deshacer. La red
de un gancho sale de los pilares de su tema (`tema_pilares`, sin capas); sin tema o sin pilar es «Sin red». Filtros en
la dirección: tipo, red, pilar (solo después de elegir red), tema, autor, «Solo favoritos» y «Mis tipos»; corren en
memoria sobre la vista entera (`filtros-de-ganchos.ts`), y si los ganchos pasan de unos miles hay que llevarlos a la
consulta. Favoritos en `ganchos_favoritos`, por afirmación (leen Coni y WAV, marca solo Coni). «Mis tipos» en
`ajustes.tipos_de_gancho_preferidos`, guardado por `guardarAjuste` (campo `tipos_de_gancho`), que descarta lo que no
está en la lista vigente; un tipo retirado después queda guardado y no filtra. Migración `20261114000700`, sin despliegue
de Trigger. Falta: aplicarla en staging (MCP) y después en producción con OK de Federico.

**Acoplamiento con el cambio 7.** Su reprocesamiento único tiene que conservar los ids de las afirmaciones (traduce
etiquetas, no vuelve a extraer). Si borra y crea afirmaciones, los favoritos se pierden: `ganchos_favoritos` se borra en
cascada con su afirmación. Ese mismo reprocesamiento es el que llena tipo y frase sin gancho de los ganchos antiguos.

## Ver y corregir etiquetas (issue 21, cambio 6, entrega 6c-1)

Spec `docs/superpowers/specs/2026-11-26-etiquetas-6c1-design.md`, plan `docs/superpowers/plans/2026-11-26-etiquetas-6c1.md`.
Página por afirmación, `/biblioteca/afirmaciones/[id]`: a la izquierda el texto, la cita, el autor, el material con
su ubicación y el tema; a la derecha tipo («Qué tipo de idea es»), evidencia («Qué la respalda»: «Evidencia» es
palabra solo para WAV, `palabras.ts`), las marcas por red (problema, solución, emoción, público), dato y caso, y el
tipo de gancho con sus tres partes. Cada etiqueta abre su lista (emociones por grupo, con activación) con «Está bien»
y «Cambiar»; «Otro»/«Otra» piden una línea de por qué; las marcas se agregan («Agregar») y se quitan («Quitar», con
confirmación). Todo pasa por tres funciones `security definer`, solo Coni: `corregir_etiqueta`, `confirmar_etiqueta`
y `quitar_marca` (más un `p_marca_id` opcional para elegir la fila cuando una red tiene dos marcas iguales). Validan
contra la lista vigente y escriben `correcciones_de_etiqueta` en la misma transacción (Coni y WAV la leen, nadie la
escribe directo; índice por campo, acción y fecha para el informe de 6c-3). En una afirmación antigua (189 en
producción al escribir el plan) solo se corrigen tipo y evidencia, y las marcas dicen «Llegan al reprocesar la
Biblioteca» con el texto libre viejo. Antigua es la columna `afirmaciones.etiquetas_antiguas`, que la migración marcó
una vez (sin marcas y sin fila en `ganchos` en ese momento); todo lo extraído después es nueva aunque salga sin
marcas. Insignias (tipo, evidencia y una emoción por red) en las ideas de Autor, de Tema y en «Cada idea (n)» del
material; el panel y la página de un gancho enlazan «Ver la afirmación». «Volver» usa `?desde=`. Las piezas firmadas
no cambian; ideas y teorías sin firmar toman lo nuevo en la próxima corrida del motor; la Biblioteca de ganchos lo ve
al tiro (es una vista). Migración `20261114000800`, sin despliegue de Trigger. Falta: aplicarla en staging (MCP) y
después en producción con OK de Federico.

**Acoplamiento con el cambio 7.** Su reprocesamiento llena las marcas de las afirmaciones antiguas y no puede pisar lo
que Coni corrigió: antes de escribir `afirmaciones.tipo` o `afirmaciones.evidencia`, mirar `correcciones_de_etiqueta`
(campo `tipo` o `evidencia`, acción `corrige` o `confirma`) y, si hay una fila, dejar el valor actual, que es el de
Coni. Lo mismo con las marcas y los ganchos con `origen = 'coni'`. Y tiene que conservar los ids de las afirmaciones:
el registro se borra en cascada con su afirmación. Cuando llena las marcas de una afirmación antigua, pone
`etiquetas_antiguas = false` en la misma transacción (si no, Coni sigue sin poder tocarlas). Y antes de tocar las marcas
de una afirmación toma el mismo candado de fila que las funciones de Coni (`select ... from public.afirmaciones where id
= ... for no key update`), para no cruzarse con una corrección en curso.

**Límites conocidos.** Desde 6c-2 el registro guarda `marca_id`, y «Corregida por ti» o «Confirmada por ti» se busca
por la fila de la marca (las filas sin `marca_id`, anteriores a 6c-2, siguen por campo y red). Desde la pantalla solo
se agrega una marca por campo y red: «Agregar» aparece solo cuando no hay ninguna.

## Lote semanal de etiquetas dudosas (issue 21, cambio 6, entrega 6c-2)

Spec `docs/superpowers/specs/2026-11-26-etiquetas-6c2-design.md`, plan `docs/superpowers/plans/2026-11-26-etiquetas-6c2.md`.
Una vez por semana (el lunes, hora de Chile) Coni recibe hasta 5 etiquetas dudosas: en Inicio aparece «Tienes n
etiquetas para revisar» con «Revisar etiquetas», que lleva a `/biblioteca/etiquetas/revisar`. Cada tarjeta muestra la
idea, su autor, la etiqueta con su frase y por qué está ahí («Claude no estaba segura», «Quedó en Otro: ...», «Tipo de
gancho sugerido», «Quedó sin clasificar»), con «Está bien» y «Cambiar» (el editor de 6c-1, ya abierto) y «Ver la
afirmación», que vuelve al lote. Un tipo o una evidencia en `sin_clasificar` solo ofrece «Cambiar». Una tarjeta hecha
dice «Confirmada por ti», «Corregida por ti», «Ya no está» (marca quitada) o «Ya no está pendiente». Todo hecho: «Listo
por esta semana. El próximo lote llega el lunes.» El contador «n de 5» cuenta solo las tarjetas que se dibujan: un ítem
hecho porque su afirmación se ocultó no tiene tarjeta y queda fuera del contador.

Dudosa: marca de certeza baja, valor `otro`, `otra` o `sin_clasificar` (solo afirmaciones nuevas), tipo o evidencia
en `sin_clasificar` (cualquier afirmación) y tipo de gancho sin certeza alta; nunca lo que tiene `origen = 'coni'`, ni
afirmaciones ocultas o de materiales borrados. Orden: lo que quedó pendiente del último lote, después por motivo
(sin clasificar, otro, gancho, certeza baja) y la afirmación más antigua primero; una tarjeta por afirmación. El lote se
arma la primera vez que Coni lo lee esa semana (al abrir Inicio), sin tarea de Trigger; un lote vacío queda vacío toda
la semana. Nada marca un ítem como hecho: deja de ser dudoso, así que corregirlo desde la página de la afirmación
también lo saca. WAV no ve la página (`exigirConi`), aunque la base le deja leer el lote.

Migración `20261114000900`: `correcciones_de_etiqueta.marca_id` (sin llave foránea: una fila `quita` guarda el id de la
marca que quitó; las tres funciones de 6c-1 lo escriben), `lotes_de_etiquetas` (una fila por lunes) y
`lote_de_etiquetas_items` (hasta 5, una por afirmación; `marca_id` con `on delete set null`), solo lectura para Coni y
WAV; funciones `etiquetas_dudosas()` y `llenar_lote_de_etiquetas()` (privadas) y `lote_de_la_semana()`. Sin despliegue
de Trigger. Falta: aplicarla en staging (MCP) y después en producción con OK de Federico. En producción al 26-11-2026 no
hay nada dudoso (189 afirmaciones antiguas sin `sin_clasificar`): el lote sigue vacío hasta que lleguen materiales nuevos
o el reproceso del cambio 7.

**Para 6c-3.** Para saber si una corrección vino del lote, cruzar el registro con `lote_de_etiquetas_items` por
(afirmacion_id, campo, red, marca_id); `certeza_antes` más `motivo` relacionan los errores con la certeza de la
extracción.

**Acoplamiento con el cambio 7.** Si el reproceso cambia una marca dudosa por otra fila, el ítem del lote queda con
`marca_id` nulo y cuenta como hecho («Ya no está»). Cualquier e2e que siembre etiquetas dudosas las limpia en
`afterEach` con `sinEtiquetasDudosas()`: Inicio arma el lote en cada visita.

## Editar las listas (issue 21, cambio 6, entrega 6d)

- Ajustes › Listas de etiquetas (`/ajustes/listas`): las 8 listas (tipo, evidencia, público y dolor por red, emoción,
  gancho). Cada lista muestra sus valores y cuántas etiquetas los usan. Editar, Retirar, Fusionar con… y Agregar valor
  van a un borrador («Cambios sin publicar») con su motivo. Solo Coni publica; WAV puede preparar un borrador por SQL o
  desde Ingesta (la app no la deja entrar).
- Cada guardado le da al borrador una revisión nueva (`versiones_de_vocabulario.revision`, de una secuencia: ningún
  borrador de ninguna lista repite una, ni uno creado de nuevo tras descartarlo o vaciarlo). Guardar, publicar y
  descartar llevan la revisión que la pantalla mostró (0 = sin borrador): `guardar_borrador_de_lista(..., p_revision)`,
  `publicar_lista(..., p_revision)` y `descartar_borrador_de_lista(..., p_revision)` (migración `20261203000400`) la
  comparan bajo el bloqueo de la fila vigente y, si cualquier otro guardado cambió el borrador (otra pestaña o WAV),
  rechazan con `borrador_cambiado` y la pantalla pide «Recarga la página». En publicar y descartar la revisión es
  opcional (nula = lo que hay, para el SQL de WAV y las pruebas). Descartar bloquea la fila vigente antes, como guardar
  y publicar, así que un guardado que esperaba detrás de un descarte ya no revive lo descartado. Una edición que deja el
  valor igual no guarda nada (ni cambia la revisión).
- Agregar valor, Editar y Crear valor no piden confirmación: solo escriben en el borrador, y el aviso «Cambios sin
  publicar» los muestra antes de publicar.
- Publicar (`publicar_lista`) deja la versión vigente como anterior y, por cada fusión, mueve marcas, tipos de gancho,
  tipo o evidencia al valor destino y anota cada una en `correcciones_de_etiqueta` (`accion = 'fusiona'`, `por_que`
  «Fusión al publicar la lista …»). Si la idea ya tenía el valor destino en ese campo y red, queda una sola marca: la
  fusionada si es decisión de Coni (`origen = 'coni'`) y la del destino no lo es (se mueve al destino y la otra se
  borra); si no, la fusionada se borra. Igual queda su fila en el registro y cuenta como movida. Un tipo de gancho fusionado se reemplaza en «Mis tipos» por
  el destino, una sola vez y en su orden. La ficha de la idea no muestra las fusiones como «Corregida por ti» y el lote
  semanal no las cuenta como hechas; el informe mensual (6c-3) puede contarlas o dejarlas fuera por `accion`.
- Carrera aceptada (documentada en `20261203000200`): una extracción que leyó la lista antes de publicar puede escribir
  después una marca con el valor ya fusionado. Queda ahí y llega al lote semanal como `retirado`, donde Coni decide.
- Retirar deja las marcas como están; las que no son de Coni llegan al lote semanal con motivo `retirado` (después de
  `otro`), y también una marca cuyo valor ya no está en la lista vigente (tras volver a una versión anterior).
- Historial por lista con «Volver a esta versión» (no con un borrador pendiente). Lo fusionado queda movido.
- «Lo que no calzó» (`/ajustes/listas/no-calzo`): las marcas en Otro u Otra que Coni no ha decidido. Crear valor (va al
  borrador con las marcas, que se mueven al publicar), Asignar a… (`asignar_otro`, al tiro) y «Otro está bien»
  (`confirmar_otros`). «Ver la idea» abre la idea sin vuelta a la lista.
- tipo y evidencia no admiten valores nuevos: los fijan el check de `afirmaciones` y los enums de la extracción.
  Abrirlas pide cambiar la extracción y desplegar Trigger.
- Publicar cambia la huella de extracción (`versionDeExtraccion`): un material a medio extraer vuelve a extraer sus
  tramos.
- Migraciones `20261203000100`, `20261203000200`, `20261203000300` y `20261203000400`, en ese orden y antes de la
  app. Sin despliegue de
  Trigger. Falta: staging (MCP) y producción con OK de Federico.
- Pruebas: `tests/integration/listas.test.ts` y `datos-listas.test.ts`, unit `tests/unit/listas*.test.ts(x)`, e2e
  `tests/e2e/listas.spec.ts` y `listas.escritorio.ts` (con `CAPTURAS_DE_LISTAS=1` guarda capturas a 375, 768, 1024 y
  1280). Las pruebas que escriben restauran las listas con `restaurarListas()` (`tests/integration/listas-comun.ts`).

## Pantallas de sistema, barras y «Volver» (issue 41, cambio 28, entrega 28a)

- Pantallas de sistema en español: `app/(app)/not-found.tsx` (con la navegación de la app) y `app/not-found.tsx` (una
  dirección fuera de toda ruta) dicen «No encontré esta página.» con «Ir a Inicio». `app/global-error.tsx` trae su
  propio documento (`lang="es-CL"`, `globals.css` y la clase de la letra Geist, sin proveedores; `--letra` cae a
  `ui-sans-serif` si la variable de la fuente falta). `app/(app)/error.tsx` suma «No se perdió nada de lo que ya
  firmaste.» e «Ir a Inicio» (un `<a>`: carga completa). Los textos viven en `lib/dominio/pantallas-de-sistema.ts`.
  Con `loading.tsx`, un `notFound()` responde 200: las pruebas miran el texto.
- Next 16.4 pasa `retry` a `error.tsx` y `global-error.tsx`, ya no `unstable_retry`: «Intentar de nuevo» no hacía
  nada desde que subimos a 16.4.5 (#71). `PropiedadesDeError` y las dos pantallas de error usan `retry`.
- Barras fijas (WCAG 2.4.11): `scroll-padding` en `html` reserva la barra inferior (abajo en el celular, arriba desde
  md) y, en el celular y desde md, la barra que flota sobre ella (`[data-barra-flotante]`: la de lote y las acciones
  de la carta de idea; `HuecoFlotante` mide su desplazamiento más su alto en `--hueco-flotante`). Si ese hueco cambia
  (el par crece al elegir carrusel) y la barra tapa el control enfocado, `HuecoFlotante` lo vuelve a mostrar con
  `scrollIntoView({ block: "nearest" })`, sin animación con movimiento reducido. Cuenta sus instancias: la última que
  se desmonta borra la variable; las demás la recalculan. Las reglas de 28a llevan `:not(:has([data-barra-de-firma]))`,
  así que en una pantalla que firma manda la regla de la barra de firma (#78) sin depender del orden ni de la
  especificidad. Con letra grande nada queda fijo.
- El aviso (`.aviso[data-lugar="nav"]`) sube sobre la barra flotante: `bottom` es el mayor entre su lugar de siempre y
  `--hueco-flotante` + 8 px, así que tras «Usar esta» no tapa el par durante sus 8 s (también sobre la barra de lote
  desde md).
- `--alto-nav` y `--alto-nav-arriba` salen de `--alto-pestana`: el ícono (1.45em) sobre la línea de la etiqueta, los
  dos a `--t-meta`, más 18 px, nunca menos de 3.5rem. Antes eran 3.5rem fijos y quedaban 2.8 px cortos (la pestaña
  mide 62.3 px con la raíz de 17 px); `barras-no-tapan-foco` mide la nav real a 375 y a 1024.
- Carta de idea: en el celular lo que va sobre «Después» y «Usar esta» (gancho, fuente y formato) terminaba bajo el
  borde de la barra inferior (medido con `MEDIR_CARTA=1` en `tests/e2e/carta-de-idea.spec.ts`: a 375 x 667 el
  formato termina en 605 y la barra empieza en 573, así que el par quedaba en 621..740). Que a 390 x 844 cupiera era
  de la siembra: con un ángulo también quedaba cortado. Ahora el par flota 8 px sobre la barra mientras la carta pasa
  debajo (`.acciones-de-idea`); desde md y con letra grande queda en la carta. Una carta sin «Por qué» termina en el
  par, que no puede flotar más allá del final de la carta. Con carrusel el par sigue en dos filas (unos 135 px): a 375
  px el par mide 295 y «Después» con «Hacer el carrusel» piden 346 (116 + 8 + 222), y acortar el texto no alcanzaba
  sin perder el sentido (a 375 también «Usar esta» va en dos filas: dos columnas de 8.5rem no caben en 295 px). La opción elegida queda a la vista por el `scroll-padding` y `HuecoFlotante`.
- «Volver» inteligente (`components/ui/volver-inteligente.tsx`, lee la pantalla con `usePathname` y
  `useSearchParams`) solo en las piezas (guion, carrusel en las puertas 1 y 2, video y los estados sin firma de
  `EstadoSencillo`), el Calendario y el banco de ideas; el resto mantiene su padre fijo. `RastroDeNavegacion` (en el
  layout de la app) anota por pestaña en `sessionStorage` (`conidolly:rastro`) de qué pantalla llegó, con ruta y
  búsqueda; las dos pantallas de una misma pieza conservan el rastro. Regla (`lib/dominio/volver.ts`): con
  `?desde=aviso`, Inicio; si llegó navegando en la app, vuelve con el historial y dice «Volver»; abierta directo,
  recargada o con el botón atrás del navegador, Inicio. El servidor dibuja «Inicio» y el cliente cambia después de
  montar.
- Límites aceptados: los `router.replace` dentro de la misma pantalla (cerrar un aviso, `?firmada=`, `?deshecho=1`)
  borran `?desde=aviso`; no hace daño, porque esa pestaña llegó con carga completa y «Volver» igual lleva a Inicio. El
  `anterior` del rastro puede guardar parámetros de paso como `?v=`.
- `rutaDeAviso` agrega `?desde=aviso` a toda ruta menos Inicio; `/video/<id>` de un carrusel y `/guion/<id>` de un
  reel ya grabado lo conservan al redirigir. Los push que mandan las tareas de Trigger lo llevarán desde el próximo
  despliegue de Trigger; mientras, un push abre la app con carga completa y «Volver» ya lleva a Inicio.
- `docs/DESIGN.md`: The Always Light Rule (sin `dark:` ni `prefers-color-scheme: dark`, revisado en
  `tests/unit/diseno-reglas.test.ts`) y The Undo Window Rule (el «Deshacer» de 8 s se queda).
- Pendiente con Coni: si la barra inferior vuelve a Guion y Video. 28b (firma) está en la sección siguiente; 28c
  (gasto) y 28d (autoguardado) están más abajo.
- Pruebas: unit `pantallas-de-sistema`, `error-de-pantalla`, `volver`, `volver-inteligente`, `volver-en-pantallas`,
  `rastro-de-navegacion`, `hueco-flotante`, `avisos`, `diseno-reglas`; e2e `pantallas-de-sistema.spec.ts` y
  `.escritorio.ts`, `volver.spec.ts` y `.escritorio.ts`, `barras-no-tapan-foco.spec.ts` (390 x 844 y 375 x 667, Tab y
  Shift+Tab, también los controles de las barras contra la nav y el aviso) y `.escritorio.ts`, `carta-de-idea.spec.ts`
  (con ángulo: carrusel con flechas y con toque, y el aviso sobre el par). Las capturas de página completa dejan
  `[data-barra-flotante]` en su lugar (`position: static`), como la nav y las otras barras. El error forzado de las pruebas quita y devuelve `select` sobre `public.consultas`.
- Ojo al correr e2e justo después de cambiar `app/globals.css`: dos veces el `next build` del `webServer` de
  Playwright sirvió el CSS anterior (la regla nueva no estaba en `.next/static/chunks/*.css`). Un `pnpm exec next
  build` a mano lo arregló; si una prueba de CSS falla sin razón, revisa el chunk antes de tocar el código.

## Firma que reintenta y la siguiente pieza (issue 41, cambio 28, entrega 28b)

- Firmar dos veces no hace daño: las cuatro funciones de firma de `lib/acciones/piezas.ts` (`aprobarGuion`,
  `firmarCarrusel`, `aprobarCarrusel`, `aprobarVideo`) usan `yaFirmada`: si la versión guardada es la vista más uno,
  el estado es el que deja esa firma y el hash guardado (y en la puerta 2 el video o la versión del carrusel y la
  fecha) es el que firmaría esta llamada, responden ok con la versión guardada y no disparan nada de nuevo. Cualquier
  otra diferencia sigue en «Esto cambió mientras lo revisabas…». Sin migración ni columnas nuevas.
- `aprobarCarrusel` y `aprobarVideo` ahora devuelven `{ version }`, como las puertas 1.
- La firma reintenta sola (`lib/dominio/firma-con-reintento.ts`, `components/use-firma.ts`): solo un error lanzado
  (la petición no tuvo respuesta) se reintenta, tres veces después del primer intento, a 1, 2 y 4 s; un `Resultado`
  vuelve de inmediato. La barra lo anuncia en una región `aria-live="polite"` (`components/estado-de-firma.tsx`) y,
  si todo falla, muestra el bloque con «Reintentar ahora» y «Volver a la pieza» (foco al título, que ahora es
  `tabIndex={-1}`).
- Después de firmar, las cuatro pantallas reemplazan la dirección por `?firmada=<versión>`. La página la acepta si es
  un entero no mayor que la versión guardada, el estado es el que deja esa firma y no hay explicación
  (`lib/dominio/firma-reciente.ts`); no se exige igualdad porque el render del reel toma la pieza unos 10 s después y
  una subida a mano mueve la versión de un programado. `DespuesDeFirmar` pone primero la confirmación (con el foco,
  salvo en la puerta 1 del reel, donde «Deshacer» lo conserva), luego «Siguiente: …» y «Listo por ahora», o «No queda
  nada por firmar.» e «Ir a Inicio». El refresco cada 4 s agrega `?v=` y conserva `firmada`.
- La siguiente pieza (`lib/dominio/siguiente-por-firmar.ts`, leída por `leerSiguientePorFirmar` en
  `lib/datos/inicio.ts`): los estados de `ESPERAN_FIRMA` de Inicio, la que sale primero según
  `fechas_propuestas.publicar_en` vigente (`propuestaVigente` con la regla de la Agenda: una propuesta pasada o en la
  hora de una pieza firmada cuenta como sin fecha) y después la más antigua. Incluye piezas con explicación (Inicio las muestra como
  aviso). «Guarda dónde quedé» espera la sesión guiada del cambio 25; la línea de plazo espera la fecha flexible del
  cambio 23.
- Límites aceptados: si la pieza avanzó dos veces antes del reintento (el render del reel o el armado del carrusel ya
  la tomó), el reintento todavía dice «Esto cambió…» aunque la firma quedó guardada, y «Reintentar ahora» no lo
  arregla; al recargar se ve el estado real. Con 7 s de espera contra los 10 s del render es raro. Un `?firmada=`
  abierto en otro dispositivo mientras la pieza sigue en ese estado muestra «Siguiente» otra vez; no firma nada.
- Criterios de aceptación de la firma, con la prueba de cada uno y lo que solo se confirma en el iPhone:
  `docs/diseno/criterios-de-aceptacion-firma.md`.
- Pruebas: unit `firma-repetida`, `firma-con-reintento`, `use-firma`, `estado-de-firma`, `firma-reciente`,
  `siguiente-por-firmar`, `despues-de-firmar`, `fechas` y las cuatro pantallas; integración `acciones-piezas`,
  `acciones-carrusel`, `siguiente-por-firmar-datos`; e2e `firma.spec.ts` y `firma.escritorio.ts` (las cuatro puertas
  hasta la vista después de firmar, el foco de cada una y de «Deshacer», y cortan la petición de la Server Action con
  `page.route` sobre la dirección de la pantalla; `route.fetch()` y luego `abort` simula la respuesta perdida después
  de firmar). Lo común de las dos está en `tests/e2e/firma-puertas.ts`.

## Costo en cada botón que gasta y el gasto del mes (issue 41, cambio 28, entrega 28c)

- Las estimaciones de cada reserva viven en `lib/dominio/estimados.ts` (puro, para que las pantallas las lean);
  `lib/produccion/comun.ts` las reexporta. `ESTIMADO_REVISION_USD` y `ESTIMADO_CLASIFICAR_USD` salieron de
  `lib/acciones/guion.ts` e `ideas.ts`. Mismos valores.
- `lib/dominio/costo-de-accion.ts`: `costoDeAccion` lleva cada botón a la estimación que reserva su camino y
  `textoDePrecio` dice «cerca de US$ 0,50». `Boton` nombra un botón de texto con precio en un solo `aria-label`
  («Hacer el carrusel, cuesta cerca de US$ 0,50»): Chrome y Safari separan con un espacio los hijos de un flex y
  dejaban «Hacer el carrusel , cuesta». Solo una etiqueta hecha de nodos usa el `sr-only` «, cuesta». El precio baja
  de línea si no cabe, y un botón con precio no lleva su flecha (el precio ocupa ese lugar).
- Con precio: «Hacer los guiones (N)» y «Escribir N guiones» (US$ 0,50 por guion: solo Claude; la voz tiene su propio
  precio), «Hacer el carrusel», «Proponer pilar y alertas», «Pedir cambios», «Pedir este cambio», «Guardar cambios»,
  «Reintentar» del guion, del carrusel que no se escribió y del video, y en la Biblioteca «Reprocesar» y «Reintentar»
  con `costo_estimado_usd`. Sin precio porque no gastan: «Usar esta», «Rehacer el diseño», la firma del carrusel (su
  consecuencia dice que acortar una lámina que no cabe cuesta cerca de US$ 0,20), «Reintentar (no se cobra)» y los
  reintentos de publicación. «Subir» no tiene precio: la estimación llega después, en «Lo estoy procesando».
- Indicador (`lib/presupuesto/indicador.ts`, `components/indicador-de-gasto.tsx`, leído una vez por petición con
  `cache` en `lib/datos/indicador-de-gasto.ts`): Inicio siempre («US$ 12 de 40», bajo «Hola, Coni», su propia copia);
  las demás pantallas desde el 80% del tope («Va en el 85% · …», «Pasaste el tope · …», o el texto del límite). El
  porcentaje sale del monto redondeado a centavos, como el tono. La copia del layout
  (`components/indicador-fuera-de-inicio.tsx`, cliente) va dentro de `main` y no se dibuja en `/` ni en
  `/ajustes/presupuesto` (decide la ruta, así el servidor tampoco la pone ni salta mientras carga Inicio). Donde la
  página muestra el texto del límite (`ExplicacionParaConi`, la voz) se esconde con `data-sin-indicador` y
  `group-has-[[data-sin-indicador]]/main:hidden`. Su nombre accesible es un solo `aria-label` («Gasto del mes: …»),
  por la misma razón que `Boton`. Con tope 0 no hay indicador.
- El layout no se vuelve a dibujar al navegar dentro de la app: la copia parte con su lectura y, en cada ruta nueva,
  pide `leerIndicadorAccion` (`app/(app)/acciones.ts`), que lee con la sesión de Coni y nunca lanza. Si la lectura
  falla, se registra y queda la línea anterior (o ninguna).
- Tono y monto: `tonoDelGasto` y `montoContraElTope` en `lib/presupuesto/presentar.ts`, los mismos del panel y de la
  fila de Ajustes. Pasado el tope, la línea usa `text-error`, como la barra del panel (permitido en
  `diseno-reglas.test.ts`).
- Pruebas: unit `estimados`, `costo-de-accion`, `indicador-de-gasto`, `indicador-de-gasto-componente`,
  `presentar-presupuesto`, `ui-boton` y las pantallas de cada botón; e2e `gasto.spec.ts` (nombres exactos de los
  botones con precio, 375 px, un gasto nuevo visto al navegar sin recargar) y `gasto.escritorio.ts` (la línea arriba
  del título y en una línea a 768, 1024 y 1280 px). Unit `indicador-fuera-de-inicio` (rutas y relectura).

## Borrador automático en los campos de texto largos (issue 41, cambio 28, entrega 28d)

- Si a Coni la interrumpen mientras escribe (una llamada, otra app, el teléfono que se bloquea, una recarga), lo que
  escribió vuelve cuando abre el mismo campo: «Recuperé lo que estabas escribiendo.» con [Usarlo] y [Descartar]. Si el
  texto guardado cambió desde entonces (otro dispositivo o una versión nueva de Claude), agrega «Es de una versión
  anterior del texto.». «Usarlo» solo llena el campo: no guarda, no firma ni gasta.
- Vive en el dispositivo (`localStorage`, enfoque A de la spec): sin tabla, sin migración, sin Trigger. Clave
  `borrador:<campo>:<id>` con `{ texto, en, base }` (`lib/dominio/borrador.ts`, puro). Dura 7 días y cualquier campo
  que se abre barre los vencidos.
- `components/use-borrador.ts`: escribe 1 s después de la última tecla, y al tiro en `pagehide`, al pasar a otra app
  (`visibilitychange`) y al cerrar la pantalla con una escritura pendiente. No escribe en el primer render. Mientras el
  aviso está a la vista la espera de 1 s no pisa lo recuperado, pero al salir (recarga, otra app, cerrar la pantalla)
  gana lo último que escribió, sobre la base del borrador leído: el aviso siguiente ofrece ese texto. Si el texto
  vuelve a ser el guardado, borra la clave. Si el almacenamiento falla (ventana privada, cuota llena), el campo sigue
  funcionando y queda un `console.error` por montaje.
- Cada pantalla limpia solo cuando su acción respondió `ok: true`; un guardado que falla deja el borrador. Donde el
  campo sigue editable mientras guarda se usa `limpiarSiSigue(enviado, guardadoAhora?)`: limpia si la caja aún tiene
  lo enviado y, si escribió algo mientras tanto, eso queda como borrador sobre lo recién guardado (guion y su texto,
  Instagram, LinkedIn, «Pedir este cambio» del carrusel en las dos puertas, Subir, ficha, pilar, red, valor de lista,
  publicar la página de IA). `limpiar()` simple donde el campo no puede cambiar o se reemplaza a propósito: idea
  propia, «Cancelar» de Instagram y LinkedIn, «Sí, descartar» de la ficha y «Volver a esta» de la página de IA.
- `components/borrador-recuperado.tsx`: el aviso en línea sobre el campo, región `polite` que se llena después de
  montar, no mueve el foco y abre el `<details>` que lo contiene («Editar el guion», «Pedir cambio», «Así sale en
  Instagram»). «Usarlo» pone el foco en el campo con el cursor al final.
- Campos (`campo`, `id`): guion y su texto (`guion`, `guion-texto`, pieza); texto de Instagram y de LinkedIn en la
  puerta 2 (`texto-instagram`, `texto-linkedin`, pieza; el aviso sale también en lectura y «Usarlo» abre el editor;
  «Cancelar» lo descarta); «Pedir este cambio» del carrusel en las dos puertas (`carrusel-cambio`,
  `carrusel-cambio-puerta-2`); idea propia (`idea-propia-gancho`, `idea-propia-tema`, `nuevo`; el aviso sale al
  volver a abrir «Escribir una idea mía»); Subir (`subida-entrada`, `subida-transcripcion`, `nuevo`; la transcripción
  aparece cuando vuelve el enlace de YouTube); ficha de un material (`ficha`, un solo borrador en JSON para toda la
  ficha); definición de un pilar (`pilar-definicion`, `nuevo-<red>` o el id); manual y receta de una red
  (`red-manual`, `red-receta`; «Conexión» no se guarda en el dispositivo); descripción de un valor de lista
  (`valor-descripcion`, `<clave>:<valor>` o `<clave>:+nuevo`, porque `claveNueva` nunca pone «+» y un valor que se
  llama `nuevo` tiene su propio borrador; `FormularioDeValor` recibe `idDelBorrador` y `esNuevo`, y su `alGuardar`
  trae `alGuardarse` para que el padre lo limpie). «Lo que no calzó» («Crear valor») y «Agregar valor» del editor de
  la lista comparten a propósito el borrador del valor nuevo de cada lista: es el mismo valor por crear, y lo que
  empezó en una pantalla sigue en la otra. Página de IA (`pagina-de-ia`, `transparencia`).
- Límites aceptados: el borrador no viaja entre dispositivos; queda hasta 7 días en el teléfono de Coni después de
  que deja de editar; si escribe de nuevo justo después de publicar la página de IA, antes de que la página se
  refresque, ese borrador nuevo puede decir «versión anterior». El manual de red del cambio 18 tendrá borrador cuando
  exista.
- Pruebas: unit `borrador`, `use-borrador`, `borrador-recuperado`, `texto-de-instagram` y las pantallas
  (`editor-de-guion`, `texto-linkedin`, `pantalla-carrusel`, `puerta-2-carrusel`, `idea-propia-angulo`,
  `biblioteca-formulario-de-subida-flujo`, `biblioteca-ficha`, `biblioteca-ficha-editable`,
  `biblioteca-formulario-de-pilar`, `biblioteca-formulario-de-red`, `listas-editor`, `listas-no-calzo`,
  `editor-de-pagina-de-ia`); `tests/setup.ts` vacía `localStorage` antes de cada prueba. Las que limpian tras guardar
  prueban primero que el borrador existe (`pagehide` y leer la clave). e2e `borrador.spec.ts` y
  `borrador.escritorio.ts` (texto del guion e idea propia: recarga, aviso, axe, «Usarlo», guardar, recarga sin aviso;
  y escribir con el aviso a la vista, recargar y que el aviso ofrezca lo más nuevo), con los pasos en
  `tests/e2e/borrador-comun.ts`.

## Taller de combinaciones (issue 32, cambio 21, entrega 21a)

- Qué hace: Coni elige 2 o 3 temas (desde Temas «Combinar», desde una idea del banco «Combinar con otro tema» o en
  Biblioteca > Taller), ve gratis qué comparten (pilares y fuerza por red, red sugerida, personas en común, respaldo y
  avisos) y paga una ronda («Combinar, cuesta cerca de US$ 0,30») que escribe 4 a 6 opciones. Cada opción se guarda en
  el banco (teoría e idea con origen `taller`, fijada; con su gancho si lo editó: «Guardada con tu gancho.») o se
  descarta con motivo; «Deshacer» dura 8 s en pantalla y 20 s en la base. Después de una ronda lista: «Pedir más
  opciones» y «Sumar un tercer tema».
- Piezas: migraciones `20261208000100` a `000500`; `lib/dominio/taller/*` (selección, qué comparten, opciones,
  rondas); `lib/proveedores/anthropic/taller.ts` (prompt con caché); `lib/taller/generar.ts` y `tarea.ts`; tarea
  Trigger `taller-combinar` (cola `taller`, una a la vez, 300 s); acciones en `lib/acciones/taller.ts`; lecturas en
  `lib/datos/taller.ts`; pantallas en `app/(app)/biblioteca/taller/` y el modo `?combinar=1` de Temas (vive en
  `FiltrosDeTemas`, así un filtro no lo apaga); línea «Taller de combinaciones» en Ajustes > Presupuesto.
- Decisiones (ver «Amendments» de la spec): cada intento usa una clave de reserva nueva y lo pagado queda en
  `taller/<ronda>/opciones.json`, así un reintento no cobra dos veces; una ronda pagada se guarda aunque Claude quede en
  pausa; si una ronda falla después de pagar, se anota lo que Claude cobró y no se reintenta; una corrida vieja que
  llega tarde no hace nada. El estado vive en `rondas_taller`. Si Trigger no toma el disparo, la acción igual responde
  bien (la ronda ya quedó guardada) y a los 2 minutos la pantalla ofrece «Intentar de nuevo». La opción lleva pilar;
  «Sumar un tercer tema» no crea nada hasta «Combinar». `ESTIMADO_COMBINAR_USD` (0,30) es provisorio: staging no tiene llave de Claude (la
  ronda de prueba del 08-12 dio 401 y quedó como pausa, sin cobro), así que se calibra con las primeras rondas reales:
  `select estimado_usd, real_usd from gastos where paso = 'taller'`, nuevo valor = costo real × 1,5.
- Escritorio: la Biblioteca usa su ancho (76rem). La entrada pone «Qué comparten» al lado del selector desde md; las
  opciones van en 2 columnas desde md y 3 desde xl; Temas en modo combinar, casillas en 2 columnas junto al panel.
- Cómo probar: `pnpm test:db tests/integration/taller-`, `pnpm exec playwright test tests/e2e/taller.spec.ts
  --project=app` (impostor + TDAH, cinco opciones, guarda dos, descarta una) y `tests/e2e/taller.escritorio.ts
  --project=escritorio` (anchos medidos a 768, 1024 y 1280 px, axe). La escena e2e usa la siembra de integración
  (`tests/integration/taller-siembra.ts`) y escribe las opciones como la tarea.
- Pendiente: 21b en producción (ver la sección siguiente); 21c (aviso semanal con su control de silencio, el cambio
  del motor del domingo y «Ver sugerencias»).
  Producción: migración con dry-run, merge y deploy de Trigger con OK de Federico. Hasta que corre el deploy de
  Trigger, «Combinar» deja rondas esperando sin cobrar, así que el deploy va justo después del merge.

## Taller: aprender y sugerir pares (issue 32, cambio 21, entrega 21b)

- Qué hace: el Taller aprende de lo que Coni combina (pares, enfoques que guarda, si prefiere temas cercanos o lejanos
  y mismo pilar o no) y, desde 10 combinaciones propias, muestra en la entrada del Taller (sin temas elegidos)
  «Combinaciones que podrían interesarte»: 3 pares por puntaje y 1 «Algo distinto», cada uno con su razón («Combinas
  seguido X con Y. ¿Probaste X con Z? Comparten 2 personas citadas y en LinkedIn calzan bien.»). Antes de 10 dice
  «Cuando lleves 10 combinaciones te sugiero pares. Llevas N.». «Combinar» en una tarjeta abre el Taller con los dos
  temas (gratis); paga recién en «Combinar» de la entrada, y la combinación queda con `propuesta_por = 'sugerencia'`,
  `entrada = 'sugerencia'` y `sugerencia_id`. Sumar un tercer tema conserva la sugerencia; quitar uno de sus dos temas
  la suelta. «No me interesa» la descarta (el foco pasa al título de la sección) y ese par no vuelve. Abajo, hasta 2
  líneas de balance («Este mes no combinaste nada del pilar X en Instagram.»). En la pantalla de una combinación, las
  opciones salen en el orden de los enfoques que ella guarda (orden de Claude mientras tenga menos de 5 reacciones).
- Todo gratis: base y TypeScript, sin Claude y sin cambio en Trigger.
- Piezas: migraciones `20261208000600` (tabla `taller_sugerencias`, `combinaciones.sugerencia_id`,
  `semana_del_taller`, `guardar_sugerencias`, `descartar_sugerencia`), `000700` (`taller_pares`) y `000800`
  (`pedir_combinacion` con `p_sugerencia`); `lib/dominio/taller/perfil.ts`, `sugerencias.ts`, `balance.ts`; lecturas en
  `lib/datos/taller.ts`; `lib/taller/panel.ts`; pantallas `app/(app)/biblioteca/taller/sugerencias.tsx`,
  `tarjeta-de-sugerencia.tsx` (la página lee el panel junto con lo demás, solo sin temas elegidos, como resultado
  explícito: si falla, deja el error en el log, una línea tranquila arriba y el selector sigue).
- Decisiones (ver «Ajustes a la spec» del plan `docs/superpowers/plans/2026-12-08-taller-21b.md`): las sugerencias se
  calculan la primera vez que abre el Taller en la semana (lunes, Santiago, `semana_del_taller()` de la base) y se
  guardan; `guardar_sugerencias` toma un candado por semana y no guarda nada si la semana ya tiene las suyas (dos
  pestañas no mezclan juegos); el motor semanal enseña pares a medio peso; «cercano» es relativo a la mediana de
  cercanía de sus temas, no un 0,7 fijo; el orden de una combinación aprende de las otras, así las tarjetas no se
  mueven mientras reacciona; la razón dice «personas citadas» (no sabemos el género); `taller_pares` se lee por
  páginas (max_rows 1000). La lectura de la semana lleva su propio `AbortSignal`: el panel lee, guarda y vuelve a leer
  en el mismo render, y Next memoiza los GET idénticos de un render (sin eso, la primera apertura de la semana decía
  «no tengo más sugerencias»; solo el e2e lo ve).
- Escritorio: tarjetas en 2 columnas desde md y 4 desde xl, a todo el ancho. El panel se lee con la página (no llega
  en streaming), así que el selector no se mueve al cargar: los e2e miden el salto de diseño (antes 0,50 en el
  teléfono y 0,18 a 0,32 en escritorio; ahora bajo 0,01).
- Balance: una combinación cuyo tema se fusionó después cuenta para el tema que quedó (`fusionado_en`), así una
  fusión no inventa un «no combinaste nada». Con 10 combinaciones o más y ningún par libre no se guarda nada y dice
  «Esta semana no tengo sugerencias para ti.» (sin «más», que queda para cuando ya las descartó o combinó todas).
- Cómo probar: `pnpm test:db tests/integration/taller-` y `tests/integration/acciones-sugerencias.test.ts`,
  `pnpm exec playwright test tests/e2e/taller-sugerencias.spec.ts --project=app` (10 combinaciones sembradas: cuatro
  sugerencias, descarta una, combina otra) y `tests/e2e/taller.escritorio.ts --project=escritorio`.
- Costuras vacías (null o lista vacía, nunca inventadas): «territorio nuevo» por tema (cambio 3b; el interés ya entra desde 3a), vecinos de
  la vigilancia (cambio 24, origen `vigilancia` reservado), rendimiento de lo publicado (cambio 13, `rinde`), receta
  por red (cambio 16, `puntuar` de `ordenarOpciones`).
- Pendiente: 21c (aviso semanal con su control de silencio, el cambio del motor del domingo y «Ver sugerencias»).
  Producción: migración con dry-run y merge; sin deploy de Trigger.

## Cobros de Claude por respuestas inservibles (#147, #151 y #153, 08-12-2026)

Claude cobra una respuesta aunque no sirva: un rechazo, un corte por `max_tokens`, un JSON fuera de esquema o ids que
no calzan. Antes esas fallas soltaban la reserva y el límite del mes no las veía.

- **Marca de cobro.** `pedirJson` marca todo error posterior a una respuesta (`marcarCobro`, `cobroDeFalla`, en
  `lib/proveedores/anthropic/nucleo.ts`); la lectura de imágenes y el acortado marcan los ids que no calzan, con lo
  gastado en lotes anteriores. `costoDeFallaDeClaude(error)` da lo cobrado, 0 si Claude no respondió.
  `quizaCobrada(error)` trata un tiempo agotado o una conexión abortada como posible cobro.
- **`pagarPaso`** confirma por defecto lo cobrado en todo paso con `proveedor: "anthropic"` (motor semanal, temas,
  traducción, pasos del material, Taller). La revisión del guion y el pilar de la idea propia usan
  `cerrarTrasFalla`, que registra la falla del cierre sin tapar el error original. El `costo_usd` de la corrida del
  motor suma también los lotes cobrados que fallaron (PR #150).
- **Producción, carrusel y acortado** (PR #152 y #154): lo cobrado se confirma en una fila aparte
  `<clave>:falla:<uuid>` (`confirmarCobroDeFalla` en `lib/produccion/comun.ts`, reservada como firmada porque ya se
  gastó). La clave de la ronda queda así:
  - `liberado` con `sin_cobro=false`: Claude se negó; **no se vuelve a pedir**.
  - `liberado` con `sin_cobro=true`: cualquier otra falla, cobrada o no; la próxima reserva la reabre
    (`reabrir: true`) y vuelve a pedir. Un tiempo agotado anota el estimado de la ronda como posible cobro.
  - `reservado`: el proceso murió antes del catch, o no se pudo anotar el cobro; el barrido la cuenta.
  - `soltarParaReintentar` depende de `queue: { concurrencyLimit: 1 }` en `producir-pieza` y `armar-carrusel`:
    `liberar_gasto` no revisa quién tiene la clave.
- **Barrido de gastos:** a las 24 h suelta las claves de Claude con `sin_cobro=true` (antes dejaba la marca de rechazo
  y el guion quedaba para siempre como «Claude no quiso»). Voz y HeyGen no cambian.
- **Reintentos:** `decisionSinRepetirCobro` (`lib/produccion/reintentos.ts`) en `taller-combinar`,
  `procesar-material`, `producir-pieza` y `armar-carrusel`: una respuesta cobrada no se reintenta; lo pasajero sí. Un
  tiempo agotado se reintenta y cada intento anota su estimado (cuenta de más, nunca de menos). El motor semanal
  sigue reintentando una respuesta fuera de esquema. Un reintento tras un 5xx en guion o carrusel vuelve a pasar por
  el tope y puede terminar en `limite`.
- **Huecos conocidos (#151):** si un lote de la lectura falla por un error pasajero, se pierde lo pagado por los
  lotes anteriores; si el proceso cae entre reservar y confirmar la fila `:falla:`, el barrido la suelta a las 24 h.

## Cambio 5d (Escuchar, «Fuente:» con el evento, lote semanal; issue #20)

Spec `docs/superpowers/specs/2026-12-16-escuchar-fuente-lote-5d-design.md`, plan `docs/superpowers/plans/2026-12-16-escuchar-fuente-lote-5d.md`.

- **5d-1 «Escuchar antes de firmar»** (PR #171, 16-12-2026, sin migración ni Trigger). En la puerta 1 del reel y del
  carrusel, una fila por afirmación con minuto (`components/escuchar.tsx`, lector `lib/datos/momentos.ts`). YouTube abre
  en el segundo; un audio o video subido pide una URL firmada de 10 min (`urlDelFragmento`, solo Coni, material visible)
  y suena hasta `hasta` o 30 s. Materiales marcados para borrar no muestran fila.
- **5d-2 «Fuente:» con el evento** (PR #172, migración `20261216000100_respaldo_con_evento.sql`, Trigger `20261216.1`).
  `lineaDeFuente` agrupa por evento: «Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)». El evento
  viaja en `fuente.evento` del respaldo congelado y entra al hash solo si existe: las piezas firmadas antes no cambian.
  Fuente creada en producción el 16-12: «AI for Mental Health Symposium» (Stanford Medicine, 2026), asignada a los 6
  materiales AI4MH.
- **5d-3 lote semanal único** (PR #174, 16-12-2026, migración `20261216000200_lote_unico.sql`, sin Trigger). El lote
  del lunes toma primero hasta 5 voces propuestas (`estado = 'propuesta'`, sin `rol = 'publico'`, material visible; por
  número de ideas y luego la más antigua) en `lote_de_voces_items`, y las etiquetas dudosas llenan los cupos que quedan.
  `llenar_lote_de_etiquetas` pasó a plpgsql con la misma firma; `voces_de_la_semana()` lee las voces pero no arma el
  lote, así que siempre se lee después de `lote_de_la_semana` (`leerTarjetas` en `lib/datos/lote-de-etiquetas.ts`).
  La página `/biblioteca/etiquetas/revisar` se llama «Para revisar esta semana»: «Quién habla» primero (material y
  «Escuchar» en la frase, o en el primer segundo si el nombre se leyó en pantalla), después «Etiquetas». Inicio muestra
  una línea, «Tienes N cosas para revisar», con «Revisar». El lote ya armado el 14-12 quedó sin voces; el del 21-12 trae
  5 de las 6 voces propuestas. Con esto el cambio 5 queda completo y #20 cerrado.

## Cambio 5a (transcripción con hablantes, issue #20)

Primera de cinco partes del cambio 5 (spec `docs/superpowers/specs/2026-12-09-transcripcion-5a-design.md`).

- **Scribe con hablantes.** `transcribir` (`lib/proveedores/elevenlabs.ts`) pide `diarize=true` y lee `end` y
  `speaker_id`. Un segmento se cierra al fin de una oración, a los 30 s o cuando cambia quien habla, así que nunca
  mezcla dos voces. `SegmentoTranscrito` es `{ segundo, hasta, hablante, texto }`; `hablante` es la etiqueta cruda
  de Scribe (`speaker_0`...) o `null`. Las personas detrás de cada etiqueta llegan en 5b.
- **Ubicación de voz con fin y hablante.** `{ segundo, hasta?, hablante?, pista: "voz" }` en `lib/ingesta/partes.ts`
  y en el lector de afirmaciones (`lib/dominio/biblioteca/ficha.ts`). `ubicacionDeCita` (`lib/ingesta/tramos.ts`) toma
  el inicio y el hablante de la pieza donde empieza la cita y el `hasta` de la pieza donde termina.
- **Claude no ve los hablantes todavía.** El texto de las afirmaciones no cambia y la ficha recibe la ubicación de voz
  como antes de 5a (`comoAntesDe5a` en `lib/proveedores/anthropic/ficha.ts`): ninguna huella de extracción se mueve.
- **Transcripciones guardadas antes de 5a** se leen tal cual (sin `hasta` ni `hablante`) y no se vuelven a pagar.
- **YouTube pegado conserva sus minutos.** `partesDeTranscripcionDeYoutube`
  (`lib/ingesta/limpiar-transcripcion-youtube.ts`) agrupa las líneas de «Mostrar transcripción» en estrofas como los
  segmentos de Scribe (fin de oración o 30 s, `finDeOracion` en `lib/dominio/oraciones.ts`), cada una con su segundo;
  un reloj menor que el anterior se descarta y sus palabras quedan en la estrofa abierta. Sin relojes queda el texto limpio de siempre; si no queda nada
  dicho, falla con «No encontré texto en el archivo.» como antes. Reprocesar un material de
  YouTube pegado ya existente vuelve a pagar su extracción con Claude porque sus tramos cambian (5e lo hace a
  propósito).
- **Precio de la transcripción como ajuste de Coni.** `ajustes.usd_por_hora_transcripcion` (US$ 0,22 por defecto,
  entre 0,01 y 5; migración `20261209000100_precio_de_transcripcion.sql`). Coni lo edita en Ajustes › Presupuesto
  («Precios de servicios»), por `guardarAjuste` con el campo `transcripcion`. `transcribirAudio` lo lee antes de
  reservar; la constante `USD_POR_HORA_TRANSCRIPCION` ya no existe.
- **Salida:** `supabase db push` (una columna nueva), merge y deploy de Trigger a producción (el procesamiento corre
  ahí), con OK de Federico para el push y el deploy.

## Cambio 5b-1 (eventos compartidos por materiales, issue #20)

Segunda parte del cambio 5: un material puede venir de un evento (simposio, congreso, charla) que comparten varios
materiales.

- **Tabla `fuentes`** (migración `20261209000200_fuentes.sql`): `nombre`, `anio`, `organizador`, `enlace`; nombre
  único sin mayúsculas ni tildes. Solo Coni y el mantenedor la leen; cada cambio queda en `eventos` por el trigger
  `auditar`. `materiales.fuente_id` apunta a ella con `on delete restrict` (un evento con materiales no se borra).
- **Funciones** (security definer, solo Coni): `crear_fuente` (si el nombre ya existe devuelve ese evento),
  `editar_fuente`, `asignar_fuente(p_material, p_fuente)` (`null` lo quita; `fuente_no_existe` y
  `material_no_existe`) y `materiales_de_fuente` (Coni o mantenedor), que cuenta los materiales visibles del evento.
- **Regla del año:** el trigger `materiales_anio_del_evento` copia el año del evento al material solo si el material no
  tenía año. Quitar el evento no borra el año.
- **Sin relleno:** ningún material existente recibe evento; Coni los asigna desde el detalle.
- **Pantallas:** Subir pregunta «¿Es parte de un evento? (opcional)» con buscador y «Evento nuevo»; el detalle muestra la
  sección «Evento» junto a autor y rol (teléfono y columna de escritorio), con «Editar evento» y el aviso «Cambia en los
  N materiales de este evento.» cuando N > 1; el panel lateral de la lista muestra «Evento: nombre (año)».
- **«Fuente:» de las ideas no cambia** hasta 5d: sigue saliendo de la ficha.
- **`materiales_visibles` no expone `fuente_id`**: quien necesite el evento lo lee de `materiales` o con
  `materiales_de_fuente`.
- **Salida:** `supabase db push` (tabla, columna y funciones nuevas), merge y deploy de Vercel; sin cambio de Trigger.

## Cambio 5b-2 (voces y autor por idea)

Tercera parte del cambio 5: en una grabación con varias personas, cada idea queda con el autor de quien la dijo.

- **Tabla `voces`** (migración `20261210000100_voces.sql`): una fila por hablante del material (`etiqueta` como
  `speaker_1`, `orden` de primera aparición, `rol` expositor, moderador, publico o coni, `nombre_propuesto`, `frase` y
  `frase_segundo` donde lo presentaron, `certeza`, `autor_id`, `estado` propuesta o confirmada, `afirmaciones`).
  Coni y el mantenedor la leen; solo el servicio escribe; trigger `auditar`. Una voz confirmada que no es el público
  siempre tiene autor; si se borra su autor vuelve a `propuesta` (trigger `voces_sin_autor`).
- **Autor nulo en las ideas:** `afirmaciones.autor_id` acepta `null` (sigue `on delete restrict`) y suma `voz_id`.
  Una idea sin autor queda fuera de todo lo que une con `autores`: motor, respaldo, ganchos, y ahora también
  `temas_resumen` (conteo de ideas, autores y evidencia), `biblioteca_de_ganchos` y `taller_comun` (total y fuertes).
- **Trigger cambiado:** `afirmaciones_siguen_autor` (cambiar el autor del material) mueve solo las ideas sin voz; las
  ideas con voz siguen el autor de su voz.
- **Funciones:** `confirmar_voz(p_voz, p_autor, p_rol)` (solo Coni; `autor_requerido`, `voz_no_existe`,
  `autor_no_existe`): pone el autor y el rol y se los da a las ideas de la voz; como `publico` las deja sin autor (no las
  borra) y vuelven si después elige una persona. Para el servicio: `guardar_voces` (crea o reutiliza autores por nombre
  o alias, solo entre los no marcados para borrar, nombre exacto primero y luego el más antiguo; no toca las voces que
  Coni confirmó) y `contar_afirmaciones_de_voces`, que al final del paso (y de cada reintento) da a cada idea el autor
  que su voz tiene en ese momento: una confirmación hecha mientras el material procesa no se pierde. `fusionar_autores` también mueve las
  voces.
- **Paso pagado `voces`:** con dos o más hablantes, Claude (Opus, esfuerzo bajo) nombra las voces una vez; el resultado
  queda en `materiales/<id>/voces.json` con su huella, así un reintento no paga de nuevo. Las ideas de voces que Claude
  marca como público se descartan antes de los embeddings. Un nombre «seguro» que no aparece en la grabación (frase de
  presentación, inicio de esa voz o presentaciones) baja a certeza media; la voz de Coni se confirma sola solo con
  certeza alta. El estimado es `estimarVoces(hablantes, autores)` (peor caso con 300 autores antes de procesar). Con un
  solo hablante todo sigue como antes, y un reproceso con un solo hablante borra las voces anteriores.
- **Pantallas:** el detalle muestra «Voces» después de «Evento» (teléfono y columna de escritorio): nombre, rol, ideas,
  estado y la frase con su minuto; «Confirmar» en un toque solo si Claude oyó el nombre (si no, «Elegir quién habla»,
  nunca se crean autores «Expositor N de …») y «Cambiar» con el selector de autor y el rol. Una voz que Claude tomó por
  público y Coni cambió a persona dice «Sus ideas no se guardaron. Reprocesa el material para recuperarlas.» La lista
  (tarjeta y tabla) y el panel lateral dicen «N voces por confirmar» («1 voz por confirmar»); el público nunca cuenta.
- **Fuera de 5b-2:** confirmaciones semanales en Inicio, la línea «Fuente:» con varios autores y «Escuchar» (5d);
  Gemini (5c); voces de transcripciones pegadas; reprocesar materiales antiguos (5e).
- **Salida:** `supabase db push` (tabla, columnas, vista y funciones), deploy de Trigger (paso nuevo) y merge con deploy
  de Vercel.

## Ingesta: materiales largos en varias corridas

Vale para todo material (nació en 5c y sigue igual sin Gemini). `procesar-material` dura a lo sumo 1800 s
(`DURACION_DE_CORRIDA_MS`) y deja 5 min al final para los vectores, los temas y la base (`MARGEN_FINAL_MS`). Antes de
cada paso pagado largo, `exigirTiempo` (`lib/ingesta/presupuesto-de-corrida.ts`) mira el peor caso del paso contado
desde que la corrida tomó el material (`corrida_desde`): la voz más el primer tramo de afirmaciones (o la ficha), dos
llamadas a Claude de 5 min (`LLAMADA_A_CLAUDE_MS`), empiezan solo hasta los 15 min; cada tramo siguiente, hasta los
20 min. Si no alcanza, lanza `SigueEnOtraCorrida`: la corrida suelta el material (`corrida_id` nulo, la hora del traspaso
en `corrida_desde`), lanza otra corrida de `procesar-material` (llave de idempotencia global por corrida, `ttl` de 1 h)
y termina como `sigue`. La nueva reusa todo lo pagado desde el almacén. Si la corrida encadenada nunca arranca,
`rescatarCorridasMuertas` (paso `corridas_muertas` de `mantenimiento-frecuente`) devuelve el material a las 2 h con
«Toca Reintentar».

## Issue #166 (YouTube desde la transcripción pegada)

Reemplaza la transcripción con Gemini del cambio 5c (spec `docs/superpowers/specs/2026-12-14-youtube-transcripcion-166-design.md`,
plan `docs/superpowers/plans/2026-12-14-youtube-transcripcion-166.md`). Trigger no llega a YouTube y Gemini resumía el
habla, así que un video entra solo desde la transcripción que Coni pega, con sus marcas de tiempo.

- **Subir.** Un link de YouTube exige un id de video («No reconozco ese enlace de YouTube.») y una transcripción con dos
  o más líneas con reloj (`lineasDeTranscripcionDeYoutube`, `lib/ingesta/limpiar-transcripcion-youtube.ts`): sin ella,
  «Falta la transcripción del video.»; sin relojes, «Copia la transcripción con las marcas de tiempo (0:00) para que
  cada idea quede con su minuto y su orador.». La ayuda (`PASOS_DE_YOUTUBE`) dice cómo copiarla desde «Mostrar
  transcripción».
- **Extracción** (`extraerDeYoutube` en `lib/ingesta/procesar.ts`). Sin `texto_pegado` (solo un material de antes) falla
  sin gastar: «Este video llegó sin transcripción. Bórralo y súbelo de nuevo pegando la transcripción.». Una
  transcripción sin relojes (solo una subida antes de #166) sigue como antes: una sola parte, sin turnos ni voces. Con
  relojes:
  1. **Descripción** (`leerDescripcion`, `lib/proveedores/youtube.ts`, YouTube Data API v3, gratis, una unidad de la
     cuota diaria por video): título, canal y descripción, recortados a 6000 caracteres. Es una ayuda, nunca una
     puerta: sin `YOUTUBE_API_KEY`, con la llave rechazada, con la cuota agotada (un 403 de cuota,
     `CuotaDeYoutubeAgotada`: vuelve recién a medianoche del Pacífico) o con un video que la API no devuelve (privado,
     borrado) sigue sin descripción y deja un `console.warn`; una falla pasajera (red, 408, 429, 5xx) se lanza y
     Trigger reintenta.
  2. **Turnos:** el paso pagado de 5e (`turnosDelMaterial`, `lib/atribucion/turnos.ts`; Claude `separarTurnos`,
     `paso turnos`, guardado en `materiales/<id>/atribucion/turnos.json` con huella) sobre las líneas. Antes de pagarlo
     se anota su estimado (`estimarTurnos`) en `costo_estimado_usd`, así la Biblioteca muestra un número durante la
     llamada y si el límite del mes lo frena ahí. Si Claude corta la respuesta por `max_tokens` (`RespuestaCortada`, ya
     cobrada), se cortaría igual otra vez: el material sigue sin hablantes (un solo autor, sin voces), con sus minutos,
     su título y su descripción, y queda un `console.warn`. Ese archivo es el mismo que usa la atribución de 5e con
     los subtítulos automáticos (otra huella): reprocesar uno de los 6 videos de producción paga los turnos de nuevo y
     pisa esa caché, y un `aplicar-atribucion` posterior también pagaría otra vez. No corrompe nada (la huella se
     verifica), solo cuesta unos US$ 0,10 por video.
  3. **Estrofas con hablante** (`estrofasDeLineas`): se cierran al fin de una oración, a los 30 s o cuando cambia quien
     habla; cada una lleva `hablante`. El texto antes del primer reloj queda como parte sin minuto.
  4. La extracción guardada (`partes-original.json`) es `{ titulo, partes, descripcion }`: el título es el del video y
     la descripción queda guardada, así un reintento no vuelve a preguntarle a YouTube.
- **Voces.** La descripción llega al pedido de voces como `descripcionDelVideo` y a la huella solo cuando existe (las
  huellas guardadas antes siguen calzando). Claude nombra a cada voz con el nombre escrito como en la descripción, sin
  grados ni títulos (`sinTitulos` los saca también en código: «PhD», «MD», «Dr.», «Prof.»...). Un nombre que está en la
  descripción cuenta como dicho para la certeza alta. `origen_del_nombre` suma «descripcion» (migración
  `20261214000200_voces_origen_descripcion.sql`) cuando la voz no tiene frase de presentación y su nombre, de dos
  palabras o más, está en la descripción; el detalle dice «Nombre tomado de la descripción del video» mientras el
  nombre sea el propuesto.
- **Llaves.** Solo `YOUTUBE_API_KEY` en Trigger.dev (Production y Staging; Google Cloud con YouTube Data API v3
  habilitada). Sin ella todo funciona, pero las voces se nombran solo por lo que se dijo.
- **Gemini fuera.** Se fueron `lib/ingesta/gemini.ts`, `lib/ingesta/gemini-tramos.ts`, `extraerConGemini`,
  `estimarAntesDeGemini`, el tope de 4 horas, `leerVideo`, `llaveGemini` y todo `lib/proveedores/gemini.ts` salvo
  `probarGemini`. Queda dormido: el proveedor «google» en gastos, pausas, presupuesto y el chequeo de pausas
  (`probarGemini`, que solo corre si hay una pausa «google» abierta, y ya nada la abre), `minutos_faltantes` (nulo en
  todo material nuevo) y las `pistas` y el origen «pantalla», para que las extracciones de 5c guardadas en staging se
  sigan leyendo. El origen «pantalla» y su migración `20261211000200_voces_origen_del_nombre.sql` quedan dormidos: solo
  los usó 5c en staging. Sacar el proveedor «google» del todo es una limpieza aparte con su migración; recién entonces se puede
  borrar `GEMINI_API_KEY` de Trigger.
- **Salida:** `supabase db push` (`20261214000200`), deploy de Trigger y merge con deploy de Vercel, cada paso con el OK
  de Federico. Antes, la prueba con datos reales en staging (tarea 9 del plan).

Historia: el cambio 5c (spec `docs/superpowers/specs/2026-12-09-gemini-5c-design.md`) transcribía un link de YouTube sin
transcripción con Gemini en ventanas de 20 min, con los nombres en pantalla como origen «pantalla». Llegó a producción
con Trigger `20261213.1`, pero ningún material de producción lo usó (spec de #166); #166 lo reemplazó.

## Cambio 5e (atribución de las 189 ideas del simposio)

Quinta parte del cambio 5 (spec `docs/superpowers/specs/2026-12-13-atribucion-5e-design.md`): las 189 afirmaciones de
los 6 materiales del AI4MH Symposium 2026 (procesadas antes de 5a con la transcripción pegada) reciben su voz, su autor
y su minuto, calzando cada cita con los subtítulos automáticos de YouTube (enmienda del 14-12-2026: Gemini resumía el
habla y dejaba 14 de 41 citas sin lugar; los subtítulos las tienen todas). Código: `lib/atribucion/` y
`trigger/atribuir-simposio.ts`.

Los subtítulos (`en-orig`) de los 6 videos están en el repo, en `lib/atribucion/subtitulos/<videoId>.json` (unos 310 KB):
Trigger no los baja porque YouTube bloquea esas IPs. Para renovarlos, desde el computador de Federico:

```
yt-dlp --skip-download --write-auto-subs --sub-langs en-orig --sub-format json3 -o "%(id)s" <enlace>
pnpm tsx scripts/subtitulos-5e.ts <videoId>.en-orig.json3 [...]
```

Un material cuyo video no tiene archivo de subtítulos se salta con motivo en `omitidos`. Claude (`separarTurnos`, Opus,
esfuerzo medio) separa los turnos de quienes hablan (`Hablante 1`, `Hablante 2`, ...) y luego el pedido de voces de 5b-2
los nombra; los dos se guardan con huella, así que repetir `probar-atribucion` no los vuelve a pagar.

Tareas manuales (cola de mantenimiento, sin reintentos, 1 h; se lanzan desde el botón «Test» del panel de Trigger.dev o
con el MCP). Sin entrada usan los 6 materiales del simposio.

| Tarea | Entrada | Qué paga |
|---|---|---|
| `probar-atribucion` | `materiales`, `topeUsd` (5 por defecto) | Solo Claude: los turnos y las voces, unos US$ 0,30 por hora de video en el peor caso más US$ 0,17 de voces por material (estimado de los 6: unos US$ 2,18; el real, menos). No necesita `GEMINI_API_KEY` ni `YOUTUBE_API_KEY`. No toca las afirmaciones. |
| `aplicar-atribucion` | `materiales`, `confirmar` (vacío por defecto) | Nada, no necesita llaves. Guarda las voces y escribe cada calce seguro. Con `confirmar`, las voces de la lista quedan confirmadas con ese nombre. |
| `revertir-atribucion` | `materiales` | Nada, no necesita llaves. Deja las afirmaciones como estaban antes de aplicar. |

Cómo se corre en producción (antes, `db push` de la migración `20261214000100_atribucion_autores.sql`: sin ella
`aplicar-atribucion` falla al guardar las voces):

1. `probar-atribucion` en prod, con el OK de Federico (gasta plata). Devuelve por material `porVoz`, `muestras` y
   `noSeguras`.
2. Federico revisa `porVoz` (cuántas ideas seguras y dudosas tiene cada voz), `muestras` (cita, voz y persona propuesta)
   y `noSeguras` (las dudosas y las sin calce, que conservan su autor y minuto de hoy).
3. `aplicar-atribucion` en prod, con el OK de Federico. Escribe solo los calces seguros. Los subtítulos deforman los
   nombres, así que casi ninguna voz queda segura sola: Federico pasa en `confirmar` los nombres que aprobó al leer
   `porVoz` y `muestras`, uno por voz. Cada voz de la lista queda confirmada y sus ideas reciben ese autor (uno que ya
   existe con ese nombre o alias, o uno nuevo). Toda la lista se revisa antes de escribir nada; una etiqueta que no
   existe, el público, Coni, un nombre vacío o con raya, una voz que Coni ya confirmó en la app, un material sin
   atribución registrada y un nombre que cae en un autor que no es persona (institución, cuenta, Coni) o que está
   marcado para borrar hacen fallar la tarea sin tocar la base. Ejemplo:

   ```json
   {
     "materiales": ["d271ba38-3058-42a2-8877-b81af7747be0"],
     "confirmar": [
       { "materialId": "d271ba38-3058-42a2-8877-b81af7747be0", "etiqueta": "Hablante 2", "nombre": "Vaile Wright" }
     ]
   }
   ```

   Se puede volver a correr con más nombres: lo ya confirmado (por lista o por Coni) no se pierde aunque la lista nueva
   no lo traiga. Para corregir un nombre mal escrito, se vuelve a correr con la misma etiqueta y el nombre bueno: la voz
   y sus ideas pasan al autor nuevo, y el autor del nombre malo se borra en el acto si lo creó la atribución y ya nada
   lo usa (uno que ya existía o que Coni creó a mano nunca se borra).

   La salida trae `confirmadas`, una fila por entrada de la lista: `autorId`, `autorNombre` (el nombre del autor que
   recibió, que puede ser otro si el nombre calzó con un alias), `creado` (si esta corrida creó el autor) y `estado`
   (debe decir `confirmada`). Después, revisar en la base que cada voz quedó con la persona correcta:

   ```sql
   select v.material_id, v.etiqueta, v.estado, v.nombre_propuesto, a.nombre as autor, a.tipo
   from public.voces v left join public.autores a on a.id = v.autor_id
   where v.material_id = any ('{d271ba38-3058-42a2-8877-b81af7747be0}'::uuid[])
   order by v.material_id, v.orden;
   ```
4. Coni confirma en cada ficha las voces dudosas (Confirmar o Cambiar).
5. `aplicar-atribucion` otra vez (gratis): las ideas de las voces ya confirmadas reciben su autor.

Reglas que conviene recordar:

- `revertir-atribucion` lo devuelve todo y se puede volver a `probar-atribucion` después. Borra solo los autores que
  creó la atribución (anotados en `atribucion_autores`, migración `20261214000100`) y que nada usa; un autor creado a
  mano, aunque la lista lo haya usado, se queda.
- `aplicar-atribucion` salta, con motivo en `omitidos`, los materiales sin atribución registrada (nunca se probó o se
  revirtió): corre `probar-atribucion` primero.
- `probar-atribucion` rechaza un material que ya tiene voces, sin pagar nada: corre `revertir-atribucion` antes.
- Si `probar-atribucion` se repite tras una prueba parcial, puede pedir un `topeUsd` más alto: el estimado cuenta como
  nuevo lo que ya estaba guardado, aunque ahora pague poco.
- No se borra nada y las piezas ya firmadas no cambian.

## Cambio 3a (Mi territorio de interés, issue #25)

Primera parte del cambio 3 (spec `docs/superpowers/specs/2026-12-16-territorio-3a-design.md`, plan
`docs/superpowers/plans/2026-12-16-territorio-3a.md`, PR #176, merge `6455c6d`, en producción desde el 17-12-2026; sin
Trigger). Coni califica cada tema por red: Alto, Medio, Bajo o sin calificar. #25 sigue abierto para 3b y 3c.

- **Tabla `tema_calificaciones`** (migración `20261217000100_tema_calificaciones.sql`): solo se agregan filas (tema, red,
  nivel, origen `temas`, `carta`, `fusion` o `deshacer_fusion`, `creada_en` con `clock_timestamp`, `fusion_id`). La
  calificación vigente es la última fila por tema y red. Coni y el mantenedor la leen; se escribe solo con
  `calificar_tema(p_tema, p_red, p_nivel)` (security definer, solo Coni: `solo_coni`; tema fusionado o borrado:
  `tema_no_disponible`; el mismo nivel no escribe nada). Vista `tema_interes_vigente` (sin temas fusionados ni «sin»).
- **Fusiones** (migración `20261217000200_calificaciones_siguen_la_fusion.sql`): al aplicar una fusión el ganador hereda
  la calificación del perdedor por red cuando no tiene una propia; al deshacerla, se restaura la del ganador solo si su
  última fila sigue siendo la de esa fusión (deshacer nunca pisa lo que Coni calificó después).
- **Dónde califica:** Temas (tarjeta del teléfono, panel lateral y la columna «Interés» de la tabla, con botones solo
  desde 1280 px; a 768 y 1024 la tabla muestra «Interés: Alto» y se califica en el panel) y la página del tema («Tu
  interés»). Filtro `?interes=` (alto, medio, bajo, sin). Un solo aviso con «Deshacer» por lista, que vuelve a escribir
  la calificación anterior.
- **Taller:** las sugerencias pesan interés 0,30, cercanía 0,30, hábito 0,25 y autores 0,15
  (`PESOS_DE_SUGERENCIA`, `lib/dominio/taller/sugerencias.ts`); un par sin calificaciones no usa el peso del interés. Si
  leer el interés falla, el Taller sigue sin él y deja un log.
- 3c (vida media, anclas, «¿Te sigue interesando X?», «Qué subir después») está en producción desde el 19-12-2026.

## Cambio 3b (adivinar el interés y territorio nuevo, issue #25)

Segunda parte del cambio 3 (spec `docs/superpowers/specs/2026-12-17-territorio-3b-design.md`, con sus «Deviations»;
plan `docs/superpowers/plans/2026-12-17-territorio-3b.md`; PR #178, merge `721ef050`, en producción desde el
17-12-2026; sin Trigger; Vercel desplegó solo). 3c cerró #25.

- **Adivinanza** (migración `20261218000100_adivinar_interes.sql`): `adivinar_interes(p_red, p_tema default null)`
  calcula de una vez la red completa (o un tema) con los 5 temas calificados más cercanos (coseno de `centroide`). Base:
  solo calificaciones de Coni (`base_de_adivinanza`: última fila por tema y red, no «sin», origen `temas`, `carta`,
  `preguntas` o `deshacer_fusion`, nunca `fusion`; tema vivo; mismo modelo que la calibración vigente). Con menos de 10
  en la red: `pocos_calificados`. Si el más cercano queda bajo el corte: `territorio_nuevo`. Voto ponderado por nivel
  (empate: medio, luego el más cercano); seguridad bajo 0,6 o peso total ≤ 0: `sin_adivinar`. El corte es dato:
  `calibraciones_de_parecido.territorio_nuevo`, 0,75 (se lee con `calibracion_de_territorio()`, solo Coni, WAV o
  servicio). Vista `tema_interes_adivinado` (lenta para un solo tema: la app llama la función por red o por tema).
  `calificados_para_adivinar(p_red)` da el «llevas N».
- **Calificar** (`20261218000150_calificar_con_adivinanza.sql`): `calificar_tema(p_tema, p_red, p_nivel, p_origen
  default 'temas')`, origen `temas` o `preguntas` (otro: `origen_invalido`); guarda `nivel_adivinado` solo en la primera
  calificación. `aciertos_del_mes(p_red, p_mes)`: mes de Santiago, descarta una fila corregida en menos de 30 s.
- **Preguntas semanales** (`20261218000200_preguntas_de_interes.sql`): `lotes_de_preguntas` y
  `lote_de_preguntas_items`, sin acceso para sesiones; se leen solo con `preguntas_de_la_semana()` (security definer, solo
  Coni, volátil: llamar por POST, nunca `{ get: true }`). Se arma en la primera lectura de Coni de la semana chilena (Inicio
  o la página): hasta 5, primero pendientes de la semana anterior, luego adivinanzas más cerca de 0,6, luego territorio
  nuevo. Una red con menos de 10 calificaciones no entra; un lote vacío queda vacío toda la semana. Un tema borrado a mitad
  de semana sale del lote (cascade); uno fusionado dice «Ya no está».
- **Pantallas:** bajo los botones de interés, «Probablemente alto · se parece a X e Y», «Territorio nuevo» y, en el
  panel, la página del tema y las tarjetas de preguntas, «Sin adivinar: tus temas parecidos no coinciden». Filtro
  `?interes=nuevo`. «Califica unos 10 temas de LinkedIn y empiezo a adivinar (llevas N).» En la tabla de escritorio, «Probablemente
  Alto» apagado. Inicio: «Tengo n temas para preguntarte» con «Responder». Página `/biblioteca/temas/preguntas`:
  «Respondida», «Ya la calificaste», «Ya no está», «Listo por esta semana. Las próximas llegan el lunes.», «Este mes acerté
  a de t en LinkedIn» desde 5. WAV recibe 404 en la página y no arma el lote.
- **Taller:** una adivinanza pesa la mitad de su calificación (`FACTOR_ADIVINADO` 0,5); `territorioNuevo` sale de las
  adivinanzas (cualquier red).
- **E2E:** `tests/e2e/biblioteca-preguntas.spec.ts` (app) y `biblioteca-adivinanza.escritorio.ts`; la escena
  `adivinanza-escena.ts` vacía la Biblioteca y los lotes antes y después.
- **Al 17-12 Coni tiene 0 calificaciones en producción:** la app adivina desde 10 por red. El corte se conserva al
  aplicar otro modelo de huellas desde el 28-12-2026 (#179, PR #189, migración `20261228000100`).

## Cambio 3c (el interés se apaga, anclas y «Qué subir después», issue #25)

Última parte del cambio 3 (spec `docs/superpowers/specs/2026-12-19-territorio-3c-design.md`, con sus «Deviations»;
plan `docs/superpowers/plans/2026-12-19-territorio-3c.md`; PR #181, merge `00b7c671`, en producción desde el
19-12-2026; Trigger `20261219.1`; Vercel desplegó solo). Cierra #25 y el cambio 3.

- **Ritmo y anclas** (migración `20261219000100_anclas_y_ritmo.sql`): `ajustes.ritmo_interes_instagram` y
  `ritmo_interes_linkedin` (meses: 1, 3, 6 o 12; default 3), se cambian con `cambiar_ritmo_de_interes` y se leen con
  `ritmos_de_interes()` (Coni, WAV o servicio). Tabla `tema_anclas` (tema, red): `anclar_tema` (solo Coni, hasta 10 por
  red contando temas vivos calificados, con candado de aviso y `on conflict do nothing`) y `soltar_tema`. Calificar
  «sin» suelta el ancla; deshacer ese «sin» devuelve el nivel pero no el ancla. Origen nuevo `confirmacion` con
  `confirmar_interes` («Sí, me sigue interesando»), que cuenta para la adivinanza.
- **Peso** (`20261219000150_interes_con_peso.sql`): `interes_con_peso(p_red default null)` calcula al leer, sin tarea
  nocturna. Peso 1 si está anclado; si no, 0,5 ^ (días desde `renovado_en` / (ritmo × 30)). `renovado_en` es lo más
  nuevo entre la última calificación del tema en esa red y su última combinación del Taller (las combinaciones no
  tienen red: renuevan las dos). `valor` = nivel (alto 1, medio 0, bajo -1) × peso. `se_apaga`: alto, sin ancla y peso
  bajo 0,5. Invoker: Coni y WAV por RLS, el motor con service_role; otra cuenta recibe 0 filas.
- **Preguntas** (`20261219000200_preguntas_se_apagan.sql`): `lote_de_preguntas_items.tipo` (`adivinanza` o
  `se_apaga`). Orden del lote: se apagan pendientes, se apagan nuevas, adivinanzas pendientes, adivinanzas nuevas.
  `preguntas_de_la_semana()` se recreó con `tipo`, `renovado_en` y el estado `anclada` (permisos restaurados).
- **Pantallas:** en Temas, panel y página del tema, «Anclar» / «Anclado» (un solo botón en lugar fijo, el foco no se
  pierde) y la marca «Se apaga»; al llegar a 10 anclas por red, el aviso del límite. En Preguntas, «Se está apagando: lo
  calificaste hace N meses» con «Sí, me sigue interesando», «Anclar» y los niveles (meses de 30 días, mínimo 1). Ajustes
  › Tu interés: ritmo por red. Semana: marca del interés más fuerte con separador para lectores de pantalla.
- **Taller y motor:** el Taller usa `valor` (si falla, vuelve a los niveles sin peso y deja un log). El motor
  (`lib/motor/datos.ts`, `puntaje.ts`) ordena «Qué subir después» por mayor `valor`, luego afirmaciones, luego id; si leer
  el interés falla, sigue sin él y deja un log.
- **E2E:** `tests/e2e/biblioteca-se-apaga.spec.ts` (escena `se-apaga-escena.ts`) y `biblioteca-anclas.escritorio.ts`;
  `ajustes.spec.ts` deja los ritmos en 3.
- **Para revisar con uso real:** la marca de Semana muestra el nivel guardado aunque ya casi no pese (un «alto» viejo
  sigue diciendo «Alto»), y el orden usa el mayor `valor` mientras la marca usa el mayor valor absoluto.

## Cambio 1-A (Buscar por significado y por palabras, issue #28)

Primera parte del cambio 1 (spec `docs/superpowers/specs/2026-12-21-buscar-1a-design.md`; plan
`docs/superpowers/plans/2026-12-21-buscar-1a.md`, con 20 «Deviations»; PR #183, merge `eb8c00ee`, en producción desde el
21-12-2026; Trigger `20261221.1`). El cambio 1 se partió en 1-A (este), 1-B («Conexiones nuevas» y la perilla «Cerca ↔
Explorar») y 1-C (colecciones); 1c (#29, piloto) y 1b (#30, historial) siguen aparte. #28 se cerró con 1-C.

- **Base** (`20261221000100_buscar_ideas.sql`): columnas generadas `palabras` (tsvector `simple` sin acentos) en
  `afirmaciones` (texto más cita) y `temas` (nombre más alias), con GIN. `buscar_ideas(p_vector, p_texto, p_filtros,
  p_ver_ocultas)` (security definer, solo Coni: `solo_coni`; vector de otro largo: `vector_invalido`): filtros antes de
  todo (red, pilar con las mismas reglas que `pilares_provisorios`, autor, tipo, qué la respalda y las marcas y ganchos
  del cambio 6), canal por significado solo con el modelo de huellas vigente, canal por palabras con todas las palabras y,
  si salen menos de 5, con las de 4 letras o más y las siglas (`palabras_sueltas`), fusión RRF (k 60), 50 primeras.
  `temas_por_palabras` da hasta 5 temas vivos para «Temas: X, Y».
- **Registro** (`20261221000200_registro_de_busquedas.sql`): `busquedas`, `busqueda_resultados`, `busqueda_eventos`
  (abierto) y `busqueda_terminos` (vector guardado por frase, solo el servidor). Fila `busquedas` en el inventario con
  borrado a 365 días; el paso nocturno `busquedas` lo cumple.
- **Servidor** (`lib/buscador/buscar.ts`, acciones en `app/(app)/biblioteca/buscar/acciones.ts`): Voyage `embeber` y
  `reordenar` (`rerank-3`, US$ 0,05 por millón, 200 M gratis) con espera de 8 s. Solo por palabras, con aviso, al llegar
  al límite duro, con la pausa de Voyage abierta, si Voyage falla, si falla la reserva del gasto o sin
  `VOYAGE_API_KEY` (cargada en Vercel producción el 21-12; no en vista previa). Un 402 o 429 de una búsqueda abre la
  pausa de Voyage, que también frena la ingesta; un 401 o 403 no. Una frase que parece nombre se busca, no se guarda (ni
  en el registro, ni en la caché, ni en la dirección). Gasto mínimo anotado US$ 0,0001.
- **Pantalla** `/biblioteca/buscar` (pestaña «Buscar» junto a Temas; WAV recibe «Esta app es solo para Coni.»):
  «Prueba con», filtros plegados, «Ver ocultas», «Lo más cercano» (hasta 20, umbral 0,45 salvo lo que llegó por palabra),
  «Por palabra / Por significado / Por palabra y significado», «Ver en el material». Desde 1024 px filtros a la
  izquierda, desde 1280 dos columnas de resultados; a 768 las siete pestañas se deslizan en su fila. El evento «abierto»
  es de mejor esfuerzo (clic y clic medio).
- **E2E:** `tests/e2e/biblioteca-buscar.spec.ts` (app) y `biblioteca-buscar.escritorio.ts`, solo por palabras (sin llave
  en local y CI); escena `buscar-escena.ts`.
- **Pendiente:** prueba real con la sesión de Coni («soledad en personas mayores» debe traer ideas de aislamiento en la
  tercera edad, y el gasto debe aparecer en `gastos` con proveedor `voyage`, paso `busqueda`). Umbral 0,45 provisorio
  hasta 1c.

## Cambio 1-B (Conexiones nuevas y la perilla «Cerca ↔ Explorar», issue #28)

Segunda parte del cambio 1 (spec `docs/superpowers/specs/2026-12-21-buscar-1b-design.md`, con 17 desviaciones al final;
plan `docs/superpowers/plans/2026-12-21-buscar-1b.md`; PR #185, merge `aeaa24fa`, en producción desde el 21-12-2026; sin
cambio de Trigger). Después vino 1-C (colecciones, abajo); 1c (#29) calibra lo provisorio de acá.

- **Base:** `20261222000100_ideas_filtradas.sql` saca los filtros de `buscar_ideas` a `ideas_filtradas` y a un validador
  internos (ningún rol los ejecuta); `buscar_ideas` se comporta igual. `20261222000200_conexiones_nuevas.sql`:
  `conexiones_nuevas(p_vector, p_filtros, p_ver_ocultas, p_haz)`, security definer, solo Coni: salto 1 a los `haz` temas
  vivos más cercanos a la frase (modelo vigente), salto 2 a las ideas filtradas de temas que no son ninguno de los puentes,
  más cercanas al centro de cada puente; mide pertinencia, saltos, novedad (lejos de lo abierto en búsquedas, del respaldo
  de las piezas y de los temas de interés alto con peso 0,5 o más), otro pilar, otro autor y evidencia sólida (estudio,
  guía de consenso, clínica). `20261222000300_perilla_del_buscador.sql`: `ajustes.perilla_del_buscador` (0, 0,25, 0,5,
  0,75 o 1; inicial 0,5) con `cambiar_perilla_del_buscador`; `busquedas.perilla` y `busquedas.origen` (`frase` o
  `perilla`); `busqueda_resultados.bloque` (`cercano` o `conexion`) y `camino`.
- **Servidor** (`lib/buscador/buscar.ts`, `lib/dominio/buscador.ts`): parámetros provisorios en código, `haz` 4, piso 0,4,
  perilla 0,5. Puntaje: (1 − p) × (0,5 × pertinencia + 0,25 × saltos) + p × novedad + 0,05 por cada marca. Conexiones
  5 + round(3p); «Lo más cercano» 20 − round(8p) solo cuando hay conexiones que mostrar, si no 20. Sin reranker en las
  conexiones y sin llamada extra a Voyage (usan el vector de la búsqueda). Solo por palabras no hay conexiones; si fallan,
  la búsqueda sigue. Una idea va en un solo bloque del registro.
- **Pantalla** `/biblioteca/buscar`: perilla de 5 pasos sobre los resultados; al soltarla guarda y repite la última búsqueda
  enviada (origen `perilla`); si no guarda, vuelve atrás y avisa. Bloque «Conexiones nuevas» con el camino «tu frase →
  Tema → esta idea» y el tema enlazado. Desde 1280 px, dos columnas.
- **Pendiente:** prueba real con la sesión de Coni (en local y CI no hay llave de Voyage, así que es la primera vez que las
  conexiones corren con datos); medir la latencia de `conexiones_nuevas` (estimada en 30 a 150 ms con miles de ideas; desde
  unas 30.000 conviene una sola pasada o un índice HNSW); mover la perilla con una frase que parece nombre vuelve a pagar
  el vector (sin caché por privacidad).

## Cambio 1-C (Colecciones y el paso al Taller, issue #28)

Tercera y última parte del cambio 1 (spec `docs/superpowers/specs/2026-12-22-buscar-1c-design.md`, con 25 desviaciones al
final; plan `docs/superpowers/plans/2026-12-22-buscar-1c.md`; PR #187, merge `82254198`, en producción desde el
22-12-2026; sin cambio de Trigger). Con esto #28 queda cerrado; siguen aparte 1c (#29, piloto) y 1b (#30, historial).

- **Base** (`20261223000100_colecciones.sql`): `colecciones` (nombre de 1 a 120, único sin distinguir mayúsculas) y
  `coleccion_afirmaciones` (idea, colección y `tema_puente_id` si venía de una conexión), solo Coni por RLS. Un trigger
  rechaza una idea sin autor confirmado (`autor_por_confirmar`, código 22023). Borrar la colección no borra ideas; borrar
  la idea o su material la saca de las colecciones. `busqueda_eventos.tipo` acepta `guardado`. Fila «Colecciones» en el
  registro de datos personales. El borrado de búsquedas de más de 365 días no toca las colecciones.
- **Servidor** (`lib/dominio/colecciones.ts`, `lib/datos/colecciones.ts`, `lib/acciones/colecciones.ts`): si no se puede
  leer qué está guardado, la búsqueda sale igual y las tarjetas no ofrecen guardar (`autorConfirmado` es `null`). Un tema
  puente fusionado se resuelve al ganador; uno borrado guarda la idea sin puente. Los logs llevan solo ids y códigos,
  nunca la frase ni el nombre de la colección.
- **Pantallas:** «Guardar en colección» en cada tarjeta de `/biblioteca/buscar`; pestaña «Colecciones»
  (`/biblioteca/colecciones` y `/biblioteca/colecciones/[id]`) para renombrar, borrar y quitar ideas; «Combinar en el
  Taller» desde una conexión o una idea guardada con puente (`desde=buscador`, `combinaciones.entrada = 'buscador'`). Las
  ocho pestañas de Biblioteca piden 939 px: caben a 1024 con 45 px de sobra, así que una novena se deslizaría.
- **Para 1c (#29):** guardar la misma idea en dos colecciones desde una búsqueda anota dos `guardado`; hay que contar pares
  (búsqueda, idea) distintos.
- **Pendiente:** prueba real con la sesión de Coni: guardar una idea desde una búsqueda, abrir la colección, renombrarla,
  quitar una idea, borrarla (las ideas siguen en la Biblioteca) y pasar una conexión guardada al Taller, sin pagar.

## Cambio 2a (Detector de debates y su prueba, issue #26)

Primera parte del cambio 2 (spec `docs/superpowers/specs/2026-12-28-debates-2a-design.md`, con 17 desviaciones al final;
plan `docs/superpowers/plans/2026-12-28-debates-2a.md`; PR #190, merge `e2c3c315`, en producción desde el 28-12-2026;
Trigger `20261228.1`). El cambio 2 se partió en 2a (este), 2b (agrupar por pregunta, «Dónde se discute» y la postura de
Coni) y 2c (el debate en el Taller). **2b y 2c están en pausa por decisión de Federico (28-12-2026).**

- **Qué hace:** Claude (Sonnet, esfuerzo bajo) compara pares de ideas de autores distintos y confirmados, con el mismo
  tema o parecido de 0,70 o más, y dice si se contradicen, se matizan, coinciden o no se comparan. Ninguna pantalla lo
  muestra.
- **Base** (`20261229000100_debate_pares.sql`): `debate_pares`, solo para `service_role`. Guarda una huella del texto y la
  postura de cada idea: un par no se vuelve a pagar mientras no cambien. Borrar una idea borra sus pares.
- **Tareas manuales** (Trigger, cola de mantenimiento): `probar-debates` (`{ limite?, topeUsd? }`, tope de US$ 1,50 por
  defecto y 3 como máximo) paga solo los pares pendientes y entrega el informe de todo lo guardado; sin pendientes sale
  gratis. `borrar-pares-de-debate` (`{ desde }`) borra lo revisado desde esa fecha. **Correr la prueba en producción pide
  el OK de Federico cada vez.**
- **Paso nocturno `debates`:** va después de `fusiones`, hasta 100 pares, apagado (`ajustes.debates_nocturnos_activo`) y
  sin botón en Ajustes hasta 2b.
- **Prueba en producción (28-12-2026):** 559 pares, US$ 0,62, 6 minutos, ningún lote fallido. 0 se contradicen, 41 se
  matizan, 215 coinciden y 303 no se comparan. Al leerlos, unos 10 matices parecen desacuerdos reales, en 5 preguntas: si
  la IA puede reemplazar al terapeuta, cuánto regularla, si su seguridad se puede medir con rigor, si acerca o explota el
  vínculo humano y si sirve donde falta atención presencial. El resto son ideas compatibles con distinto énfasis. Todas
  las charlas de esos matices son del mismo simposio.
- **Cuándo retomar 2b:** cuando Coni suba material de otras fuentes. Correr `probar-debates` otra vez (paga solo los pares
  nuevos) y decidir con el informe. El corte se queda en 0,70: varios de los mejores casos están entre 0,70 y 0,75.
- **Antes de encender el paso nocturno, 2b tiene que:** limitar los intentos por par (los que Claude no responde vuelven
  cada noche, se pagan otra vez y podrían tapar a los demás), mostrar solo los matices claros (Claude marcó seguros 3 de
  41) y no dejar que `borrar-pares-de-debate` borre un par con una decisión de Coni.

## Cambio 8a-1 (Subir una carpeta, issue #27)

Primera parte del cambio 8 (spec `docs/superpowers/specs/2026-12-28-material-8a-1-design.md`, con sus desviaciones al
final; plan `docs/superpowers/plans/2026-12-28-material-8a-1.md`; PR #192, merge `374758b8`; pantalla abierta con el PR
#193, merge `ddc55f7c`, el 29-12-2026; Trigger `20261228.2`; migración `20261230000100`).

- **Qué hace:** en `/biblioteca/subir/carpeta` Coni elige una carpeta y ve, antes de subir nada, qué entra, qué ya
  estaba, qué parece de pacientes y cuánto costará. Confirma una vez y sube todo. La pantalla de un video se lee solo si
  casi no hay voz o si ella lo marca; después se puede pedir con «Leer también la pantalla».
- **Interruptor:** abierta por defecto; `SUBIR_CARPETA_ABIERTA=0` en Vercel más un redeploy la cierra
  (`lib/dominio/material-de-lote/abierto.ts`).
- **Prueba real en staging (29-12-2026), US$ 0,92:** carpeta de 4 materiales US$ 0,13 (estimado 0,17 a 0,61); leer la
  pantalla de un video ya oído US$ 0,03, sin volver a cobrar la transcripción; video de 60 minutos y 1,5 GB con pantalla
  US$ 0,76 (estimado 0,40 a 3,29), 10,2 minutos de un máximo de 30, al primer intento. La voz midió 60.400 caracteres por
  hora sin marcas de tiempo, así que `CARACTERES_POR_HORA` (60.000) se queda.
- **Sin comprobar:** la corrida encadenada (ninguna prueba la necesitó), la memoria de ffmpeg, el disco, Safari, y la
  pantalla en producción con la sesión de Coni.
- **Estimado con pocas imágenes:** cuenta grupos de 20, así que 1 a 20 imágenes cuestan lo mismo en el estimado y el
  mínimo puede quedar sobre el costo real.
- **CORS del bucket de producción:** acepta `conidolly.vercel.app`, `conidolly-ingesta.vercel.app` y
  `conidolly.wearevision.cl` (este último todavía sin DNS).
- **Probada en producción el 29-12-2026** con la sesión de Coni en manos de Federico: 2 de 2 archivos, US$ 0,041 (estimado
  0,14 a 0,28). El material de la prueba se borró y la Biblioteca quedó como antes.

## Cambio 8a-2 (Seguir una carpeta, issue #27)

Segunda parte del cambio 8 (spec `docs/superpowers/specs/2026-12-29-material-8a-2-design.md`, con sus desviaciones al
final; plan `docs/superpowers/plans/2026-12-29-material-8a-2.md`). **En producción desde el
31-12-2026:** PR #201 (merge `ef812cc6`), migración `20261231000100`, Trigger `20261231.1`. Falta usarla con una carpeta
real; el aviso del freno a Coni solo lo cubren las pruebas automáticas.

- **Dónde vive:** el estado, en fechas de `lotes` (`estadoDeLote` las lee); las reglas, en funciones de la base
  (`20261231000100_seguir_lote.sql`); las pantallas, en `/biblioteca/carpetas` y `/biblioteca/carpetas/[id]`.
- **La pausa** se mira antes de cada paso pagado (`loteEnMarcha` en `lib/ingesta/lote.ts`); lo pagado queda guardado.
  Un material en espera lleva el motivo «La carpeta está en pausa.», igual en la base y en
  `MOTIVO_LOTE_EN_PAUSA`: si se cambia uno, se cambia el otro (hay una prueba).
- **El freno** se dispara al pasar 1,2 veces el máximo estimado; «Seguir» deja gastar otro 20% del máximo o US$ 1.
  `gastos.lote_id` lo pone un trigger a partir de la clave `material:<id>:`, así el gasto sobrevive al borrado.
- **Un material reprocesado deja de depender de su carpeta** (`materiales.reprocesado_en`): no lo alcanzan la pausa, el
  freno ni «Cancelar», y su gasto no es de la carpeta. Sin esa regla, reprocesar en una carpeta cancelada borraba las
  ideas y dejaba el material trabado.
- **Una corrida que llega tarde reabre su carpeta** (`revisar_lote`), y la fila de una carpeta abierta no se da por
  perdida a las 24 horas mientras alguna carpeta haya pagado algo en ese tiempo.
- **Salida a producción (hecha así):** migración, Trigger y merge **seguidos y sin ninguna carpeta abierta**. Entre Trigger y el
  merge, un freno guardaría un aviso de tipo `lote_en_pausa` que la app antigua no conoce, y Inicio fallaría.
  Justo antes de migrar, esto debe dar cero filas: `select id, lote_id, estado from materiales where lote_id is not null
  and estado <> 'listo' and borrar_desde is null`. Si queda alguna que ya estuvo lista, ponerle `reprocesado_en` después
  de migrar, para que «Cancelar» nunca la borre.
- **Orden de los candados, siempre:** `materiales:repetidos`, la fila de `lotes`, los materiales.
- **El mantenimiento de cada 10 minutos** cierra las subidas abandonadas (30 minutos sin novedad), termina las carpetas
  y manda el aviso del freno.
- **El costo que muestra la carpeta** no incluye agrupar por temas (cerca de US$ 0,007 en la prueba de producción).
- **Probada con pago en staging el 31-12-2026** (Trigger `20261230.1`): 4 materiales, US$ 0,054 (estimado 0,17 a 0,42).
  Pausar no dejó pagar nada más; el freno, con el estimado bajado a mano, detuvo la carpeta tras un paso; cancelar y
  deshacer conservaron los 4; el reintento de una lámina en blanco volvió a fallar sin cobrar. Un solo cobro por material.
- **Cómo probar:** `pnpm test:db tests/integration/seguir-lote-esquema.test.ts`, `procesar-lote`, `acciones-lotes` y
  `datos-lotes`; `pnpm exec playwright test tests/e2e/carpetas.spec.ts tests/e2e/carpetas.escritorio.ts`.

## Siguiente

- **Cambio 7 partido en 7a y 7b (28-11-2026).** 7a (PR #138, merge `4db5ddf6`; base `20261128000100`, Trigger
  `20261128.1`) tradujo el texto libre de las 189 afirmaciones antiguas a marcas y ganchos (`origen = 'traduccion'`):
  850 marcas (285 con certeza baja, que llegan a Coni en el lote semanal), 92 ganchos clasificados con su frase antigua
  como `frase_exacta`, ninguna afirmación antigua. Ids, favoritos, tipo y evidencia intactos. Costo real US$ 0,81
  (prueba 0,26 más aplicar 0,55). Tareas manuales `probar-traduccion`, `aplicar-traduccion` y
  `revertir-traduccion` (`{"desde": "2026-11-28T18:40:00Z"}` deshace todo lo que Coni no haya tocado). Spec
  `docs/superpowers/specs/2026-11-28-traducir-etiquetas-7a-design.md`.
- **7b (después de los cambios 5 y 18):** instrucciones con versiones, banco de prueba y reextracción única. Su
  herencia tiene que llevar los favoritos de ganchos, el registro de correcciones, el tipo y la evidencia corregidos y
  las marcas y ganchos con `origen = 'coni'` (ver «Biblioteca de ganchos» y «Ver y corregir etiquetas»).
  También tiene que **conservar el id de cada idea que reconozca**: los pares de `debate_pares` (cambio 2a) y las
  colecciones (1-C) apuntan a las ideas por id, y una idea con id nuevo los pierde por cascada. Una idea que conserva
  su id y cambia de texto se vuelve a comparar sola, porque cambia su huella.
- **Pilar provisorio (6c-4, 28-11-2026):** PR #140, merge `0b177b24`, migración `20261128000200`, Trigger
  `20261128.2`. `afirmaciones.tema_provisorio_id` va **sin FK a propósito**: una segunda FK de afirmaciones a temas
  vuelve ambiguos los `temas(...)` embebidos de PostgREST; triggers en `temas` lo limpian al borrar o fusionar.
  `asignar_temas_provisorios` trabaja por conjuntos; la vista `pilares_provisorios` y `biblioteca_de_ganchos` caen
  al pilar provisorio cuando no hay tema. Primera corrida: 92 de 110 afirmaciones sin tema recibieron uno provisorio
  y «Sin red» bajó a 12.
- **Fusiones de temas (#22)** desde el 10-11-2026: registro de cada fusión con deshacer exacto (se rechaza si cambiaron los pilares del ganador), página `/biblioteca/temas/fusiones`, enlace «Fusiones · n» en Temas y aviso en Inicio. Las decisiones de Coni quedan en `decisiones_de_tema` para la recalibración ×3.
- **Identidad A8** desde el 10-11-2026: guía v5, «Psicóloga-Coach PUC» en `/l` y en las instrucciones; los guiones viejos con «Soy Coni del Rosario.» siguen pasando la revisión.
- **Transcripción con hablantes (B3/B4):** prueba del 09-11-2026 en `docs/superpowers/notas/prueba-diarizacion-2026-11-09.md`; para el cambio 5 se recomienda ElevenLabs más nombres por Claude, y Gemini solo para enlaces públicos de YouTube.
- **El #23 (manuales por red) espera** los manuales de LinkedIn v27 e Instagram v2 de Coni.
- **Vectores en voyage-4** desde el 09-11-2026 (prueba `efd4a76e-f538-4fb2-8db4-9085504c0a07`, calibración 2: tema 0,69, grupo 0,69, fusión 0,67, puente 0,38 a 0,67; ninguna afirmación cambió de tema). Para volver hasta el 09-12-2026: tarea `revertir-modelo-de-huellas` con `{"prueba": "efd4a76e-f538-4fb2-8db4-9085504c0a07"}`. Vigilar las ideas del próximo motor: el puente mínimo bajó a 0,38 y `HOLGURA_DEL_PUENTE` sigue en 0,15.
- Cerrados el 09-11-2026: #19 (voyage-4), #7 (staging funciona de punta a punta), #113 (el chequeo de Claude probado contra la API real) y #6 (seguimos en Vercel). Del #15 queda la mitad de Instagram, que espera la reconexión con Meta; falta validar el importador con un Excel real de Coni.
- Spec de lógica para llegar a 34/40 en critique: fuente visible en idea y guion, texto de LinkedIn sin emojis numerados, Métricas con periodo y LinkedIn, Ritmo vacío que enseñe, miniatura real del avatar, acciones en lote. Faltantes solo de UI: checklist de Ajustes sin proveedores, errores que digan qué pasó, barra del video con letra grande, línea de qué falta en Ingreso con error.
- `pnpm lint` en la raíz falla mientras existan `.worktrees/*/biome.json`: borrar los worktrees ya mezclados o excluirlos en Biome y agregar `.vercelignore`.
- Prueba en producción de la voz en la puerta 1 con la cuenta de Federico (elegir idea, editar, escuchar, firmar y deshacer); queda pendiente.
- Correr el eval del guion (`RUN_EVALS=1`) para ver que el escritor pone las marcas.
- Diccionario de pronunciación para palabras que ElevenLabs diga mal (lo que quedó de la propuesta de etiquetas).
- Calibrar el costo real de HeyGen por segundo (hoy se supone US$ 4/min) antes de grabar el primer video; la billetera de API tiene US$ 5,00. Federico no va a cargar más saldo por ahora.
- Pendientes de Federico: abrir el "Por qué" de una idea del motor y descartar otra con motivo; subir material de **sexualidad** (el motor hoy solo cruza pareja y bienestar) y de los 10 temas con un solo autor que lista la pantalla Semana.
- Aplicar la migración 350 (`borrar_vinculos`) más adelante, moviéndola de `supabase/pendientes/` a `supabase/migrations/`.

## Pendientes fuera de los planes

- Vercel Pro antes de que Coni lo use en serio (hoy Hobby, no permite uso comercial).
- Rotar llaves de Resend (se vieron parcialmente en una captura).
- Probar en iPhone real (push, instalación, descarga para subir a mano, VoiceOver).
- Llevar la parte de argumento de la guía de voz a la línea editorial de guiones.
- Decisiones de costo abiertas: segundo asiento de Vercel para WAV; duración real del reel.

## Reglas que no se negocian

Dos puertas humanas; solo Coni aprueba; nunca publicar fuera de la hora aprobada; llaves fuera del repo; HeyGen solo v3; textos para Coni en español de Chile, tú, sin rayas largas; TDD; nada de `as any`, `@ts-expect-error`, aserciones no nulas ni catch silenciosos; Biome solo en modo seguro; repos privados; commit, push y cambios en producción solo cuando Federico lo pide.
