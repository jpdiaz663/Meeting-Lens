# Fase 2 — Captura de audio

La implementación usa la decisión de la Fase 0. No transcribe y no envía audio al servidor.

## Limitaciones reales

- Chrome y Edge en Windows pueden entregar audio de una pestaña en todas las plataformas de escritorio. El audio del sistema, al compartir una ventana o la pantalla, está disponible en Windows.
- `getDisplayMedia` exige una pista de vídeo aunque solo se necesite audio. La aplicación la detiene en cuanto confirma que hay audio.
- El selector del navegador es obligatorio. Si la persona no marca el audio, la captura falla: no hay una forma fiable de forzar esa casilla.
- `getUserMedia` queda fuera. El micrófono solo oye a quien usa el equipo, no a las demás personas de la reunión.
- `selfBrowserSurface: "exclude"` evita compartir esta misma pestaña.
- Con auriculares, el audio remoto sigue estando en la salida de la pestaña o del sistema. Compartir solo el micrófono no lo sustituye.
- Hace falta un contexto seguro. En local, `localhost` o `127.0.0.1`.
- El navegador de prueba abierto en este equipo era Firefox. El permiso aparece, pero el selector no ofrece el audio de pestaña como Chrome o Edge. La prueba manual de oír a otras personas queda pendiente en Chrome o Edge.
- La captura no se reconecta sola. Si la persona deja de compartir, el estado pasa a interrumpido y hay que elegir la fuente otra vez.
- El navegador puede entregar 44,1 kHz o 48 kHz. Los fragmentos que salen de este módulo ya están en PCM mono a 16 kHz, de cerca de un segundo. La Fase 3 los envía a Whistle.

## Memoria

La sesión no conserva el audio de la reunión. Solo guarda el último nivel, los contadores y, como máximo, dos fragmentos si el consumidor se retrasa. El resto se descarta.
