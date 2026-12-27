先在下方「开始」登录 ChatGPT，再从会话输入栏选择 Codex 模型。本页与「设置 → Codex 订阅」共用配置。

### 功能与设置位置

- **开始** — 管理登录账号（支持多账号并行查额度与失败自动切号），查看剩余额度、Credits 或美元消费上限、重置时间与用量预测，设置输入栏的额度显示。
- **模型** — 选择显示的模型、推理等级（支持模型含 Ultra 与 Persistent）、响应速度、回答详略与自定义指令，调整输入栏原生模型菜单扩展与速度入口。
- **联网与工具** — 选择搜索和有序网页读取来源，设置 ChatGPT 连接器（可固定指定账号）、Mac 和 Windows 上的 Skydive 以及子任务的执行方式。
- **创作** — 生成或编辑图片，使用会话附件和可读取的本地图片作为参考，使用查看器内置操作（去背景、涂抹擦除、调整比例、评论针），或使用草图画板。
- **手机与更多** — 开启语音对话（含 Linux 原生桌面窗口直连通话）、从 ChatGPT App 远程连接 DSH，查看连接状态和支持诊断。

### 费用与使用条件

- 普通 Codex 对话使用 ChatGPT 订阅，无需 OpenAI API Key。搜索与有序网页读取分别选择提供方；Codex 选项使用订阅服务，DeepSeek Search / Fetch API 按其 API 规则计费，HTTP 使用 DSH 的常规网页获取。
- 只有选择官方 Codex 子智能体后端时才需要对应 CLI 部件（从 DSH 插件页安装，并在「联网与工具 → 独立子任务」按需准备 CLI）；普通对话、搜索、生图与 Mac 和 Windows 上的 Skydive 无需额外安装 Codex CLI。
- 模型可读取有权限访问的本地图片作为参考（支持音频的模型还可直接读取 `.wav` / `.mp3` / `.m4a` / `.ogg` / `.opus` / `.webm`）。图片评论针在关闭查看器时保存，点击「添加到输入框」会把图片、遮罩或修改指令带入草稿。
- 额度预测基于已保存的用量记录，会随使用节奏和其他设备的用量变化。Beta 选项需手动启用，可用性取决于账号和平台。

[使用指南](https://github.com/WSL043/dsh-codex-subscription/blob/main/README.zh-CN.md) · [反馈问题](https://github.com/WSL043/dsh-codex-subscription/issues)

### OpenAI Sound

- `codex_sound` 完成后，可在对话卡片中播放或下载 WAV，展开文件名可查看路径。兼容原工作区内仍有文件的 v3.6.8 工具记录。 (#331)
- 空闲时隐藏输入栏的会话活动按钮。点击额度，在详情中查看活动历史。

- 在「联网与工具 → ChatGPT 连接器」选择「询问后写入」，然后说“用 Sound 生成 10 秒轻柔雨声”。支持原创纯音乐、环境音和音效，时长 0.1–180 秒。`codex_sound` 返回本地工作区的 WAV 路径。 (#331)
- Sound 使用当前会话的推理账号，独立于普通连接器账号。需要该账号提供 Sound、主机支持二进制写入且工作区可写。可能消耗额度，不会自动重发或切换付费服务。

[更新日志 · v3.6.9](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v369-zh)
