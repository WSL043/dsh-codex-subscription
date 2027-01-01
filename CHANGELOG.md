# Changelog

[中文](#v374-zh) · [English](#v374-en) · [日本語](#v374-ja) · [Español](#v374-es) · [Français](#v374-fr) · [Deutsch](#v374-de) · [Русский](#v374-ru) · [Português](#v374-pt)

## [v3.7.4](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.4)

[Compare with v3.7.3](https://github.com/WSL043/dsh-codex-subscription/compare/v3.7.3...v3.7.4) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v374-zh"></a>

### 中文

#### 多账号额度阈值自动切换与窗口缩放输入预测防闪烁

- 「开始 → 额度显示与提醒 → 失败时自动切换账号」下方新增可选的「额度使用达到以下比例时切换账号」（`0–99`，默认 `0` 关闭）：开启后，当任一 Codex 额度周期已用比例达到设定阈值时，会在当前轮次结束后自动切换到已知余量更充足且低于阈值的其他已登录账号。完全复用现有请求已获取的额度缓存与推理响应头，不发送额外轮询请求；若暂无已知达标候选账号则保持当前账号并继续由耗尽切换兜底，账号卡片横幅也会明确标注本次阈值切换原因。 (#343 · 感谢 @Tihnou)
- 修复聚焦输入框并显示 Tab 预测建议时拖拽缩放窗口可能短暂闪烁横向滚动条的问题：当编辑器或祖先节点发生影响布局的内联样式变化时立即同步预测浮层尺寸，并在释放预留高度前先读取宽度，同时保持纯视觉样式变更走帧合并。 (#344 · #345 · 感谢 @Czerror)

<a id="v374-en"></a>

### English

#### Threshold-based multi-account switching & resize-safe composer predictions

- Added an optional **Switch at quota usage** threshold (`0–99`, default `0` off) under **Start → Quota display and alerts → Switch accounts on failure**: once any ordinary Codex quota window reaches the configured used percentage, the plugin switches after the completed turn to the available signed-in account with the lowest known fresh usage strictly below the threshold. Uses only quota data already obtained from existing requests and inference response headers with zero extra polling; if no suitable candidate is known, the current account remains active and normal failure failover applies. (#343 · thanks @Tihnou)
- Fixed focused composer Tab predictions briefly flashing a horizontal scrollbar while dragging the window edge: layout-affecting inline style changes on the editor or its ancestors now sync the prediction overlay immediately and measure width before releasing reserved height, while paint-only style mutations remain animation-frame batched. (#344 · #345 · thanks @Czerror)

<a id="v374-ja"></a>

### 日本語

#### 利用率閾値によるアカウント自動切り替えとウィンドウリサイズ時の予測表示修正

- 「はじめに → 利用枠の表示と通知 → 失敗時にアカウントを切り替える」の下に「利用率が次の値に達したらアカウントを切り替え」（`0–99`、初期値 `0` 無効）を追加しました。いずれかの Codex 利用枠が設定した使用率に達すると、ターン完了後に追加ポーリングなしで取得済みの最新情報から閾値未満かつ余裕のある別アカウントへ切り替えます。候補が不明な場合は現在のアカウントを維持します。 (#343 · @Tihnou に感謝)
- フォーカス中の入力欄で Tab 予測が表示されたままウィンドウ幅をドラッグ変更した際に横スクロールバーが一瞬ちらつく不具合を修正しました。レイアウトに影響するインラインスタイル変更時に即座に予測レイヤーを同期し、予約高さ解放前に幅を計測します。 (#344 · #345 · @Czerror に感謝)

<a id="v374-es"></a>

### Español

#### Cambio automático de cuenta por umbral de cuota y alineación de predicciones al redimensionar

- Se añadió el umbral opcional **Cambiar al alcanzar este uso de cuota** (`0–99`, `0` desactivado por defecto) bajo **Inicio → Visualización y alertas de cuota → Cambiar de cuenta al fallar**: al finalizar un turno, si cualquier ventana de cuota de Codex alcanza el porcentaje configurado, cambia a la cuenta disponible con menor uso reciente por debajo del umbral, reutilizando solo datos ya obtenidos sin sondeos extra. (#343 · gracias a @Tihnou)
- Se corrigió el breve parpadeo de la barra de desplazamiento horizontal en las predicciones de entrada al arrastrar el borde de la ventana, sincronizando el overlay de inmediato ante cambios de estilo de diseño y midiendo el ancho antes de liberar la altura reservada. (#344 · #345 · gracias a @Czerror)

<a id="v374-fr"></a>

### Français

#### Bascule de compte par seuil de quota et alignement des prédictions lors du redimensionnement

- Ajout du seuil facultatif **Changer au seuil d’utilisation du quota** (`0–99`, `0` désactivé par défaut) sous **Démarrer → Affichage et alertes de quota → Changer de compte en cas d’échec** : à la fin d’un tour, dès qu’une fenêtre Codex atteint le pourcentage défini, le plugin bascule vers le compte disponible dont l’utilisation récente connue est la plus basse sous le seuil, sans aucune requête supplémentaire. (#343 · merci à @Tihnou)
- Correction du bref clignotement de la barre de défilement horizontale sur les prédictions Tab lors du redimensionnement de la fenêtre en synchronisant immédiatement le calque sur les changements de style de mise en page et en mesurant la largeur avant de libérer la hauteur réservée. (#344 · #345 · merci à @Czerror)

<a id="v374-de"></a>

### Deutsch

#### Kontowechsel bei Kontingent-Schwellenwert & flackerfreie Eingabevorschläge beim Skalieren

- Unter **Start → Anzeige und Benachrichtigungen zum Nutzungskontingent → Bei Fehlern das Konto wechseln** wurde der optionale Schwellenwert **Bei Kontingentnutzung wechseln** (`0–99`, standardmäßig `0` aus) ergänzt: Erreicht ein Codex-Kontingentfenster den eingestellten Nutzungsanteil, wechselt das Plugin nach Abschluss der Runde ohne zusätzliche Abfragen zum verfügbaren Konto mit der niedrigsten bekannten aktuellen Nutzung unterhalb des Schwellenwerts. (#343 · danke an @Tihnou)
- Das kurze Aufblitzen einer horizontalen Bildlaufleiste bei fokussierten Tab-Eingabevorschlägen während des Fenster-Resizing wurde behoben, indem layoutwirksame Inline-Style-Änderungen sofort synchronisiert und die Breite vor dem Zurücksetzen der reservierten Höhe gemessen wird. (#344 · #345 · danke an @Czerror)

<a id="v374-ru"></a>

### Русский

#### Автопереключение аккаунта по порогу квоты и выравнивание подсказок при изменении размера окна

- Под переключателем **Начало → Отображение лимита и оповещения → Переключать аккаунт при сбое** добавлен необязательный порог **Переключать при использовании квоты** (`0–99`, по умолчанию `0` — выкл.): когда любое окно квоты Codex достигает заданного процента использования, после завершения хода плагин без дополнительных опросов переключается на доступный аккаунт с наименьшим известным свежим использованием ниже порога. (#343 · спасибо @Tihnou)
- Исправлено кратковременное мерцание горизонтальной полосы прокрутки у подсказок ввода Tab при перетаскивании границы окна: изменения inline-стилей, влияющие на раскладку, теперь синхронизируются немедленно, а ширина считывается до снятия зарезервированной высоты. (#344 · #345 · спасибо @Czerror)

<a id="v374-pt"></a>

### Português

#### Troca automática de conta por limite de cota e alinhamento das previsões ao redimensionar a janela

- Adicionado o limite opcional **Trocar ao atingir este uso de cota** (`0–99`, `0` desativado por padrão) em **Início → Exibição e alertas de cota → Trocar de conta em caso de falha**: ao concluir um turno, quando qualquer janela de cota do Codex atingir o percentual configurado, o plugin alterna sem consultas extras para a conta disponível com menor uso recente conhecido abaixo do limite. (#343 · obrigado @Tihnou)
- Corrigido o breve piscar da barra de rolagem horizontal nas previsões de entrada ao arrastar a borda da janela, sincronizando o overlay imediatamente diante de alterações de estilo de layout e medindo a largura antes de liberar a altura reservada. (#344 · #345 · obrigado @Czerror)

## [v3.7.3](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.3)

[Compare with v3.7.2](https://github.com/WSL043/dsh-codex-subscription/compare/v3.7.2...v3.7.3) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v373-zh"></a>

### 中文

#### 额度重置倒计时、全局日期时间格式与输入预测小数宽度修复

- 「开始 → 额度显示与提醒」新增「显示额度重置倒计时」开关（默认开启）：在聊天悬浮卡片、订阅额度、已保存账号及额度探测结果（「探测后」）的重置时间下方直接显示本地倒计时，完全按设备时钟计算且不发送额外请求；关闭后仍保留重置日期与时间。 (#339 · #340 · 感谢 @mikeoborotov)
- 「手机与更多」新增「日期和时间格式」（默认跟随界面语言，支持欧式、美式、ISO 8601 与月份缩写），在保留本地时区的前提下统一应用于全插件的时间显示，同时优化了多语言与窄栏下的额度重置卡片排版。 (#339 · #340 · 感谢 @mikeoborotov)
- 修复输入预测浮层使用整数 `offsetWidth` 导致在非整数缩放比例（如 Windows 150% DPI）下可能反复触发横向与纵向滚动条闪烁的问题：改为保留输入框计算后的小数宽度与 `box-sizing`，使单行预测与输入框严格对齐。 (#341 · #342 · 感谢 @Czerror)

<a id="v373-en"></a>

### English

#### Quota reset countdown, plugin-wide date & time format & fractional prediction width fix

- Added **Show time until quota reset** (enabled by default) under **Start → Quota display and alerts** to show a local countdown below each quota reset time across the chat hover popover, Subscription quota, Saved accounts, and Quota probe (“After probe”) with zero extra API requests; turning it off keeps the reset date and time visible. (#339 · #340 · thanks @mikeoborotov)
- Added **Date and time format** under **Phone & more** (Follow language, European, American, ISO 8601, Short month) applied plugin-wide while keeping your local time zone, along with clearer quota reset layouts for narrow panels and multiple languages. (#339 · #340 · thanks @mikeoborotov)
- Fixed composer input predictions flashing both scrollbars on fractional display scales (such as 150% Windows DPI) by preserving the editor’s computed fractional `width` and `box-sizing` instead of rounding with `offsetWidth`. (#341 · #342 · thanks @Czerror)

<a id="v373-ja"></a>

### 日本語

#### 利用枠リセットまでのカウントダウン、日時形式選択、入力予測の小数値幅修正

- 「はじめに → 利用枠の表示と通知」に「利用枠のリセットまでの時間を表示」（初期値オン）を追加しました。入力欄ホバー詳細、利用枠概要、保存済みアカウント、利用枠テスト（「テスト後」）で追加リクエストなしにローカル時計でカウントダウンを表示します。オフにしてもリセット日時はそのまま残ります。 (#339 · #340 · @mikeoborotov に感謝)
- 「スマートフォン・その他」に「日付と時刻の形式」（表示言語に合わせる / 欧州式 / 米国式 / ISO 8601 / 月名略称）を追加し、ローカルタイムゾーンを保ったままプラグイン全体の日時表示を統一しました。狭い幅や多言語での利用枠表示レイアウトも整理しています。 (#339 · #340 · @mikeoborotov に感謝)
- 入力予測オーバーレイが整数丸めされた `offsetWidth` を使っていたことで、150% スケーリング等の端数幅環境で縦横スクロールバーが点滅する不具合を修正し、計算済みの小数値 `width` と `box-sizing` をそのまま引き継ぐようにしました。 (#341 · #342 · @Czerror に感謝)

<a id="v373-es"></a>

### Español

#### Cuenta atrás para reinicio de cuota, formato de fecha y hora y corrección de ancho fraccional en predicciones

- Se añadió **Mostrar el tiempo hasta el reinicio de la cuota** (activado por defecto) en **Inicio → Visualización y alertas de cuota** para mostrar una cuenta atrás local bajo cada hora de reinicio en la ventana emergente del chat, el resumen de cuota, las cuentas guardadas y la prueba de cuota («Después de la prueba»), sin solicitudes adicionales. (#339 · #340 · gracias a @mikeoborotov)
- Se añadió **Formato de fecha y hora** en **Teléfono y más** (Según el idioma, Europeo, Estadounidense, ISO 8601 y Mes abreviado) para todo el plugin conservando la zona horaria local, junto con un diseño más claro de los períodos de cuota. (#339 · #340 · gracias a @mikeoborotov)
- Se corrigió el parpadeo de ambas barras de desplazamiento en las predicciones de entrada con escalas fraccionales (como 150 % en Windows) conservando el `width` fraccional calculado y `box-sizing` del editor en lugar de redondear con `offsetWidth`. (#341 · #342 · gracias a @Czerror)

<a id="v373-fr"></a>

### Français

#### Compte à rebours de réinitialisation du quota, format de date/heure et largeur fractionnaire des prédictions

- Ajout de **Afficher le temps avant la réinitialisation du quota** (activé par défaut) dans **Démarrer → Affichage et alertes de quota** afin d’afficher un compte à rebours local sous chaque date de réinitialisation (infobulle du chat, résumé du quota, comptes enregistrés et test de quota « Après le test »), sans requête supplémentaire. (#339 · #340 · merci à @mikeoborotov)
- Ajout de **Format de date et d’heure** dans **Téléphone et plus** (Selon la langue, Européen, Américain, ISO 8601, Mois abrégé) appliqué à l’ensemble du plugin tout en conservant votre fuseau horaire local, avec une mise en page plus lisible des cartes de quota. (#339 · #340 · merci à @mikeoborotov)
- Correction du clignotement des deux barres de défilement sur les prédictions de saisie aux facteurs d’échelle fractionnaires (ex. 150 % sous Windows) en conservant la largeur calculée fractionnaire et `box-sizing` de l’éditeur au lieu d’arrondir via `offsetWidth`. (#341 · #342 · merci à @Czerror)

<a id="v373-de"></a>

### Deutsch

#### Countdown bis zum Kontingent-Reset, Datums-/Uhrzeitformat & Fix für Bruchteilsbreiten bei Eingabevorschlägen

- Unter **Start → Anzeige und Benachrichtigungen zum Nutzungskontingent** wurde **Zeit bis zum Zurücksetzen des Kontingents anzeigen** (standardmäßig aktiv) ergänzt: zeigt lokal und ohne zusätzliche Anfragen einen Countdown unter jeder Reset-Zeit in Chat-Popover, Kontingentübersicht, gespeicherten Konten und Kontingenttest („Nach dem Test“). (#339 · #340 · danke an @mikeoborotov)
- Unter **Telefon & mehr** steht nun **Datums- und Uhrzeitformat** (Nach Sprache, Europäisch, US-amerikanisch, ISO 8601, Monat abgekürzt) für das gesamte Plugin bei unveränderter lokaler Zeitzone bereit, samt aufgeräumtem Reset-Layout für schmale Ansichten. (#339 · #340 · danke an @mikeoborotov)
- Das Aufblitzen beider Bildlaufleisten bei einzeiligen Eingabevorschlägen unter gebrochener Skalierung (z. B. 150 % Windows-DPI) wurde behoben, indem die berechnete Bruchteilsbreite und `box-sizing` des Editors statt des gerundeten `offsetWidth` übernommen werden. (#341 · #342 · danke an @Czerror)

<a id="v373-ru"></a>

### Русский

#### Обратный отсчёт до сброса квоты, формат даты и времени и исправление дробной ширины подсказок ввода

- В разделе **Начало → Отображение лимита и оповещения** добавлен переключатель **Показывать время до сброса квоты** (включён по умолчанию): показывает локальный обратный отсчёт под временем сброса во всплывающем окне чата, сводке квоты, сохранённых аккаунтах и проверке квоты («После проверки») без лишних запросов к серверу. (#339 · #340 · спасибо @mikeoborotov)
- В разделе **Телефон и ещё** добавлен **Формат даты и времени** (По языку, Европейский, Американский, ISO 8601, Месяц словом) для всего плагина с сохранением локального часового пояса, а также улучшена вёрстка карточек сброса квоты. (#339 · #340 · спасибо @mikeoborotov)
- Исправлено мерцание обеих полос прокрутки у однострочных подсказок ввода при дробном масштабировании (например, 150% DPI в Windows): слой подсказки теперь наследует точную вычисленную ширину и `box-sizing` редактора вместо округлённого `offsetWidth`. (#341 · #342 · спасибо @Czerror)

<a id="v373-pt"></a>

### Português

#### Contagem regressiva de redefinição de cota, formato de data/hora e correção de largura fracionária nas previsões

- Adicionada a opção **Mostrar tempo até a redefinição da cota** (ativada por padrão) em **Início → Exibição e alertas de cota** para exibir uma contagem regressiva local sob cada horário de redefinição no popover do chat, resumo de cota, contas salvas e teste de cota (“Após o teste”), sem requisições extras. (#339 · #340 · obrigado @mikeoborotov)
- Adicionado **Formato de data e hora** em **Celular e mais** (Seguir idioma, Europeu, Americano, ISO 8601, Mês abreviado) aplicado em todo o plugin mantendo o fuso horário local, além de layouts mais claros para os períodos de cota. (#339 · #340 · obrigado @mikeoborotov)
- Corrigido o piscar de ambas as barras de rolagem nas previsões de entrada em escalas fracionárias (como 150% no Windows) preservando o `width` fracionário calculado e o `box-sizing` do editor em vez de arredondar com `offsetWidth`. (#341 · #342 · obrigado @Czerror)

## [v3.7.2](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.2)

[Compare with v3.7.1](https://github.com/WSL043/dsh-codex-subscription/compare/v3.7.1...v3.7.2) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v372-zh"></a>

### 中文

#### 图片批量卸载与多模型子智能体回退

- 修复 `openai-codex` 图片请求预算缺少 `maxRequestImages`（20）与 `imageOffloadCountQuantum`（5）配置的问题：长会话连续附带多张截图时不再每步只卸载 1 张旧图并反复击穿提示词缓存前缀，改为按批卸载 5 张以保持缓存稳定命中。 (#338 · 感谢 @solaceyyyy)
- 「联网与工具 → 独立子任务」新增「非 Codex 模型自动回退至 DSH」开关（默认开启）：在使用 Codex（订阅）作为独立子任务后端时，若显式指定其他已获 DSH 授权的供应商模型，将自动交由 DSH 原生子智能体执行，同时保留 DSH 原有模型授权校验与递归深度限制，可在同一会话中并行混用 Codex CLI 与其他模型；关闭开关后恢复仅允许 Codex 订阅模型的行为。 (#337 · 感谢 @Glacierelk)
- 跟进适配官方 DSH `0.4.0-rc.2` 及 `0.4.1-alpha.1` 预览版兼容范围。

<a id="v372-en"></a>

### English

#### Batch image offload & native non-Codex subtask fallback

- Fixed missing `maxRequestImages` (20) and `imageOffloadCountQuantum` (5) limits on the `openai-codex` adapter profile so long screenshot-heavy sessions offload 5 oldest images per batch instead of offloading 1 image every step and repeatedly invalidating the prompt cache prefix. (#338 · thanks @solaceyyyy)
- Added a **Route non-Codex models to DSH** switch (enabled by default) under **Web & tools → Independent subtasks**: when Codex (subscription) is active and a subtask explicitly requests another DSH-authorized provider, it automatically routes to DSH’s native subagent engine while keeping DSH model authorization and recursion depth limits intact; turning the switch off restores strict Codex-only routing. (#337 · thanks @Glacierelk)
- Updated compatibility declarations for official DSH `0.4.0-rc.2` and the `0.4.1-alpha.1` preview range.

<a id="v372-ja"></a>

### 日本語

#### 画像バッチ解放と非 Codex サブタスクの自動フォールバック

- `openai-codex` プロファイルに `maxRequestImages`（20）と `imageOffloadCountQuantum`（5）を明示設定し、スクリーンショットが多い長い会話で毎回 1 枚ずつ解放してプロンプトキャッシュが連続失効する不具合を修正しました。 (#338 · @solaceyyyy に感謝)
- 「Web とツール → 独立サブタスク」に「Codex 以外のモデルは DSH へ自動フォールバック」（初期値オン）を追加しました。Codex（サブスクリプション）利用時でも、DSH で許可済みの他プロバイダーが明示指定された場合は認可設定と再帰深度制限を保ったまま DSH 標準のサブエージェントで並列実行できます。 (#337 · @Glacierelk に感謝)
- 公式 DSH `0.4.0-rc.2` および `0.4.1-alpha.1` プレビュー版の互換範囲を更新しました。

<a id="v372-es"></a>

### Español

#### Descarga por lotes de imágenes y respaldo nativo para subtareas no Codex

- Se añadieron `maxRequestImages` (20) e `imageOffloadCountQuantum` (5) al perfil de `openai-codex` para descargar 5 imágenes antiguas por lote en sesiones largas con capturas, evitando ciclos de 1 imagen por paso que invalidaban la caché de prompts. (#338 · gracias a @solaceyyyy)
- Se añadió el interruptor **Usar DSH para modelos ajenos a Codex** (activado por defecto) en **Web y herramientas → Subtareas independientes**: cuando se usa Codex (suscripción) y una subtarea solicita explícitamente otro proveedor autorizado por DSH, se ejecuta en el motor nativo de DSH conservando las autorizaciones y límites de profundidad. (#337 · gracias a @Glacierelk)
- Se actualizó la compatibilidad para DSH oficial `0.4.0-rc.2` y la vista previa `0.4.1-alpha.1`.

<a id="v372-fr"></a>

### Français

#### Déchargement d’images par lot et bascule native des sous-tâches non-Codex

- Ajout de `maxRequestImages` (20) et `imageOffloadCountQuantum` (5) au profil `openai-codex` afin de décharger 5 anciennes images par lot dans les longues sessions riches en captures, évitant le déchargement image par image qui invalidait sans cesse le cache de prompt. (#338 · merci à @solaceyyyy)
- Ajout du commutateur **Basculer les modèles non-Codex vers DSH** (activé par défaut) dans **Web et outils → Sous-tâches indépendantes** : lorsque Codex (abonnement) est sélectionné et qu’une sous-tâche demande explicitement un autre fournisseur autorisé par DSH, elle bascule sur le moteur natif de DSH en conservant les autorisations et limites de profondeur. (#337 · merci à @Glacierelk)
- Mise à jour de la compatibilité pour DSH officiel `0.4.0-rc.2` et l’aperçu `0.4.1-alpha.1`.

<a id="v372-de"></a>

### Deutsch

#### Stapel-Entlastung für Bilder & nativer DSH-Fallback für Nicht-Codex-Unteraufgaben

- `maxRequestImages` (20) und `imageOffloadCountQuantum` (5) wurden im `openai-codex`-Profil ergänzt, sodass lange Sessions mit vielen Screenshots jeweils 5 älteste Bilder im Block entlasten, statt in jedem Schritt 1 Bild zu entfernen und den Prompt-Cache ständig zu verwerfen. (#338 · danke an @solaceyyyy)
- Unter **Web & Tools → Unabhängige Unteraufgaben** gibt es nun den Schalter **Nicht-Codex-Modelle automatisch an DSH übergeben** (standardmäßig aktiv): Fordert eine Unteraufgabe im Codex-Modus ausdrücklich einen anderen von DSH freigegebenen Anbieter an, übernimmt die native DSH-Subagent-Engine inklusive Freigabe- und Tiefenprüfung. (#337 · danke an @Glacierelk)
- Kompatibilität für das offizielle DSH `0.4.0-rc.2` und die Vorschau `0.4.1-alpha.1` aktualisiert.

<a id="v372-ru"></a>

### Русский

#### Пакетная выгрузка изображений и возврат не-Codex подзадач в DSH

- В профиль `openai-codex` добавлены `maxRequestImages` (20) и `imageOffloadCountQuantum` (5): длинные сеансы со скриншотами теперь выгружают по 5 старых изображений пакетом вместо выгрузки по 1 изображению на каждом шаге и постоянного сброса кеша промптов. (#338 · спасибо @solaceyyyy)
- В разделе **Веб и инструменты → Независимые подзадачи** добавлен переключатель **Передавать модели не-Codex в DSH** (включён по умолчанию): если в режиме Codex явно запрошен другой провайдер, разрешённый в DSH, подзадача запускается на встроенном движке DSH с сохранением проверок доступа и лимита глубины. (#337 · спасибо @Glacierelk)
- Обновлена совместимость с официальным DSH `0.4.0-rc.2` и предварительной версией `0.4.1-alpha.1`.

<a id="v372-pt"></a>

### Português

#### Descarga em lote de imagens e fallback nativo para subtarefas não-Codex

- Adicionados `maxRequestImages` (20) e `imageOffloadCountQuantum` (5) ao perfil `openai-codex` para descarregar 5 imagens antigas em lote em sessões longas com capturas de tela, evitando remoções de 1 imagem por passo que invalidavam o cache de prompt. (#338 · obrigado @solaceyyyy)
- Adicionada a opção **Usar DSH para modelos que não são Codex** (ativada por padrão) em **Web e ferramentas → Subtarefas independentes**: ao usar Codex (assinatura), solicitações explícitas para outro provedor autorizado pelo DSH executam no motor nativo mantendo autorizações e limite de profundidade. (#337 · obrigado @Glacierelk)
- Compatibilidade atualizada para DSH oficial `0.4.0-rc.2` e prévia `0.4.1-alpha.1`.

## [v3.7.1](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.1)

[Compare with v3.7.0](https://github.com/WSL043/dsh-codex-subscription/compare/v3.7.0...v3.7.1) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v371-zh"></a>

### 中文

#### 分叉子代理缓存复用

- 从当前对话分叉出的子代理现在在首条请求即可复用父会话的提示词缓存：通过沿用父会话的 `session-id`（WebSocket 模式使用父会话对应的连接作用域键，回退到 SSE 时也保持一致），显著降低长对话派生子代理时的首轮缓存未命中与延迟；新建独立子代理及会话标题等辅助请求仍保持各自独立的 `session-id`，账号选择、传输连接池与推理状态继续按子会话独立隔离。 (#334 · #335 · 感谢 @pd90506)

<a id="v371-en"></a>

### English

#### Forked subagent prompt cache reuse

- Forked subagents now reuse the parent conversation’s prompt cache on their very first request by sending the parent’s `session-id` (and matching parent-scoped WebSocket cache key, preserved on SSE fallback), avoiding cold-cache stalls when branching long threads. Fresh subagents and auxiliary requests (such as session titles) keep their own `session-id`, and account selection, WebSocket pool isolation, and reasoning state remain keyed per child session. (#334 · #335 · thanks @pd90506)

<a id="v371-ja"></a>

### 日本語

#### 分岐サブエージェントのプロンプトキャッシュ再利用

- 親会話から分岐したサブエージェントが、初回リクエストから親セッションの `session-id`（WebSocket 利用時は親に対応するキャッシュキー、SSE フォールバック時も維持）を引き継ぐことで、長い会話からの分岐でもプロンプトキャッシュを再利用できるようになりました。新規サブエージェントやタイトル生成などの補助リクエストは従来どおり独自の `session-id` を使い、アカウント選択・WebSocket 接続プール・推論状態は子セッション単位で分離されます。 (#334 · #335 · @pd90506 に感謝)

<a id="v371-es"></a>

### Español

#### Reutilización de caché de prompts en subagentes bifurcados

- Los subagentes bifurcados ahora reutilizan la caché de prompts de la conversación padre desde su primera solicitud al enviar el `session-id` del padre (y su clave equivalente en WebSocket, conservada al pasar a SSE), evitando recargas frías en hilos largos. Los subagentes nuevos y las solicitudes auxiliares mantienen su propio `session-id`, y la selección de cuenta, el aislamiento del pool WebSocket y el estado de razonamiento siguen asociados a cada sesión hija. (#334 · #335 · gracias a @pd90506)

<a id="v371-fr"></a>

### Français

#### Réutilisation du cache de prompt pour les sous-agents forkés

- Les sous-agents issus d’un fork réutilisent désormais le cache de prompt de la conversation parente dès leur première requête grâce au `session-id` parent (et à la clé de cache WebSocket correspondante, conservée en cas de bascule SSE). Les nouveaux sous-agents et requêtes auxiliaires conservent leur propre `session-id`, et le choix du compte, l’isolation du pool WebSocket ainsi que l’état de raisonnement restent propres à chaque session enfant. (#334 · #335 · merci à @pd90506)

<a id="v371-de"></a>

### Deutsch

#### Prompt-Cache-Wiederverwendung für geforkte Subagenten

- Geforkte Subagenten nutzen den Prompt-Cache der übergeordneten Unterhaltung jetzt schon ab der ersten Anfrage, indem sie deren `session-id` (sowie den zugehörigen WebSocket-Cache-Schlüssel, auch bei SSE-Fallback) übernehmen. Neue Subagenten und Hilfsanfragen behalten ihre eigene `session-id`, während Kontoauswahl, WebSocket-Pool-Trennung und Reasoning-Status pro Kind-Sitzung isoliert bleiben. (#334 · #335 · danke an @pd90506)

<a id="v371-ru"></a>

### Русский

#### Повторное использование кеша промптов для форкнутых субагентов

- Форкнутые субагенты теперь переиспользуют кеш промптов родительской беседы уже с первого запроса, передавая родительский `session-id` (и соответствующий ключ WebSocket с сохранением при переходе на SSE). Новые субагенты и служебные запросы сохраняют собственный `session-id`, а выбор аккаунта, изоляция пула WebSocket и состояние рассуждений по-прежнему привязаны к дочерней сессии. (#334 · #335 · спасибо @pd90506)

<a id="v371-pt"></a>

### Português

#### Reuso de cache de prompt em subagentes bifurcados

- Subagentes bifurcados agora reutilizam o cache de prompt da conversa pai já na primeira requisição enviando o `session-id` do pai (e a chave correspondente em WebSocket, preservada no fallback SSE). Subagentes novos e requisições auxiliares mantêm seu próprio `session-id`, enquanto seleção de conta, isolamento do pool WebSocket e estado de raciocínio continuam isolados por sessão filha. (#334 · #335 · obrigado @pd90506)

## [v3.7.0](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.0)

[Compare with v3.6.9](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.9...v3.7.0) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v370-zh"></a>

### 中文

#### 独立子任务与窗口直连

- 在会话活动里查看运行数量、阶段、耗时、用量和结果，按任务确认取消。支持 Better Sidebar 徽标。累计 Token、最近输入和窗口上限分别显示。 (#332 · @Glacierelk)
- 在「联网与工具 → 独立子任务」可选自动匹配 DSH 适配器（按需从 npm 下载到独立缓存），或优先使用全局 Codex CLI。路径留空自动查找，保存后生效。
- Windows Skydive 新增默认关闭的「窗口直连」实验模式。使用非公开协议，服务更新可能影响兼容性。 在对话里说“用 Skydive 读出窗口里的数字”。单次批准后，点输入栏的「选取窗口」。只读，所选窗口画面和任务发给 OpenAI，使用会话账号额度。无麦克风、键鼠操作或自动重试。若宿主无法选窗，请使用本机 DSH Web。可随时停止。 (#333)

<a id="v370-en"></a>

### English

#### Independent subtasks and direct window sharing

- Open session activity for running count, phases, time, usage, result previews and per-task cancellation. Supports Better Sidebar badges. Total tokens, last input and model window are separate. (#332 · @Glacierelk)
- Web & tools → Independent subtasks offers optional adapter matching (downloaded from npm to a private cache as needed) and global Codex CLI preference. Leave the path blank for automatic detection and save.
- Windows Skydive adds opt-in direct window sharing. This experiment uses an undocumented protocol that may change. Ask “Use Skydive to read the number in a window.” Approve once, then choose a window in the composer. Read-only. OpenAI receives the task and selected window using conversation quota. No microphone, input control or retries. Use local DSH Web if the picker is unavailable. Stop anytime. (#333)

<a id="v370-ja"></a>

### 日本語

#### 独立サブタスクとウィンドウ直結

- 会話のアクティビティから実行数、段階、時間、使用量、結果を確認し、個別に停止できます。Better Sidebar にも対応。累計トークン、直近の入力、モデル上限を区別します。 (#332 · @Glacierelk)
- 独立サブタスクの設定で DSH アダプターの自動選択（必要時に npm から専用キャッシュへ取得）とグローバル Codex CLI の優先使用を選べます。パスは空欄で自動検出します。
- Windows Skydive のウィンドウ直結は初期状態でオフです。非公開プロトコルの変更で使えなくなる場合があります。 「Skydive でウィンドウの数字を読んで」と依頼し、今回のみ許可して入力欄でウィンドウを選択します。読み取り専用。画面と依頼を OpenAI に送り、会話の利用枠を消費します。マイク・操作・再試行なし。選択できない場合はローカルの DSH Web へ。いつでも停止できます。 (#333)

<a id="v370-es"></a>

### Español

#### Subtareas y conexión directa

- Consulta actividad, número de tareas, fase, tiempo, consumo y resultados o cancela una tarea. Incluye indicadores de Better Sidebar. Distingue tokens acumulados, última entrada y ventana del modelo. (#332 · @Glacierelk)
- En subtareas puedes activar el adaptador compatible con DSH (descarga de npm en caché privada) y preferir el Codex CLI global. Deja la ruta vacía para la detección automática.
- La conexión directa experimental de Skydive en Windows está desactivada por defecto. El protocolo no documentado puede cambiar. Pide a Skydive que lea un número. Aprueba una vez y elige una ventana en el editor. OpenAI recibe la tarea y la ventana en modo de solo lectura con la cuota de la conversación. Sin micrófono, control ni reintentos. Usa DSH Web local si no aparece el selector. Puedes detenerlo en cualquier momento. (#333)

<a id="v370-fr"></a>

### Français

#### Sous-tâches et connexion directe

- Consultez le nombre de tâches, l’étape, la durée, la consommation et les résultats dans l’activité, ou annulez une tâche. Badges Better Sidebar disponibles. Le cumul, la dernière entrée et la fenêtre sont distincts. (#332 · @Glacierelk)
- Les sous-tâches proposent l’adaptateur DSH compatible (téléchargé depuis npm dans un cache privé) et la priorité au Codex CLI global. Un chemin vide active la détection automatique.
- La connexion directe expérimentale de Skydive sous Windows est désactivée par défaut. Le protocole non documenté peut évoluer. Demandez à Skydive de lire un nombre. Autorisez une fois puis choisissez la fenêtre dans la zone de saisie. OpenAI reçoit la tâche et la fenêtre en lecture seule avec le quota de la conversation. Sans micro, contrôle ni nouvel essai. Si besoin, utilisez DSH Web en local. Arrêt à tout moment. (#333)

<a id="v370-de"></a>

### Deutsch

#### Unteraufgaben und Direktverbindung

- Die Aktivitätsansicht zeigt Anzahl, Phase, Dauer, Nutzung und Ergebnisse und erlaubt einzelne Abbrüche. Mit Better Sidebar kompatibel. Gesamttokens, letzte Eingabe und Kontextfenster werden getrennt angezeigt. (#332 · @Glacierelk)
- Unteraufgaben können den passenden DSH-Adapter von npm in einen privaten Cache laden und die globale Codex CLI bevorzugen. Für die automatische Erkennung den Pfad leer lassen.
- Die experimentelle Skydive-Direktverbindung unter Windows ist standardmäßig aus. Das undokumentierte Protokoll kann sich ändern. Skydive bitten, eine Zahl zu lesen. Einmal bestätigen und am Eingabefeld ein Fenster wählen. OpenAI erhält Aufgabe und Fensterbild mit dem Kontingent der Unterhaltung. Nur Lesen, kein Mikrofon, keine Steuerung oder Wiederholung. Bei fehlender Auswahl DSH Web lokal nutzen. Jederzeit stoppbar. (#333)

<a id="v370-ru"></a>

### Русский

#### Подзадачи и прямое подключение

- В активности чата доступны число задач, этап, время, расход, результаты и отмена отдельной задачи. Есть значки Better Sidebar. Общий расход токенов, последний ввод и окно контекста показаны отдельно. (#332 · @Glacierelk)
- В настройках подзадач можно включить подбор адаптера DSH (загрузка из npm в отдельный кеш) и приоритет глобального Codex CLI. Для автопоиска оставьте путь пустым.
- Экспериментальное прямое подключение Skydive в Windows по умолчанию отключено. Недокументированный протокол может измениться. Попросите Skydive прочитать число. Разрешите один раз и выберите окно в поле ввода. Задание и изображение окна отправляются в OpenAI с расходом квоты чата. Только чтение, без микрофона, управления и повторов. Если выбор недоступен, используйте локальный DSH Web. Можно остановить в любой момент. (#333)

<a id="v370-pt"></a>

### Português

#### Subtarefas e conexão direta

- Confira contagem, etapa, duração, uso e resultados na atividade ou cancele uma tarefa. Há indicadores no Better Sidebar. Total de tokens, última entrada e janela do modelo ficam separados. (#332 · @Glacierelk)
- Nas subtarefas, ative o adaptador compatível com DSH (baixado do npm em cache privado) e a preferência pelo Codex CLI global. Deixe o caminho vazio para detecção automática.
- A conexão direta experimental do Skydive no Windows vem desativada. O protocolo não documentado pode mudar. Peça ao Skydive para ler um número. Aprove uma vez e escolha a janela no editor. A OpenAI recebe a tarefa e a janela somente para leitura com a cota da conversa. Sem microfone, controle ou novas tentativas. Se necessário, use o DSH Web local. Pare quando quiser. (#333)

## [v3.6.9](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.9)

[Compare with v3.6.8](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.8...v3.6.9) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v369-zh"></a>

### 中文

#### 音频播放与会话活动

- `codex_sound` 完成后，可在对话卡片中播放或下载 WAV，展开文件名可查看路径。兼容原工作区内仍有文件的 v3.6.8 工具记录。 (#331)
- 空闲时隐藏输入栏的会话活动按钮。点击额度，在详情中查看活动历史。

<a id="v369-en"></a>

### English

#### Playback and conversation activity

- Play or download WAV files from the `codex_sound` chat card. Expand the filename to see the path. Supports v3.6.8 tool records when the file remains in the original workspace. (#331)
- The activity button hides when idle. Open quota details to see past activity.

<a id="v369-ja"></a>

### 日本語

#### 音声再生と会話のアクティビティ

- `codex_sound` の会話カードから WAV を再生・ダウンロードできます。ファイル名を展開するとパスが表示されます。元のワークスペースにファイルが残っていれば v3.6.8 のツール記録にも対応します。 (#331)
- 待機中は入力欄のアクティビティボタンを非表示にします。履歴は利用枠の詳細から確認できます。

<a id="v369-es"></a>

### Español

#### Reproducción y actividad

- Reproduce o descarga el WAV desde la tarjeta de `codex_sound`. Despliega el nombre para ver la ruta. Funciona con registros de la versión 3.6.8 si el archivo sigue en el espacio de trabajo original. (#331)
- El botón de actividad se oculta en reposo. Consulta el historial en los detalles de la cuota.

<a id="v369-fr"></a>

### Français

#### Lecture et activité

- Écoutez ou téléchargez le WAV depuis la carte `codex_sound`. Dépliez le nom pour voir le chemin. Les résultats de la v3.6.8 sont compatibles si le fichier reste dans l’espace de travail initial. (#331)
- Le bouton d’activité disparaît au repos. Consultez l’historique dans les détails du quota.

<a id="v369-de"></a>

### Deutsch

#### Wiedergabe und Aktivität

- WAV direkt in der Chatkarte von `codex_sound` abspielen oder herunterladen. Den Dateinamen aufklappen, um den Pfad zu sehen. Auch Ergebnisse aus v3.6.8 funktionieren, wenn die Datei im ursprünglichen Arbeitsbereich liegt. (#331)
- Die Aktivitätsschaltfläche wird im Leerlauf ausgeblendet. Der Verlauf ist in den Kontingentdetails verfügbar.

<a id="v369-ru"></a>

### Русский

#### Воспроизведение и активность

- В карточке `codex_sound` можно прослушать или скачать WAV. Разверните имя файла, чтобы увидеть путь. Поддерживаются результаты v3.6.8, если файл остался в исходной рабочей области. (#331)
- В режиме ожидания кнопка активности скрыта. История доступна в сведениях о квоте.

<a id="v369-pt"></a>

### Português

#### Reprodução e atividade

- Reproduza ou baixe o WAV no cartão de `codex_sound`. Expanda o nome para ver o caminho. Os registros da v3.6.8 funcionam se o arquivo permanecer no espaço de trabalho original. (#331)
- O botão de atividade fica oculto quando não há tarefas em andamento. Consulte o histórico nos detalhes da cota.

## [v3.6.8](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.8)

[Compare with v3.6.7](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.7...v3.6.8) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v368-zh"></a>

### 中文

#### OpenAI Sound

- 在「联网与工具 → ChatGPT 连接器」选择「询问后写入」，然后说“用 Sound 生成 10 秒轻柔雨声”。支持原创纯音乐、环境音和音效，时长 0.1–180 秒。`codex_sound` 返回本地工作区的 WAV 路径。 (#331)
- Sound 使用当前会话的推理账号，独立于普通连接器账号。需要该账号提供 Sound、主机支持二进制写入且工作区可写。可能消耗额度，不会自动重发或切换付费服务。

<a id="v368-en"></a>

### English

#### OpenAI Sound

- In Web & tools → ChatGPT connectors, choose Write after asking. Try “Use Sound to generate 10 seconds of gentle rain.” For original instrumentals, ambience and effects (0.1–180 seconds), `codex_sound` returns a local workspace WAV path. (#331)
- Sound uses the conversation’s inference account independently of the regular connector account. Requires Sound access, host binary writes and a writable workspace. Uses quota, with no automatic resubmission or paid fallback.

<a id="v368-ja"></a>

### 日本語

#### OpenAI Sound

- 「Web とツール → ChatGPT コネクタ」で「確認後に書き込み」を選び、「Sound で静かな雨音を10秒生成して」と依頼します。`codex_sound` はオリジナルの器楽曲、環境音、効果音（0.1～180秒）を作成し、ローカルの WAV パスを返します。 (#331)
- 通常のコネクタとは別に、会話の推論アカウントを使います。Sound の利用権、バイナリ書き込み対応のホスト、書き込み可能な作業フォルダが必要です。利用枠を消費し、自動再送や他の有料サービスへの切り替えは行いません。

<a id="v368-es"></a>

### Español

#### OpenAI Sound

- En Conectores de ChatGPT, selecciona Escritura con aprobación y pide «Genera 10 segundos de lluvia suave con Sound». Para música instrumental original, ambientes y efectos (0,1–180 s), `codex_sound` devuelve la ruta local del WAV. (#331)
- Usa la cuenta de inferencia del chat, independientemente del conector habitual. Requiere acceso a Sound, escritura binaria y un espacio con permiso de escritura. Consume cuota sin reenvíos automáticos ni servicios de pago alternativos.

<a id="v368-fr"></a>

### Français

#### OpenAI Sound

- Dans Connecteurs ChatGPT, choisissez Écriture après confirmation et demandez « Génère 10 secondes de pluie douce avec Sound ». Pour les morceaux instrumentaux originaux, ambiances et effets (0,1 à 180 s), `codex_sound` renvoie le chemin local du WAV. (#331)
- Le compte d’inférence de la conversation est indépendant du connecteur habituel. Il faut un accès à Sound, l’écriture binaire et un espace accessible en écriture. Le quota est utilisé sans renvoi automatique ni autre service payant.

<a id="v368-de"></a>

### Deutsch

#### OpenAI Sound

- Unter ChatGPT-Connectoren »Schreiben nach Rückfrage« wählen und z. B. »Erzeuge mit Sound 10 Sekunden leichten Regen« eingeben. Für eigene Instrumentalmusik, Atmosphäre und Effekte (0,1–180 s) gibt `codex_sound` den lokalen WAV-Pfad zurück. (#331)
- Verwendet das Inferenzkonto der Unterhaltung unabhängig vom regulären Connector-Konto. Erfordert Sound-Zugang, binäres Schreiben und einen beschreibbaren Arbeitsbereich. Verbraucht Kontingent ohne automatische Wiederholung oder Wechsel zu anderen Bezahldiensten.

<a id="v368-ru"></a>

### Русский

#### OpenAI Sound

- В разделе «Коннекторы ChatGPT» выберите «Запись с подтверждением» и попросите: «Создай 10 секунд тихого дождя через Sound». Для оригинальной инструментальной музыки, фоновых звуков и эффектов (0,1–180 с) `codex_sound` возвращает локальный путь WAV. (#331)
- Используется аккаунт вывода чата независимо от обычного коннектора. Нужны доступ к Sound, поддержка двоичной записи и права записи в рабочую папку. Расходуется квота без автоповторов и перехода на другие платные сервисы.

<a id="v368-pt"></a>

### Português

#### OpenAI Sound

- Em Conectores do ChatGPT, escolha Escrever após aprovação e peça “Gere 10 segundos de chuva suave com Sound”. Para música instrumental original, ambientes e efeitos (0,1–180 s), `codex_sound` retorna o caminho local do WAV. (#331)
- Usa a conta de inferência da conversa, independentemente do conector normal. Exige acesso ao Sound, gravação binária e permissão de escrita no espaço de trabalho. Consome cota sem reenvio automático ou troca para outro serviço pago.

## [v3.6.7](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.7)

[Compare with v3.6.6](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.6...v3.6.7) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v367-zh"></a>

### 中文

#### 会话额度与手动探测

- 在「开始」的账号列表展开「手动探测额度」，选择 1–4 个账号并确认。每个账号各发一次真实模型请求，可能消耗额度；取消无法撤回已发送的请求。可对比剩余比例和重置时间，请求成功不代表新窗口已启动。普通刷新不会探测。 (#323)
- 让 AI 用 `codex_quota` 查询当前会话的剩余额度和重置时间。只读工具遵循固定账号，不返回身份信息。允许其他模型使用订阅功能时，它们也能读取这些数据。 (#329)
- 等待额度恢复时，切换到不同的推理账号会唤醒当前会话。固定到同一账号不会触发重试，其他固定会话不受影响。 (#330)

<a id="v367-en"></a>

### English

#### Session quota and manual probes

- Under Start, expand Probe quota in the account list, select 1–4 accounts and confirm. Each sends one real model request that may consume quota. Cancellation cannot undo a sent request. Compare remaining percentages and resets. Success does not guarantee a new window. Normal refresh never probes. (#323)
- Ask the AI to use `codex_quota` for remaining percentages and reset times. This read-only tool follows the conversation’s pin and omits identity details. Other models can read these values when subscription features are enabled for them. (#329)
- Switching to a different inference account wakes the waiting conversation. Pinning the same account does not retry. Other pinned conversations stay asleep. (#330)

<a id="v367-ja"></a>

### 日本語

#### 会話の利用枠と手動テスト

- 「はじめに」のアカウント一覧で「利用枠をテスト」を開き、1～4 件を選んで確認します。各アカウントで実際の要求を1回送るため、利用枠を消費する場合があります。送信は取り消せません。前後の残量とリセット時刻を比較できますが、新しい期間の開始は保証されません。通常の更新では実行しません。 (#323)
- 読み取り専用の `codex_quota` は会話に固定したアカウントの残量とリセット時刻を返し、本人情報は含みません。他のモデルにサブスクリプション機能を許可すると、そのモデルからも参照できます。 (#329)
- 推論アカウントを変更するとその会話だけが待機を終了します。同じアカウントの固定では再試行せず、他の固定された会話には影響しません。 (#330)

<a id="v367-es"></a>

### Español

#### Cuota por conversación y pruebas manuales

- En Inicio, abre Probar cuota en la lista de cuentas y confirma entre 1 y 4 cuentas. Cada una envía una solicitud real que puede consumir cuota y no se puede retirar. Compara el saldo y los reinicios. El éxito no garantiza un nuevo periodo. La actualización normal no ejecuta pruebas. (#323)
- `codex_quota` permite a la IA leer el saldo y los reinicios de la cuenta fijada sin revelar la identidad. Otros modelos pueden consultarlos si se les habilitan las funciones de suscripción. (#329)
- Cambiar de cuenta de inferencia reanuda solo la conversación en espera. Fijar la misma cuenta no provoca un reintento ni afecta a otras conversaciones fijadas. (#330)

<a id="v367-fr"></a>

### Français

#### Quota par conversation et tests manuels

- Dans Accueil, ouvrez Tester le quota dans la liste des comptes et confirmez 1 à 4 comptes. Chaque requête réelle peut consommer du quota et ne peut plus être annulée après envoi. Comparez le solde et les réinitialisations. Le succès ne garantit pas une nouvelle période. L’actualisation normale ne lance aucun test. (#323)
- `codex_quota` permet à l’IA de lire le solde et les réinitialisations du compte épinglé sans révéler son identité. Les autres modèles y ont accès si leurs fonctions d’abonnement sont activées. (#329)
- Changer de compte d’inférence réveille uniquement la conversation en attente. Épingler le même compte ne relance pas la requête et ne touche pas les autres conversations épinglées. (#330)

<a id="v367-de"></a>

### Deutsch

#### Kontingent pro Unterhaltung und manuelle Tests

- Unter Start in der Kontoliste »Kontingent testen« öffnen und 1–4 Konten bestätigen. Pro Konto wird eine echte Anfrage gesendet. Sie kann Kontingent verbrauchen und lässt sich nicht zurücknehmen. Restanteil und Rücksetzzeiten lassen sich vergleichen. Ein neuer Zeitraum ist nicht garantiert. Normales Aktualisieren startet keinen Test. (#323)
- Mit `codex_quota` liest die KI Restanteil und Rücksetzzeiten des festgelegten Kontos ohne Identitätsdaten. Andere Modelle erhalten Zugriff, wenn ihre Abofunktionen aktiviert sind. (#329)
- Ein Wechsel des Inferenzkontos setzt nur die wartende Unterhaltung fort. Das Festlegen desselben Kontos löst keinen neuen Versuch aus und beeinflusst andere festgelegte Unterhaltungen nicht. (#330)

<a id="v367-ru"></a>

### Русский

#### Квота чата и ручная проверка

- На начальной вкладке откройте «Проверить квоту» в списке аккаунтов и подтвердите выбор 1–4 аккаунтов. Каждый отправит один реальный запрос. Он может расходовать квоту, отправку нельзя отменить. Сравните остаток и время сброса. Успех не гарантирует новый период. Обычное обновление не запускает проверку. (#323)
- Через `codex_quota` модель читает остаток и время сброса закреплённого аккаунта без личных данных. Другим моделям это доступно при включении для них функций подписки. (#329)
- Смена аккаунта для вывода возобновляет только ожидающий чат. Закрепление того же аккаунта не вызывает повторного запроса и не затрагивает другие закреплённые чаты. (#330)

<a id="v367-pt"></a>

### Português

#### Cota por conversa e testes manuais

- Em Início, abra Testar cota na lista de contas e confirme de 1 a 4 contas. Cada uma envia uma solicitação real que pode consumir cota. Não é possível desfazer o envio. Compare o saldo e as renovações. O sucesso não garante um novo período. A atualização normal não inicia testes. (#323)
- Com `codex_quota`, a IA lê o saldo e as renovações da conta fixada sem revelar a identidade. Outros modelos podem consultar esses dados quando os recursos de assinatura estão ativados para eles. (#329)
- Trocar a conta de inferência retoma apenas a conversa em espera. Fixar a mesma conta não gera outra tentativa nem afeta as demais conversas fixadas. (#330)

## [v3.6.6](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.6)

[Compare with v3.6.5](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.5...v3.6.6) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v366-zh"></a>

### 中文

#### 会话额度与账号恢复

- 输入框的额度、提醒和静音设置跟随当前会话的推理账号。固定账号不可用时会明确提示，不会显示全局账号的额度。 (#319, #327)
- 额度耗尽时，自动切号会跳过已知不可用的账号，按每个账号最紧张的有效窗口比较剩余比例，优先选择余量更大的账号。大账号池每步最多重试 8 次，手动切号只清除目标账号的冷却。 (#326)
- 同时开启自动切号和额度恢复重试后，如果备用账号更早结束冷却，会在该时间点复查额度，确认可用再切换。 (#328)
- 确认凭据已撤销后，刷新模型和额度时会跳过该凭据。重新登录后可立即使用新凭据。 (#315)
- 已适配 DSH 0.4.0-rc.1，并改进了日语设置页的自动化验收，避免搜索滚动时点偏标签。

<a id="v366-en"></a>

### English

#### Conversation quota and account recovery

- Composer quota, alerts and mute settings follow the conversation’s inference account. An unavailable pinned account shows a notice instead of the global quota. (#319, #327)
- On quota exhaustion, automatic switching skips known unavailable accounts and ranks candidates by their lowest remaining percentage across active windows. Large pools allow up to eight retries per step. Manual selection clears only the selected account’s cooldown. (#326)
- With both automatic switching and quota retry enabled, an earlier cooldown on another account triggers a quota check before switching. (#328)
- Model and quota refreshes skip confirmed revoked credentials. Signing in again makes the replacement credential usable immediately. (#315)
- Verified compatibility with DSH 0.4.0-rc.1. The Japanese settings test now waits for tabs to stop moving after a search.

<a id="v366-ja"></a>

### 日本語

#### 会話別の利用枠とアカウントの復旧

- 入力欄の利用枠、警告、ミュート設定は会話の推論用アカウントに従います。固定したアカウントが使えないときは、全体の利用枠を表示せずに通知します。 (#319, #327)
- 利用枠が尽きると、自動切り替えでは利用できないと判明したアカウントを除き、各期間の残量率のうち最も低い値が高い順に選びます。大規模なプールでは各ステップ最大 8 回まで再試行します。手動切り替えで待機を解除するのは選択先だけです。 (#326)
- 自動切り替えと利用枠回復後の再試行を両方有効にすると、別のアカウントの待機が先に終わる場合、その時点で利用枠を確認してから切り替えます。 (#328)
- 失効が確認された認証情報はモデルと利用枠の更新時に使いません。再ログイン後は新しい認証情報をすぐに使えます。 (#315)
- DSH 0.4.0-rc.1 で動作を確認しました。日本語の設定画面の自動テストは検索後にタブの位置が安定するまで待ちます。

<a id="v366-es"></a>

### Español

#### Cuota por conversación y recuperación de cuentas

- La cuota del editor, las alertas y los silencios siguen la cuenta de inferencia de la conversación. Si la cuenta fijada no está disponible, se muestra un aviso en lugar de la cuota global. (#319, #327)
- Al agotarse la cuota, el cambio automático descarta las cuentas no disponibles y prioriza la que conserve el mayor porcentaje mínimo entre los periodos activos. En grupos grandes se permiten hasta ocho reintentos por paso. La selección manual solo borra la espera de la cuenta elegida. (#326)
- Si activas el cambio automático y el reintento al recuperar cuota, se comprueba la cuota de cualquier cuenta cuya espera termine antes de cambiar a ella. (#328)
- Las consultas de modelos y cuota omiten las credenciales revocadas. Al volver a iniciar sesión, las nuevas se pueden usar de inmediato. (#315)
- Se verificó la compatibilidad con DSH 0.4.0-rc.1. La prueba de ajustes en japonés espera a que las pestañas dejen de moverse tras una búsqueda.

<a id="v366-fr"></a>

### Français

#### Quota par conversation et reprise après épuisement

- Le quota affiché dans la zone de saisie, les alertes et leur mise en sourdine suivent le compte d’inférence de la conversation. Si le compte épinglé est indisponible, un avis remplace le quota global. (#319, #327)
- Quand le quota est épuisé, le basculement automatique écarte les comptes indisponibles et privilégie le pourcentage restant minimal le plus élevé sur les périodes actives. Les grands groupes autorisent huit nouvelles tentatives par étape au maximum. La sélection manuelle ne lève que le délai du compte choisi. (#326)
- Si le basculement et la reprise après réinitialisation du quota sont activés, le quota du compte dont le délai expire plus tôt est vérifié avant le basculement. (#328)
- Les actualisations des modèles et des quotas ignorent les identifiants révoqués. Une nouvelle connexion permet d’utiliser immédiatement les nouveaux identifiants. (#315)
- Compatibilité vérifiée avec DSH 0.4.0-rc.1. Le test des paramètres en japonais attend que les onglets se stabilisent après une recherche.

<a id="v366-de"></a>

### Deutsch

#### Kontingent pro Unterhaltung und Kontowechsel

- Kontingentanzeige, Warnungen und Stummschaltung im Eingabefeld folgen dem Inferenzkonto der Unterhaltung. Ist das festgelegte Konto nicht verfügbar, erscheint ein Hinweis anstelle des globalen Kontingents. (#319, #327)
- Bei erschöpftem Kontingent überspringt der automatische Wechsel bekannte nicht verfügbare Konten. Vorrang hat das Konto mit dem höchsten Mindestrestanteil über alle aktiven Zeitfenster. Große Gruppen erlauben bis zu acht Wiederholungen pro Schritt. Eine manuelle Auswahl beendet nur die Wartezeit des gewählten Kontos. (#326)
- Sind automatischer Wechsel und Wiederholung nach Rücksetzung aktiv, wird das Kontingent eines früher verfügbaren Kontos vor dem Wechsel erneut geprüft. (#328)
- Beim Aktualisieren von Modellen und Kontingenten werden widerrufene Zugangsdaten übersprungen. Neue Zugangsdaten sind nach der Anmeldung sofort nutzbar. (#315)
- Kompatibilität mit DSH 0.4.0-rc.1 geprüft. Der Test der japanischen Einstellungen wartet nach einer Suche, bis die Registerkarten ihre Position halten.

<a id="v366-ru"></a>

### Русский

#### Квоты отдельных диалогов и смена аккаунта

- Квота в поле ввода, предупреждения и их отключение привязаны к аккаунту диалога. Если закреплённый аккаунт недоступен, вместо общей квоты появится уведомление. (#319, #327)
- При исчерпании квоты автоматическое переключение пропускает недоступные аккаунты и выбирает тот, у которого выше минимальный процент остатка по активным периодам. В больших группах доступно до восьми повторов на шаг. Ручной выбор снимает ожидание только для выбранного аккаунта. (#326)
- Если включены автоматическая смена аккаунта и повтор после сброса квоты, система проверяет остаток перед переходом на аккаунт, у которого ожидание заканчивается раньше. (#328)
- При обновлении моделей и квот отозванные данные авторизации пропускаются. Новые данные работают сразу после повторного входа. (#315)
- Проверена совместимость с DSH 0.4.0-rc.1. В тесте японского интерфейса после поиска учитывается перемещение вкладок настроек.

<a id="v366-pt"></a>

### Português

#### Cota por conversa e recuperação de contas

- A cota no campo de entrada, os alertas e o silenciamento seguem a conta de inferência da conversa. Se a conta fixada estiver indisponível, um aviso substitui a cota global. (#319, #327)
- Quando a cota acaba, a troca automática ignora contas indisponíveis e prioriza a que tiver o maior percentual mínimo restante entre os períodos ativos. Grupos grandes permitem até oito novas tentativas por etapa. A troca manual encerra a espera apenas da conta escolhida. (#326)
- Com a troca automática e a nova tentativa após a renovação da cota ativadas, o sistema confere a cota da conta cuja espera termina antes de mudar para ela. (#328)
- As atualizações de modelos e cotas ignoram credenciais revogadas. As novas credenciais podem ser usadas logo após entrar novamente. (#315)
- Compatibilidade verificada com o DSH 0.4.0-rc.1. O teste das configurações em japonês aguarda a estabilização das abas após a pesquisa.

## [v3.6.5](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.5)

[Compare with v3.6.4](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.4...v3.6.5) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v365-zh"></a>

### 中文

#### 会话账号与连接器权限

- 在输入框的模型菜单中为当前会话固定推理账号，或跟随全局选择。可单独设置子任务的默认账号。 (#319, #321)
- 连接器可使用独立账号和访问权限。子代理不能超出上级授权，审批期间切换账号后会重新核对身份。 (#324, #325)
- 已撤销的凭据会提示重新登录，批量刷新额度时会跳过该账号。切号遇到凭据锁超时会显示原因，并修复了 DSH 0.3.0-rc.4 中订阅设置页缺失的问题。 (#315, #316, #317)
- Persistent 模式仅在时间变化时发送简短提醒。输入预测会忽略工具栏变化，并在每帧合并编辑器更新。 (#318, #320, #322)

<a id="v365-en"></a>

### English

#### Conversation accounts and connector permissions

- Pin an inference account in the composer’s model menu or follow the global selection. Set a separate default account for subtasks. (#319, #321)
- Connectors can use a separate account and access policy. Subagents inherit the parent’s permission ceiling. Identity is checked again if accounts change during approval. (#324, #325)
- Revoked credentials prompt a new sign-in and are skipped during bulk quota refresh. Account switches report credential lock timeouts. The subscription settings page is restored on DSH 0.3.0-rc.4. (#315, #316, #317)
- Persistent mode sends a short reminder when only the clock changes. Input prediction ignores toolbar changes and batches editor updates once per frame. (#318, #320, #322)

<a id="v365-ja"></a>

### 日本語

#### 会話ごとのアカウントとコネクタ権限

- 入力欄のモデルメニューで推論用アカウントを会話ごとに固定するか、全体の設定に従うかを選べます。サブタスクの既定のアカウントも指定できます。 (#319, #321)
- コネクタ用のアカウントと権限を個別に設定できます。サブエージェントの権限は親の範囲内に制限され、承認中にアカウントが変わると実行前に再確認します。 (#324, #325)
- 認証情報が失効した場合は再ログインを案内し、利用枠の一括更新から除外します。切り替え時のロック待ちタイムアウトを表示し、DSH 0.3.0-rc.4 で購読設定が消える問題を修正しました。 (#315, #316, #317)
- Persistent モードでは時刻だけが変わった場合に短い通知を送ります。入力予測はツールバーの変更を無視し、エディタの更新をフレーム単位でまとめます。 (#318, #320, #322)

<a id="v365-es"></a>

### Español

#### Cuentas por conversación y permisos de conectores

- Fija una cuenta de inferencia en el menú de modelos del editor o usa la selección global. Puedes elegir otra cuenta predeterminada para las subtareas. (#319, #321)
- Los conectores admiten una cuenta y permisos propios. Los subagentes quedan limitados por los permisos del agente principal. Si la cuenta cambia durante la aprobación, se vuelve a comprobar la identidad. (#324, #325)
- Las credenciales revocadas requieren iniciar sesión de nuevo y se omiten al actualizar las cuotas en bloque. Se avisa si expira la espera del bloqueo de credenciales al cambiar de cuenta. Se recupera el panel de suscripción en DSH 0.3.0-rc.4. (#315, #316, #317)
- El modo Persistent envía un aviso breve si solo cambia la hora. La predicción ignora los cambios en la barra de herramientas y agrupa las actualizaciones del editor por fotograma. (#318, #320, #322)

<a id="v365-fr"></a>

### Français

#### Comptes par conversation et droits des connecteurs

- Dans le menu des modèles de la zone de saisie, fixez le compte d’inférence ou suivez le choix global. Vous pouvez définir un autre compte par défaut pour les sous-tâches. (#319, #321)
- Les connecteurs peuvent avoir leur propre compte et leurs propres droits. Les droits des sous-agents restent limités à ceux du parent. Un changement de compte pendant l’approbation déclenche une nouvelle vérification de l’identité. (#324, #325)
- Les comptes dont les identifiants sont révoqués invitent à se reconnecter et sont ignorés lors de l’actualisation groupée des quotas. Un délai d’attente dépassé sur le verrou des identifiants est signalé. Le panneau d’abonnement est rétabli sous DSH 0.3.0-rc.4. (#315, #316, #317)
- Le mode Persistent envoie un bref rappel si seule l’heure change. La prédiction de saisie ignore les changements de la barre d’outils et regroupe les mises à jour de l’éditeur par image. (#318, #320, #322)

<a id="v365-de"></a>

### Deutsch

#### Konten pro Unterhaltung und Connector-Berechtigungen

- Im Modellmenü des Eingabefelds können Sie ein Inferenzkonto festlegen oder der globalen Auswahl folgen. Für Teilaufgaben lässt sich ein eigenes Standardkonto wählen. (#319, #321)
- Für Connectors können Sie Konto und Zugriffsrechte separat festlegen. Unteragenten erhalten höchstens die Rechte des übergeordneten Agenten. Bei einem Kontowechsel während der Freigabe wird die Identität erneut geprüft. (#324, #325)
- Widerrufene Zugangsdaten erfordern eine erneute Anmeldung und werden bei der gemeinsamen Kontingentabfrage übersprungen. Zeitüberschreitungen bei der Zugangsdaten-Sperre werden angezeigt. Die Abo-Einstellungen sind unter DSH 0.3.0-rc.4 wieder sichtbar. (#315, #316, #317)
- Ändert sich nur die Uhrzeit, sendet der Persistent-Modus einen kurzen Hinweis. Die Eingabevorhersage ignoriert Änderungen an der Symbolleiste und bündelt Editoränderungen pro Bild. (#318, #320, #322)

<a id="v365-ru"></a>

### Русский

#### Аккаунты для отдельных диалогов и права коннекторов

- В меню моделей поля ввода можно закрепить аккаунт для диалога или использовать общий выбор. Для подзадач доступен отдельный аккаунт по умолчанию. (#319, #321)
- Для коннекторов можно отдельно выбрать аккаунт и права доступа. Права субагента ограничены правами родительского агента. При смене аккаунта во время согласования система повторно проверяет его перед выполнением. (#324, #325)
- При отзыве учётных данных появится предложение войти снова. При общей проверке квот такой аккаунт пропускается. При переключении отображается ошибка ожидания блокировки. В DSH 0.3.0-rc.4 восстановлена панель подписки. (#315, #316, #317)
- Если изменилось только время, режим Persistent отправляет краткое напоминание. Подсказки ввода игнорируют изменения панели инструментов и объединяют обновления редактора в пределах одного кадра. (#318, #320, #322)

<a id="v365-pt"></a>

### Português

#### Contas por conversa e permissões dos conectores

- Fixe uma conta de inferência no menu de modelos do campo de entrada ou siga a seleção global. Defina uma conta padrão separada para subtarefas. (#319, #321)
- Os conectores podem usar uma conta e permissões próprias. Os subagentes ficam limitados às permissões do agente principal. Se a conta mudar durante a aprovação, a identidade será verificada novamente. (#324, #325)
- Contas com credenciais revogadas solicitam um novo login e são ignoradas na atualização conjunta das cotas. A troca de conta avisa quando a espera pelo bloqueio das credenciais expira. O painel de assinatura foi restaurado no DSH 0.3.0-rc.4. (#315, #316, #317)
- O modo Persistent envia um lembrete curto quando apenas a hora muda. A previsão de entrada ignora alterações na barra de ferramentas e agrupa atualizações do editor por quadro. (#318, #320, #322)

## [v3.6.4](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.4)

[Compare with v3.6.3](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.3...v3.6.4) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v364-zh"></a>

### 中文

#### 修复同一步骤多次切号重试导致 DSH v4 历史会话损坏无法加载（#313、#314）

修复同一 `(turn, step)` 内连续触发 2 次及以上 Codex 账号切换或原地重试时，每次均生成全新 `retryId` / `policyKey` 却递增 `retry` 序号、导致重新打开历史对话时报 `SessionFormatError: llm/retry skips its policy attempt sequence` 无法加载的问题。现在同一步骤内的多次重试复用同一条 `(retryId, policyKey)` 链，并仅在事件成功写入会话日志后才递增已发布序号，避免中途取消或写入拒绝造成序号断层（本修复防止新会话继续产生损坏记录，不会自动改写既有损坏日志；感谢 `@Drivpe` 详尽定位 #313 与 `@Altairpaca` 提交修复 PR #314）。

<a id="v364-en"></a>

### English

#### Fixed DSH v4 session log corruption after multiple account retries in one step (#313, #314)

Fixed an issue where triggering two or more Codex account rotations (or a rotation plus in-place retry) within the same `(turn, step)` emitted a fresh `retryId` / `policyKey` with an incremented `retry` count, causing DSH v4 to fail reopening the conversation with `SessionFormatError: llm/retry skips its policy attempt sequence`. Account retries within a step now share one `(retryId, policyKey)` chain and increment published attempt numbers only after the event appends cleanly so aborted or rejected writes never leave sequence gaps (prevents new corrupt logs; does not rewrite already-corrupted logs; thanks to `@Drivpe` for reporting #313 and `@Altairpaca` for fixing it in #314).

<a id="v364-ja"></a>

### 日本語

#### 同一ステップで複数回アカウント切替リトライすると DSH v4 会話履歴が破損して開けなくなる不具合を修正（#313・#314）

同じ `(turn, step)` 内で 2 回以上のアカウント切替または同一アカウント再試行が発生した際、毎回新しい `retryId` / `policyKey` を発行しつつ `retry` 番号だけ増加させてしまい、後から履歴を開くと `SessionFormatError: llm/retry skips its policy attempt sequence` で読み込み失敗する不具合を修正しました。同一ステップ内では 1 つの `(retryId, policyKey)` チェーンを共有し、ログ追記成功時のみ番号を進めるようにしました（新規破損の防止であり既存破損ログは書き換えません。報告いただいた `@Drivpe` と修正 PR の `@Altairpaca` に感謝します）。

<a id="v364-es"></a>

### Español

#### Corregida la corrupción del registro DSH v4 tras múltiples reintentos de cuenta en un mismo paso (#313, #314)

Se corrigió un error por el cual realizar dos o más rotaciones de cuenta Codex (o una rotación seguida de un reintento en el sitio) dentro del mismo `(turn, step)` emitía un nuevo `retryId` / `policyKey` con `retry` incrementado, provocando que DSH v4 fallara al reabrir la conversación con `SessionFormatError: llm/retry skips its policy attempt sequence`. Los reintentos del mismo paso ahora comparten una sola cadena `(retryId, policyKey)` y solo incrementan el contador cuando el evento se registra correctamente (previene nuevos registros corruptos sin reescribir historiales anteriores; gracias a `@Drivpe` por #313 y `@Altairpaca` por #314).

<a id="v364-fr"></a>

### Français

#### Correction de la corruption du journal DSH v4 après plusieurs changements de compte dans une même étape (#313, #314)

Correction d’un bogue où deux rotations de compte Codex ou plus dans un même `(turn, step)` émettaient un nouveau `retryId` / `policyKey` tout en incrémentant `retry`, empêchant ensuite la réouverture de la conversation sous DSH v4 (`SessionFormatError: llm/retry skips its policy attempt sequence`). Les tentatives d’une même étape partagent désormais une unique chaîne `(retryId, policyKey)` et n’incrémentent le numéro qu’après écriture effective dans le journal (évite toute nouvelle corruption sans réécrire les journaux existants ; merci à `@Drivpe` pour #313 et `@Altairpaca` pour #314).

<a id="v364-de"></a>

### Deutsch

#### Beschädigung von DSH-v4-Sitzungsprotokollen nach mehreren Kontowechseln in einem Schritt behoben (#313, #314)

Behebt ein Problem, bei dem zwei oder mehr Codex-Kontowechsel (bzw. ein Wechsel samt In-Place-Wiederholung) im selben `(turn, step)` eine neue `retryId` / `policyKey` mit erhöhtem `retry`-Zähler schrieben, sodass DSH v4 den Verlauf beim erneuten Öffnen mit `SessionFormatError: llm/retry skips its policy attempt sequence` ablehnte. Wiederholungen innerhalb eines Schritts teilen nun eine gemeinsame `(retryId, policyKey)`-Kette und zählen nur nach erfolgreichem Schreiben hoch (verhindert neue fehlerhafte Einträge, ändert bestehende Protokolle nicht; Dank an `@Drivpe` für #313 und `@Altairpaca` für #314).

<a id="v364-ru"></a>

### Русский

#### Исправлено повреждение журнала сессии DSH v4 после нескольких переключений аккаунта за один шаг (#313, #314)

Исправлена ошибка, из-за которой два и более переключения аккаунта Codex (или переключение и повтор на текущем аккаунте) в одном `(turn, step)` записывали новый `retryId` / `policyKey` с увеличенным номером `retry`, из-за чего DSH v4 отказывался повторно открывать диалог с ошибкой `SessionFormatError: llm/retry skips its policy attempt sequence`. Повторы в рамках одного шага теперь используют единую цепочку `(retryId, policyKey)` и увеличивают номер только после успешной записи (предотвращает новые повреждения, не переписывает старые журналы; спасибо `@Drivpe` за #313 и `@Altairpaca` за #314).

<a id="v364-pt"></a>

### Português

#### Corrigida corrupção do log DSH v4 após múltiplas trocas de conta no mesmo passo (#313, #314)

Corrigido um problema em que duas ou mais rotações de conta Codex (ou rotação seguida de nova tentativa na mesma conta) dentro do mesmo `(turn, step)` emitiam um novo `retryId` / `policyKey` com `retry` incrementado, fazendo o DSH v4 falhar ao reabrir a conversa com `SessionFormatError: llm/retry skips its policy attempt sequence`. As tentativas do mesmo passo agora compartilham uma única cadeia `(retryId, policyKey)` e só incrementam o contador após gravação bem-sucedida (evita novos registros corrompidos sem reescrever logs anteriores; obrigado a `@Drivpe` por #313 e `@Altairpaca` por #314).

## [v3.6.3](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.3)

[Compare with v3.6.2](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.2...v3.6.3) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v363-zh"></a>

### 中文

#### 移除插件侧 DSH 上限版本锁（#310、#312）

将 `package.json` 中的 `engines.dsh` 与 `peerDependencies`（`@deepseek-ai/dsh-*`、`@deepseek-ai/cordis`、`@deepseek-ai/schemastery`、`@earendil-works/pi-ai`、`react` / `react-dom`）改为保留最低兼容下限（`>=0.1.7-rc.2` 等）并移除人为上限封顶，同时保留当前预发布线声明以兼容严格 `pnpm` 对等依赖校验。此后 DSH 发布新版本时，本来可正常运行的插件不再因上限门禁被提前锁死，由 DSH 自身机制与运行期检查决定适配情况。

#### 完整适配 DSH 0.4.0-alpha.1 事件契约与 Cordis 4.2.2（#310、#311）

- 在 DSH `>=0.4.0-alpha.1` 上将自动额度重置等待与多账号故障切换接入新的 `agent/request-finish` 事件（仅处理 `reason.kind === 'error'`，成功结束与用户取消 `aborted` 原样放行），在旧版本 DSH 上继续使用 `agent/request-error`，同一宿主绝不重复注册。
- 将全部运行期监听器从已废弃的布尔第三参数迁移为 `{ prepend: true }`（`EventOptions`），恢复 Cordis `4.2.2-alpha.3` 及以上版本下额度/切号恢复与手机远程审批/提问桥接的优先执行顺序。

#### 适配 DSH 0.4 工作区环境目录模型（#310、#311）

在 DSH 0.4 移除 `Workspace.path` 后，手机远程控制与按工作区目录归档对话改由 `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` 解析目录并兼容旧版 `workspace.path`；当环境目录缺失时安全回退为默认名称与空 `roots`，不产生无效路径（感谢 `@Altairpaca` 在 #310 与 #311 的贡献）。

<a id="v363-en"></a>

### English

#### Removed artificial upper DSH version ceiling (#310, #312)

Updated `engines.dsh` and `peerDependencies` (`@deepseek-ai/dsh-*`, `@deepseek-ai/cordis`, `@deepseek-ai/schemastery`, `@earendil-works/pi-ai`, `react` / `react-dom`) in `package.json` to keep only the minimum compatible floor (`>=0.1.7-rc.2`, etc.) alongside current prerelease cohorts for strict `pnpm` peer resolution. Newer DSH releases are no longer artificially locked out before runtime compatibility checks.

#### Full DSH 0.4.0-alpha.1 event-contract and Cordis 4.2.2 support (#310, #311)

- Wired quota-reset retry and multi-account failover to `agent/request-finish` on DSH `>=0.4.0-alpha.1` (handling only `reason.kind === 'error'` while passing successful finishes and `aborted` cancellations straight through) and retained `agent/request-error` on older hosts, never registering both on one host.
- Migrated all runtime Cordis listener registrations from the removed boolean third argument to `{ prepend: true }` (`EventOptions`), restoring priority for recovery hooks and phone remote approval/question bridges on Cordis `4.2.2-alpha.3+`.

#### DSH 0.4 workspace environment directory support (#310, #311)

Resolved workspace folders via `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` on DSH 0.4 while preserving `workspace.path` on older hosts, with safe fallback to default project names and empty `roots` when a workspace has no active directory (thanks to `@Altairpaca` for #310 and #311).

<a id="v363-ja"></a>

### 日本語

#### プラグイン側の DSH 上限バージョンロックを撤廃（#310・#312）

`package.json` の `engines.dsh` と `peerDependencies` から上限バージョン制限を取り除き、最低互換バージョン（`>=0.1.7-rc.2` など）と現行プレリリース帯の宣言に変更しました。今後の新しい DSH リリースで動作可能なプラグインが上限チェックにより締め出されることを防ぎます。

#### DSH 0.4.0-alpha.1 イベント仕様および Cordis 4.2.2 に対応（#310・#311）

DSH `>=0.4.0-alpha.1` ではクォータ自動待機とアカウント切替を新しい `agent/request-finish` に接続（エラー時のみ介入し成功・キャンセルは透過）、旧ホストでは `agent/request-error` を維持しました。また Cordis の真偽値第 3 引数をすべて `{ prepend: true }` へ統一しました。

#### DSH 0.4 ワークスペース環境ディレクトリに対応（#310・#311）

`Workspace.path` 廃止に伴い、DSH 0.4 では `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` からディレクトリを取得し、旧ホストの `workspace.path` およびディレクトリ未設定時の安全なフォールバックを維持しました（#310・#311 の `@Altairpaca` に感謝します）。

<a id="v363-es"></a>

### Español

#### Eliminado el límite superior artificial de versión de DSH (#310, #312)

Se actualizaron `engines.dsh` y `peerDependencies` en `package.json` para conservar solo el mínimo compatible (`>=0.1.7-rc.2`, etc.) junto a las cohortes preliminares actuales, evitando bloquear nuevas versiones de DSH que siguen siendo compatibles.

#### Soporte completo para eventos de DSH 0.4.0-alpha.1 y Cordis 4.2.2 (#310, #311)

La recuperación de cuota y la conmutación de cuentas se conectan a `agent/request-finish` en DSH `>=0.4.0-alpha.1` (ignorando finalizaciones exitosas y cancelaciones `aborted`) y mantienen `agent/request-error` en hosts anteriores; todos los listeners con prioridad pasan a usar `{ prepend: true }`.

#### Compatibilidad con directorios de entorno de Workspace en DSH 0.4 (#310, #311)

El control remoto y la clasificación de conversaciones resuelven el directorio desde `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` en DSH 0.4 con respaldo seguro si no hay directorio disponible (gracias a `@Altairpaca` por #310 y #311).

<a id="v363-fr"></a>

### Français

#### Suppression du plafond artificiel de version DSH (#310, #312)

Mise à jour de `engines.dsh` et `peerDependencies` dans `package.json` afin de ne conserver que la borne inférieure compatible (`>=0.1.7-rc.2`, etc.) avec les cohortes préliminaires actives, empêchant tout verrouillage inutile sur les futures versions de DSH.

#### Prise en charge complète de DSH 0.4.0-alpha.1 et Cordis 4.2.2 (#310, #311)

Raccordement de l’attente de quota et du basculement de compte à `agent/request-finish` sous DSH `>=0.4.0-alpha.1` (sans affecter les succès ni les annulations `aborted`) tout en conservant `agent/request-error` sur les anciens hôtes, et migration de tous les écouteurs prioritaires vers `{ prepend: true }`.

#### Résolution des répertoires d’environnement Workspace sous DSH 0.4 (#310, #311)

Résolution des dossiers d’espace de travail via `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` sous DSH 0.4 tout en préservant `workspace.path` sur les versions précédentes avec repli sûr lorsque le dossier est absent (merci à `@Altairpaca` pour #310 et #311).

<a id="v363-de"></a>

### Deutsch

#### Künstliche Obergrenze für DSH-Versionen entfernt (#310, #312)

`engines.dsh` und `peerDependencies` in `package.json` behalten nun nur noch die Mindestversion (`>=0.1.7-rc.2` usw.) samt aktueller Vorab-Kohorten, sodass neuere DSH-Versionen nicht mehr vorab ausgesperrt werden.

#### Volle Unterstützung für DSH 0.4.0-alpha.1 und Cordis 4.2.2 (#310, #311)

Kontingent-Wiederholung und Konto-Failover nutzen unter DSH `>=0.4.0-alpha.1` das neue Ereignis `agent/request-finish` (ohne Erfolge oder `aborted`-Abbrüche zu stören) und behalten `agent/request-error` für ältere Hosts bei; alle Vorrang-Listener wurden auf `{ prepend: true }` umgestellt.

#### Unterstützung für Workspace-Umgebungsverzeichnisse in DSH 0.4 (#310, #311)

Remote Control und Chat-Zuordnung ermitteln Workspace-Ordner unter DSH 0.4 über `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` und bleiben abwärtskompatibel zu `workspace.path` inklusive sicherem Fallback bei fehlendem Verzeichnis (Dank an `@Altairpaca` für #310 und #311).

<a id="v363-ru"></a>

### Русский

#### Удалено искусственное верхнее ограничение версии DSH (#310, #312)

В `package.json` для `engines.dsh` и `peerDependencies` оставлена только минимальная совместимая граница (`>=0.1.7-rc.2` и т. д.) с текущими пререлизными ветками, чтобы новые версии DSH не блокировались заранее.

#### Полная поддержка событий DSH 0.4.0-alpha.1 и Cordis 4.2.2 (#310, #311)

Ожидание сброса квоты и переключение аккаунтов подключены к `agent/request-finish` на DSH `>=0.4.0-alpha.1` (только для `reason.kind === 'error'`, не затрагивая успешные ответы и отмены `aborted`), с сохранением `agent/request-error` на старых хостах; все приоритетные слушатели переведены на `{ prepend: true }`.

#### Поддержка каталогов окружений Workspace в DSH 0.4 (#310, #311)

Пульт управления и привязка чатов к рабочим областям получают каталог через `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` на DSH 0.4, сохраняя поддержку `workspace.path` на старых версиях и безопасный откат при отсутствии каталога (спасибо `@Altairpaca` за #310 и #311).

<a id="v363-pt"></a>

### Português

#### Removido o limite superior artificial de versão do DSH (#310, #312)

`engines.dsh` e `peerDependencies` em `package.json` agora mantêm apenas o piso mínimo compatível (`>=0.1.7-rc.2`, etc.) junto às coortes pré-lançamento atuais, evitando bloquear versões futuras do DSH antes das verificações em tempo de execução.

#### Suporte completo a DSH 0.4.0-alpha.1 e Cordis 4.2.2 (#310, #311)

A recuperação de cota e o failover de contas passaram a usar `agent/request-finish` no DSH `>=0.4.0-alpha.1` (tratando apenas `reason.kind === 'error'` e preservando sucessos e cancelamentos `aborted`), mantendo `agent/request-error` em hosts anteriores; todos os listeners prioritários foram migrados para `{ prepend: true }`.

#### Suporte aos diretórios de ambiente de Workspace no DSH 0.4 (#310, #311)

O controle remoto e o arquivamento por pasta agora resolvem o diretório via `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` no DSH 0.4, preservando `workspace.path` em versões anteriores com fallback seguro quando ausente (agradecimento a `@Altairpaca` por #310 e #311).

## [v3.6.2](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.2)

[Compare with v3.6.1](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.1...v3.6.2) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v362-zh"></a>

### 中文

#### 修复经代理生图等慢响应请求超过 8 秒自动断开（#309）

修复 `fetchThroughProxy` 将 `PROXY_CONNECT_TIMEOUT_MS`（原 8 秒）挂在整个 HTTP 请求信号上、且仅在收到上游响应头后才取消定时器的缺陷。此前使用单账号代理或系统代理调用 `codex_image_generate` 等长耗时上游请求（通常需 20–60 秒才返回响应头）时，请求会在约 8 秒被误判超时（`ETIMEDOUT`）并断开。现已将连接超时（提升至 15 秒）严格限定在 TCP / 代理 CONNECT / TLS 握手阶段，握手完成（`secureConnect` / `connect` / 复用套接字）后立即清除，不再干扰调用方的真实请求超时（如生图 5 分钟窗口）。

#### 上游实际响应模型诊断记录（#308）

在零流式开销的前提下，于流式模型请求收到 HTTP 响应头时捕获经严格白名单校验的 `openai-model` / `x-openai-model` 字段（`reportedModel`）并写入诊断记录；当实际响应模型与所选模型不一致且并非所选模型的日期快照版本（`YYYY-MM-DD`）时，自动向本地 `diagnostic-log.jsonl` 写入一条 `warn` 告警便于排查路由偏差。

#### 代理隧道生命周期与 Request 对象透传加固

- 代理或 TLS 握手超时/出错时立即销毁关联代理 agent 与请求连接，避免遗留半开隧道或连接句柄泄漏。
- `fetchThroughProxy` 现兼容以 `Request` 实例作为首参传入的调用方式，正确继承其 `method`、`headers` 与调用方 `signal`。

<a id="v362-en"></a>

### English

#### Fixed slow proxied requests such as image generation disconnecting after 8 seconds (#309)

Fixed `fetchThroughProxy` attaching `PROXY_CONNECT_TIMEOUT_MS` (previously 8s) to the entire upstream HTTP request signal and only clearing it after response headers arrived. Proxied calls to slow upstream endpoints like `codex_image_generate` (which commonly take 20–60s before sending headers) were aborted at ~8s with `ETIMEDOUT`. The connect deadline (now 15s) is now strictly scoped to TCP, proxy `CONNECT`, and TLS handshake completion (`secureConnect` / `connect` / reused sockets) and cleared immediately once connected, leaving the caller's request timeout (such as the 5-minute image window) intact.

#### Upstream reported-model mismatch diagnostics (#308)

Added zero-overhead capture of allowlist-validated `openai-model` / `x-openai-model` response headers (`reportedModel`) on streaming model responses. When the server-reported model differs from the requested model and is not a dated ISO snapshot (`YYYY-MM-DD`) of that model, the plugin logs a `warn` entry to local `diagnostic-log.jsonl` to aid troubleshooting.

#### Proxy tunnel lifecycle and Request input hardening

- Destroyed the per-request proxy agent alongside the request socket whenever proxy or TLS handshake times out or errors so stalled tunnels never leak handles.
- Preserved `method`, `headers`, and caller `signal` when `fetchThroughProxy` is invoked with a `Request` instance.

<a id="v362-ja"></a>

### 日本語

#### プロキシ経由の画像生成など応答に時間がかかる処理が 8 秒で切断される不具合を修正（#309）

`fetchThroughProxy` の接続タイムアウト（旧 8 秒）がレスポンスヘッダー受信まで解除されず、画像生成（`codex_image_generate`）などの長時間処理が約 8 秒で `ETIMEDOUT` 切断されていた問題を修正しました。接続タイムアウト（15 秒へ拡張）を TCP / プロキシ CONNECT / TLS ハンドシェイク完了（`secureConnect` / `connect` / 再利用ソケット）のみに厳格限定し、呼び出し元の本来のタイムアウト（画像生成 5 分など）を妨げないようにしました。

#### 応答ヘッダーの実際モデル不一致の診断記録を追加（#308）

ストリーミング通信へ負荷をかけずにレスポンスヘッダーの `openai-model` / `x-openai-model`（`reportedModel`）を厳格な許可リスト検証付きで記録し、要求モデルと異なり日付スナップショット（`YYYY-MM-DD`）でもない場合に `diagnostic-log.jsonl` へ `warn` を出力するようにしました。

#### プロキシトンネル終了処理と Request 入力の堅牢化

接続タイムアウトやエラー時に専用プロキシエージェントとソケットを即時破棄してハンドルリークを防ぎ、`Request` インスタンス入力時の `method`・`headers`・`signal` の継承にも対応しました。

<a id="v362-es"></a>

### Español

#### Corrección de desconexiones tras 8 segundos en solicitudes lentas con proxy como generación de imágenes (#309)

Se corrigió que `fetchThroughProxy` aplicara `PROXY_CONNECT_TIMEOUT_MS` (antes 8 s) hasta recibir las cabeceras HTTP completas, abortando con `ETIMEDOUT` las llamadas largas como `codex_image_generate`. El tiempo límite de conexión (ahora 15 s) queda estrictamente acotado al establecimiento TCP, túnel `CONNECT` y apretón de manos TLS (`secureConnect` / `connect` / socket reutilizado), respetando el plazo propio del llamador.

#### Diagnóstico de desajuste del modelo real devuelto por el servidor (#308)

Se registra sin sobrecarga el encabezado `openai-model` / `x-openai-model` validado (`reportedModel`) en respuestas en streaming y se escribe una advertencia en `diagnostic-log.jsonl` cuando difiere del modelo solicitado y no corresponde a una instantánea fechada (`YYYY-MM-DD`).

#### Endurecimiento del ciclo de vida del túnel proxy y entradas `Request`

Se destruye de inmediato el agente proxy ante errores o agotamiento del tiempo de conexión para evitar fugas de descriptores, y se preservan `method`, `headers` y `signal` al recibir una instancia `Request`.

<a id="v362-fr"></a>

### Français

#### Correction des déconnexions après 8 secondes sur les requêtes lentes via proxy telles que la génération d’images (#309)

Correction d’un défaut où `fetchThroughProxy` maintenait `PROXY_CONNECT_TIMEOUT_MS` (auparavant 8 s) jusqu’à la réception des en-têtes HTTP, interrompant `codex_image_generate` par `ETIMEDOUT`. Le délai de connexion (porté à 15 s) est désormais strictement limité à TCP, `CONNECT` et la négociation TLS (`secureConnect` / `connect` / socket réutilisé), laissant intact le délai propre à l’appelant.

#### Diagnostic d’écart du modèle effectivement renvoyé (#308)

Capture sans surcoût des en-têtes validés `openai-model` / `x-openai-model` (`reportedModel`) sur les réponses en flux continu, avec journalisation d’un avertissement dans `diagnostic-log.jsonl` en cas d’écart hors instantané daté (`YYYY-MM-DD`).

#### Durcissement du cycle de vie proxy et des entrées `Request`

Destruction immédiate de l’agent proxy en cas d’expiration ou d’erreur de négociation afin d’éviter toute fuite de tunnel, et préservation de `method`, `headers` et `signal` pour les instances `Request`.

<a id="v362-de"></a>

### Deutsch

#### Verbindungsabbruch nach 8 Sekunden bei langsamen Proxy-Anfragen wie Bildgenerierung behoben (#309)

Behebt ein Problem in `fetchThroughProxy`, bei dem `PROXY_CONNECT_TIMEOUT_MS` (zuvor 8 s) bis zum Eintreffen der HTTP-Antwortheader aktiv blieb und langsame Aufrufe wie `codex_image_generate` mit `ETIMEDOUT` abbrach. Das Verbindungslimit (nun 15 s) gilt jetzt strikt nur für TCP, Proxy-`CONNECT` und TLS-Handshake (`secureConnect` / `connect` / wiederverwendete Sockets) und lässt das Aufrufer-Timeout unberührt.

#### Diagnose für abweichende vom Upstream gemeldete Modelle (#308)

Erfasst ohne Stream-Overhead den per Allowlist geprüften Header `openai-model` / `x-openai-model` (`reportedModel`) und schreibt bei Abweichungen außerhalb datierter Snapshots (`YYYY-MM-DD`) eine `warn`-Meldung in das lokale `diagnostic-log.jsonl`.

#### Härtung von Proxy-Tunnel-Lebenszyklus und `Request`-Eingaben

Zerstört den Proxy-Agenten bei Handshake-Timeout oder Fehlern sofort zur Vermeidung offener Tunnel-Handles und übernimmt `method`, `headers` sowie `signal` aus `Request`-Objekten.

<a id="v362-ru"></a>

### Русский

#### Исправлен обрыв медленных запросов через прокси (например, генерации изображений) спустя 8 секунд (#309)

Исправлена ошибка в `fetchThroughProxy`, из-за которой таймер `PROXY_CONNECT_TIMEOUT_MS` (ранее 8 с) действовал до получения HTTP-заголовков ответа и прерывал долгие вызовы вроде `codex_image_generate` с ошибкой `ETIMEDOUT`. Теперь таймаут подключения (увеличен до 15 с) строго ограничен этапами TCP, прокси-`CONNECT` и TLS-рукопожатия (`secureConnect` / `connect` / переиспользованный сокет), не мешая собственному таймауту вызывающего кода.

#### Диагностика несоответствия фактической модели в ответе (#308)

Добавлена фиксация прошедшего проверку заголовка `openai-model` / `x-openai-model` (`reportedModel`) в потоковых ответах без накладных расходов: при расхождении с запрошенной моделью (кроме датированных снапшотов `YYYY-MM-DD`) в локальный `diagnostic-log.jsonl` записывается предупреждение.

#### Усиление жизненного цикла прокси-туннеля и обработки `Request`

При ошибке или таймауте рукопожатия прокси-агент и сокет немедленно закрываются без утечки дескрипторов; также сохраняются `method`, `headers` и `signal` при передаче объекта `Request`.

<a id="v362-pt"></a>

### Português

#### Corrigida desconexão após 8 segundos em requisições lentas via proxy como geração de imagens (#309)

Corrigido o defeito em `fetchThroughProxy` que mantinha `PROXY_CONNECT_TIMEOUT_MS` (antes 8 s) até o recebimento dos cabeçalhos HTTP, encerrando chamadas longas como `codex_image_generate` com `ETIMEDOUT`. O limite de conexão (agora 15 s) restringe-se estritamente a TCP, túnel `CONNECT` e handshake TLS (`secureConnect` / `connect` / socket reutilizado), preservando o tempo limite do chamador.

#### Diagnóstico de divergência do modelo real retornado pelo servidor (#308)

Captura sem sobrecarga os cabeçalhos validados `openai-model` / `x-openai-model` (`reportedModel`) em respostas em streaming e registra um aviso em `diagnostic-log.jsonl` quando o modelo difere do solicitado fora de snapshots datados (`YYYY-MM-DD`).

#### Reforço do ciclo de vida do túnel proxy e entradas `Request`

Destrói imediatamente o agente proxy em caso de timeout ou erro de handshake para evitar vazamento de sockets e preserva `method`, `headers` e `signal` ao receber uma instância `Request`.

## [v3.6.1](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.1)

[Compare with v3.6.0](https://github.com/WSL043/dsh-codex-subscription/compare/v3.6.0...v3.6.1) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v361-zh"></a>

### 中文

#### 修复 OAuth 令牌续期死锁（#306）

修复 v3.6.0 中当激活账号访问令牌已过期或临期（5 分钟预留窗口内）时，启动阶段的模型目录刷新在持有账号串行队列与 DSH 凭据写锁（`.credentials.yaml.lock`）期间回查 `activeId()` 导致的重入死锁。刷新流程现直接将目标账号 ID 传入网络作用域并增加重入防护与超时边界，确保刷新成功或失败均立即释放凭据锁。

#### 修复开启图片查看器后输入框文字裁切（#307）

修复开启「图片查看器」并在输入框添加图片后，`.codexDraftMedia` 的 `flex-basis: 100%` 在 DSH 纵向输入卡片中挤压文本滚动区导致输入文字与光标被纵向裁切的问题；同时为附件信息条设置高度上限，并跳过上传失败缩略图的点击拦截以保留 DSH 原生重试与拒绝提示按钮。

#### 账号代理隔离与子任务并发加固

- 模型 SSE/WebSocket、多账号用量读取、子任务刷新及远程控制现均按捕获的本地账号 ID 严格绑定代理，切号或轮换令牌时不再跨账号串用代理，隔离模式下未识别令牌与损坏/非法代理配置文件均严格 Fail-Closed。
- `DSH_CODEX_SSE_PROXY` 不再绕过单账号隔离；语音试听与远程图片签名上传纳入账号代理路由；子任务补充小写 `https_proxy` 环境变量并修复已轮换令牌误扣减 5 分钟有效期的缺陷；SSE 代理连接池按「账号 + 代理地址」独立建池以避免主线故障时备线连接抖动。

<a id="v361-en"></a>

### English

#### Fixed OAuth refresh vault deadlock (#306)

Fixed a v3.6.0 regression where startup model-catalog refresh with an expired or near-expiry token called `activeId()` while holding `DshOAuthAccountVault`'s serialized queue and DSH's `.credentials.yaml.lock`, deadlocking DSH Web/Desktop startup. Refresh callbacks now pass the target account ID directly into the network scope with re-entrancy protection and bounded refresh deadlines so credential locks always release cleanly.

#### Fixed composer text clipping with Image Viewer enabled (#307)

Fixed vertical clipping of typed text and caret in DSH's column-flex composer card when **Image viewer** is enabled and images are attached (caused by `flex-basis: 100%` on `.codexDraftMedia`). Bounded the metadata strip height for multi-image drafts and stopped intercepting clicks on failed-upload thumbnails so native retry and refusal controls continue to work.

#### Per-account proxy isolation and concurrency hardening

- Bound model SSE/WebSocket turns, multi-account usage reads, Codex subagents, and Remote Control enrollments strictly to their captured local vault account ID so account switches never cross-route proxies; unrecognized tokens under isolation and malformed/empty entries in `account-proxies.json` now fail closed.
- Prevented `DSH_CODEX_SSE_PROXY` from bypassing per-account isolation, routed voice preview and remote signed image uploads through account proxies, set lowercase `https_proxy`/`http_proxy`/`all_proxy` for subagents, fixed already-rotated subagent refreshes subtracting the 5-minute expiry skew, and keyed SSE proxy pools by `account + proxy URI` to avoid thrashing healthy backup tunnels.

<a id="v361-ja"></a>

### 日本語

#### OAuth トークン更新時のデッドロック修正（#306）

v3.6.0 で期限切れ・期限間近のトークンがある状態で起動すると、資格情報書き込みロック保持中に `activeId()` が再入して DSH の起動・Web ログインが停止する不具合を修正しました。対象アカウント ID をネットワークスコープへ直接渡し、再入保護と更新タイムアウトを導入しました。

#### 画像ビューア有効時の入力欄テキスト切り抜き修正（#307）

画像ビューア有効時に画像を添付すると、`.codexDraftMedia` の `flex-basis: 100%` が DSH の縦フレックス入力欄を圧迫して入力文字が縦方向に切り抜かれる問題を修正しました。情報行の高さを制限し、アップロード失敗サムネイルのクリックは DSH 標準の再試行へ通すようにしました。

#### アカウント別プロキシ分離と並行処理の強化

モデル通信・複数アカウント利用枠・サブタスク・Remote Control をローカルアカウント ID に厳格バインドし、アカウント切替時のプロキシ混線を防止しました。破損した `account-proxies.json` は Fail-Closed とし、`DSH_CODEX_SSE_PROXY` による分離バイパス・接続プールの予備回線再生成・サブタスク有効期限ズレも併せて修正しました。

<a id="v361-es"></a>

### Español

#### Corrección de interbloqueo al renovar OAuth (#306)

Se corrigió la regresión de v3.6.0 en la que la renovación de tokens OAuth caducados al iniciar volvía a entrar en la cola del almacén de cuentas y retenía `.credentials.yaml.lock`. Ahora el ID de cuenta se propaga directamente al ámbito de red con protección frente a reentradas y plazos acotados.

#### Corrección de recorte vertical de texto con el visor de imágenes (#307)

Se eliminó `flex-basis: 100%` de `.codexDraftMedia` para evitar que aplaste el área de texto al adjuntar imágenes con el visor activado, se acotó su altura para múltiples adjuntos y se dejó de interceptar el botón nativo de reintento en subidas fallidas.

#### Endurecimiento de aislamiento de proxy y concurrencia

Se vincularon estrictamente las peticiones de modelo, uso multi-cuenta, subtareas y Remote Control al ID local de cuenta, evitando fugas entre proxies al cambiar de cuenta, haciendo fail-closed las configuraciones de proxy dañadas e impidiendo que `DSH_CODEX_SSE_PROXY` omita el aislamiento por cuenta.

<a id="v361-fr"></a>

### Français

#### Correction du blocage de renouvellement OAuth (#306)

Correction de la régression v3.6.0 où le rafraîchissement d’un jeton OAuth expiré au démarrage réentrait dans la file du coffre de comptes et bloquait `.credentials.yaml.lock`. L’identifiant du compte est désormais transmis directement au transport réseau avec garde de réentrance et délai borné.

#### Correction du rognage du texte avec la visionneuse d’images (#307)

Suppression de `flex-basis: 100%` sur `.codexDraftMedia` qui écrasait la zone de saisie verticale lorsqu’une image était jointe, ajout d’une hauteur maximale pour les pièces jointes multiples et respect du clic natif de réessai sur les miniatures en échec.

#### Renforcement de l’isolation proxy par compte

Liaison stricte des flux modèle, relevés multi-comptes, sous-tâches et Remote Control à l’ID local du compte ; mode fail-closed strict sur `account-proxies.json` corrompu, blocage du contournement par `DSH_CODEX_SSE_PROXY` et stabilisation du pool SSE de secours.

<a id="v361-de"></a>

### Deutsch

#### Deadlock bei OAuth-Token-Erneuerung behoben (#306)

Behebt die v3.6.0-Regression, bei der ein abgelaufenes OAuth-Token beim Start über `activeId()` erneut in die Konten-Warteschlange eintrat und `.credentials.yaml.lock` blockierte. Die Ziel-Konto-ID wird nun direkt mit Reentrancy-Schutz und Zeitlimit an den Netzwerk-Scope übergeben.

#### Textabschneidung im Eingabefeld mit Bildbetrachter behoben (#307)

Entfernt `flex-basis: 100%` von `.codexDraftMedia`, damit das Textfeld beim Anhängen von Bildern nicht mehr vertikal gequetscht wird, begrenzt die Höhe bei vielen Anhängen und lässt native Wiederholen-Klicks auf fehlgeschlagenen Uploads durch.

#### Härtung von Proxy-Isolierung und Nebenläufigkeit

Bindet Modellanfragen, Multi-Konto-Nutzung, Unteraufgaben und Remote Control strikt an die lokale Konto-ID, setzt striktes Fail-Closed für beschädigte `account-proxies.json`, verhindert eine Umgehung über `DSH_CODEX_SSE_PROXY` und stabilisiert Backup-SSE-Pools.

<a id="v361-ru"></a>

### Русский

#### Исправлена взаимоблокировка при обновлении OAuth-токена (#306)

Исправлена регрессия v3.6.0, при которой обновление истёкшего OAuth-токена на старте повторно входило в очередь хранилища аккаунтов через `activeId()` и удерживало `.credentials.yaml.lock`. Идентификатор аккаунта теперь передаётся напрямую в сетевой контекст с защитой от реентрантности и таймаутом.

#### Исправлена обрезка текста в поле ввода при просмотре изображений (#307)

Удалено `flex-basis: 100%` у `.codexDraftMedia`, сжимавшее текстовую область по вертикали при прикреплении изображений; ограничена высота строки метаданных и прекращён перехват кликов по миниатюрам с ошибкой загрузки.

#### Усиление изоляции прокси по аккаунтам

Запросы к моделям, проверка квот, подзадачи и Remote Control жёстко привязаны к локальному ID аккаунта; повреждённый `account-proxies.json` переведён в строгий fail-closed, исключён обход через `DSH_CODEX_SSE_PROXY` и стабилизирован пул резервных SSE-соединений.

<a id="v361-pt"></a>

### Português

#### Correção de deadlock na renovação OAuth (#306)

Corrigida a regressão da v3.6.0 em que a renovação de tokens OAuth expirados na inicialização reentrava na fila do cofre de contas e travava `.credentials.yaml.lock`. O ID da conta agora é propagado diretamente para o escopo de rede com proteção contra reentrância e prazo limitado.

#### Correção de recorte de texto no campo de entrada com o visualizador de imagens (#307)

Removido `flex-basis: 100%` de `.codexDraftMedia` que comprimia verticalmente o texto digitado ao anexar imagens, limitada a altura da faixa de metadados e liberado o clique nativo de nova tentativa em miniaturas com falha de envio.

#### Reforço do isolamento de proxy por conta

Requisições de modelo, leitura de uso multi-conta, subtarefas e Remote Control agora ficam estritamente vinculados ao ID local da conta; `account-proxies.json` corrompido opera em fail-closed, `DSH_CODEX_SSE_PROXY` não contorna o isolamento e o pool SSE reserva foi estabilizado.

## [v3.6.0](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.6.0)

[Compare with v3.5.1](https://github.com/WSL043/dsh-codex-subscription/compare/v3.5.1...v3.6.0) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v360-zh"></a>

### 中文

#### 账号代理隔离（防风控）

在「设置 → Codex 订阅 → 开始」账号卡片底部新增可折叠的账号代理隔离设置，支持为插件默认路由及每个已保存账号单独指定标准 HTTP/HTTPS 主代理与可选备用代理。已绑定代理的账号采用严格隔离（Fail-Closed），绝不静默回退到本机直连、系统代理或其他账号代理；模型 SSE 连接池按账号独立建池，凭证在 RPC 与界面中全程脱敏（感谢 [@240xu](https://github.com/240xu) 在 [#305](https://github.com/WSL043/dsh-codex-subscription/pull/305) 提出场景与思路）。

#### 额度自动重试与 PTC 模式修复

- 开启「额度重置后自动重试」后，若所有已耗尽窗口（含即将重置的周窗口）均在 6 小时等待上限内重置，会自动等待恢复后重试；会话活动面板支持 `Xh Ym` 多小时倒计时显示（#304）。
- 修复 Ultra 档在 PTC（Programmatic Tool Calling）模式下调用子任务时的作用域绑定问题（#302）。

#### Windows Skydive 稳健性

加固 Windows Skydive 辅助程序的进程枚举与句柄回收，新增回执文本稳定等待重试与更多列表/引用回执格式支持。

#### 许可证更新

许可证切换为 `MIT + NO CLAUDE License (MITNC-1.0)`（既有外部社区 MIT 贡献保留于 `THIRD_PARTY_NOTICES.md`）。

<a id="v360-en"></a>

### English

#### Per-account proxy isolation

Added a collapsible **Account proxy isolation** section under **Settings → Codex → Start** to assign standard HTTP/HTTPS primary and optional backup proxies for the plugin default route and each saved account. Bound accounts are strictly fail-closed (never silently falling back to host IP, OS proxy, or another account's proxy), model SSE/HTTP2 pools isolate sockets per account, and embedded proxy passwords stay masked across RPC, UI, and logs (thanks to [@240xu](https://github.com/240xu) for raising the use case and design idea in [#305](https://github.com/WSL043/dsh-codex-subscription/pull/305)).

#### Quota auto-retry and PTC mode fixes

- Automatic quota retry now waits when every exhausted window—including an imminent weekly window—resets within the six-hour wait cap, and session activity formats multi-hour countdowns cleanly (#304).
- Fixed Ultra preset subagent delegation under PTC (Programmatic Tool Calling) mode by resolving scoped tool bindings reliably (#302).

#### Windows Skydive hardening

Hardened the Windows Skydive helper with per-process error isolation, handle disposal, a post-Stop text settle retry loop, and broader receipt formatting support.

#### License update

Switched the project license to `MIT + NO CLAUDE License (MITNC-1.0)` while preserving prior third-party MIT notices in `THIRD_PARTY_NOTICES.md`.

<a id="v360-ja"></a>

### 日本語

#### アカウント別プロキシ分離

「設定 → Codex → はじめに」のアカウントカード下部に折りたたみ式の「アカウント別プロキシ分離」を追加しました。プラグイン既定および各アカウントに標準 HTTP/HTTPS の主・予備プロキシを設定でき、厳格分離（Fail-Closed）・アカウント別接続プール分離・パスワードのマスク表示に対応します。

#### 利用枠自動再試行と PTC モード修正

- 「利用枠リセット後に再試行」で、週枠を含むすべての枯渇枠が 6 時間以内にリセットされる場合に自動待機して再試行するよう改善し、長時間カウントダウン表示に対応しました（#304）。
- PTC モードで Ultra のサブタスク委譲が失敗する問題を修正しました（#302）。

#### Windows Skydive 強化

Windows Skydive ヘルパーのプロセス列挙・ハンドル解放・テキスト取得リトライを強化しました。

#### ライセンス更新

ライセンスを `MIT + NO CLAUDE License (MITNC-1.0)` へ更新しました（既存の外部コミュニティによる MIT 貢献は `THIRD_PARTY_NOTICES.md` に保持）。

<a id="v360-es"></a>

### Español

#### Aislamiento de proxy por cuenta

Se añadió una sección desplegable en **Ajustes → Codex → Inicio** para configurar proxies HTTP/HTTPS principales y de respaldo por cuenta y por defecto, con aislamiento estricto fail-closed, grupos de conexión separados por cuenta y credenciales enmascaradas.

#### Correcciones de reintento por cuota y modo PTC

- El reintento automático de cuota ahora espera también cuando el límite semanal se restablece dentro del tope de 6 horas, con cuenta regresiva legible en horas (#304).
- Se corrigió la delegación de subtareas de Ultra en modo PTC (#302).

#### Estabilidad de Skydive en Windows

Se reforzó el asistente de Skydive en Windows con mejor aislamiento de procesos, liberación de recursos y reintentos de lectura.

#### Actualización de licencia

Se actualizó la licencia a `MIT + NO CLAUDE License (MITNC-1.0)` manteniendo los avisos MIT previos en `THIRD_PARTY_NOTICES.md`.

<a id="v360-fr"></a>

### Français

#### Isolation de proxy par compte

Ajout d’une section pliable **Isolation de proxy par compte** dans **Paramètres → Codex → Démarrer** permettant d’assigner des proxys HTTP/HTTPS principal et de secours par compte, en mode strict fail-closed avec pools de connexions isolés et mots de passe masqués.

#### Correctifs de reprise de quota et mode PTC

- La reprise automatique attend désormais aussi la réinitialisation hebdomadaire lorsqu’elle intervient sous 6 heures, avec affichage clair en heures (#304).
- Correction de la délégation de sous-tâches Ultra en mode PTC (#302).

#### Fiabilité Skydive Windows

Renforcement de l’assistant Windows Skydive avec gestion robuste des processus et relecture stabilisée des reçus.

#### Mise à jour de licence

Passage à la licence `MIT + NO CLAUDE License (MITNC-1.0)` en conservant les contributions MIT antérieures dans `THIRD_PARTY_NOTICES.md`.

<a id="v360-de"></a>

### Deutsch

#### Konten-Proxy-Isolierung

Im Bereich **Einstellungen → Codex → Start** lässt sich nun pro Konto sowie als Plugin-Standard ein HTTP/HTTPS-Haupt- und Backup-Proxy konfigurieren – strikt fail-closed, mit getrennten Verbindungspools je Konto und maskierten Zugangsdaten.

#### Kontingent-Wiederholung und PTC-Korrektur

- Die automatische Kontingent-Wiederholung wartet nun auch auf wöchentliche Resets innerhalb des 6-Stunden-Limits, inklusive stundenbasierter Countdown-Anzeige (#304).
- Behebung der Ultra-Unteraufgaben-Delegierung im PTC-Modus (#302).

#### Windows-Skydive-Härtung

Stabilere Prozess- und Handle-Verwaltung sowie Text-Wiederholungslogik im Windows-Skydive-Helfer.

#### Lizenzaktualisierung

Umstellung auf `MIT + NO CLAUDE License (MITNC-1.0)` unter Beibehaltung früherer MIT-Hinweise in `THIRD_PARTY_NOTICES.md`.

<a id="v360-ru"></a>

### Русский

#### Изоляция прокси по аккаунтам

В разделе **Настройки → Codex → Старт** добавлена сворачиваемая настройка HTTP/HTTPS-прокси (основной и резервный) для каждого аккаунта и по умолчанию со строгим режимом fail-closed, раздельными пулами соединений и маскированием паролей.

#### Автоповтор квоты и исправление PTC

- Автоповтор после сброса квоты теперь ожидает и скорый сброс недельного окна в пределах 6-часового лимита (#304).
- Исправлено делегирование подзадач Ultra в режиме PTC (#302).

#### Улучшения Windows Skydive

Повышена надёжность помощника Windows Skydive при перечислении процессов, освобождении дескрипторов и чтении ответа.

#### Обновление лицензии

Лицензия обновлена на `MIT + NO CLAUDE License (MITNC-1.0)` с сохранением прежних MIT-уведомлений в `THIRD_PARTY_NOTICES.md`.

<a id="v360-pt"></a>

### Português

#### Isolamento de proxy por conta

Adicionada uma seção recolhível em **Configurações → Codex → Início** para definir proxies HTTP/HTTPS principal e reserva por conta e padrão, com isolamento fail-closed, pools separados por conta e senhas mascaradas.

#### Correções de cota e modo PTC

- A repetição automática de cota agora aguarda também reinícios semanais dentro do limite de 6 horas, com contagem formatada em horas (#304).
- Corrigida a delegação de subtarefas Ultra no modo PTC (#302).

#### Robustez do Skydive no Windows

Aprimorada a estabilidade do auxiliar Skydive no Windows com melhor isolamento de processos e novas tentativas de leitura.

#### Atualização de licença

Adotada a licença `MIT + NO CLAUDE License (MITNC-1.0)` mantendo os avisos MIT anteriores em `THIRD_PARTY_NOTICES.md`.

## [v3.5.1](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.5.1)

[Compare with v3.5.0](https://github.com/WSL043/dsh-codex-subscription/compare/v3.5.0...v3.5.1) · [Earlier releases](https://github.com/WSL043/dsh-codex-subscription/releases)

<a id="v351-zh"></a>

### 中文

#### 输入框与会话活动

输入框菜单不再重复显示速度和回答详略。空闲且没有活动记录时，任务按钮会自动隐藏。

#### 模型筛选

在「模型」中按名称或 ID 搜索，按图片、音频或隐藏状态筛选。清除筛选不改变模型可见性，「全部显示」会恢复所有模型。

#### Windows Skydive 本地检查

Windows 用户可从开始菜单打开 Skydive，保留一个空输入框，在「联网与工具」点「本地检查」。检查不派发任务，不消耗额度。

#### 任务授权与额度

默认仅允许检查状态。执行任务前选择「任务与文字回执」，在 DSH 中明确要求使用 Skydive，单次批准后 12 秒内切回。任务可操作整个桌面并消耗 ChatGPT 额度，点 Stop 可中止。

<a id="v351-en"></a>

### English

#### Composer and session activity

The composer menu no longer repeats speed and verbosity. The activity button stays hidden in idle sessions with no activity to show.

#### Model filters

Search models by name or ID and filter by image support, audio support or hidden status. Clear filters preserves visibility preferences. Show all restores every model.

#### Windows Skydive readiness

On Windows, open Skydive from Start with one empty input box. Choose Check locally under Web & tools to check readiness without sending a task or using quota.

#### Task approval and quota

Status checks are the default. To run a task, choose Tasks and text, explicitly ask DSH to use Skydive, approve once and switch back within 12 seconds. Tasks can control the whole desktop and use ChatGPT quota. Choose Stop to interrupt.

<a id="v351-ja"></a>

### 日本語

#### 入力欄と会話のアクティビティ

入力欄のメニューで速度と回答の詳しさが重複する問題を修正しました。実行中のタスクも履歴もない場合は、アクティビティボタンを表示しません。

#### モデルの絞り込み

モデル名や ID で検索し、画像、音声、非表示で絞り込めます。絞り込みを解除しても表示設定は変わりません。「すべて表示」で全モデルを戻せます。

#### Windows Skydive のローカル確認

Windows のスタートから Skydive を開き、空の入力欄を 1 つだけ残します。「Web とツール」の「ローカルで確認」ではタスクを送信せず、利用枠を消費しません。

#### タスクの承認と利用枠

初期設定は状態確認のみです。「タスクとテキスト」を選び、DSH で Skydive の使用を明示して、1 回限りの承認後 12 秒以内に Skydive に戻ります。タスクはデスクトップ全体を操作でき、ChatGPT の利用枠を消費します。Stop で中止できます。

<a id="v351-es"></a>

### Español

#### Menú y actividad de la sesión

El menú ya no repite la velocidad ni el nivel de detalle. El botón de actividad se oculta cuando no hay tareas ni historial.

#### Filtros de modelos

Busca modelos por nombre o ID y filtra por imagen, audio o modelos ocultos. Quitar filtros conserva las preferencias. Mostrar todos vuelve a mostrar todos los modelos.

#### Comprobación local de Skydive en Windows

En Windows, abre Skydive desde Inicio con un solo campo vacío. En las herramientas web, usa Comprobar localmente para verificar el estado sin enviar tareas ni consumir cuota.

#### Autorización y cuota

Al principio solo se permite consultar el estado. Elige Tareas y texto, pide a DSH que use Skydive, autoriza una vez y vuelve en 12 segundos. La tarea puede controlar todo el escritorio y consume cuota de ChatGPT. Pulsa Stop para detenerla.

<a id="v351-fr"></a>

### Français

#### Menu et activité de la session

Le menu ne répète plus la vitesse et le niveau de détail. Le bouton d’activité disparaît en l’absence de tâche et d’historique.

#### Filtres des modèles

Recherchez les modèles par nom ou ID et filtrez par image, audio ou modèles masqués. Effacer les filtres conserve vos choix. Tout afficher rétablit tous les modèles.

#### Vérification locale de Skydive sous Windows

Sous Windows, ouvrez Skydive depuis le menu Démarrer avec un seul champ vide. Dans les outils web, choisissez Vérifier en local pour contrôler l’état sans envoyer de tâche ni consommer de quota.

#### Autorisation et quota

Par défaut, seul le contrôle de l’état est permis. Choisissez Tâches et texte, demandez à DSH d’utiliser Skydive, autorisez une fois et revenez sous 12 secondes. La tâche peut contrôler tout le bureau et utilise le quota ChatGPT. Cliquez sur Stop pour l’interrompre.

<a id="v351-de"></a>

### Deutsch

#### Eingabefeld und Sitzungsaktivität

Das Menü zeigt Geschwindigkeit und Antwortlänge nur einmal an. Ohne laufende Aufgabe und Verlauf bleibt die Aktivitätsschaltfläche ausgeblendet.

#### Modellfilter

Modelle nach Name oder ID suchen und nach Bild, Audio oder ausgeblendeten Modellen filtern. Filter löschen behält die Sichtbarkeit bei. Alle anzeigen blendet sämtliche Modelle ein.

#### Lokale Prüfung von Skydive unter Windows

Unter Windows Skydive über das Startmenü mit einem leeren Eingabefeld öffnen. Bei den Webtools lässt sich der Status mit „Lokal prüfen“ ohne Auftrag und Kontingentverbrauch prüfen.

#### Freigaben und Kontingent

Standardmäßig ist nur die Statusprüfung erlaubt. „Aufgaben und Text“ wählen, DSH ausdrücklich um Skydive bitten, einmal erlauben und innerhalb von 12 Sekunden zurückwechseln. Aufgaben können den gesamten Desktop steuern und verbrauchen ChatGPT-Kontingent. Mit Stop abbrechen.

<a id="v351-ru"></a>

### Русский

#### Меню и активность сеанса

Скорость и подробность ответа больше не дублируются в меню. Если нет текущих задач и истории, кнопка активности скрыта.

#### Фильтры моделей

Ищите модели по имени или ID и фильтруйте по поддержке изображений, звука или видимости. Сброс фильтров сохраняет настройки видимости. «Показать все» возвращает все модели.

#### Локальная проверка Skydive в Windows

В Windows откройте Skydive через меню «Пуск» и оставьте одно пустое поле ввода. В разделе веб-инструментов нажмите «Проверить локально». Проверка не отправляет задачу и не расходует квоту.

#### Подтверждение и квота

По умолчанию доступна только проверка состояния. Выберите «Задачи и текст», попросите DSH использовать Skydive, разрешите один раз и вернитесь в течение 12 секунд. Задача может управлять всем рабочим столом и расходует квоту ChatGPT. Для остановки нажмите Stop.

<a id="v351-pt"></a>

### Português

#### Menu e atividade da sessão

O menu deixou de repetir a velocidade e o nível de detalhe. O botão de atividade fica oculto quando não há tarefas nem histórico.

#### Filtros de modelos

Busque modelos por nome ou ID e filtre por imagem, áudio ou modelos ocultos. Limpar filtros preserva as preferências. Mostrar todos restaura a visibilidade de todos os modelos.

#### Verificação local do Skydive no Windows

No Windows, abra o Skydive pelo menu Iniciar e deixe um único campo vazio. Nas ferramentas da web, use Verificar localmente para conferir o estado sem enviar tarefas nem consumir cota.

#### Autorização e cota

Por padrão, só é possível consultar o estado. Selecione Tarefas e texto, peça ao DSH que use o Skydive, autorize uma vez e volte em até 12 segundos. A tarefa pode controlar toda a área de trabalho e consome cota do ChatGPT. Use Stop para interromper.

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
