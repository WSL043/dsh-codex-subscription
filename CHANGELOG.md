# Changelog

[中文](#v350-zh) · [English](#v350-en) · [日本語](#v350-ja) · [Español](#v350-es) · [Français](#v350-fr) · [Deutsch](#v350-de) · [Русский](#v350-ru) · [Português](#v350-pt)

## [v3.5.0](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.5.0)

[Compare with v3.4.0](https://github.com/WSL043/dsh-codex-subscription/compare/v3.4.0...v3.5.0) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v350-zh"></a>

### 中文

#### 设置与模型

- 在五个设置页中搜索选项，按账号目录筛选模型。可为各模型设置默认推理等级，单独控制菜单可见档位。每个模型至少保留一个常规档位。「全部显示」可以恢复隐藏项。
- 经单次审批，偏好工具可调整本轮、当前会话或持久默认的输出详略和推理摘要。本轮设置随轮次结束失效。自定义指令支持查看剩余长度和撤销未保存的更改。

#### 任务、联网与额度

- 在输入框查看连接阶段、断流前是否已有输出、子任务速度与耗时、压缩阈值及检查点。可取消当前额度等待。自动切换账号会影响全部会话，设置中提供原因和切回入口。
- 查看搜索与网页读取的来源、耗时和回退记录，检查子任务运行条件。额度预测显示样本与区间，旧数据不作阻断判断。可按周期静音提醒并单独清理预测缓存。

#### 图片、语音与画板

- 发送前检查图片精度和音频格式。支持的音频每次请求合计最多 8 条、50 MiB。语音连接和试听支持取消，短时断线有恢复提示。
- 图片查看器固定底图，可添加并排序 1–4 张本地参考图。原图写盘失败时，在结果仍可用的 10 分钟内重试保存，无需再次生成。临时缓存最多 8 份、合计 48 MiB，切换账号会清空。
- 画板增加同层多选、六向对齐、特效拖动预览、缩小副本导入、历史快照和批量命令预览。可只读盘点本地原图。

#### 修复与兼容性

- 修复手机搜索取消后仍返回结果、最后一位客户端退订后状态残留、会话创建时间不一致和 Windows 同目录路径识别问题。修复共享工具目录请求被其他调用方取消、用量排行遗漏大项及语音协商失败后通话未释放。
- Windows 上每次任务仍需审批。批准后 12 秒内将 Skydive 的空白输入框切回前台。回执不明确时先在桌面核对，避免重复提交。macOS 继续使用原生 Swift 辅助程序。
- Windows Skydive 默认关闭。启用后先检查状态，只有明确授权时才可派发任务或截取窗口。真实任务可操作整个桌面并消耗 ChatGPT 额度。

<a id="v350-en"></a>

### English

#### Settings and models

- Search across five settings tabs and filter the account’s model catalog. Set a reasoning default per model and separately choose which levels appear in the menu. Keep at least one regular level per model. Show all restores hidden choices.
- After one-time approval, the preferences tool can change answer detail and reasoning summaries for the rest of a turn, the current session or saved defaults. Turn overrides expire automatically. Check remaining space for custom instructions and undo unsaved edits.

#### Tasks, web and quota

- Check connection stages, interrupted output, subtask speeds and durations, compaction thresholds and checkpoints. Cancel a quota wait from the composer. Automatic account switches affect all sessions. Settings show the reason and let you switch back.
- Review search and page-fetch providers, timings and fallback events. Check local subtask prerequisites. Quota estimates show sample coverage and ranges. Stale readings no longer suggest a blocking limit. Mute alerts for a reset cycle or clear forecast data separately.

#### Images, voice and sketching

- Check image detail and audio formats before sending. Supported audio is limited to eight clips and 50 MiB combined per request. Cancel voice connections and previews, and see recovery status after brief interruptions.
- Keep the base image first and arrange one to four local references. If saving fails, retry the local save while the result remains available for up to ten minutes without generating again. The temporary cache holds up to eight results and 48 MiB total. Switching accounts clears it.
- Shift-select objects on one layer, align them in six ways, preview effects while dragging, import a smaller copy or resume from a snapshot. Preview sketch command batches and inspect local original-image storage without deleting files.

#### Fixes and compatibility

- Fixed cancelled phone searches returning results, stale subscriptions, inconsistent session timestamps and equivalent Windows paths being treated as different. Fixed cancellation of shared tool listings, missing high-usage entries and voice sessions left open after negotiation failed.
- Approve each Windows task separately. Bring the empty Skydive input to the foreground within 12 seconds. Check the desktop before retrying if delivery is uncertain. macOS continues to use the native Swift helper.
- Windows Skydive is off by default. Start with a status check. Sending tasks and capturing a window require explicit permission. Live tasks can control the entire desktop and use ChatGPT quota.

<a id="v350-ja"></a>

### 日本語

#### 設定とモデル

- 5 つの設定タブを横断して検索し、アカウントのモデルを絞り込めます。既定の推論レベルと表示候補を個別に設定し、各モデルに通常レベルを最低 1 つ残します。「すべて表示」で元に戻せます。
- 承認後、設定ツールで回答の詳しさと推論要約を今回のターン、現在のセッション、既定値のいずれかに適用できます。ターンの終了時に一時設定は失効します。カスタム指示の残り文字数を確認し、未保存の編集を取り消せます。

#### タスク、ウェブ、利用枠

- 接続段階、中断前の出力、サブタスクの速度と時間、圧縮のしきい値と保存点を確認できます。利用枠の回復待ちは取り消せます。自動アカウント切り替えは全セッションに影響し、設定で理由を確認して元に戻せます。
- 検索とページ取得の提供元、所要時間、切り替え履歴、サブタスクの実行条件を確認できます。予測には標本数と範囲を表示し、古い値による制限判定を避けます。通知はリセット周期ごとに停止でき、予測データだけを削除できます。

#### 画像、音声、スケッチ

- 送信前に画像の精度と音声形式を確認できます。音声は 1 リクエスト合計 8 件、50 MiB までです。音声接続や試聴を中止でき、短い切断後には復旧状況が表示されます。
- ベース画像を先頭に固定し、ローカルの参照画像を 1〜4 枚並べ替えます。保存失敗時は最長 10 分間、再生成せずに保存を再試行できます。一時保存は最大 8 件、合計 48 MiB で、アカウント切り替え時に消去されます。
- 同じレイヤーの複数選択と 6 方向の整列、ドラッグ中の効果プレビュー、縮小コピーの読み込み、履歴からの再開、コマンドの一括プレビューに対応しました。原画の保存量も確認できます。

#### 修正と互換性

- スマートフォンで検索を中止しても結果が届く問題、購読解除後の状態、セッション作成日時の不一致、Windows の同一パス判定を修正しました。共有ツール一覧の中断、利用量上位の項目の欠落、音声交渉失敗後の接続残留も修正しました。
- Windows ではタスクごとに承認し、12 秒以内に Skydive の空の入力欄を前面に戻します。送信結果が不明な場合は再試行前にデスクトップを確認してください。macOS では引き続き Swift ヘルパーを使用します。
- Windows 版 Skydive は初期状態で無効です。まず状態を確認してください。タスク送信とウィンドウ撮影には明示的な許可が必要です。実行するとデスクトップ全体を操作でき、ChatGPT の利用枠を消費します。

<a id="v350-es"></a>

### Español

#### Ajustes y modelos

- Busca en las cinco pestañas y filtra los modelos de la cuenta. El nivel predeterminado es independiente de las opciones visibles. Conserva al menos un nivel normal por modelo. Mostrar todo recupera los niveles ocultos.
- Con aprobación individual, la herramienta de preferencias ajusta el detalle de las respuestas y el resumen del razonamiento para el turno, la sesión o los valores predeterminados. El ajuste temporal caduca al terminar el turno. Puedes ver el espacio restante y deshacer cambios sin guardar en las instrucciones.

#### Tareas, web y cuota

- Consulta las fases de conexión, la salida interrumpida, la velocidad y duración de las subtareas y los umbrales y puntos de compactación. Puedes cancelar la espera de cuota. El cambio automático de cuenta afecta a todas las sesiones. En ajustes puedes ver el motivo y volver a la cuenta anterior.
- Revisa proveedores, tiempos, alternativas de búsqueda y lectura web y requisitos locales de las subtareas. Las previsiones incluyen muestras e intervalos y evitan deducir bloqueos a partir de datos antiguos. Silencia avisos por ciclo o borra solo las previsiones.

#### Imágenes, voz y dibujo

- Comprueba el detalle de imagen y los formatos de audio antes de enviar. Cada solicitud admite hasta 8 clips y 50 MiB en total. Puedes cancelar conexiones y muestras de voz y ver el estado de recuperación tras una interrupción breve.
- La imagen base ocupa el primer lugar. Ordena de 1 a 4 referencias locales. Si falla el guardado, puedes reintentarlo sin regenerar durante un máximo de 10 minutos. La caché temporal admite 8 resultados y 48 MiB en total y se vacía al cambiar de cuenta.
- Selecciona varios objetos de una capa con Mayús, alinéalos de seis formas, previsualiza efectos al arrastrar, importa una copia reducida o retoma una versión anterior. Puedes previsualizar lotes de comandos y comprobar el espacio de los originales sin borrarlos.

#### Correcciones y compatibilidad

- Se corrigieron los resultados tras cancelar búsquedas en el móvil, las suscripciones obsoletas, las fechas de creación inconsistentes y el reconocimiento de rutas equivalentes en Windows. También se corrigieron las cancelaciones de consultas compartidas de herramientas, las omisiones de consumo elevado y las llamadas abiertas tras fallar la negociación.
- Aprueba cada tarea de Windows y lleva al primer plano la entrada vacía de Skydive en 12 segundos. Si no se confirma el envío, comprueba el escritorio antes de repetirlo. macOS sigue usando el asistente nativo de Swift.
- Skydive para Windows está desactivado de forma predeterminada. Comprueba primero el estado. Enviar tareas y capturar una ventana requieren permiso expreso. Las tareas pueden controlar todo el escritorio y consumir cuota de ChatGPT.

<a id="v350-fr"></a>

### Français

#### Paramètres et modèles

- Recherchez un réglage dans les cinq onglets et filtrez les modèles du compte. Le niveau par défaut de chaque modèle reste indépendant des niveaux visibles. Conservez au moins un niveau ordinaire. Tout afficher rétablit les options masquées.
- Après approbation ponctuelle, l’outil de préférences règle le niveau de détail et les résumés du raisonnement pour le tour, la session ou les valeurs par défaut. Le choix temporaire expire à la fin du tour. Les instructions indiquent l’espace restant et permettent d’annuler les modifications non enregistrées.

#### Tâches, web et quota

- Consultez les étapes de connexion, les réponses interrompues, la vitesse et la durée des sous-tâches ainsi que les seuils et points de compression. L’attente du quota peut être annulée. Le changement automatique de compte touche toutes les sessions. Les paramètres en donnent la raison et permettent de revenir au compte précédent.
- Vérifiez les sources, les délais, les solutions de repli pour le web et les prérequis des sous-tâches. Les prévisions affichent échantillons et intervalles sans déduire de blocage des données périmées. Suspendez les alertes pour un cycle ou effacez uniquement les prévisions.

#### Images, voix et dessin

- Vérifiez le niveau de détail des images et les formats audio avant envoi. Chaque requête accepte jusqu’à 8 extraits et 50 Mio au total. Annulez une connexion ou une écoute vocale et suivez la reprise après une courte interruption.
- L’image de base reste en tête. Classez 1 à 4 références locales. Si l’enregistrement échoue, réessayez sans relancer la génération pendant 10 minutes au maximum. Le cache temporaire conserve jusqu’à 8 résultats et 48 Mio au total et se vide au changement de compte.
- Sélectionnez plusieurs objets d’un calque avec Maj, alignez-les de six façons, prévisualisez les effets pendant le déplacement, importez une copie réduite ou reprenez une version antérieure. Prévisualisez un lot de commandes et vérifiez le stockage des originaux sans les supprimer.

#### Correctifs et compatibilité

- Correction des résultats après annulation sur mobile, des abonnements périmés, des dates de création incohérentes et des chemins Windows équivalents. Correction des annulations de listes d’outils partagées, des fortes consommations omises et des appels laissés ouverts après un échec de négociation.
- Approuvez chaque tâche Windows puis ramenez le champ vide de Skydive au premier plan sous 12 secondes. Si l’envoi reste incertain, vérifiez le bureau avant de réessayer. macOS conserve son assistant natif Swift.
- Skydive pour Windows est désactivé par défaut. Vérifiez d’abord son état. L’envoi de tâches et la capture de fenêtre demandent une autorisation explicite. Les tâches peuvent contrôler tout le bureau et consommer le quota ChatGPT.

<a id="v350-de"></a>

### Deutsch

#### Einstellungen und Modelle

- Durchsuche alle fünf Register und filtere die Modelle des Kontos. Wähle pro Modell eine Standard-Denkstufe und bestimme die sichtbaren Einträge. Mindestens eine reguläre Stufe bleibt erhalten. Alle anzeigen stellt ausgeblendete Stufen wieder her.
- Nach einmaliger Genehmigung kann das Einstellungswerkzeug Antworttiefe und Zusammenfassungen für die aktuelle Runde, die Sitzung oder als Standard festlegen. Temporäre Werte verfallen am Rundenende. Für eigene Anweisungen siehst du den freien Platz und kannst ungespeicherte Änderungen verwerfen.

#### Aufgaben, Web und Kontingent

- Prüfe Verbindungsphasen, unterbrochene Ausgaben, Geschwindigkeit und Dauer von Teilaufgaben sowie Schwellenwerte und Speicherpunkte der Komprimierung. Das Warten auf Kontingent lässt sich abbrechen. Ein automatischer Kontowechsel betrifft alle Sitzungen. Die Einstellungen zeigen den Grund und ermöglichen den Wechsel zurück.
- Prüfe Anbieter, Laufzeiten und Ausweichdienste für Suche und Seitenabruf sowie lokale Voraussetzungen für Teilaufgaben. Prognosen zeigen Stichproben und Spannen. Alte Werte lösen keine Sperrprognose aus. Schalte Hinweise für einen Zyklus stumm oder lösche nur die Prognosen.

#### Bilder, Sprache und Zeichenfläche

- Prüfe Bilddetails und Audioformate vor dem Senden. Pro Anfrage sind bis zu 8 Clips und insgesamt 50 MiB zulässig. Sprachverbindungen und Hörproben lassen sich abbrechen. Nach kurzen Ausfällen erscheint der Wiederherstellungsstatus.
- Das Ausgangsbild bleibt zuerst. Sortiere 1–4 lokale Vorlagen. Bei einem Speicherfehler kannst du das Speichern bis zu 10 Minuten lang ohne erneute Generierung wiederholen. Der Zwischenspeicher fasst bis zu 8 Ergebnisse und insgesamt 48 MiB. Ein Kontowechsel leert ihn.
- Markiere mehrere Objekte einer Ebene mit Umschalt und nutze sechs Ausrichtungen, Effektvorschau beim Ziehen, verkleinerte Kopien und frühere Stände. Prüfe Befehlsfolgen in der Vorschau und den Platzbedarf der Originalbilder ohne Löschung.

#### Korrekturen und Kompatibilität

- Behoben wurden verspätete Suchtreffer nach Abbruch auf dem Handy, veraltete Abonnements, abweichende Erstellzeiten und die Erkennung gleicher Windows-Pfade. Auch gemeinsame Werkzeugabfragen, fehlende Spitzenwerte beim Verbrauch und offene Anrufe nach fehlgeschlagenem Verbindungsaufbau wurden korrigiert.
- Bestätige jede Windows-Aufgabe einzeln und hole das leere Skydive-Eingabefeld innerhalb von 12 Sekunden in den Vordergrund. Prüfe bei unklarer Zustellung vor einem erneuten Versuch den Desktop. macOS verwendet weiterhin den nativen Swift-Helfer.
- Skydive für Windows ist standardmäßig aus. Prüfe zuerst den Status. Aufgaben und Fensteraufnahmen erfordern eine ausdrückliche Freigabe. Aufgaben können den gesamten Desktop steuern und ChatGPT-Kontingent verbrauchen.

<a id="v350-ru"></a>

### Русский

#### Настройки и модели

- Ищите параметры на пяти вкладках и фильтруйте модели аккаунта. Отдельно настройте уровень рассуждения по умолчанию и видимые пункты. У каждой модели останется хотя бы один обычный уровень. «Показать все» возвращает скрытые варианты.
- После разового подтверждения инструмент меняет подробность ответа и сводку рассуждения для текущего хода, сеанса или по умолчанию. Временная настройка сбрасывается в конце хода. Для инструкций виден остаток символов и доступна отмена несохранённых изменений.

#### Задачи, веб и квота

- Проверяйте этап подключения, прерванный вывод, скорость и время подзадач, пороги и точки сжатия. Ожидание квоты можно отменить. Автоматическая смена аккаунта затрагивает все сеансы. В настройках видна причина и можно вернуться к прежнему аккаунту.
- Проверяйте источники, время поиска и чтения страниц, резервные сервисы и локальные условия запуска подзадач. Прогноз показывает выборку и диапазон. Устаревшие данные не используются для оценки блокировки. Уведомления можно отключить на один цикл и отдельно очистить прогнозы.

#### Изображения, голос и холст

- До отправки проверьте детализацию изображений и форматы аудио. На запрос допускается до 8 записей общим объёмом до 50 МиБ. Можно отменить голосовое подключение или прослушивание и проследить за восстановлением связи после короткого сбоя.
- Основное изображение всегда первое. Расположите 1–4 локальных образца в нужном порядке. При ошибке записи можно повторить сохранение без новой генерации в течение максимум 10 минут. Временный кеш вмещает до 8 результатов и суммарно 48 МиБ. Смена аккаунта очищает кеш.
- Выделяйте объекты одного слоя с Shift, используйте шесть вариантов выравнивания, просматривайте эффекты при перемещении, импортируйте уменьшенную копию и открывайте прошлые версии. Доступны просмотр пакета команд и проверка объёма оригиналов без удаления.

#### Исправления и совместимость

- Исправлены результаты после отмены поиска на телефоне, устаревшие подписки, расхождения времени создания сеансов и распознавание одинаковых путей Windows. Исправлены отмена общего запроса списка инструментов, пропуски крупных статей расхода и незакрытые голосовые сеансы после ошибки подключения.
- Подтвердите каждую задачу Windows и в течение 12 секунд выведите пустое поле Skydive на передний план. При сомнениях проверьте рабочий стол до повторной отправки. В macOS по-прежнему используется помощник на Swift.
- Skydive для Windows по умолчанию выключен. Сначала проверьте состояние. Отправка задач и снимок окна требуют явного разрешения. Задачи могут управлять всем рабочим столом и расходовать квоту ChatGPT.

<a id="v350-pt"></a>

### Português

#### Configurações e modelos

- Pesquise nas cinco abas e filtre os modelos da conta. Defina o nível de raciocínio padrão por modelo e escolha separadamente quais níveis exibir. Mantenha pelo menos um nível comum por modelo. Mostrar tudo restaura as opções ocultas.
- Com aprovação individual, a ferramenta de preferências ajusta o detalhamento das respostas e o resumo do raciocínio para o turno, a sessão ou os padrões salvos. O ajuste temporário expira ao fim do turno. Confira o espaço livre das instruções e desfaça edições não salvas.

#### Tarefas, web e cota

- Veja as etapas da conexão, a saída interrompida, a velocidade e duração das subtarefas, os limites e pontos de compactação. É possível cancelar a espera por cota. A troca automática de conta afeta todas as sessões. Veja o motivo nos ajustes e volte à conta anterior.
- Confira os provedores, tempos e alternativas na busca e leitura de páginas, além dos requisitos locais das subtarefas. As previsões mostram amostras e intervalos sem indicar bloqueio com dados antigos. Silencie alertas por ciclo ou limpe apenas as previsões.

#### Imagens, voz e desenho

- Confira detalhes de imagem e formatos de áudio antes de enviar. Cada solicitação aceita até 8 clipes e 50 MiB no total. Cancele conexões e prévias de voz e acompanhe a recuperação após interrupções breves.
- A imagem base permanece em primeiro lugar. Ordene de 1 a 4 referências locais. Se a gravação falhar, tente salvar novamente por até 10 minutos sem gerar outra imagem. O cache temporário guarda até 8 resultados e 48 MiB no total e é limpo ao trocar de conta.
- Selecione objetos da mesma camada com Shift, use seis alinhamentos, veja efeitos ao arrastar, importe uma cópia reduzida ou retome uma versão anterior. Confira lotes de comandos e consulte o espaço dos originais sem apagar arquivos.

#### Correções e compatibilidade

- Foram corrigidos os resultados após cancelar uma busca no celular, inscrições desatualizadas, datas de criação divergentes e caminhos equivalentes no Windows. Também corrigimos cancelamentos de consultas compartilhadas de ferramentas, omissões de consumos altos e chamadas abertas após falha de negociação.
- Aprove cada tarefa do Windows e traga a entrada vazia do Skydive para o primeiro plano em até 12 segundos. Em caso de dúvida, confira a área de trabalho antes de reenviar. O macOS continua usando o auxiliar nativo em Swift.
- O Skydive para Windows vem desativado. Verifique o estado primeiro. Enviar tarefas e capturar uma janela exigem permissão explícita. As tarefas podem controlar toda a área de trabalho e consumir a cota do ChatGPT.
