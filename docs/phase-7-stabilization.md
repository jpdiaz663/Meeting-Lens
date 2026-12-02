# Fase 7 — Integración y estabilización (pasada 1)

Fecha: 2026-12-02

Esta pasada no cierra el MVP. Las fases 4, 5 y 6 están en espera y no se implementaron. La Fase 7 se volvió a autorizar solo sobre lo que ya existe: captura y transcripción. Cuando esas fases se implementen, hay que volver a ejecutar la Fase 7 y las que vengan después. El resultado de esta pasada no sirve para dar por buenas la traducción, el contexto ni las sugerencias.

## Fases en espera

| Fase | Estado | Qué queda sin hacer |
|---|---|---|
| 4 Traducción | ON HOLD | Servicio, implementación e interfaz. No hay modelo de texto ni clave. |
| 5 Contexto | ON HOLD | Diseño, gestión y modelo de contexto. No hay memoria de la reunión. |
| 6 Sugerencias | ON HOLD | Detección de preguntas, respuestas, traducción de respuestas e interfaz. El nombre y el rol se recogen y no se envían a ningún modelo. |

El interruptor «Servicio de traducción» solo cambia de aspecto. No llama a ninguna API.

## Cómo repetir esta fase

1. Implementar y aprobar las fases 4, 5 y 6.
2. Borrar la marca de pasada 1 en `docs/PROJECT_STATUS.md`.
3. Volver a recorrer las tareas 7.1 a 7.5 con el flujo completo, incluidos los pasos 6 a 10.
4. No reutilizar como evidencia los huecos marcados abajo como no evaluados.

## 7.1 Flujo

| Paso | Resultado de esta pasada |
|---|---|
| 1. Abrir la aplicación | Hecho. La pantalla en reposo muestra el banner, el formulario y la transcripción vacía. |
| 2. Iniciar una reunión | Hecho en la interfaz. Sin nombre y rol, el inicio sigue deshabilitado. |
| 3. Autorizar la captura | Hecho en Firefox para el rechazo del permiso. La aceptación con audio de otras personas sigue pendiente en Chrome o Edge. |
| 4. Recibir audio | El módulo entrega PCM mono a 16 kHz. La prueba manual de oír a otras personas, con y sin auriculares, sigue pendiente. |
| 5. Generar transcripción | Hecho con Whistle en Chrome sobre una frase generada en el equipo, no sobre una reunión. |
| 6. Generar traducción | No evaluado. Fase 4 en espera. |
| 7. Actualizar el contexto | No evaluado. Fase 5 en espera. |
| 8. Detectar una pregunta | No evaluado. Fase 6 en espera. |
| 9. Generar respuestas | No evaluado. Fase 6 en espera. |
| 10. Consultar las respuestas | No evaluado. Fase 6 en espera. |

## 7.2 Errores

| Caso | Resultado de esta pasada |
|---|---|
| Permiso de captura denegado | La interfaz muestra el fallo y conserva nombre y rol. Si la captura no queda escuchando, la transcripción se detiene. |
| Fuente sin audio o no disponible | Mensaje en español y la captura no sigue en silencio. |
| Captura interrumpida | El estado pasa a interrumpido. No hay reconexión automática. |
| Proveedor de transcripción | Un reintento. El segundo fallo conserva el texto confirmado y no detiene la captura. |
| Pérdida de red durante la transcripción | El modelo ya descargado sigue en local. La primera descarga del modelo sí necesita red. No hay sesión de audio hacia un servidor. |
| Error de traducción | No evaluado. Fase 4 en espera. |
| Respuesta lenta del modelo de texto | No evaluado. Fases 4 a 6 en espera. |
| Cierre de la pestaña | Al desmontar, la captura y Whistle se detienen. No hay contexto que borrar. |

## 7.3 Rendimiento

No hay una medición de CPU ni de memoria de una reunión real en esta pasada.

| Medida | Resultado |
|---|---|
| Transcripción | Fragmentos de cerca de un segundo. Como máximo dos fragmentos esperan si el modelo va detrás. El modelo pesa unos 17 MB y corre en el navegador. |
| Traducción | No evaluado. |
| Sugerencias | No evaluado. |
| Costo externo de transcripción | Cero por minuto. La primera vez se descarga el modelo. |
| Costo externo de texto | Cero en esta pasada, porque no hay llamadas. |

## 7.4 Seguridad y privacidad

| Control | Resultado |
|---|---|
| Credenciales y claves | No hay clave de API. Ningún secreto está en el código ni en el navegador. |
| Audio permanente | No se guarda. La sesión conserva como máximo dos fragmentos si el consumidor se retrasa. |
| Audio hacia la red | No se sube. El navegador sí puede descargar los pesos de Whistle. |
| Permisos | `getDisplayMedia` exige el gesto y el permiso del navegador. No se usa el micrófono. |
| Contexto al detener | No hay contexto. La pista, el `AudioContext` y la sesión de Whistle se cierran. |
| Logs | El health check no registra cuerpos. Un error 500 no devuelve el mensaje interno al cliente. El registro del servidor sí puede incluir el error interno; hoy no hay secretos que filtrar. |
| Superficie de red | Fastify escucha solo en `127.0.0.1`. |
| Traducción, contexto y sugerencias | No evaluado. Hay que repetir esta tarea cuando existan. |

## 7.5 Documentación

Quedaron actualizados este archivo, `docs/PROJECT_STATUS.md` y `README.md`.
