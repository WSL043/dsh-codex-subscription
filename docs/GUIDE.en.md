# User guide

[Back to README](../README.en.md) · [简体中文](GUIDE.zh-CN.md)

## Find what you need

| I want to… | Where to start |
| --- | --- |
| Install, sign in again or diagnose an account error | [Install](../README.en.md#install) · [Sign-in and quota status](#sign-in-and-quota-status) |
| Show remaining quota or use a reset | [Composer quota](#composer-quota) · [Quota reset](#quota-reset) |
| Pick a search source or use a connected app | [Web search](#web-search) · [ChatGPT connectors](#connectors) · [Skydive](#skydive) |
| Change response speed or use Tab to fill a draft | [Codex speed](#codex-speed) · [Input predictions](#predictions) |
| Edit an image or draw on the canvas | [Images](#images) · [Sketch canvas](#sketch) |
| Pair a phone or start a voice conversation | [Phone remote control](#phone) · [Voice conversations](#voice) |
| Choose how long conversations are compacted | [Context compaction](#context-compaction) |

## Feature details

### Add instructions while a task is running

Use DSH’s native message queue: messages sent during generation can wait for the next turn. Where the host offers interjection, its shortcut delivers queued input at the next step of the current turn. This does not immediately rewrite a response already being generated.

<a id="voice"></a>

### Voice conversations (Beta)

Enable voice conversations, then use the voice button while the composer is empty. You can speak while the assistant is talking and end calls naturally with spoken farewells; the voice conversation can change direction while the DSH task keeps running. On Linux desktops, installing GStreamer WebRTC and PulseAudio/PipeWire dependencies enables direct native desktop calls via the bundled `native/linux-voice-helper.py`; if a native window does not support WebRTC, DSH offers to continue the same conversation in a browser.

When DSH needs you to choose or confirm, use the question card in the chat. Spoken numbers or labels do not submit a choice. If DSH replaces the composer with the question card, you can resume voice in the same chat after answering. Free-text questions can still be answered aloud.

On Desktop, DSH posts background results in chat while the voice conversation continues. Ask about the result whenever you want to discuss it.

Choosing a voice or changing the answer language plays a sample in that language. “Same as you speak” uses an English preview while the conversation still follows your spoken language. Voices without a sample are marked unavailable.

### GPT-Reserve (Experimental)

When the account’s official catalog advertises `gpt-reserve`, it appears at the end of the model picker as an experimental option. Availability and billing are determined by the service; a successful response does not confirm use of a separate reserve allowance. Even when ordinary Codex usage reaches 100%, the service may list `gpt-reserve` in the model catalog without returning a separate Reserve quota bucket. In that case, the composer treats Reserve quota as unknown and does not substitute ordinary Codex quota. An “allowed” response does not prove that a request was charged to Reserve.

### GPT-6 family and native audio input

GPT-6.3-Astra, GPT-6.2-Sol, GPT-6.1-Sol, GPT-6.1-Terra, GPT-6-Sol, and GPT-6-Luna are discovered automatically from the current account's Codex model catalog, so no model ID needs to be added manually; models do not appear before the account gets access (see [OpenAI's Codex model guidance](https://learn.chatgpt.com/docs/models)). Astra balances long-horizon agentic work and multimodal input, Sol and Terra suit complex coding and engineering, and Luna suits focused, high-volume tasks. Extended context limits and Fast / Ultrafast availability follow the account catalog; models marked for retirement show their retirement date next to the model name without switching your selection automatically.

When the account catalog advertises `audio` input for a model (such as GPT-6.3-Astra), you can attach `.wav`, `.mp3`, `.m4a`, `.ogg`, `.opus`, or `.webm` audio files directly in a conversation as native `input_audio` (up to 50 MiB per file and 50 MiB total across up to 8 audio files per request). For models using the `Responses-Lite` pipeline or lacking `original` image detail support, the plugin automatically upgrades rejected `low` input image detail to `auto` and downgrades unsupported `original` detail to `high`.

### Model-aware context budget

**Model-aware context** follows the model directory. Refreshes do not overwrite an unsaved draft.

When the official model catalog exposes GPT-6 Astra (272,000-token default window) or GPT-6.2-Sol / GPT-6.1-Sol / GPT-6.1-Terra (500,000-token default window) and other GPT-6 family models, Standard preserves the catalog window, Extended uses up to 872,000 tokens, and Custom accepts 128,000–872,000 tokens. This ceiling follows the audited official Codex model catalog rather than the public API's total context capacity. These settings only adjust DSH's local context budget; they do not grant model access or guarantee an account's server-side capacity. Actual availability remains subject to the service.

### Default model

Choose the model a new conversation opens with under **Settings → Codex subscription → Models → Default model**. It writes DSH's own default-model setting, the same one a model switch inside a chat writes: every conversation created afterwards uses it, and switching to another model in a chat (including a non-subscription one) is reflected here as **Follow DSH default**.

Choose **Restore DSH default** in the menu to clear the saved selection in this profile and use its inherited default. Existing conversations are unchanged; this does not recover a personal selection that was previously overwritten. Restoration remains available without a model catalog when the native DSH configuration editor supports it; unsupported hosts disable the action.

<a id="sign-in-and-quota-status"></a>

### Sign-in and quota status

Automatic account switching is **off by default**. With multiple ChatGPT accounts saved, you can inspect remaining quota across saved accounts in parallel on the Start tab without switching the active account, and enable **Switch accounts on failure** to recover after quota exhaustion or repeated capacity errors. It changes the active account for future requests in all conversations while ongoing requests can finish. Each step has at most three recovery retries, including at most one retry on the same account; exhausted recovery ends with the original error.

The quota card displays backend-reported short and weekly windows (including ChatPass weekly windows), separate quota buckets (such as Spark), extra Credits (with expiry notices), monthly spending caps denominated in Credits or USD, and device or subscription restriction diagnostics. When **Retry after quota reset** is enabled, turns wait automatically whenever every exhausted window (including an imminent weekly window) resets within the six-hour wait cap; when a monthly spending cap (`spend_control`) is reached or any exhausted window resets beyond the cap, reset waiting is skipped rather than parking indefinitely.

| What you see in **Settings → Codex → Start** | What to do |
| --- | --- |
| **Not signed in** | Use the browser or device-code sign-in. |
| **Sign-in expired** | Use **Sign in again** on that saved account. |
| **Could not verify sign-in** or quota could not be updated | The check did not finish successfully. Try **Refresh** under **Subscription quota** after checking your connection. |
| A quota percentage with an earlier fetch time | The value is from the last successful read. Refresh before relying on it, especially after the reset time. |

#### Account proxy isolation

Expand **Account proxy isolation** at the bottom of the Account card under **Settings → Codex → Start** to assign standard `http://` or `https://` upstream proxies for the plugin default route and each saved ChatGPT account (with a primary proxy and an optional backup proxy per account):

- **Strict fail-closed isolation**: Any account with a bound proxy routes its model requests, OAuth token refreshes, concurrent background quota reads, connectors, voice, remote control, and native Codex subtasks exclusively through its own proxy candidates. Failover to the backup proxy happens only on transport/CONNECT errors (never on OpenAI HTTP 4xx/5xx responses), and traffic never silently falls back to the host IP, OS proxy, environment proxy, or another account's proxy.
- **Per-account connection pool isolation**: Model SSE/HTTP2 proxy pools are keyed per account so distinct accounts never share a TCP/TLS/HTTP2 socket even when pointing to the same upstream proxy URL. Saving, clearing, or switching accounts drains active pools cleanly.
- **Profile-scoped & credential-masked**: Settings are stored per DSH profile in `state/codex-subscription/account-proxies.json` (`0600`). Embedded proxy passwords are masked across RPC, UI, and logs, account proxy bindings are removed automatically when an account is removed, and clearing all fields restores the default environment/OS proxy behavior.

<a id="composer-quota"></a>

### Composer quota

Quota groups follow backend-provided data; missing limits are not invented.

When a reset time is known, the plugin shows a countdown next to it by default. The countdown uses your device clock and makes no extra requests. To hide it, turn off **Show time until quota reset** under **Start → Quota display and alerts**.

**Phone & more → Date and time format** applies throughout the plugin. The default is **Follow language**. Changing the format keeps your local time zone.

When **Start → Quota display and alerts → Switch accounts on failure** is enabled, you can also configure **Switch at quota usage** (`0` to disable, off by default; `1–99` to proactively switch after a completed turn once any ordinary Codex quota window reaches that used percentage, targeting the available signed-in account with the lowest known fresh usage strictly below the threshold). It reuses quota data already returned by existing requests and inference response headers without extra polling; if no suitable account is known, the current account stays active and normal exhaustion failover remains in place.

Live example: GPT-6-Astra with Max (the highest reasoning level) and Fast mode (lightning icon), with remaining quota visible on the left.

Choose Off, Percent, Progress bar, or Beta Runway under Account. When a five-hour window exists, the composer shows that window only; the popover retains all windows. A weekly-only display omits the week label and uses compact durations such as `36% · ≈10h–12h`.

Runway uses official observations from the recent two hours, including unchanged readings. Repeated boundary crossings can refine the rate interval when the assumptions hold; insufficient evidence or changing intensity falls back to a conservative estimate. It remains Beta and is not a guarantee of working time. History is bounded and stored locally; resets, long gaps or disabling the feature restart calibration.
Spark keeps its independent quota. The plugin does not invent five-hour limits, Credits, or spending caps that the service did not return.

<a id="web-search"></a>

### Web search

Under **Settings → Codex → Web & tools**, **Search source** finds pages and **Webpage reading source** opens a URL to retrieve its content. The two settings are independent.

On hosts that expose the shared provider settings, the search control edits the same search selection as **Plugins → Web search and fetch**. Webpage reading is independent of search. Search mode and domain filters apply to Codex subscription searches.

- **Auto** prefers subscription search for Codex models and DSH search for other models. It tries the other source only when sign-in or a key is missing, or the preferred service is unavailable.
- **DeepSeek (Legacy)** uses DeepSeek's model-side search. Only DeepSeek model tokens are billed. **DeepSeek Search API** costs CNY 5 per 1,000 successful searches. Older hosts show **DSH** and use its configured provider. [DeepSeek pricing](https://api-docs.deepseek.com/zh-cn/guides/search/#计费)
- **Codex** uses subscription search with Live, Indexed, Cached, or Disabled modes plus optional allowed-domain filtering. With subscription features for other models turned off, non-Codex conversations use native DSH search.

#### Ordered webpage reading

Available from plugin **3.2.36**. The supported Node.js and DSH versions are defined by `engines.node` and `engines.dsh` in the [plugin manifest](../package.json).

- **Webpage reading source** is a separate section. Its numbered rows select atomic sources registered by the host, such as **HTTP**, **DeepSeek Fetch API** and **Codex**; the composite providers themselves are excluded. Sources are tried in order until one succeeds; unlisted sources are never used. Some sources may charge fees; menu details explain known sources. Missing or unavailable sources, recoverable service or network errors, non-success HTTP responses and empty bodies move on to the next source; cancellation, permission denial or other non-recoverable errors end the entire chain.
- The first row must select a source and never offers Stop. On existing rows, choosing a source already used swaps positions; choosing an unused source replaces that row. Stop on any later row removes it and the entire old tail. The final Stop row only offers unused sources to append. Once all sources are used, there is no append row. Each edit saves the whole order; ordinary save failures roll back. If partial writes cannot be restored or the saved state is uncertain, editing pauses until you refresh settings as prompted and try again.
- Newly registered sources only become candidates; they are never added automatically. Missing or unavailable selections retain their positions with a warning so you can correct them. An empty catalog has an explicit empty state. Unsupported or read-only hosts show a notice and cannot edit the order.
- Search stays independent. The chain's source order is configured in its own Codex settings section, not through the old shared reader dropdown or fixed Codex → DSH combination. To use only one source, keep the first row; if further sources are already selected, choose Stop on the second row to remove them. If search returns links without page text, check whether the sources in your order can access the URL. An error is reported if all sources fail.

<a id="connectors"></a>

### ChatGPT connectors

Set **ChatGPT connectors** under Web & tools to Read-only, Write after asking or Write directly, and every DSH model (DeepSeek included) gains three tools: `chatgpt_connectors_search` finds tools in the apps you connected in ChatGPT, `chatgpt_connectors_describe` shows their arguments, and `chatgpt_connectors_call` runs one. Apps such as GitHub, Gmail, Google Drive and Google Calendar work as far as your account has them connected.

Under **Use account**, the default follows the current Codex sign-in. You can instead pin a saved ChatGPT account for connectors without changing the model account. All access modes apply to the selected connector account. Writes use that account's app permissions, and a missing or unauthorized account does not fall back to the active one. Connector results can enter the current model's context and DSH conversation history, including when the model uses a different account. Pin an account only if those data flows are allowed.

- **Read-only** runs only tools the app marks read-only (search mail, read files, look up pull requests).
- **Write after asking** requires DSH approval before changing data. If no prompt appears, open the current session's permission menu in the composer or run `/permission`. On the standard DSH profile, **Workspace Write** allows prompts and **Full access** disables them. A change runs only after approval.
- **Write directly** runs the same changing calls immediately with no approval; a mistake cannot be undone. Use it only when you trust the model and the task.
- What an app returns is third-party content and models are told not to follow instructions inside it. Account, safety and plugin-management tools of ChatGPT are not exposed.
- Connect the apps in ChatGPT first. Off by default; the tool list is cached for 10 minutes.

<a id="skydive"></a>

### Skydive on Mac (Beta)

This optional first-party bridge uses [Skydive in ChatGPT for Mac](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac), not a Codex subtask. It controls the **Mac running DSH**, even when you connect from another device. The ChatGPT desktop account supplies access and quota, not the account selected in this plugin.

1. On macOS 26 or later, check that your plan and region support Skydive. Open Skydive from ChatGPT, complete its permission prompts, switch to typing, and keep one idle instance open.
2. Ensure Xcode Command Line Tools (`xcode-select --install`) are available on the host Mac. No third-party CLI or Homebrew package is required: when first used, the plugin compiles its bundled `native/macos-skydive-helper.swift` locally into an owner-only (`0700`) cache directory and verifies the official OpenAI Apple code signature (`com.openai.sky.dive`, Team ID `2DC432GLL2`) before interacting with Skydive.
3. Enable **Settings → Codex → Web & tools → Skydive** (off by default). For DeepSeek and other non-Codex models, the switch above it must also be on. Ask the agent to check `chatgpt_skydive` with `action: "status"`. If unavailable, grant Accessibility and Screen Recording permissions to the host process running DSH and to Skydive.
4. Try “Use Skydive to calculate 246 + 137 in Calculator and return a window screenshot (`com.apple.calculator`).” Review the exact task before approving it in DSH. Without a one-time approval, no task is sent.

`run` requests a short OCR reply. `frame` imports a bounded app-window PNG into DSH attachments and deletes its temporary capture file immediately afterwards; the bundle ID only limits the screenshot, **not desktop control**. Skydive can see and control the entire desktop. Hide sensitive windows and keep secrets out of tasks: arguments can be visible to local processes, and tasks and results enter DSH history and the current model’s context.

Check the actual result: OCR can be wrong and a screenshot may show another window of the app. Cancelling the DSH call, disabling the switch, timing out, or calling `chatgpt_skydive` with `action: "stop"` automatically asks Skydive to stop via its Session menu, and you can always click **Stop** directly in Skydive. Inspect the desktop before trying again.

### Skydive on Windows (Beta)

1. Open Skydive in ChatGPT on the Windows computer running DSH and complete desktop setup. The plugin compiles its bundled helper with local .NET tools. Enable Skydive under **Settings → Codex → Web & tools** and start in status-only mode to check the app and window.
2. Choose text tasks or window capture only when needed. Review each request. Within 12 seconds of approval, bring the empty Skydive input to the foreground. Capture requires a single matching window. This limits the screenshot area only. The task can operate the entire desktop and consume the desktop ChatGPT account’s quota.
3. Text replies depend on Windows accessibility information. When delivery is unclear, check Skydive before retrying. If cancellation is unconfirmed, stop the task manually on the desktop. Turning off the switch resets access to status-only for the next use.

### Working with v3.5.1

- The composer menu no longer repeats speed and verbosity. The activity button stays hidden in idle sessions with no activity to show.
- Search models by name or ID and filter by image support, audio support or hidden status. Clear filters preserves visibility preferences. Show all restores every model.
- On Windows, open Skydive from Start with one empty input box. Choose Check locally under Web & tools to check readiness without sending a task or using quota.
- Status checks are the default. To run a task, choose Tasks and text, explicitly ask DSH to use Skydive, approve once and switch back within 12 seconds. Tasks can control the whole desktop and use ChatGPT quota. Choose Stop to interrupt.
- Under **Models**, set a default reasoning level separately from the choices visible in the composer. Open the activity panel for subtask status, quota waits and interruptions. If output already arrived, check completed actions before retrying.
- In the image viewer, open **More** and choose the reference order. The base stays first. Drag the other images or use the arrow buttons. Add the batch to the composer and review the instructions before sending. Resolve existing attachments or mentions first.
- [All changes and fixes](../CHANGELOG.md#v351-en)

### Usage overview

Under the quota card, "Usage overview" shows the official usage statistics: lifetime tokens, busiest day, current and longest streak, conversations, most used reasoning level, fast mode share, longest turn, and a half-year heatmap of daily token use (darker is busier, hover for the day's number). Only the numbers are read, never the profile picture or user name; it loads when expanded and is cached for 30 minutes.

### Where the allowance went

Under the quota card, "Where the allowance went" shows how each period's allowance was spent (switching between Weekly and 5-hour tabs when the service returns both window histories): by model, by surface (desktop app, VS Code, JetBrains, GitHub, and so on), by source (your chats, subtasks, guardian review, memory upkeep, and so on) and by trigger, as a percentage of that period's allowance. It comes from the official usage report, so only periods that have been counted show a split, usually a day or two late; accounts without the report do not show the section. It is read only when you expand it and does not affect normal quota refreshes.

<a id="quota-reset"></a>

### Safe quota reset

If ChatGPT reports available quota resets, Settings shows each one in its own compact row with its disclosed name and expiry.
You may deliberately try it before a quota reaches 100%, which is useful for a reset nearing expiry. ChatGPT still
decides whether a window needs resetting and may return **nothing to reset** without spending the reset. The final
action requires an acknowledgement checkbox and five-second cooldown. Cancel never consumes a reset, rapid repeated
clicks are single-flight, and an uncertain network result is never retried automatically.

<a id="images"></a>

### Image generation and editing

A basic viewer derived from `dsh-image-viewer` is now built in, with no extra installation required. Plugin-generated image cards use the built-in viewer to keep annotation and continue-editing actions available. You can zoom, pan, fit, add region notes, and download the image. The standard **Download** action retrieves the permission- and integrity-checked exact original by default; only legacy sessions without an exact original fall back to the conversation preview.

New and edited images return the exact original path on the current DSH host in the tool result, so a model or Agent can read or copy the file. The path is on the host running DSH, not a browser download link; original downloads remain session-authorized. Uninstalling the plugin does not delete generated originals.

Use the built-in viewer's official actions for **Remove background**, **Erase** (mask brushing), and **Resize** (`1:1` / `3:4` / `9:16` / `4:3` / `16:9`), or use **Annotate** to add numbered region notes (press **Enter** to save a note or **Shift+Enter** for a new line). Closing the viewer preserves the notes for the current DSH page session. **Add to composer** attaches the image, mask, or numbered reference with notes into a draft; when using numbered pins, every marker needs a note before the draft can be prepared. Review the draft and send it when ready.

A new image request does not silently include earlier images. GPT Image 2 is used by default, and Image 2.5 and 2.6 Flare and Sunburst are available as experimental request options (open tool result details to see the requested model and any service-reported model). For an animation (either from text or guided by static reference images), explicitly ask for an animated GIF; if the subscription service returns an animation, open its preview to play it and download the original (if your connection does not yet have GIF access, you can try [ChatGPT Images](https://chatgpt.com/images) separately). Detailed text, exact composition, or repeated-character consistency may still need another pass.

<a id="sketch"></a>

### Sketch canvas (Beta)

Use the composer pen button for manual drawing. Selecting `@sketch` only inserts the Agent entry into the composer; the Agent opens the board after you send your drawing request. You can also choose Open in sketch from an enhanced image preview. Attachment intake and removal use the native DSH component.

Sketch supports local drafts, image layers, aspect ratios, three brushes (solid ink, grainy pencil and translucent highlighter), lines and shapes, two erasers, undo/redo, pan/zoom and configurable shortcuts. Smoothing processes a completed stroke only after release. Up to 20 drafts stay in the current browser; attaching a sketch never sends it automatically. Its image panel manages only the current sketch, not the conversation library.

The board supports editable shapes and text, native curves, and a side control for size/opacity. During Agent drawing, you can view, zoom, close the panel or stop drawing; manual edits unlock when it finishes. Automatic completion previews are off by default and can be enabled under Images & sketch. Drawing continues when you switch conversations, and multiple conversations can draw independently. Each board keeps its document, history and run state when you return. Save your draft before a full-page reload or exit.

**Sketch to image**: draw, click Attach, describe the desired result in the composer, then send; the sketch is the reference image and the composition is kept.

**Agent drawing from a reference**: attach the reference and send `@sketch` plus a request. The agent first puts the reference on the board as a hidden layer with `reference`, then draws in stages; every batch reports how the error changed, and it can compare side by side, read a difference heat map, zoom into a region, measure colours and edge positions, and undo. The board's Replay redraws the process stroke by stroke and can record it as a video (previewed first, saved only when you click Save video). Measured comparisons are in the README's "Agent drawing example: whale girl", and the log is in [Drawing experiments](archive/sketch-drawing-experiments.md). The agent prefers the SVG command to draw a whole stage at once; the import still produces editable native strokes.

<a id="predictions"></a>

### Input predictions (Beta)

Enable **Input predictions** under **Settings → Codex subscription → Models**. The feature is off by default. The plugin checks the account's current Codex model catalog and backend prediction configuration (including dedicated `prediction_model` overrides, `prompt_with_schema`, prediction reasoning effort, and `live_sample_rate` sampling) for the selected model. OpenAI lists supported models for its desktop app in [Composer predictions in Codex](https://help.openai.com/en/articles/20001601-composer-predictions-in-codex).

After a completed reply, an empty draft can receive a suggested next message based on the current conversation text. Focus the composer to see the grey suggestion; Tab inserts it as an editable, undoable draft without sending. Briefly losing focus preserves the same request and result. Editing the draft, switching conversations or accounts, or disabling predictions invalidates the old suggestion. The model may return no suggestion.

If you undo or clear an accepted draft without sending, the empty composer shows the same cached suggestion without another model request. Only one suggestion for the current context is retained, for up to five minutes; changing models, conversations, accounts or turns invalidates it.

[OpenAI states](https://learn.chatgpt.com/docs/features/composer-predictions) that generating predictions in official Codex does not count toward usage limits or consume credits; sending an accepted prediction is metered normally. DSH makes additional prediction requests, and the same exemption for this third-party integration is unconfirmed, so the plugin does not promise free predictions. Predictions neither retrieve other conversations nor run tools.

<a id="codex-speed"></a>

### Codex speed

Choose speed, output verbosity, up to 1,500 characters of custom instructions, and reasoning summary detail under **Settings → Codex subscription → Models** (also adjustable with session approval via `codex_subscription_preferences`). When supported by the selected model, you can also adjust speed and output detail per conversation directly inside the composer's model menu. Fast mode prioritizes requests and can use more quota or Credits. [OpenAI Codex Speed documentation](https://learn.chatgpt.com/docs/agent-configuration/speed).

The legacy full-replacement composer model picker has been retired. The subscription plugin adds speed and output detail exclusively through DSH's native model menu extension slots (`conversation.input.model.options` and `conversation.input.model.label`), preserving DSH's Agent Teams control and native model badges without conflicting with third-party themes or extensions. Fast mode displays the inline lightning icon when the menu renders DSH's label slot and no other extension owns that label; speed and output detail remain available in subscription settings whenever a custom menu omits host extension slots.

Under **Settings → Codex subscription → Models → Composer speed shortcut**, choose **Lightning**, **On hover**, or **Speed name** for one-click switching between Standard and Fast. The shortcut appears for supported Codex models and defaults to **Off**.

**Ultrafast (Beta).** The speed setting offers “Ultrafast” only when the current account's catalog lists an `ultrafast` tier for that model (at the developer event: GPT-6 Astra on Pro 500 only). If you chose Ultrafast and switch to a model without it, requests go out on the standard tier; the plugin never substitutes Fast for you. It is the fastest tier and uses allowance and Credits faster. It stays Beta because it has not been run on a Pro 500 account yet.

### Ultra proactive delegation

Supported models offer **Ultra** in the composer's reasoning-effort menu. You can also choose it under **Settings → Codex subscription → Models → Default reasoning effort**. Availability depends on the current account's model catalog, the host's runtime-context and tool-policy services, and a usable native subagent tool in the selected Agent preset. The option is hidden when these requirements are not met. With Ultra selected as the default, unsupported models still use their own default reasoning effort.

Ultra is a **DSH proactive delegation preset**: it uses the native reasoning effort resolved from the account's model catalog and guides the model to delegate suitable independent work to native subagents. Real-account acceptance for GPT-6.1-Sol used `xhigh`; the effective effort depends on the catalog, and the literal value `ultra` is never sent as `reasoning.effort`. Simple tasks can still run directly, so selecting Ultra does not guarantee a subagent on every request. Additional subtasks can increase usage and completion time.

Subagents retain DSH's existing approvals, sandbox, concurrency and depth limits, and cancellation controls. Ultra grants no additional permissions and does not install components or change Agent presets automatically. Switching to an ordinary effort removes the Ultra delegation policy from subsequent requests; restoring a session rechecks capabilities and the current request's permissions.

**Acceptance coverage:** real-account tests on the full DSH **0.2.1-rc.3** host verified GPT-6.1-Sol completing a native subtask, cancellation, restoring Ultra and switching back to High. Selecting Ultra in the iPhone menu has not yet been confirmed on the device. This is a DSH execution preset, not a claim to reproduce the official client's entire orchestration.

### Persistent mode (experimental)

Choose **Persistent** in the conversation’s reasoning menu when the account catalog offers `persistent` for GPT-6.3 Astra. Select an ordinary effort to turn it off. The phone protocol can list and select it, but does not save it as the default for new chats. Long tasks may consume substantially more quota.

The root conversation is encouraged to continue, verify and improve in-scope work. Its model-visible budget is typically 24 hours, renewed on the first request after 12 hours according to the catalog. This does not extend host timeouts, bypass approvals, start another turn or schedule a job. Where available, `codex_sleep` wakes on incoming input; calls through `run_code` remain subject to its outer timeout. Subagents (including Codex independent subtasks spawned from a Persistent root conversation, which automatically fall back to a supported ordinary child reasoning effort), titles and compaction calls do not run in Persistent mode.

<a id="phone"></a>

### Phone and Codex Desktop remote control (Beta)

Turn it on under **Settings → Codex → Phone & more → Phone remote control**. Click **Show pairing code**, then scan the QR code or enter the manual code in Codex in the ChatGPT mobile app, or enter the pairing code in Codex Desktop under **Settings → Connections → Control other devices**. After pairing, select this computer in the client. Settings show paired devices and active connections separately. The pairing code disappears after use.

To reconnect an already paired phone, open Codex in the ChatGPT app and select this computer.

- From the phone you can browse history, start and continue conversations, interrupt, queue, fork, archive and unarchive conversations, and switch model (including DeepSeek and other third-party models), reasoning level and permissions (workspace write / full access).
- DSH workspaces appear as projects on the phone, and a new chat can start in one; usage limits, plan and context usage are shown too.
- Replies appear as they are written; commands, file edits (with diffs), the task list and generated images use the phone's native views.
- You can send photos from the phone (with or without text) when the selected model reads images, and the folder picker browses real folders on the computer.
- On the phone, `@` searches files in the conversation's folder and `/` picks a DSH skill.
- Conversations can be searched by title (and by message text when DSH has its message index on), keywords can be found inside an opened conversation and jumped to, and the phone's usage page shows your Codex lifetime usage and daily heatmap.
- The changes view works: the phone's requests run only inside the conversation's folder, and only a short list of read-only git commands (status, diff, log, ...) is allowed; everything else is refused.
- After a dropped connection, what the phone has not acknowledged is sent again on reconnect; a half-dead connection (sleep, network switch) is noticed within about a minute and reconnected.
- Settings lists the paired phones and lets you remove any of them.
- When DSH needs a tool approval or asks you a question, the phone shows the choices; if the phone dropped, reopening the conversation within two minutes asks again, otherwise the computer handles it.
- Model errors (missing key, exhausted quota, ...) are shown on the phone.
- Only a host identifier is stored locally; pairing credentials are never written to disk, and turning the switch off disconnects.
- This feature is a third-party host compatibility layer built on the Codex Remote Control protocol and uses OpenAI's remote connection service. Connecting DSH as a third-party host is not something OpenAI has explicitly committed to support and may be affected by later service updates, hence Beta. It does not mean OpenAI has certified or endorsed it. For safety the phone cannot run arbitrary commands on the computer, only the read-only git described above.

<a id="reuse-cache-when-changing-effort"></a>

### Reuse cache when changing effort

For GPT-6.2 and later, reusable system instructions are automatically sent as a leading `developer` message in Responses `input`, rather than uncached top-level `instructions`. No switch is needed. Newer pi-ai versions that already use this layout are preserved. Editable custom preferences and request-scoped instructions supplied by middleware remain separate, so editing preferences does not rewrite the cached system prefix or replay items. After upgrading an existing conversation, the first request can establish a new prefix and lose earlier cache or reasoning reuse; later requests reuse the new layout. Cache hits still depend on the server and an unchanged prefix. See [OpenAI's caching guide](https://developers.openai.com/api/docs/guides/prompt-caching).

Public API cache controls are not necessarily accepted by the ChatGPT subscription endpoint. The plugin does not add `prompt_cache_options` or explicit cache breakpoints; these are separate from moving reusable instructions into the cacheable input.

**Reuse cache when changing effort** is under **Settings → Codex → Models → Advanced**. It is on by default and can be turned off; saved Off choices are preserved. It applies only to standard, single-agent models explicitly supported by the current account catalog; support is never inferred from model names. Ordinary prompt caching is automatic and still works when this switch is off.

The request-level `reasoning.effort` stays at the current context window's initial value. Changes are recorded as `configuration_update` items in new history and replayed in their original positions. This can reduce cache invalidation when switching effort; it does not guarantee cache hits, faster replies or quota savings. The response-level effort can still report the initial value.

- **Cloud auto-compaction and Unlimited retries disable this feature.** The UI explains the conflict; your compaction, retry, authentication, connection and cache-key settings are never changed automatically.
- Successful responses save small, text-free state alongside DSH's existing replay metadata for restart, resume and forks. Successful local compaction changes the prefix; after checking DSH's committed history replacement, the plugin establishes a fresh baseline at the selected effort. Failed compaction keeps the previous state.
- Enabling an existing chat or returning to a supported model establishes a baseline only when the complete input matches DSH's native session history. The first request may lose the old cache. Unverifiable history, unsupported models, account changes and resource limits use ordinary requests with your selected effort.
- The same-process pending state freezes an already dispatched input even if it fails or is cancelled. Selecting a different effort for that exact retry reports an error; keep its original effort or send a new message. Failed attempts have no durable successful-response checkpoint, so preserving their cache prefix across a process restart or plugin reload is not guaranteed.
- Disabling restores ordinary requests without retrofitting updates into old logs. Update history is never sent to `/responses/compact`. Pro, multi-agent, automatic truncation and automatic compaction are not supported.
- The feature is bounded to 20,000 input items, 16 MiB of fingerprinted input/envelope data, 128 updates and 256 active/pending sessions. Boundary or history validation failures stop preservation, not your selected reasoning effort.

This uses configuration updates documented in OpenAI's [reasoning guide](https://developers.openai.com/api/docs/guides/reasoning); see [prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching) for cache requirements. Support follows the current account catalog and actual responses. Backend parameter rejections are surfaced, never retried with an old effort or an API key.

<a id="context-compaction"></a>

### Choose a context compaction mode

Choose the mode under **Settings → Codex → Models → Advanced → Cloud compaction**. SSE is the standard connection mode.

| What you want | Recommended setup | What happens to history |
| --- | --- | --- |
| Let DSH manage long conversations | Leave **Cloud compaction** off (default). | DSH replaces an older range with a text summary and can retain recent turns. Reasoning items from the replaced range leave the request. On GPT-6.2 Sol, a changed prefix can also cause the server to drop recent reasoning items that DSH still sends. |
| Prefer Codex server checkpoints | Enable **Cloud compaction (Beta)** and exclude these conversations from third-party summarization. | The plugin uses SSE and replays the encrypted checkpoint returned by Codex. DSH keeps its own history and can still compact it locally. If that rewrites the checkpoint's prefix, the plugin sends the DSH summary and builds a fresh checkpoint when the server next returns one. |
| Use billion-context for compression | Leave **Cloud compaction** off, select SSE, and follow the [billion-context setup](#dedicated-codex-sse-proxy). | The proxy rewrites history before it reaches the server. This may remove some reasoning items during forwarding, and the server may drop others when their prefix has changed. |

Prompt cache hits and a coherent reply measure different things from reasoning-item replay. The subscription SSE responses in [#264](https://github.com/WSL043/dsh-codex-subscription/issues/264) reported reasoning-item removals as `prefix_mismatch` after DSH and billion-context compression. An empty `input_transformations` array means the server reported no removals. Internal reasoning use is not observable from that field. In the combined cloud and DSH test, the plugin discarded the stale checkpoint, then replayed its replacement on the following turn.

### Dedicated Codex SSE proxy

For an advanced network setup, set `DSH_CODEX_SSE_PROXY` to a trusted HTTP or HTTPS CONNECT proxy, such as `http://127.0.0.1:8787`, in the environment that launches DSH. Restart DSH after changing it. When set, it takes precedence over the general proxy and `NO_PROXY` for Codex model SSE. An invalid or unreachable proxy fails the affected request.

Sign-in, usage, phone remote control, and WebSocket keep their existing routes. Normally leave the variable unset: model SSE follows the host/SDK fetch middleware, with the ordinary proxy applied below fetch. A middleware's local handoff is not sent through the external proxy. If that middleware forwards through another process, that process owns its upstream proxy settings; a successful local handoff does not prove which upstream exit it used. The explicit variable selects a dedicated transport instead of this normal fetch chain. If a local proxy inspects TLS, configure its CA using the proxy’s instructions.

For billion-context compression, use subscription plugin **3.2.14 or later**, enable billion-context, select **SSE**, and leave `DSH_CODEX_SSE_PROXY` unset. If billion-context needs to discover the Windows system proxy for its upstream connection, set its upstream proxy mode to `auto` and make sure its running proxy has loaded the setting. Check billion-context's log for a model request and a compression block for the affected conversation. A successful response or an available `acp_status` tool alone does not confirm compression. See [#254](https://github.com/WSL043/dsh-codex-subscription/issues/254) for the tested configuration.


### Advanced experiments

Opt in under **Models → Advanced**. SSE and DSH subtasks remain the defaults:

- Set **Input image detail** under **Settings → Codex subscription → Models**. It defaults to Auto; higher detail uses more input tokens.
- Set **Stream inactivity timeout** in the same area (default: 10 minutes). It limits time without streamed data, not the overall response duration; lower values may interrupt slow but valid reasoning and hand the request to DSH retry handling.
- **WebSocket** reuses connections and eligible context transfers. Failed handshakes can fall back to SSE; interrupted responses surface an error without automatic replay. Applies to the next request, does not expand context limits, and is not guaranteed to be faster.
- **Codex independent subtasks** reuse your subscription login and the official DSH Codex provider. Prepare the optional runtime as described below. Subtasks inherit the current subscription model and workspace permissions by default. Turn on model selection under Plugins → Subagent, tick the allowed models and start a new session to specify the child model and reasoning effort in chat. Non-subscription sessions must explicitly select a subscription model. Shared-context subtasks remain with DSH. A Codex subtask gets the workspace tools only: the apps connected to your ChatGPT account (calendar, site deploys and so on), plugin installs and browser or computer control are switched off, because the subtask runs with automatic approval.

<a id="codex-subtask-runtime"></a>

## Optional Codex subtask runtime

### Installation, disabling and removal

Subscription chat, images, and native DSH subtasks do not need Codex CLI. Only **Codex independent subtasks (Beta)** require the optional official runtime. The plugin never downloads it in the background.

Install **Codex Subagent** from the official entries in DSH's **Plugins** page. If you only use it with your subscription, switch the official entry off after installation to leave the package installed and its standalone tool disabled.

Then choose **Codex (subscription)** in **Settings → Codex → Web & tools → Independent subtasks**. The plugin reuses a compatible CLI bundled with the official component and follows its updates without requiring a second installation. If an existing profile-owned `dsh-codex-subtask-cli` is newer, it is retained. Subscription login and saved child defaults stay in DSH.

On Windows, the child CLI prefers Codex's MXC sandbox when the CLI, device and policy support it. Otherwise it needs Codex's configured legacy Windows sandbox. Subtasks retain the DSH session's file policy; the plugin does not fall back to unrestricted execution when sandbox setup is unavailable.

### Manual installation and offline preparation

Use the same profile as the subscription plugin. Install the official component matching the DSH host version; do not substitute `@next`. For example, on DSH `0.3.0-rc.3`:

```sh
dsh plugin --profile web add @deepseek-ai/dsh-subagent-codex@0.3.0-rc.3
```

If the bundled CLI is unavailable or too old for the required sandbox, use **Prepare CLI** if shown, or install the latest stable CLI explicitly. Windows requires at least `0.167.0`; the minimum on other platforms is `0.153.4`:

```sh
dsh plugin --profile web add dsh-codex-subtask-cli@npm:@openai/codex@latest --save-exact --ignore-scripts
```

This saves an exact version in the profile; startup never downloads an update. The CLI alias is a plain dependency, not a plugin to enable. Restart afterwards. The actual executable version and app-server transport are checked before a child starts. Offline preparation requires a complete runtime installed and verified on the target OS and architecture; copying only the subscription plugin or Codex launcher is insufficient. Model requests still need connectivity.

### When you no longer need it

To stop using the subscription for subtasks, choose **DSH** under **Independent subtasks**. After any running child finishes, remove **Codex Subagent** from DSH's Plugins page if you no longer use it. To remove the subscription-only CLI as well, run the command below with the corresponding profile, then restart DSH.

```sh
dsh plugin --profile web remove dsh-codex-subtask-cli
```

Subscription chat, image generation and native DSH subtasks work without these optional components.

### Storage and cleanup

Uninstalling does not clear shared package caches or guarantee a fixed amount of reclaimed space. DSH or Portable manages those caches centrally; this plugin does not delete shared directories. Sketches, conversation history, generated originals and sign-in data are not package caches. Use their respective management controls when you want to remove them.

**Phone & more → Storage and cache** displays the quota forecast cache size and lets you confirm clearing its local history. New samples are required afterwards. After reproducing a problem, use **Phone & more → Support diagnostics → Create report** to copy or download a JSON report with recent operation outcomes, available connection evidence and host extension slots. For a startup failure, include the startup error in the bug report. The recorded fetch path describes where the subscription plugin handed off the request. Check any third-party middleware's own diagnostics to verify what it did after handoff.
