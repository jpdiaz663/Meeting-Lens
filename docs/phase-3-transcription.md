# Fase 3 — Transcripción en vivo

Whistle corre en el navegador con `cactus-needle/browser`. El audio no sale del equipo. El servidor no participa en la transcripción.

## Contrato

La sesión acepta fragmentos PCM mono a 16 kHz, en orden. Ignora duplicados y silencio. Si faltan más de tres fragmentos, salta el hueco y sigue con el audio nuevo. El texto confirmado se acumula. El texto provisional sustituye solo a la cola anterior, nunca a una línea confirmada. Si el proveedor falla, se abre una vez más. Un segundo fallo deja el texto confirmado y marca la transcripción como fallida. La captura no se detiene por ese fallo.

## Integración

`WhistleTranscriptionProvider` importa `cactus-needle/browser` y llama a `createWhistle().stream()` con `language: "en"`. `text` se trata como texto confirmado y `pending` como cola provisional. Mientras el modelo arranca, se conservan como máximo dos fragmentos. Al detener la reunión se aborta el stream y se cierra la sesión de Whistle.

La captura y la transcripción arrancan en el mismo gesto. `getDisplayMedia` no espera a que termine la descarga del modelo.

## Prueba del motor

En Chrome headless, contra el servidor de desarrollo, `createWhistle()` transcribió una frase en inglés generada en el equipo. El modelo devolvió, en actualizaciones sucesivas, “Good morning.”, “Can you”, “review the poll” y “request to day?”. La frase original era “Good morning. Can you review the pull request today?”. El motor funciona y comete errores de vocabulario. Un tono sin voz devolvió texto vacío.

Esa prueba no usa el audio de una reunión. Sigue pendiente oír a otras personas, con y sin auriculares, al compartir una pestaña o la pantalla en Chrome o Edge.

## Pantalla

El original queda en un recuadro a la derecha. En una ventana estrecha, el recuadro pasa debajo de la captura. Cada frase confirmada es una tarjeta. La cola provisional se marca con un icono; el nombre accesible sigue siendo «Provisional». El recuadro sigue el texto nuevo. Si la persona sube para leer una frase anterior, la vista no salta. Volver al final es un botón circular con una flecha, cuyo nombre accesible es «Ver lo último».

## Limitaciones

- No hay hablante ni tiempos de palabra en pantalla.
- El primer uso descarga el modelo, de unos 17 MB, y el navegador lo guarda en caché.
- Vite empaqueta el worker y el WASM. El build con Node.js 20.19 no pidió Node.js 22.
- Firefox no está validado por la biblioteca. La prueba del motor se hizo en Chrome.
- GPT-Live-Transcribe no se instaló. La reserva sigue sin usarse hasta probar audio mezclado de una reunión real.

Se probó cerrar frases con un detector de energía y transcribir cada frase una sola vez. Funciona y el costo deja de crecer con la reunión, pero el texto solo aparece después de la pausa. Esa versión se revirtió. La guía para retomarla está en `docs/experimental-speech-segmentation.md`.
