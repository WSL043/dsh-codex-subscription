# Directory listing copy

Use this factual copy when listing `dsh-codex-subscription` in a DSH plugin directory. The repository README remains the installation authority.

## Short description

Use a ChatGPT subscription in DeepSeek Harness through independent OAuth sign-in, with Codex models (including Ultra and Persistent modes), backend-reported quota and Credits/USD spend caps, subscription web search and ordered page reading, ChatGPT connectors, image generation/editing and editable sketch board, voice calls, phone remote control, Skydive on Mac (Beta), and no silent paid fallback.

## 中文短描述

通过独立 OAuth 登录在 DeepSeek Harness 中使用 ChatGPT 订阅，提供 Codex 模型（含 Ultra 与 Persistent 模式）、服务端实际额度与 Credits/美元消费上限、订阅搜索与有序网页读取、ChatGPT 连接器、图片生成编辑与可编辑草图画板、语音通话、手机远程控制及 Mac 上的 Skydive（Beta），不会静默切换其他付费路由。

## Facts

- Package: `dsh-codex-subscription`
- Provider: `openai-codex`
- Authentication: independent ChatGPT OAuth managed on the DSH host (multi-account parallel quota view and optional automatic failover)
- Codex CLI required: no (optional only for official Codex independent subtasks)
- OpenAI API key required: no
- Platforms: official DSH plus DSH-Portable product forms for Windows, macOS, and Linux
- Main capabilities: Codex models (up to 872K audited context on GPT-6 family, Fast / Ultrafast tiers, Ultra delegation, Persistent root mode, native `.wav`/`.mp3` audio input), quota, Credits/USD spend limits and expiring resets, web search and ordered page reading, ChatGPT connectors (with optional pinned account), image generation/editing with official viewer tools and native sketch canvas, voice conversations (including Linux native desktop WebRTC), phone remote control from the ChatGPT mobile app, first-party Skydive bridge on macOS 26+, secret-free actionable support diagnostics, and direct feedback
- Safety boundary: subscription failures remain visible and never silently fall back to another paid provider

## Install

```sh
dsh plugin --profile web add dsh-codex-subscription
```

Do not describe this plugin as reusing a local Codex CLI login, copying `~/.codex/auth.json`, requiring Windows, or providing other vendor subscriptions such as Grok, Gemini, or GitHub Copilot.
