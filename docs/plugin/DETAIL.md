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

### Session quota and manual probes

- Under Start, expand Probe quota in the account list, select 1–4 accounts and confirm. Each sends one real model request that may consume quota. Cancellation cannot undo a sent request. Compare remaining percentages and resets. Success does not guarantee a new window. Normal refresh never probes. (#323)
- Ask the AI to use `codex_quota` for remaining percentages and reset times. This read-only tool follows the conversation’s pin and omits identity details. Other models can read these values when subscription features are enabled for them. (#329)
- Switching to a different inference account wakes the waiting conversation. Pinning the same account does not retry. Other pinned conversations stay asleep. (#330)

[Changelog · v3.6.7](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v367-en)
