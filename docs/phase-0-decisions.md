# Fase 0 — Decisiones técnicas y requisitos funcionales

Fecha: 2026-12-02

Estado: aprobado para documentar. La Fase 1 no está autorizada.

Este documento es el entregable de la Fase 0. No instala dependencias ni define código de aplicación.

## 1. Entorno inspeccionado

| Hecho | Detalle |
|---|---|
| Workspace | `d:\Meeting-Lens` |
| Archivos existentes | Solo `DESIGN.md`, sin commit |
| Git | Repositorio local sin commits. `origin/main` ya no existe |
| Node.js | `v20.19.4` |
| npm | `10.8.2` |
| pnpm | No instalado |

Reglas derivadas:

- No se sobrescribe `DESIGN.md`.
- El monorepo, cuando se autorice la Fase 1, se crea en la raíz de este repositorio (`apps/`, `packages/`, `docs/`). No se anida una carpeta `meeting-copilot/`.
- pnpm se activará con Corepack, incluido en Node 20. No se cambia la versión de Node por el monorepo.
- `cactus-needle` en proceso Node exige Node.js 22.18+. Whistle no corre en el servidor, así que esa exigencia no aplica al runtime del backend. Si el build del frontend exigiera Node 22, el trabajo se detiene y se consulta antes de cambiar el runtime.

## 2. Decisión de arquitectura

Arquitectura aprobada: **híbrida**.

```text
Pestaña o audio del sistema
        │
        ▼
getDisplayMedia (navegador)
        │
        ▼
Whistle en el navegador
        │
        ▼
Transcripción en inglés
        │
        ▼
Fastify, solo texto
        │
        ▼
Modelo de texto en la nube
        ├── Traducción al español
        └── Respuestas sugeridas
```

### 2.1. Audio y transcripción

- Motor: Cactus Whistle en el navegador, mediante `cactus-needle/browser`.
- Idioma fijado a inglés.
- El audio no se envía al servidor ni se almacena.
- Entrada: PCM mono a 16 kHz, en fragmentos de cerca de un segundo, muestras float en el rango `[-1, 1]`.
- Salida usada por la aplicación: texto confirmado (`text`) y cola provisional (`pending`).
- Pesos de unos 17 MB. Se descargan una vez desde Hugging Face y quedan en la caché del navegador.
- Delante del modelo irá una detección simple de voz para no transcribir silencio.

### 2.2. Texto en la nube

Traducción, contexto y sugerencias (fases 4 a 6) usan un solo proveedor de texto, detrás de una interfaz.

- Recomendación aprobada con este plan: API de OpenAI.
- La clave vive solo en el servidor.
- El identificador exacto del modelo no se fija aquí. Se verifica en la documentación oficial al llegar a la Fase 4.

El texto confirmado de la reunión sí sale del equipo cuando se llama a ese modelo. El audio no.

### 2.3. Transporte

WebSockets no forman parte del MVP. El audio no viaja al servidor y las operaciones de texto son peticiones HTTP. Fastify se mantiene para el health check y para esas llamadas. Un socket se añadiría solo si más adelante hiciera falta emitir tokens en streaming.

### 2.4. Reserva no implementada

GPT-Live-Transcribe no es el motor del MVP. Queda como reserva si, en la prueba manual de la Fase 3, Whistle no transcribe de forma usable el audio mezclado de una reunión real. No se implementan los dos motores a la vez.

Referencia de esa reserva, por si hubiera que reabrir la decisión:

- Sesión de transcripción en `wss://api.openai.com/v1/realtime?intent=transcription`.
- Precio publicado: 0,017 USD por minuto de audio.
- El modelo no trae detección de turnos: el cliente tendría que decidir cuándo cerrar cada turno.
- No devuelve hablante, marcas de tiempo por palabra ni confianza.

### 2.5. Límites aceptados

- Ni Whistle ni GPT-Live-Transcribe identifican hablantes. La interfaz no muestra hablante.
- Whistle puede aportar tiempos de palabra. En pantalla solo se muestra el tiempo del segmento confirmado.
- Whistle puede devolver texto vacío en silencio y texto inventado con música o ruido. Hay informes públicos de fallos en diálogo mezclado.
- La Fase 2 tiene que validar la captura real, y la Fase 3 la transcripción real, antes de traducir.
- La transcripción no tiene costo por minuto. Una hora de reunión solo genera costo de texto, por debajo del precio por minuto de GPT-Live-Transcribe.
- No hay base de datos ni almacenamiento de audio.

## 3. Captura de audio

En Windows, Chrome y Edge pueden capturar el audio de una pestaña y, al compartir la pantalla, el audio del sistema, con `getDisplayMedia({ video: true, audio: true })`.

- La API exige una pista de vídeo. Esa pista se detiene en cuanto existe pista de audio, para no conservar la imagen de la pantalla ni gastar CPU en ella.
- El audio de los otros participantes llega si el usuario comparte la pestaña o la ventana de la reunión con audio, o la pantalla con audio del sistema.
- `getUserMedia` no cumple el objetivo: el micrófono solo oye al usuario.
- El usuario tiene que aceptar el selector del navegador y marcar el audio. Si no llega pista de audio, la captura se considera fallida.
- Con auriculares, el loopback de la pestaña o de la salida del sistema sigue incluyendo a los participantes remotos. La Fase 2 lo prueba con auriculares y sin ellos.
- Hace falta un contexto seguro. En desarrollo, `localhost`.

## 4. Criterios funcionales

### 4.1. Inicio de una reunión

La pantalla inicial está en reposo y ofrece un control para iniciar. Antes de capturar, el usuario indica el nombre y el rol con los que le hablan en la reunión. Sin esos datos, el modelo no puede separar una pregunta dirigida a él de una pregunta entre otras personas.

### 4.2. Captura

Estados de audio: idle, connecting, listening, interrupted y error.

Detener la reunión libera las pistas, el `AudioContext` y la sesión de Whistle, y borra de memoria el contexto de la reunión.

### 4.3. Transcripción

- Inglés.
- Orden cronológico.
- El texto provisional se distingue del texto confirmado.
- Un resultado parcial nunca sustituye a un final.
- Sin identificación de hablante.

### 4.4. Traducción

- Solo sobre texto confirmado.
- Al español.
- Ligada al mismo segmento que el original.
- La cola provisional no se traduce.
- Los términos técnicos se conservan con el glosario del contexto.

### 4.5. Preguntas y respuestas

- Solo sobre segmentos confirmados.
- No toda frase interrogativa genera sugerencias.
- Si el destinatario es ambiguo, la pregunta se marca como posible y no como dirigida al usuario.
- Se muestran dos o tres respuestas en inglés, con traducción al español, tono y una nota breve.
- Si falta información, la respuesta es prudente y no inventa avances, compromisos ni decisiones.
- No hay envío automático ni voz en nombre del usuario.

### 4.6. Contexto

- Solo en memoria, durante la sesión.
- Incluye el historial de textos confirmados, el tema, las decisiones y los términos.
- Se resume cuando crece. No se reenvía el historial completo en cada solicitud.
- Se borra al terminar la reunión.

### 4.7. Pérdida de conexión

Si falla la API de texto, la transcripción local continúa. La traducción y las sugerencias pasan a error, con posibilidad de reintento. No hay reconexión de audio hacia un servidor, porque el audio no sale del navegador.

### 4.8. Errores visibles

Cada fallo relevante indica qué ocurrió, qué función se afectó, si se puede reintentar y qué puede hacer el usuario. No se muestran stack traces ni secretos.

## 5. Uso de DESIGN.md

`DESIGN.md` tiene dos usos distintos:

- Las secciones funcionales (workspace de escritorio, transcripción, traducción, sugerencias, estados, scroll, errores y accesibilidad) definen el comportamiento de la aplicación.
- La parte de página de producto (titulares de 96 px, galerías, compras y bandas narrativas) no se copia al workspace de la reunión. De ese sistema se reutilizan color, tipografía (Inter si SF Pro no está disponible), radio de 28 px y azul solo en acciones.
- No se añade una librería de UI.
- La sección 10 del documento queda cortada en “Ask for”. Esa frase no se completa por inferencia.

## 6. Fuentes consultadas

- Cactus, API de Whistle: `cactus.transcribe` y `cactus.stream` en el `llms.txt` del repositorio `cactus-compute/cactus`, y la guía “Getting the Most out of Whistle”.
- Paquete `cactus-needle`: ejecución en el navegador con `cactus-needle/browser`, sin clave y sin servidor para la inferencia de Whistle. El import de Node declara Node.js 22.18+.
- OpenAI, guía “Realtime transcription” y ficha del modelo `gpt-live-transcribe`: precio por minuto, ausencia de detección de turnos en ese modelo, y eventos parcial y final.
- MDN, `MediaDevices.getDisplayMedia()`, y la documentación de Chrome sobre `systemAudio` y captura de audio de pestaña en Windows.

## 7. Qué no autoriza este documento

- Instalar dependencias.
- Crear aplicaciones, paquetes o código de producción.
- Iniciar la Fase 1.

La Fase 1 empieza solo con una instrucción explícita posterior.
