# Transcripción con contexto

Esto no implementa las fases 4, 5 ni 6. No hay traducción, modelo de texto ni sugerencias. El motor sigue siendo Cactus Whistle en el navegador. No se añade otro modelo.

Lisaa guarda tres grupos distintos:

- Vocabulario de confianza. Lo aporta la configuración al empezar: dominios elegidos, términos explícitos y frases del contexto inicial. El nombre y el rol de quien escucha se guardan como contexto de la sesión, pero no entran como palabras clave ni como apoyo de una corrección. Un nombre propio sí entra si la persona lo añade como término explícito. El tema libre no se parte en palabras clave. Ningún dominio queda activo por defecto; ingeniería de software existe en el registro y solo entra si la configuración lo selecciona.
- Términos descubiertos. Una frase repetida no basta. Hacen falta dos segmentos distintos, la misma forma, probabilidad de al menos 0,9 en cada palabra, un nombre propio o una sigla, y que no sea una confusión fonética de un término de confianza ni el resultado de una corrección.
- Candidatos sin verificar. Una sola aparición, una probabilidad baja, un vecino fonético de un término de confianza, o cualquier corrección automática. No se convierten en palabras clave ni en reemplazos.

Una corrección no pasa al vocabulario de confianza ni al descubierto. El texto original permanece en la línea.

Whistle recibe el vocabulario de confianza una vez, en `stream()`. No hay forma documentada de cambiar las palabras clave de ese stream. Lisaa sí actualiza su propio vocabulario durante la reunión y se lo entrega al proveedor con `receiveSessionVocabulary`. La implementación de Whistle no usa esa entrega: el decodificador activo conserva la lista de `start()`. Un proveedor futuro puede aplicarla en su propio worker sin cambiar la sesión.

La corrección se encola fuera del bucle de audio. Si ya hay dos revisiones en espera, la frase nueva se queda como fue reconocida. `pull`, `pool` y `poll` comparten el código Soundex `P400`, así que una sola palabra no se corrige. "pool request" puede marcarse como "pull request" solo si esa frase es de confianza, alguna palabra cubierta tiene probabilidad menor que 0,6 y el contexto contiene un apoyo como "review".

El audio no sale del equipo. El léxico se borra al detener la reunión.
