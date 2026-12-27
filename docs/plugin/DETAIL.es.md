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

### Cuota por conversación y pruebas manuales

- En Inicio, abre Probar cuota en la lista de cuentas y confirma entre 1 y 4 cuentas. Cada una envía una solicitud real que puede consumir cuota y no se puede retirar. Compara el saldo y los reinicios. El éxito no garantiza un nuevo periodo. La actualización normal no ejecuta pruebas. (#323)
- `codex_quota` permite a la IA leer el saldo y los reinicios de la cuenta fijada sin revelar la identidad. Otros modelos pueden consultarlos si se les habilitan las funciones de suscripción. (#329)
- Cambiar de cuenta de inferencia reanuda solo la conversación en espera. Fijar la misma cuenta no provoca un reintento ni afecta a otras conversaciones fijadas. (#330)

[Registro de cambios · v3.6.7](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v367-es)
