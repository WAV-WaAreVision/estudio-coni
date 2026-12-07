# Criterios de aceptación de la firma

Cambio 28b (#41, pedido de Coni del 31-10-2026, cambio 28, puntos 1, 3 y 4). Cada criterio dice qué prueba lo cubre, o
«solo en el iPhone» si solo se puede confirmar en el teléfono real.

## Leer

- Antes de firmar se ve completo lo que se firma: el guion, el texto y el avatar en la puerta 1 del reel; las láminas y
  el texto en la puerta 1 del carrusel; el video, los textos, los destinos y la fecha en las puertas 2.
  Pruebas: `tests/unit/pantalla-guion.test.tsx`, `tests/unit/pantalla-carrusel.test.tsx` («lists the slides by number
  and kind…»), `tests/unit/puerta-2-carrusel.test.tsx`, `tests/unit/pantalla-video.test.tsx` («shows the checkbox, the
  texts and the date before the video ends…»).
- La firma dice qué falta antes de abrirse («Falta: …»). Pruebas: las mismas cuatro, y `tests/e2e/carrusel.spec.ts`
  («a warning has to be ticked before the signature opens»).

## Firmar

- Se firma deslizando, con dos toques o con Enter, Espacio o Fin. Pruebas: `tests/unit/deslizar-aprobar.test.tsx`,
  `tests/e2e/guion.spec.ts` («without dragging…», «a drag of the thumb to the end signs»).
- Firmar dos veces la misma versión deja una sola firma. Pruebas: `tests/integration/acciones-piezas.test.ts`
  («answers a repeat of her signature as signed…», «answers a repeat of her approval as scheduled, with its version,
  once»), `tests/integration/acciones-carrusel.test.ts` («answers a repeat of her signature as signed…», «answers a
  repeat of her scheduling as scheduled, once»).
- Un cambio real de otra persona sigue rechazando la firma. Pruebas: las mismas dos, «still refuses…».

## Después de firmar

- Las cuatro puertas (guion y video del reel, puertas 1 y 2 del carrusel) terminan en la vista después de firmar, con la
  dirección en `?firmada=<versión>`, en el teléfono y en el computador; el redibujo cada 4 s no la pisa. Pruebas:
  `tests/e2e/firma.spec.ts` («… lands on the post-signature view and stays there through the redraws», una por puerta),
  `tests/e2e/firma.escritorio.ts` («… lands on the post-signature view on a computer»).
- Primero la confirmación, con el foco; después «Siguiente: …» y «Listo por ahora». Pruebas:
  `tests/unit/despues-de-firmar.test.tsx`, `tests/e2e/firma.spec.ts` («after signing, one tap goes to the piece that
  goes out first»).
- La confirmación toma el foco una sola vez: el refresco cada 4 s no lo vuelve a tomar, y mientras se arman las láminas
  «Siguiente» no desaparece aunque el armado mueva la versión. Pruebas: `tests/e2e/firma.spec.ts` («while the slides are
  built the confirmation took the focus once…»), `tests/e2e/firma.escritorio.ts` («while the slides are built on a
  computer…»).
- Sin nada por firmar: «No queda nada por firmar.» y un solo «Ir a Inicio». Pruebas: `tests/e2e/firma.spec.ts` («after
  signing the last piece…»), `tests/e2e/firma.escritorio.ts` («nothing left to sign on a computer…»).
- El orden: la que sale primero, después la más antigua; el rótulo nombra el carrusel de LinkedIn o la puerta del reel.
  Solo cuenta una fecha propuesta vigente, con la regla de la Agenda (al menos 2 horas adelante y no en la hora de una
  pieza ya firmada): una propuesta pasada o tomada cuenta como sin fecha, no se nombra y va después de las con fecha.
  Pruebas: `tests/unit/siguiente-por-firmar.test.ts`, `tests/integration/siguiente-por-firmar-datos.test.ts` («reads a
  proposal that no longer holds as no date…», «reads a proposal less than the Agenda's margin ahead…»).
- El «Deshacer» de 8 s del reel sigue donde estaba y con el foco, también después de un refresco; deshace; al cerrarse
  la ventana el foco pasa a «Estoy grabando tu video.». Pruebas: `tests/unit/deshacer-firma.test.tsx`,
  `tests/e2e/guion.spec.ts` («she listens to her voice, signs, undoes inside the window…»), `tests/e2e/firma.spec.ts`
  («reel gate 1: «Deshacer» keeps the focus through a refresh…», «reel gate 1: «Deshacer» under «Siguiente» still
  undoes the signature»), `tests/e2e/firma.escritorio.ts` («reel gate 1 on a computer…»).
- Una dirección con `?firmada=` vieja o ajena no muestra nada nuevo. Pruebas: `tests/unit/firma-reciente.test.ts`,
  `tests/e2e/firma.spec.ts` («a stale or foreign ?firmada=…»).

## Firma caída

- Si la red no responde, reintenta sola tres veces (1, 2 y 4 s) y lo dice: «Reintentando solo · n de 3». La región
  que lo anuncia ya está en el árbol de accesibilidad, vacía, antes del primer reintento. Pruebas:
  `tests/unit/firma-con-reintento.test.ts`, `tests/unit/use-firma.test.tsx`, `tests/e2e/firma.spec.ts` («a signature
  with no network says each retry…»).
- Después del último intento: «No se pudo guardar tu firma. Todavía no se publicó nada y tu texto está intacto.», con
  «Reintentar ahora» y «Volver a la pieza». Al volver la red, «Reintentar ahora» firma una sola vez. Pruebas:
  `tests/unit/estado-de-firma.test.tsx`, las cuatro pantallas en `tests/unit/`, `tests/e2e/firma.spec.ts` y
  `tests/e2e/firma.escritorio.ts` («the dropped block and the post-signature view on a computer»).
- «Volver a la pieza» cierra el bloque y lleva el foco al título; deslizar de nuevo firma. Prueba:
  `tests/e2e/firma.spec.ts` (««Volver a la pieza» closes the dropped block…»).
- Si la firma llegó pero la respuesta se perdió, el reintento la muestra firmada y no firma dos veces. Prueba:
  `tests/e2e/firma.spec.ts` («an answer lost after the signature committed…»).
- Si la firma llegó y se perdieron todas las respuestas, aparece el bloque; «Reintentar ahora» la muestra firmada y no
  dice «Esto cambió…». Pruebas: `tests/e2e/firma.spec.ts` («every answer lost after the signature committed…»),
  `tests/e2e/firma.escritorio.ts` («every answer lost after the signature committed… on a computer»).

### Límites conocidos

- Si la pieza avanza dos veces durante los reintentos (por ejemplo, el armado del carrusel o el render del reel ya la
  tomó), el reintento responde «Esto cambió mientras lo revisabas…» aunque la firma quedó guardada. «Reintentar ahora»
  no lo arregla: vuelve a responder lo mismo. Al recargar, la pieza muestra su estado real (firmada, en render o
  armando). Con 7 s de espera contra los 10 s del render es raro, y aceptar `versión > vista + 1` aceptaría también una
  firma después de un cambio real, así que queda así.
- Una dirección con `?firmada=` abierta en otro dispositivo (o guardada) cuando la pieza sigue en el estado que dejó
  esa firma muestra otra vez «Siguiente» y «Listo por ahora». No firma nada: solo decide si se ofrece la siguiente
  pieza.

## Error de red fuera de la firma

- Una pantalla que no carga dice «No pude cargar esta pantalla.» y «No se perdió nada de lo que ya firmaste.». Prueba:
  `tests/e2e/pantallas-de-sistema.spec.ts` (28a).

## Descartar

- Descartar pide confirmación y la pieza sale de Inicio. Prueba: `tests/e2e/guion.spec.ts` («a piece that failed is
  discarded only after she confirms…»), `tests/e2e/descartar.spec.ts`.

## Gastar

- La firma del guion compromete el gasto del video y la consecuencia lo dice bajo la pista. Prueba:
  `tests/unit/pantalla-guion.test.tsx`. El costo junto a cada botón que gasta llega con 28c.

## Accesibilidad

- axe sin hallazgos en el bloque de firma caída, en la vista después de firmar y en «No queda nada por firmar.», en el
  teléfono y en el computador. Pruebas: `tests/e2e/firma.spec.ts`, `tests/e2e/firma.escritorio.ts`.
- El reintento se anuncia en una región `aria-live="polite"` dentro de la barra. Pruebas:
  `tests/unit/estado-de-firma.test.tsx`, `tests/e2e/firma.spec.ts`. Que VoiceOver lo lea: solo en el iPhone.

## Solo en el iPhone

- VoiceOver lee «Reintentando solo · n de 3» sin cortar lo que estaba leyendo.
- Con teclado externo: Tab llega a «Reintentar ahora» y «Volver a la pieza»; Enter en la pista firma.
- Zonas seguras: la barra de firma con el bloque abierto y la vista después de firmar no quedan bajo la barra de inicio
  ni bajo la isla.
- Sin señal real (modo avión a mitad de la firma): reintenta, cae y firma una vez al volver la señal.
