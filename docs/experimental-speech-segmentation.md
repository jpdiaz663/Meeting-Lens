# Segmentación de voz — experimento revertido

Este camino se implementó y se midió. Funciona. No es lo que la aplicación necesita por ahora, así que el código volvió al stream continuo de Whistle. Esta nota existe para no repetir el experimento a ciegas.

## Qué problema atacaba

`speech.stream()` re-decodifica todo el audio acumulado en cada fragmento. En una frase sintetizada de unos 9 segundos, con marcos de 1 segundo y la sesión actual:

| Audio ya recibido | Pasada del motor |
|---|---|
| 1 s | 810 ms |
| 2 s | 877 ms |
| 3 s | 1.515 ms |
| 4 s | 1.900 ms |
| 5 s | 1.943 ms |
| 6 s | 2.727 ms |
| 7 s | 2.758 ms |

El primer texto provisional apareció a los 1.446 ms del inicio de la voz: unos 620 ms para cerrar el marco de 1 segundo más una pasada de 810 ms. Las actualizaciones siguientes se espaciaron de 1,0 s a 2,8 s. El primer `text` confirmado llegó 2,7 s después del primer provisional. La cola del proveedor guarda 2 fragmentos; el octavo segundo de voz se perdió. El silencio se descarta antes de llegar a Whistle (`audioLevel` < 0,01), así que la frase no se cierra sola: `pending` quedó abierto hasta `stop()`.

El procesamiento es secuencial. `speech.stream()` espera cada `streamTranscribe` antes de leer el siguiente fragmento. La biblioteca serializa las llamadas del worker.

## Qué se construyó

La captura no se detenía. Cada frase cerrada se enviaba una sola vez a la misma sesión de Whistle, con `transcribe()`, no con un stream que crece.

```text
AudioWorklet, marcos de 100 ms
  → SpeechSegmenter (nivel de energía, sin otro modelo)
        abre con el primer marco sobre 0,01
        una pausa menor de 700 ms no corta
        700 ms de silencio cierra la frase
        conserva 300 ms anteriores a la voz
        corta a los 15 s si nadie pausa, en el marco más quieto de los últimos 500 ms
  → cola en orden, como máximo 60 s de audio
  → un solo Whistle, transcribe(clip), sin inferencias en paralelo
  → la sesión acumula, corrige, reintenta, cancela y para como antes
```

Archivos que existieron en esa versión y que hay que volver a crear si se retoma:

- `apps/web/src/features/audio-capture/pcm-framer.ts` — la duración del marco pasó a ser argumento. El worklet usaba 0,1 s. El valor por defecto de 1 s se dejó para las pruebas viejas.
- `apps/web/src/features/audio-capture/pcm-capture-processor.ts` — `new PcmFramer(sampleRate, 0.1)`.
- `apps/web/src/features/audio-capture/speech-segmenter.ts` — máquina de estados. Reutiliza `audioLevel`.
- `apps/web/src/features/transcription/types.ts` — `TranscriptionProvider.push` se sustituyó por `transcribeSegment(samples)`.
- `apps/web/src/features/transcription/whistle-provider.ts` — ya no abre un `speech.stream()` infinito. Cada clip llama a `speech.transcribe()` con `language: "en"`, las keywords de `start()` y `wordTimestamps: true`. El mismo worker se reutiliza. Abortar sigue cerrando la llamada atascada con los timeouts de 1.500 ms y 200 ms.
- `apps/web/src/features/transcription/transcription-session.ts` — el silencio ya no se tira. Alimenta al segmentador. Las frases se transcriben de una en una. Si la cola pasa de 60 s, el fallo visible es «Transcription fell behind.» y no se borra lo ya encolado. `stop()` envía la frase abierta. `cancel()` no transcribe lo que aún esperaba.

No se añadió otro modelo. No se corrieron dos Whistle a la vez. Crear un `createWhistle()` por frase recargaría el worker; no hace falta.

## Medición de esa versión

Misma frase sintetizada, marcos de 100 ms, umbrales de arriba, modelo Whistle 0.3.0 ya en caché, un `transcribe()` por clip. El motor partió el párrafo en tres frases porque las pausas del sintetizador superaron 700 ms:

| Clip | Audio | Inferencia | Texto |
|---|---|---|---|
| 1 | 1,8 s | 1.051 ms | “What was Moslem?” |
| 2 | 3,1 s | 1.156 ms | “Can you review the pool request today?” |
| 3 | 3,3 s | 1.082 ms | “The build is ready for the design review.” |

La inferencia se quedó alrededor de 1,1 s en clips de 2 a 3 segundos. No volvió a crecer con la reunión. El tercer clip coincidió con la frase. El primero y “pool” en vez de “pull” son errores del motor, iguales en carácter a los que ya comete el stream.

El texto estable aparece después de la pausa de 700 ms más cerca de 1 s de decodificación. Durante la frase no hay cola provisional.

## Pruebas que cubrían esa versión

La suite web pasó con 86 pruebas, más el typecheck, antes de revertir. Las pruebas nuevas, que hay que reescribir si se retoma, eran estas:

Segmentador (`speech-segmenter.test.ts`):

- Una pausa de 40 ms dentro de 50 ms de umbral deja una sola frase. Una de 50 ms abre la siguiente.
- El pre-roll de 30 ms y el silencio de cierre forman parte del clip.
- Una frase más larga que el máximo se corta y el resto se conserva.
- El silencio solo no emite nada. `flush()` devuelve solo la frase abierta.

Sesión:

- El silencio y un fragmento duplicado no se transcriben hasta que la frase cierra. El duplicado no entra.
- Si falta un fragmento, el audio que sí llegó se concatena en orden y no se espera para siempre.
- Una pausa corta queda en la misma frase. Una pausa larga abre otra.
- Mientras la primera transcripción no termina, la segunda espera. No se pierde.
- `stop()` envía la frase que aún estaba abierta.
- `cancel()` no transcribe la frase que solo estaba en cola.
- Si la cola supera el tope, el fallo es visible y el fragmento más viejo no se descarta en silencio.

Proveedor:

- Un clip terminado emite `final` y después `partial` vacío, para que la sesión cierre la línea.
- Las keywords y `wordTimestamps` viajan en `transcribe()`. El vocabulario descubierto durante la reunión no entra en esa llamada.
- Un fallo al cargar el modelo se informa.
- Cancelar una transcripción atascada no se informa como error.
- Si `transcribe()` no vuelve, `stop()` corta al llegar al timeout.
- Un error de decodificación se informa una vez. Cancelar después no añade otro.

Comparación de `Float32Array`: un `fill(0.4)` no compara con `=== 0.4` al leerlo. Hay que usar una tolerancia.

## Por qué se revirtió

La captura continua, el orden, la cola y el costo plano funcionan. No es lo que hace falta ahora: la línea solo aparece cuando la persona ya hizo una pausa. La aplicación necesita el texto provisional mientras se habla. Este corte no lo da sin volver a abrir un stream dentro de la frase, y ese stream vuelve a pagar la re-decodificación que se midió arriba.

El código en el repositorio es otra vez el stream continuo: marcos de 1 segundo, `provider.push`, cola de 2 fragmentos y silencio descartado antes de Whistle.

## Si se retoma

1. Volver a poner el segmentador y `transcribeSegment` como en esta nota. No hace falta un segundo modelo ni un worker por frase.
2. Mantener una sola inferencia a la vez. La biblioteca ya serializa la sesión y dos WASM no se probaron.
3. No bajar el silencio de cierre por debajo de unos 700 ms si se quieren respetar las pausas dentro de una oración. Es configurable.
4. El tope de 15 s existe para que una frase sin pausas no vuelva a crecer sin límite. Un corte duro puede partir una palabra.
5. Si el requisito pasa a ser ver palabras estables mientras la frase todavía no terminó, Whistle con este corte no alcanza. Haría falta otro motor de transcripción, no otro ajuste del segmentador.
