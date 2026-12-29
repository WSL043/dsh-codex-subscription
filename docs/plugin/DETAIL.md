Sign in to ChatGPT under **Start** below, then choose a Codex model in the conversation composer. This page shares its configuration with **Settings → Codex Subscription**.

### Features and where to find them

- **Start** — Manage signed-in accounts (with parallel quota view and optional failover), check remaining quota, Credits or USD spend caps, reset times and forecasts, and configure quota display in the composer.
- **Models** — Choose visible models, reasoning effort (including Ultra and Persistent where supported), response speed, answer detail, custom instructions, and native composer menu extensions.
- **Web & tools** — Choose search and ordered page-reading providers, configure ChatGPT connectors (with optional pinned account), enable Skydive on Mac and Windows, and select how subtasks run.
- **Create** — Generate or edit images using chat attachments and readable local files as references, use built-in viewer actions (Remove background, Erase mask, Resize, comment pins), or draw on the sketch canvas.
- **Phone & more** — Enable voice conversations (including direct native Linux desktop calls) and remote access from the ChatGPT App. Check connection status and support diagnostics.

### Costs and requirements

- Ordinary Codex chats use your ChatGPT subscription and need no OpenAI API key. Search and ordered page fetching have separate provider choices. Codex uses the subscription service, DeepSeek Search / Fetch API follows its API billing, and HTTP uses DSH’s ordinary page fetching.
- The official Codex subagent backend needs its CLI component, installed from DSH’s Plugins page and prepared under **Web & tools → Independent subtasks** if prompted. Ordinary chat, search, image generation, and Skydive on Mac and Windows work without an additional Codex CLI installation.
- The model can read permitted local images (and native `.wav` / `.mp3` / `.m4a` / `.ogg` / `.opus` / `.webm` audio on supported models) as references. Closing the image viewer saves comment pins. **Add to composer** inserts the image, mask, or editing instructions into a draft.
- Quota forecasts use saved usage history and change with your pace and activity on other devices. Beta options require enabling and depend on account and platform availability.

[User guide](https://github.com/WSL043/dsh-codex-subscription/blob/main/README.en.md) · [Report an issue](https://github.com/WSL043/dsh-codex-subscription/issues)

### Independent subtasks and direct window sharing

- Open session activity for running count, phases, time, usage, result previews and per-task cancellation. Supports Better Sidebar badges. Total tokens, last input and model window are separate. (#332 · @Glacierelk)
- Web & tools → Independent subtasks offers optional adapter matching (downloaded from npm to a private cache as needed) and global Codex CLI preference. Leave the path blank for automatic detection and save.
- Windows Skydive adds opt-in direct window sharing. This experiment uses an undocumented protocol that may change. Ask “Use Skydive to read the number in a window.” Approve once, then choose a window in the composer. Read-only. OpenAI receives the task and selected window using conversation quota. No microphone, input control or retries. Use local DSH Web if the picker is unavailable. Stop anytime. (#333)

### OpenAI Sound

- Play or download WAV files from the `codex_sound` chat card. Expand the filename to see the path. Supports v3.6.8 tool records when the file remains in the original workspace. (#331)
- The activity button hides when idle. Open quota details to see past activity.

- In Web & tools → ChatGPT connectors, choose Write after asking. Try “Use Sound to generate 10 seconds of gentle rain.” For original instrumentals, ambience and effects (0.1–180 seconds), `codex_sound` returns a local workspace WAV path. (#331)
- Sound uses the conversation’s inference account independently of the regular connector account. Requires Sound access, host binary writes and a writable workspace. Uses quota, with no automatic resubmission or paid fallback.

[Changelog · v3.7.1](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v371-en)
