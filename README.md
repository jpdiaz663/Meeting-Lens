# Meeting Lens

Asistente local para reuniones en inglés. Esta versión captura el audio de la reunión y lo transcribe en el navegador. La traducción, el contexto y las sugerencias están en espera y no forman parte de esta ejecución.

## Requisitos

- Node.js 20.19, sin llegar a Node.js 21
- pnpm 10.26, activado con Corepack
- Chrome o Edge para compartir el audio de una pestaña, una ventana o la pantalla

## Instalación y ejecución local

```sh
pnpm install
pnpm dev
```

- Web: http://127.0.0.1:5173
- API: http://127.0.0.1:3001/health

```sh
pnpm test
pnpm lint
pnpm typecheck
pnpm build
```

## Arquitectura

- `apps/web`: React y Vite. Pide el audio con `getDisplayMedia`, no con el micrófono, y transcribe con Cactus Whistle en el navegador.
- `apps/server`: Fastify solo en `127.0.0.1`. Hoy expone el health check.
- `packages/shared`: contrato del health check, usado por el servidor y por la web.

El audio no se sube ni se guarda. El texto confirmado tampoco sale del navegador en esta versión, porque no hay llamadas a un modelo de texto.

## Variables de entorno

No hay variables obligatorias ni claves. `PORT` cambia el puerto del servidor. Tiene que ser un entero entre 1 y 65535. Si no se define, el puerto es 3001.

## Pruebas

`pnpm test` ejecuta Vitest en la web, el servidor y el paquete compartido. La prueba de oír a otras personas, con y sin auriculares, sigue siendo manual y pendiente.

## Limitaciones

- Las fases 4, 5 y 6 no están implementadas. El interruptor de traducción no traduce.
- Whistle se equivoca en vocabulario y no identifica hablantes.
- La primera transcripción descarga el modelo, de unos 17 MB.
- Firefox no está validado para el audio de pestaña ni para Whistle.
- Cuando las fases en espera se implementen, hay que repetir la Fase 7. El detalle está en `docs/phase-7-stabilization.md`.
