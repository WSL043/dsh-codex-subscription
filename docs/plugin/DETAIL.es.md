Inicia sesión en ChatGPT en **Inicio** y elige un modelo Codex en el cuadro de conversación. Esta página comparte la configuración con **Ajustes → Suscripción de Codex**.

### Funciones y dónde encontrarlas

- **Inicio** — Cuentas (con vista paralela de cuota y cambio automático opcional), cuota restante, límites en créditos o USD, restablecimiento, previsiones y cuota en el cuadro de entrada.
- **Modelos** — Modelos visibles, esfuerzo de razonamiento (incluidos Ultra y Persistente), velocidad, detalle de las respuestas, instrucciones personalizadas y extensiones nativas del menú.
- **Web y herramientas** — Proveedores de búsqueda y lectura ordenada de páginas, conectores de ChatGPT (con cuenta fijada opcional), Skydive en Mac y Windows y ejecución de subtareas.
- **Crear** — Generación y edición con adjuntos o archivos locales como referencias, acciones del visor (quitar fondo, máscara borrar, cambiar proporción y comentarios) y lienzo de bocetos.
- **Teléfono y más** — Conversaciones de voz (incluidas llamadas nativas en escritorio Linux), acceso remoto desde la App de ChatGPT, estado de conexión y diagnóstico.

### Costes y requisitos

- Las conversaciones Codex utilizan tu suscripción de ChatGPT sin clave API de OpenAI. La búsqueda y la lectura ordenada de páginas tienen proveedores independientes. Codex usa la suscripción; DeepSeek Search / Fetch API aplica sus tarifas API; HTTP usa la lectura habitual de DSH.
- El backend oficial de subagentes Codex necesita su componente CLI, instalado desde Plugins de DSH y preparado en **Web y herramientas → Subtareas independientes** si se solicita. El chat, las búsquedas, las imágenes y Skydive en Mac y Windows no requieren Codex CLI adicional.
- El modelo puede leer imágenes locales permitidas (y audio `.wav` / `.mp3` / `.m4a` / `.ogg` / `.opus` / `.webm` nativo en modelos compatibles). Al cerrar el visor se guardan los comentarios. **Añadir al cuadro de entrada** incorpora la imagen, máscara o instrucciones al borrador.
- Las previsiones usan el historial guardado y varían con tu ritmo y el uso en otros dispositivos. Las opciones Beta deben activarse y dependen de la cuenta y la plataforma.

[Guía de uso](https://github.com/WSL043/dsh-codex-subscription/blob/main/README.es.md) · [Informar de un problema](https://github.com/WSL043/dsh-codex-subscription/issues)

### Subtareas y conexión directa

- Consulta actividad, número de tareas, fase, tiempo, consumo y resultados o cancela una tarea. Incluye indicadores de Better Sidebar. Distingue tokens acumulados, última entrada y ventana del modelo. (#332 · @Glacierelk)
- En subtareas puedes activar el adaptador compatible con DSH (descarga de npm en caché privada) y preferir el Codex CLI global. Deja la ruta vacía para la detección automática.
- La conexión directa experimental de Skydive en Windows está desactivada por defecto. El protocolo no documentado puede cambiar. Pide a Skydive que lea un número. Aprueba una vez y elige una ventana en el editor. OpenAI recibe la tarea y la ventana en modo de solo lectura con la cuota de la conversación. Sin micrófono, control ni reintentos. Usa DSH Web local si no aparece el selector. Puedes detenerlo en cualquier momento. (#333)

### OpenAI Sound

- Reproduce o descarga el WAV desde la tarjeta de `codex_sound`. Despliega el nombre para ver la ruta. Funciona con registros de la versión 3.6.8 si el archivo sigue en el espacio de trabajo original. (#331)
- El botón de actividad se oculta en reposo. Consulta el historial en los detalles de la cuota.

- En Conectores de ChatGPT, selecciona Escritura con aprobación y pide «Genera 10 segundos de lluvia suave con Sound». Para música instrumental original, ambientes y efectos (0,1–180 s), `codex_sound` devuelve la ruta local del WAV. (#331)
- Usa la cuenta de inferencia del chat, independientemente del conector habitual. Requiere acceso a Sound, escritura binaria y un espacio con permiso de escritura. Consume cuota sin reenvíos automáticos ni servicios de pago alternativos.

[Registro de cambios · v3.7.4](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v374-es)
