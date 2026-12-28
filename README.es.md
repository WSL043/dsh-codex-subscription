<p align="center"><img src="icon-subscription.webp" width="128" height="128" alt="Icono de la suscripción Codex de DSH"></p>

<div align="center">

# DSH Codex Subscription

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Português](README.pt.md)

**Usa tu suscripción de ChatGPT / Codex directamente en DeepSeek Harness**

Inicia sesión con ChatGPT Plus / Pro para usar GPT-6 y otros modelos de Codex, la cuota, la búsqueda web y la generación de imágenes dentro de DSH. No se necesita una clave de API de OpenAI ni Codex CLI.

[![CI](https://github.com/WSL043/dsh-codex-subscription/actions/workflows/ci.yml/badge.svg)](https://github.com/WSL043/dsh-codex-subscription/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/dsh-codex-subscription?logo=npm&label=npm)](https://www.npmjs.com/package/dsh-codex-subscription)
[![descargas totales de npm](https://img.shields.io/npm/dt/dsh-codex-subscription?logo=npm&label=total%20downloads)](https://www.npmjs.com/package/dsh-codex-subscription)
[![MITNC-1.0](https://img.shields.io/badge/license-MITNC--1.0-111111.svg)](LICENSE)
[![Estrella](https://img.shields.io/github/stars/WSL043/dsh-codex-subscription?style=flat&logo=github&label=Star)](https://github.com/WSL043/dsh-codex-subscription/stargazers)

[Aspectos destacados](#highlights) · [Instalación](#install) · [Imágenes y bocetos](#images-and-sketching) · [Control remoto desde el teléfono](#phone-remote-control-beta) · [Todas las funciones](#all-features) · [Guía del usuario (en inglés)](docs/GUIDE.en.md) · [Solución de problemas (en inglés)](#troubleshooting) · [Agent](#agent-reference)

</div>

<p align="center"><img src="docs/assets/hero-en.webp" width="1100" alt="Tu suscripción, ahora en DSH: la mascota chica ballena y la interfaz de cuota de la cuenta de suscripción Codex"></p>

> [!NOTE]
> **Frecuencia de mantenimiento**: El autor usa cada vez menos GPT / Codex en el día a día, por lo que las actualizaciones rutinarias y nuevas funciones serán menos frecuentes (las correcciones críticas y de compatibilidad seguirán atendiéndose según sea necesario). Se agradecen los PR.

## Novedades · v3.7.0

- Consulta actividad, número de tareas, fase, tiempo, consumo y resultados o cancela una tarea. Incluye indicadores de Better Sidebar. Distingue tokens acumulados, última entrada y ventana del modelo. (#332 · @Glacierelk)
- En subtareas puedes activar el adaptador compatible con DSH (descarga de npm en caché privada) y preferir el Codex CLI global. Deja la ruta vacía para la detección automática.
- La conexión directa experimental de Skydive en Windows está desactivada por defecto. El protocolo no documentado puede cambiar. Pide a Skydive que lea un número. Aprueba una vez y elige una ventana en el editor. OpenAI recibe la tarea y la ventana en modo de solo lectura con la cuota de la conversación. Sin micrófono, control ni reintentos. Usa DSH Web local si no aparece el selector. Puedes detenerlo en cualquier momento. (#333)

[Registro de cambios](CHANGELOG.md#v370-es) · [GitHub Release](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.0)

### OpenAI Sound

- Reproduce o descarga el WAV desde la tarjeta de `codex_sound`. Despliega el nombre para ver la ruta. Funciona con registros de la versión 3.6.8 si el archivo sigue en el espacio de trabajo original. (#331)
- En Conectores de ChatGPT, selecciona Escritura con aprobación y pide «Genera 10 segundos de lluvia suave con Sound». Para música instrumental original, ambientes y efectos (0,1–180 s), `codex_sound` devuelve la ruta local del WAV. (#331)
- Usa la cuenta de inferencia del chat, independientemente del conector habitual. Requiere acceso a Sound, escritura binaria y un espacio con permiso de escritura. Consume cuota sin reenvíos automáticos ni servicios de pago alternativos.

<a id="highlights"></a>

## Aspectos destacados

| Lo que quieres hacer | Lo que ofrece el complemento |
| --- | --- |
| **Chatear y buscar** | Inicia sesión con tu suscripción; elige entre los modelos de Codex, los niveles de razonamiento y los niveles de velocidad que ofrece tu cuenta; usa la búsqueda web de la suscripción. |
| **Gestionar cuentas y cuota** | Cambia de cuenta, consulta la cuota de periodos cortos y semanal, los créditos y los restablecimientos; consulta el historial de uso y las alertas de cuota opcionales en el cuadro de entrada. |
| **Crear y editar imágenes** | Genera imágenes, marca regiones para editarlas o dibuja manualmente y con el agente en un tablero de bocetos editable. [Ver ejemplos →](#images-and-sketching) |
| **Continuar desde tu teléfono** | Empareja la aplicación móvil de ChatGPT para controlar este equipo con DSH. DeepSeek y otros modelos de DSH también funcionan. [Beta, desactivado de forma predeterminada →](#phone-remote-control-beta) |
| **Usar aplicaciones conectadas** | Permite que los modelos de DSH usen las aplicaciones conectadas en ChatGPT, como GitHub, Gmail, Drive y Calendar (desactivado de forma predeterminada, con cuenta fijada opcional; la aprobación de escritura sigue el modo elegido y los permisos actuales de la sesión de DSH). |

Los modelos y la cuota dependen de lo que devuelva tu cuenta. [Lista completa de funciones →](#all-features)

<a id="prepare-dsh"></a>

## Preparar DSH

Usa una [versión oficial de DSH](https://github.com/deepseek-ai/deepseek-harness/releases) compatible. Las versiones del complemento se prueban con los canales `latest` y `next` de DSH en npm. El intervalo compatible figura en `engines.dsh` del [manifiesto del paquete](package.json).

Consulta la [guía oficial de DSH](https://github.com/deepseek-ai/deepseek-harness#run) para conocer los requisitos de Node.js de la CLI y la interfaz web. DSH Desktop incluye su entorno de ejecución. El complemento requiere una cuenta de ChatGPT con acceso a Codex.

<details>
<summary>Elige una distribución de DSH</summary>

- **Recomendado: la aplicación oficial de escritorio.** DeepSeek ya ofrece una [aplicación de escritorio de DeepSeek Harness](https://www.deepseek.com/harness/) (macOS con Apple Silicon y Windows de 64 bits; versión preliminar, de código abierto). No requiere configurar Node.js: instálala y luego añade este complemento desde la página Complementos como se describe a continuación. La aplicación de escritorio, la aplicación web y la CLI comparten un único sistema de complementos de DSH; las pruebas de aceptación integrales de este complemento se realizan principalmente en la aplicación web, así que [abre un informe de error](https://github.com/WSL043/dsh-codex-subscription/issues) si la aplicación de escritorio no funciona correctamente.
- ¿Necesitas Linux o prefieres una versión portátil de la comunidad? Usa [DSH-Portable](https://github.com/WSL043/DSH-Portable), una distribución portátil de escritorio de la comunidad para Windows, macOS y Linux.
- ¿Prefieres la vía oficial? Sigue la [guía de ejecución de DeepSeek Harness (en inglés)](https://github.com/deepseek-ai/deepseek-harness#run).

</details>

<a id="install"></a>

## Instalar

<a id="install-from-the-plugins-page-recommended"></a>

### Instalar desde la página Plugins (recomendado)

1. En DSH, abre **Plugins → Añadir complemento**.
2. Pega el nombre de este paquete, incluida su versión, en el campo **Nombre o dirección del paquete**:

   ```text
   dsh-codex-subscription@3.7.0
   ```

3. Haz clic en **Instalar** y espera a que termine. Sigue las instrucciones de la página; guarda tu trabajo antes de reiniciar si se te solicita.
4. Abre **Configuración → Codex**, inicia sesión en ChatGPT y luego selecciona un modelo de Codex en la conversación.

<details>
<summary>¿Por qué se incluye la versión?</summary>

Por qué se incluye la versión: la página de complementos de DSH solo instala versiones que tienen al menos 24 horas, así que durante el primer día después de una nueva publicación, el nombre del paquete sin versión puede instalar una versión anterior, que quizá no sea compatible con tu DSH. Al indicar la versión, obtienes exactamente esta versión; un día después de su publicación, `dsh-codex-subscription` sin versión también resuelve a la última versión estable. Encontrarás otros números de versión en la [página de versiones (en inglés)](https://github.com/WSL043/dsh-codex-subscription/releases).

</details>

<details>
<summary>Instalación desde la terminal (con un comando dsh existente)</summary>

```sh
dsh plugin --profile web add dsh-codex-subscription@3.7.0
```

Sigue las instrucciones para reiniciar y luego inicia sesión en **Configuración → Codex**. Tanto la página Complementos como la terminal usan la administración de instalaciones de DSH.

</details>

<details>
<summary>Tareas sin interfaz gráfica</summary>

Después de iniciar sesión y seleccionar un modelo de Codex en Web, instala el mismo complemento en el perfil Headless:

```sh
dsh plugin --profile headless add dsh-codex-subscription@3.7.0
dsh --profile headless "Reply with only the word: ok"
```

</details>

<a id="interface-demo"></a>

## Demostración de la interfaz

Conecta tu cuenta de ChatGPT, elige un modelo de Codex en DSH y consulta la cuota de tu suscripción desde los ajustes.

<details>
<summary>Iniciar sesión y consultar la cuota</summary>

En **Ajustes → Codex → Inicio**, elige **Iniciar sesión en el navegador**. Después verás en la misma página las cuentas guardadas, la cuota y las horas de restablecimiento.

<p align="center"><img src="docs/assets/interface-account-es.png" width="705" alt="Iniciar sesión en el navegador"></p>

</details>

<details>
<summary>Elegir un modelo de Codex y enviar un mensaje</summary>

Después de iniciar sesión, ajusta el modelo y el nivel de razonamiento predeterminados en **Ajustes → Codex → Modelos**. Usa el selector junto al cuadro de entrada para cambiar el modelo de la conversación actual.

<p align="center"><img src="docs/assets/interface-models-es.png" width="705" alt="Modelos"></p>

</details>

<details>
<summary>¿Qué controla cada pestaña de configuración?</summary>

| Pestaña de configuración | Qué controla |
| --- | --- |
| **Inicio** | Inicio de sesión y cuentas, un interruptor para cada función, cuota de la suscripción, visualización de la cuota y alertas |
| **Modelos** | Modelo predeterminado, nivel de razonamiento predeterminado y lista de modelos, estilo de respuesta, instrucciones personalizadas y resumen del razonamiento; el grupo avanzado contraído contiene la longitud del contexto, los reintentos, el modo de conexión, la compactación en la nube y el modelo de revisión |
| **Web y herramientas** | El interruptor general para otros modelos, la fuente de búsqueda, la lectura ordenada de páginas web, los conectores de ChatGPT, Skydive en Mac y Windows y las subtareas independientes oficiales de Codex |
| **Crear** | Generación y edición de imágenes, @image en el cuadro de entrada, visor de imágenes, tablero de bocetos y dibujo del agente |
| **Teléfono y más** | Control remoto desde el teléfono, llamadas de voz experimentales, caché local y diagnósticos de soporte |

La conversación por voz está desactivada de forma predeterminada. Actívala en **Teléfono y más** y, luego, inicia una llamada desde el cuadro de entrada del mensaje (con finalización hablada natural). En Linux, instalar las dependencias WebRTC de GStreamer y PulseAudio/PipeWire habilita llamadas directas en la ventana nativa de escritorio; si una ventana nativa no es compatible con WebRTC, DSH ofrece continuar la misma conversación en un navegador. Las muestras de voz siguen estando disponibles y se utiliza tu suscripción existente sin una clave de API.

**Contexto adaptado al modelo** sigue el directorio de modelos de tu cuenta; al actualizarlo, se conserva el borrador sin guardar. La configuración muestra la ventana sin procesar; los presupuestos de conversación reservan margen según el porcentaje oficial (5 % si se omite) y, después, DSH administra las reservas de salida y la compactación. No hace falta restar nada manualmente. Los grupos de cuotas usan los valores proporcionados por el backend, incluidos los segmentos separados, como Spark.

Los fallos de la suscripción siguen siendo visibles: no hay cambios silenciosos a otra opción de pago.

</details>

<a id="images-and-sketching"></a>

## Imágenes y bocetos

Genera imágenes con tu suscripción, visualiza y descarga los originales o marca una región y añade notas para seguir editándola. La generación y edición de imágenes se controlan en **Configuración → Codex → Crear**.

<a id="sketch-board-beta"></a>

### Pizarra de bocetos (Beta)

La pizarra de bocetos y el dibujo del Agente están en **Beta** y desactivados de forma predeterminada; actívalos en la página Crear. Dibuja a mano desde el botón de bocetos del cuadro de entrada del mensaje o envía `@sketch` con una solicitud para que dibuje el Agente.

La pizarra admite capas, curvas nativas, pinceles, degradados, desenfoque, modos de fusión, recorte, deshacer/rehacer y atajos. Guarda varios borradores y exporta PNG o borradores editables. Con una referencia, el Agente puede comparar imágenes, medir colores y posiciones y deshacer acciones. Los dibujos terminados se pueden reproducir y grabar como vídeo.

<details>
<summary>Ejemplo de dibujo del Agente: chica ballena</summary>

Los agentes dibujaron estos ejemplos en la pizarra de bocetos con trazos nativos editables, sin recurrir a la generación de imágenes. Todos usaron la misma referencia y la misma configuración de herramientas de dibujo. Son ejecuciones individuales con distintos niveles de razonamiento y duraciones.

<p align="center"><b>Imagen de referencia</b><br><img src="docs/assets/sketch-niang-reference.webp" width="320" alt="Imagen de referencia original de la chica ballena"></p>

<table>
<tr><th width="50%">GPT-6.3-Astra</th><th width="50%">DeepSeek-V4.1-Flash-1214</th></tr>
<tr><td><img src="docs/assets/sketch-niang-astra-6-3.png" width="320" alt="Dibujo de una chica ballena creado por GPT-6.3-Astra en el tablero de bocetos"></td><td><img src="docs/assets/sketch-niang-deepseek-v4-1-flash-1214.png" width="320" alt="Dibujo de una chica ballena creado por DeepSeek-V4.1-Flash-1214 en el tablero de bocetos"></td></tr>
<tr><td>Medio · 14 min 1 s<br>497 trazos</td><td>Alto · 23 min 21 s<br>1,044 trazos</td></tr>
</table>

<table>
<tr><th width="33%">GPT-6-Astra</th><th width="33%">GPT-6.1-Sol</th><th width="33%">DeepSeek Flash</th></tr>
<tr><td><img src="docs/assets/sketch-niang-astra-compare.webp" width="280" alt="Dibujo de una chica ballena creado por GPT-6-Astra en el tablero de bocetos"></td><td><img src="docs/assets/sketch-niang-sol-6-1.png" width="280" alt="Dibujo de una chica ballena creado por GPT-6.1-Sol en el tablero de bocetos"></td><td><img src="docs/assets/sketch-niang-deepseek-flash.png" width="280" alt="Dibujo de una chica ballena creado por DeepSeek Flash en el tablero de bocetos"></td></tr>
<tr><td>Medio · 20 min 57 s<br>686 trazos</td><td>Alto · primer turno: 23 min<br>1,020 trazos</td><td>Alto · 9 min 33 s<br>623 trazos</td></tr>
</table>

Tras una interrupción de la conexión, el dibujo de 6.1 se restauró a partir del guardado automático y de las llamadas originales que se completaron correctamente. Luego, el modelo comprobó la vista previa y la guardó, sin añadir ningún dibujo manual. No fue una ejecución ininterrumpida que concluyera correctamente.

</details>

[Edición de imágenes y almacenamiento de borradores →](docs/GUIDE.en.md#image-generation-and-editing)

<a id="phone-remote-control-beta"></a>

## Control remoto desde el teléfono (Beta)

Vincula la sección Codex de la aplicación móvil ChatGPT con DSH en tu computadora. Inicia o continúa conversaciones, usa herramientas y gestiona aprobaciones desde el teléfono, con DeepSeek o cualquier otro modelo de DSH.

**Desactivado de forma predeterminada.** Actívalo en **Configuración → Codex → Teléfono y más → Control remoto desde el teléfono** y vincula mediante un código QR o un código manual. Tu computadora debe permanecer encendida, conectada a Internet y con DSH en ejecución.

Esta es una capa de compatibilidad de terceros que utiliza el servicio de conexión remota de OpenAI. Existe el control remoto oficial de Codex, pero OpenAI no garantiza explícitamente la compatibilidad con el host de DSH y esta podría cambiar con las actualizaciones del servicio. Puedes quitar los dispositivos vinculados o desactivarla en cualquier momento.

Pulsa **Mostrar código de vinculación** en el equipo. Escanea el código QR o introduce el código manual en Codex dentro de la app de ChatGPT. Selecciona el equipo emparejado para enviar mensajes e imágenes.

<details>
<summary>Operaciones compatibles desde el teléfono</summary>

- seguir, iniciar, continuar, interrumpir y archivar conversaciones; buscar conversaciones y palabras clave dentro de una conversación;
- cambiar el modelo, el nivel de razonamiento y los permisos (escritura en el espacio de trabajo / acceso completo);
- las aprobaciones y preguntas aparecen en el teléfono; si se desconecta, vuelven a aparecer cuando lo abres de nuevo; de lo contrario, regresan a la computadora;
- las respuestas aparecen a medida que se escriben; los comandos, las ediciones de archivos con diferencias, la lista de tareas, las búsquedas web, las llamadas a conectores y las imágenes generadas se muestran en las vistas nativas del teléfono;
- enviar fotos, buscar archivos en la computadora con @, elegir habilidades de DSH con /, ver cambios con git de solo lectura e iniciar chats desde un selector de carpetas real;
- los espacios de trabajo de DSH aparecen como proyectos; bifurcar una conversación, consultar los límites de uso, el uso acumulado y el uso del contexto; cuando DSH admita `/compact`, compactar el contexto desde el teléfono;
- los errores del modelo se muestran en el teléfono; los teléfonos vinculados aparecen en la configuración y se pueden quitar.

</details>

<a id="all-features"></a>

## Todas las funciones

El acceso a los modelos y las cuotas dependen de tu cuenta.

<details>
<summary><b>Modelos y búsqueda</b></summary>

Elige el modelo según la tarea, el razonamiento según el análisis necesario y la velocidad según el ritmo de ejecución que admita el modelo. El nivel de detalle orienta la respuesta. En **Web y herramientas**, usa la búsqueda para encontrar páginas y la lectura para abrir una URL conocida.

Los cambios de velocidad y nivel de detalle en el cuadro de entrada o el menú de modelos se guardan solo en esa conversación. Los ajustes del complemento definen los valores predeterminados para conversaciones nuevas; las existentes conservan sus valores salvo que elijas **Seguir valor predeterminado**. Un subagente de suscripción de Codex hereda la velocidad efectiva de la conversación principal o vuelve a Estándar si el modelo secundario no admite ese nivel.

Fija una cuenta de inferencia en el menú del modelo para futuras solicitudes de la conversación. La cuenta global y las solicitudes en curso no cambian. Si la cuenta no está disponible, vuelve a iniciar sesión o elige otra. El selector muestra el correo completo y los alias se guardan en el perfil. Las nuevas subtareas pueden usar la cuenta principal, la global al inicio o una cuenta fija.

La selección de conectores de ChatGPT por conversación está desactivada por defecto. Actívala en las herramientas web y elige la cuenta global del conector, la de inferencia de Codex o una fija. Los subagentes de DSH respetan los límites globales y de sus antecesores. Tras cambiar de cuenta se requiere otra aprobación. Los resultados pueden llegar a otro proveedor de modelos.

El cambio automático de cuenta está **desactivado de forma predeterminada**. Con varias cuentas de ChatGPT guardadas, activa **Cambiar de cuenta ante fallos** para recuperarte tras agotarse la cuota o repetirse errores de capacidad. Cambia la cuenta activa para solicitudes futuras mientras las solicitudes en curso terminan, con tres reintentos por paso de forma predeterminada y hasta ocho para grupos grandes (como máximo uno en la misma cuenta).

| Función | Qué puedes hacer | Disponibilidad / configuración |
| --- | --- | --- |
| **Inicio de sesión de la suscripción** | Inicia sesión en ChatGPT y usa modelos de la suscripción de Codex sin una clave de API | El chat normal no requiere Codex CLI |
| **Sincronización del catálogo de modelos** | Lee los modelos y niveles de razonamiento disponibles en tu cuenta, con actualización manual; el último catálogo sincronizado correctamente se guarda localmente por cuenta y permanece disponible durante la actualización en segundo plano tras reiniciar, con una vigencia de 24 horas; los modelos marcados para retirarse muestran la fecha de retirada junto al nombre, sin cambiar automáticamente tu selección | Aparecen modelos nuevos cuando tu cuenta los ofrece; el catálogo de la cuenta es la única fuente, por lo que no se muestra ningún modelo si no has iniciado sesión o no hay disponible una lectura remota ni una caché válida |
| **Lista de modelos** | Muestra u oculta modelos individuales en el selector del cuadro de redacción, en la página Modelos; el selector conserva las etiquetas de modelo propias de DSH (como la insignia de modelo nuevo) | Solo afecta a la visualización; los modelos seleccionados y las solicitudes siguen funcionando |
| **Menú de modelos del cuadro de entrada** | Añade velocidad y detalle de las respuestas mediante las ranuras nativas de extensión de DSH (el selector de sustitución completo antiguo se ha retirado) sin conflictos con otras extensiones. | Se configura en Modelos. Se conserva tu preferencia. |
| **Predicciones de entrada (Beta)** | Tras una respuesta completa, el cuadro de texto vacío puede sugerir otro mensaje (respetando modelos de predicción dedicados y tasas de muestreo del backend). Pulsa Tab para insertarlo en un borrador editable. | Desactivadas por defecto en Modelos. Solo funcionan con modelos Codex compatibles y con acceso habilitado. Las solicitudes pueden consumir cuota. |
| **Modelo predeterminado** | Elige en la página Modelos el modelo con el que se abre una conversación nueva | Escribe el ajuste de modelo predeterminado de DSH, el mismo que se escribe al cambiar de modelo dentro de un chat; borra este ajuste para seguir el modelo predeterminado de DSH |
| **Nivel de razonamiento predeterminado** | Elige en la página Modelos un nivel predeterminado para los modelos de suscripción; «Predeterminado del modelo» sigue la recomendación del catálogo oficial de cada modelo | Las opciones manuales tienen prioridad. Los niveles no compatibles recurren al nivel predeterminado válido del modelo; se conservan las opciones manuales existentes de las conversaciones |
| **Niveles de razonamiento** | Elige en el cuadro de redacción un nivel de razonamiento compatible | Los niveles varían según el modelo |
| **Razonamiento Ultra** | Permite a DSH delegar trabajo independiente adecuado en subtareas nativas con el nivel de razonamiento compatible del modelo. | Disponible solo cuando el modelo y la configuración del agente lo admiten. Independiente del nivel de velocidad Ultrarrápido. |
| **Modo Persistente (Experimental)** | Mantiene la conversación principal trabajando, verificando y perfeccionando tareas largas dentro del alcance, con `codex_sleep` despertando antes ante nuevos mensajes del usuario. | Disponible en conversaciones principales cuando el catálogo de la cuenta habilita `persistent` para GPT-6.3-Astra; las tareas largas pueden consumir bastante más cuota. |
| **Niveles de velocidad** | Cambia los modelos compatibles entre Estándar y Rápido; también Ultrarrápido (Beta) cuando el catálogo de la cuenta lo ofrece, indicado con un rayo | Estándar por defecto. Rápido y Ultrarrápido consumen más cuota. Los niveles disponibles dependen de la cuenta y el modelo. |
| **Extensión, instrucciones personalizadas y resumen** | Solicita respuestas breves, medias o detalladas, define hasta 1.500 caracteres de instrucciones personalizadas y el nivel de resumen del razonamiento (también ajustables con aprobación mediante `codex_subscription_preferences`) | Sigue el valor predeterminado del modelo salvo cambio; las instrucciones personalizadas se aplican por turno para conservar el prefijo en caché |
| **Detalle de imagen de entrada** | Elige el nivel de detalle Bajo, Alto, Original o Automático para las imágenes enviadas al modelo de chat, con respaldo seguro automático en modelos que rechazan `low` u `original` | Afecta a los tokens de entrada; Automático de forma predeterminada |
| **Entrada de audio nativa** | Adjunta archivos `.wav`, `.mp3`, `.m4a`, `.ogg`, `.opus` o `.webm` directamente como `input_audio` nativo en modelos compatibles con audio como GPT-6.3-Astra | Hasta 50 MiB por archivo y por solicitud (hasta 8 archivos de audio); solo cuando el catálogo del modelo anuncia `audio` |
| **Búsqueda web de la suscripción** | Automático, Codex o proveedores de búsqueda registrados en DSH | Se configura en Web y herramientas. Automático elige el origen según el modelo. Con los ajustes web compartidos, el complemento de búsqueda y lectura web de DSH muestra la misma selección. La lectura de páginas se configura aparte. |
| **Fuente de lectura de páginas web** | Lee una URL conocida en el orden que elijas, de forma independiente de la búsqueda. | En su sección propia de Web y herramientas, elige fila por fila fuentes atómicas como Codex, HTTP y DeepSeek Fetch API (se excluyen los proveedores compuestos). Se prueban en orden hasta el primer éxito y nunca se usan fuentes no listadas. Elegir una fuente ya usada intercambia posiciones; elegir una no usada sustituye esa fila. La primera fila nunca ofrece Detener; Detener en una fila posterior elimina esa fila y las siguientes, y la fila final Detener solo añade fuentes no usadas hasta que todas están en uso. Algunas fuentes pueden tener coste; la cancelación o denegación de permisos finaliza toda la cadena. Se conservan y marcan las fuentes ausentes o no disponibles. |
| **Interruptor para otros modelos** | Un solo interruptor impide que las conversaciones con DeepSeek y otros modelos que no sean de Codex usen la búsqueda web de la suscripción, la generación de imágenes y los conectores de ChatGPT | Configuración → Codex → Web y herramientas; activado de forma predeterminada, no afecta a los modelos de suscripción de Codex; el control remoto desde el teléfono y la voz los inicias tú y no se ven afectados |
| **Ámbito de búsqueda** | Elige entre búsqueda en directo, indexada o en caché, desactiva la búsqueda o limita los dominios (filtrado en servidor y local) | Configúralo en Web y herramientas. Solo se aplica a las búsquedas de la suscripción de Codex. |
| **Tiempo de espera por inactividad de la transmisión** | Establece cuánto tiempo puede no recibir datos transmitidos una solicitud antes de cancelarse | 10 minutos de forma predeterminada; no es un límite de tiempo total para la respuesta |
| **Presupuesto de contexto** | Usa presupuestos estándar, ampliados o personalizados por modelo | Limitado por el catálogo de modelos |
| **GPT-Reserve** | Selecciona el modelo de reserva cuando tu cuenta lo ofrece | Experimental; no se garantiza una cuota de reserva separada |

</details>

<details>
<summary><b>Cuentas y cuota</b></summary>

En **Inicio → Cuota de suscripción** puedes ver cuánto queda y cuándo se restablece. Los períodos corto y semanal pueden aplicarse a la vez. El desglose muestra uso pasado y la previsión estima cuánto durará la cuota al ritmo reciente. Activa la cuota del cuadro de texto para verla durante el chat.

| Función | Qué puedes hacer | Disponibilidad / configuración |
| --- | --- | --- |
| **Varias cuentas** | Añade cuentas, cambia entre ellas, elimínalas o cierra sesión en todas; consulta en paralelo la cuota de las cuentas guardadas sin cambiar de cuenta, con conmutación automática opcional ante fallos | Configuración → Codex → Inicio |
| **Detalles de la cuota** | Consulta los periodos corto y semanal, las ventanas semanales de ChatPass, las horas de restablecimiento, los grupos de cuota separados y diagnósticos de restricciones de dispositivo o suscripción | Solo se muestran los periodos y grupos que proporciona el backend |
| **En qué se ha usado la cuota** | En la tarjeta de cuota, consulta el desglose de la cuota semanal o de 5 horas por modelo, superficie, fuente y desencadenante | Procede del informe de uso oficial: es aproximado y puede tener uno o dos días de retraso; se oculta si la cuenta no tiene ningún informe |
| **Resumen de uso** | En la tarjeta de cuota, consulta los tokens acumulados, el día de mayor actividad, las rachas, el nivel de razonamiento más usado y un mapa de actividad diaria de los últimos seis meses | Procede de las estadísticas de uso oficiales; se oculta si la cuenta no tiene ninguna |
| **Créditos y tarjetas de restablecimiento** | Consulta los créditos adicionales (con avisos de caducidad), los límites mensuales de gasto en créditos o USD y las tarjetas de restablecimiento disponibles | Se muestran cuando se proporcionan para tu cuenta |
| **Cuota en el cuadro de redacción** | Consulta la cuota restante como porcentaje o barra de progreso mientras chateas | Desactivada de forma predeterminada; elige cómo mostrarla |
| **Estimación de autonomía** | Pasa el cursor por encima de la cuota del cuadro de redacción o haz clic en ella para ver cuándo se agotaría según el uso reciente | Beta; estimación opcional, no es una garantía |
| **Alertas de cuota** | Usa umbrales fijos, anticipados o personalizados para los periodos corto y largo | 20 % restante de forma predeterminada; se pueden desactivar |
| **Canjear tarjetas de restablecimiento** | Usa una tarjeta de restablecimiento disponible tras confirmar | Incluye confirmación y medidas de seguridad durante la espera; el servidor determina el resultado |
| **Reintentar tras el restablecimiento** | Espera a que se confirme el restablecimiento del periodo corto antes de continuar | Desactivado de forma predeterminada; se puede detener la espera |

</details>

<details>
<summary><b>Imágenes y bocetos</b></summary>

Genera una imagen nueva o indica una edición concreta con una referencia o un comentario. Cerrar el visor guarda las marcas. **Añadir al cuadro de entrada** las pone en un borrador que puedes revisar antes de enviar. Exporta PNG para compartir o un borrador nativo para conservar capas y trazos editables.

| Función | Qué puedes hacer | Disponibilidad / configuración |
| --- | --- | --- |
| **Generación de imágenes** | Genera imágenes con tu suscripción (GPT Image 2 por defecto, además de 2.5 / 2.6 Flare y Sunburst experimentales); solicita PNG con fondo transparente o GIF animados cuando lo necesites | Activada de forma predeterminada, se puede desactivar; los GIF animados dependen de la disponibilidad del servicio en la cuenta |
| **Edición de imágenes de referencia** | Sigue perfeccionando una imagen o anima fotogramas/hojas de sprites en GIF con archivos adjuntos de la conversación o referencias locales permitidas | Activada de forma predeterminada; se puede desactivar |
| **Visualización y descarga de imágenes** | Las imágenes terminadas aparecen después de la respuesta sin expandir la actividad de las herramientas; amplía, desplaza, ajusta a la ventana y descarga los originales verificados | Visor integrado; las imágenes antiguas quizá solo tengan vistas previas |
| **Anotaciones por regiones y herramientas oficiales del visor** | Usa las acciones integradas del visor para Quitar fondo, pincel de máscara Borrar, Cambiar proporción (1:1 / 3:4 / 9:16 / 4:3 / 16:9) o marcadores numerados con notas | Al cerrar el visor se guardan las notas. Selecciona Añadir al cuadro de entrada para incluir la imagen, la máscara o las notas en un borrador. |
| **Lienzo manual** | Elige una relación de aspecto y dibuja con pluma, lápiz, marcador y borradores | Beta; el lienzo está desactivado de forma predeterminada |
| **Formas y texto** | Dibuja líneas, flechas, formas, curvas nativas y texto u objetos editables | Disponible en el lienzo de bocetos |
| **Degradados, desenfoque, modos de fusión y recorte** | Rellenar con degradados lineales o radiales; añadir desenfoque (resplandor, sombra, neblina), modos de fusión (multiplicar, trama, superponer, …) y recorte de formas a un trazo; las capas también pueden tener un modo de fusión | Todo sigue siendo propiedades editables y se conserva al mover, escalar, hacer borradores y exportar; el agente obtiene lo mismo mediante degradados SVG, `feGaussianBlur`, `mix-blend-mode` y `clip-path` |
| **Capas e importación de imágenes** | Trabajar con capas e incorporar imágenes al lienzo | Las imágenes se gestionan como capas |
| **Suavizado y navegación** | Suavizar trazos completos al soltarlos; desplazar, ampliar, reducir, deshacer y rehacer | Los atajos se pueden personalizar o desactivar |
| **Varios borradores** | Guardar y volver a abrir hasta 20 borradores locales | Se almacenan en el navegador actual |
| **Importación y exportación** | Exportar PNG o borradores nativos que conservan los trazos editables | Los borradores se pueden volver a importar para seguir editándolos |
| **Dibujo del agente** | Pedir al agente que dibuje con `@sketch`, seguir el progreso y detenerlo; el agente puede dibujar etapas completas en SVG, que se importan como trazos nativos editables; con una referencia, puede comparar en paralelo, consultar un mapa de calor de diferencias, ampliar una región, medir colores y posiciones de bordes, y deshacer; cada grupo de trazos informa cómo cambió el error | Beta; desactivado de forma predeterminada, requiere el lienzo. Las herramientas solo miden y muestran; nunca dibujan por el modelo |
| **Reproducción y vídeo** | La reproducción reconstruye los trazos en orden. Puedes iniciar por separado la grabación, previsualizarla y guardarla como WebM. | El vídeo se previsualiza en el tablero y solo se guarda al hacer clic en Guardar vídeo; no se descarga nada automáticamente |
| **Vista previa del resultado para el modelo** | Devolver una imagen del lienzo después de dibujar para que se revise posteriormente | Beta; desactivado de forma predeterminada, añade uso de entrada de imágenes |

</details>

<a id="codex-subtask-runtime"></a>

<details>
<summary><b>Funciones avanzadas y mantenimiento</b></summary>

El control remoto conecta la app móvil de ChatGPT con DSH en ejecución. Las llamadas permiten hablar en una conversación y las subtareas delegan parte del trabajo. Si algo falla, revisa **Teléfono y más → Diagnóstico de soporte** para ver qué requisito u operación reciente se ha comprobado.

| Función | Qué puedes hacer | Disponibilidad / configuración |
| --- | --- | --- |
| **Control remoto desde el teléfono** | Controlar el DSH de tu ordenador desde la sección Codex de la aplicación móvil de ChatGPT: iniciar, continuar y archivar conversaciones, cambiar el modelo y los permisos, responder a aprobaciones y preguntas; DeepSeek y cualquier otro modelo de DSH también funcionan | Beta; desactivado de forma predeterminada; Configuración → Codex → Teléfono y más → Control remoto desde el teléfono; emparejar mediante QR o código manual |
| **Conversación por voz (Beta)** | Inicia una llamada hablada desde el cuadro de texto con interrupción natural y finalización por voz; admite llamadas nativas directas en escritorio Linux mediante GStreamer WebRTC o continuación en el navegador si WebRTC no está disponible. | Desactivada por defecto en Teléfono y más. Concede acceso al micrófono cuando se te pida. |
| **Skydive en Mac (Beta)** | Controla Skydive en ChatGPT para Mac en el Mac anfitrión mediante un asistente Swift propio compilado localmente (que verifica el Team ID `2DC432GLL2` de OpenAI), devolviendo texto OCR o PNG acotados de la ventana con propagación automática de Detener al cancelar o agotar el tiempo. | Solo macOS 26+ (requiere Xcode Command Line Tools y una instancia abierta de ChatGPT Skydive); desactivado por defecto en Web y herramientas, con aprobación única de DSH por tarea. |
| **Windows Skydive (Beta)** | Un asistente .NET compilado localmente verifica la aplicación y el campo vacío. Devuelve texto o una ventana en PNG. | Desactivado por defecto. Vuelve a Skydive en 12 s tras cada aprobación. Puede controlar el escritorio y consumir cuota de ChatGPT. Comprueba los resultados dudosos. |
| **Subtareas independientes de Codex** | Usa tu suscripción para las subtareas de Codex y elige su modelo y nivel de razonamiento. | Instala el subagente de Codex en los complementos de DSH. En Web y herramientas → Subtareas independientes, prepara la CLI si se solicita y selecciona Codex (suscripción). |
| **Compactación del contexto en la nube** | Continuar conversaciones largas con la compactación de Codex y conservar el historial de DSH y la compactación nativa | Beta / experimental; desactivada de forma predeterminada; cuando está activada, las solicitudes usan SSE |
| **Transporte WebSocket** | Reutilizar conexiones y transferencias de contexto de forma experimental, con SSE como alternativa si falla la conexión | SSE por defecto. Las solicitudes que superan el límite de WebSocket anunciado por el servidor pasan a SSE antes del envío. |
| **Revisor de Codex para la revisión automática** | La función de revisión automática de DSH evalúa las llamadas a herramientas con el modelo de revisión propio de Codex; DSH conserva su política de revisión y el flujo de permitir o denegar | Beta; desactivado de forma predeterminada; se aplica cuando el catálogo de tu cuenta ofrece el modelo |
| **Conectores de ChatGPT** | Permitir que DeepSeek o cualquier modelo de DSH use las aplicaciones conectadas en ChatGPT (GitHub, Gmail, Google Drive, Calendar y más), siguiendo la cuenta activa o una cuenta guardada fijada; la aprobación de escritura sigue el modo elegido y los permisos actuales de la sesión de DSH | Desactivados de forma predeterminada; Configuración → Codex → Web y herramientas → Conectores de ChatGPT; primero conecta las aplicaciones en ChatGPT |
| **Diagnósticos de soporte** | Crea un informe JSON sin datos sensibles que puedes copiar o descargar. | Ajustes → Codex → Teléfono y más → Diagnósticos de soporte. |
| **Limpieza de la caché de previsiones** | Revisar y borrar el historial local de previsiones de cuota | Conserva el inicio de sesión, los borradores, los originales y las dependencias compartidas |

</details>

<a id="agent-reference"></a>

### Referencia para agentes y colaboradores

DSH gestiona las conversaciones, las aprobaciones de herramientas y los permisos del espacio de trabajo. El complemento aporta la conexión a Codex y los ajustes y herramientas anteriores. Para investigar una función ausente, verifica primero la versión de DSH, las capacidades de la cuenta, el modelo y el ajuste pertinente.

[Guía completa (inglés)](docs/GUIDE.en.md) · [Contrato de la herramienta de dibujo (inglés)](docs/sketch-agent.md) · [Valores predeterminados](src/preference-fields.js) · [Índice de desarrollo y documentación (en inglés)](docs/DEVELOPMENT.md)

<a id="reuse-cache-when-changing-effort"></a>

### Reutilizar la caché al cambiar el nivel de razonamiento

Activada de forma predeterminada en **Ajustes → Codex → Modelos → Avanzado**. Puede ayudar a los modelos compatibles a reutilizar la caché al cambiar el nivel de razonamiento. La caché normal de prompts sigue disponible al desactivarla.

[Funcionamiento y límites (en inglés)](docs/GUIDE.en.md#reuse-cache-when-changing-effort)

<a id="update-and-uninstall"></a>

## Actualizar y desinstalar

Busca este plugin en la página **Complementos** de DSH y usa la opción de actualizar o desinstalar. Sigue las instrucciones de reinicio que aparezcan. Desinstalar este plugin no elimina otros plugins.

<details>
<summary>Comandos de terminal</summary>

```sh
dsh plugin --profile web update dsh-codex-subscription@3.7.0
```

Ejecuta solo si quieres desinstalarlo:

```sh
dsh plugin --profile web remove dsh-codex-subscription
```

</details>

<a id="troubleshooting"></a>

## Solución de problemas

<details>
<summary>¿Qué relación tiene esto con el paquete oficial de Codex (dsh-hooks-codex) de la lista de plugins?</summary>

No están relacionados y se pueden instalar juntos. Los paquetes oficiales de hooks permiten que DSH ejecute configuraciones de hooks de estilo Codex y compatibles (scripts que se ejecutan antes y después de las llamadas a herramientas). Este plugin inicia sesión con tu suscripción a ChatGPT y proporciona modelos Codex, cuota, búsqueda, imágenes y control remoto desde el teléfono.

</details>

<details>
<summary>¿No tienes el comando dsh en tu computadora?</summary>

En DSH, usa **Plugins → Add plugin** y pega el nombre del paquete. No hace falta configurar nada desde la terminal.

</details>

<details>
<summary>¿Tienes varias instalaciones de DSH o te falta un plugin?</summary>

Instálalo desde la instalación de DSH que realmente usas. Si lo instalas desde la terminal, ejecuta los comandos en el entorno de DSH previsto y comprueba su perfil. No elimines perfiles ni cambies la variable PATH del sistema para forzar una instalación.

</details>

<details>
<summary>¿Cómo informo de un problema?</summary>

Tras reproducir el problema, abre **Ajustes → Codex → Teléfono y más → Diagnóstico de soporte**, elige **Crear informe** y luego **Descargar informe**. Adjunta el JSON, los pasos y las versiones al [informe de error](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=install-problem.yml).

</details>

<details>
<summary>¿Necesito la línea de comandos de Codex?</summary>

Solo las subtareas independientes de Codex (suscripción) necesitan la CLI. El chat, las imágenes y las subtareas nativas de DSH funcionan sin ella. [Guía de instalación y desinstalación (en inglés) →](docs/GUIDE.en.md#codex-subtask-runtime)

</details>

<a id="positioning-and-boundaries"></a>
<a id="scope-and-support"></a>

<a id="project-and-support"></a>

## Proyecto y asistencia

- **Solo suscripción de ChatGPT / Codex**, con funciones detalladas: cuota y previsiones, imágenes y bocetos, subtareas y diagnósticos. Las suscripciones de otros proveedores quedan fuera del alcance.
- **Los errores se muestran explícitamente**: las solicitudes nunca recurren silenciosamente a otra vía de pago y nunca se inventan períodos de cuota que la cuenta no devuelve.
- **Sigue las versiones oficiales de DSH**: cada versión se acepta de principio a fin (instalación, inicio, eliminación y reinstalación) en canales oficiales de DSH, como latest y next; las versiones verificadas se registran en las [notas de compatibilidad](docs/DEVELOPMENT.md#compatibility).
- Los modelos, la cuota y las funciones dependen de lo que devuelva realmente tu cuenta; el backend de ChatGPT y DSH pueden cambiar de forma independiente.

Este proyecto comunitario no está afiliado a DeepSeek ni a OpenAI, ni cuenta con su respaldo.

- Usa el [formulario de informe de errores](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=install-problem.yml) para enviar comentarios sobre el proyecto.
- Usa el [formulario de solicitud de funciones](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=feature-request.yml) para sugerencias concretas de producto.
- Agradecemos las correcciones concretas y las mejoras de compatibilidad; consulta [CONTRIBUTING.md](CONTRIBUTING.md) (en inglés).
- Para conversar sobre plugins de DSH, visita [DeepSeek Harness Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Lee [SECURITY.md](SECURITY.md) (en inglés) antes de informar sobre problemas sensibles.

Si este proyecto te resulta útil, el [botón Star](https://github.com/WSL043/dsh-codex-subscription/stargazers) ayuda a que más usuarios de DSH lo encuentren.

<a href="https://star-history.com/#WSL043/dsh-codex-subscription&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=WSL043/dsh-codex-subscription&type=Date&theme=dark" />
    <img alt="Historial de estrellas" src="https://api.star-history.com/svg?repos=WSL043/dsh-codex-subscription&type=Date" />
  </picture>
</a>

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [MITNC-1.0](LICENSE)

[![powered by dsh](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
