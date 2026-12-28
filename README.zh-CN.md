<p align="center"><img src="icon-subscription.webp" width="128" height="128" alt="DSH Codex Subscription 图标"></p>

<div align="center">

# DSH Codex Subscription

**中文** · [English](README.en.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Português](README.pt.md)

**把 ChatGPT / Codex 订阅直接接入 DeepSeek Harness**

用 ChatGPT Plus / Pro 订阅登录，即可在 DSH 中使用 GPT-6 等 Codex 模型、查额度、联网搜索和生图。无需 OpenAI API Key，也不依赖 Codex CLI。

[![CI](https://github.com/WSL043/dsh-codex-subscription/actions/workflows/ci.yml/badge.svg)](https://github.com/WSL043/dsh-codex-subscription/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/dsh-codex-subscription?logo=npm&label=npm)](https://www.npmjs.com/package/dsh-codex-subscription)
[![npm 总下载量](https://img.shields.io/npm/dt/dsh-codex-subscription?logo=npm&label=%E6%80%BB%E4%B8%8B%E8%BD%BD%E9%87%8F)](https://www.npmjs.com/package/dsh-codex-subscription)
[![MITNC-1.0](https://img.shields.io/badge/license-MITNC--1.0-111111.svg)](LICENSE)
[![Star](https://img.shields.io/github/stars/WSL043/dsh-codex-subscription?style=flat&logo=github&label=Star)](https://github.com/WSL043/dsh-codex-subscription/stargazers)

[核心功能](#核心功能) · [安装](#安装) · [图片与草图](#图片与草图) · [手机远程控制](#手机远程控制beta) · [全部功能](#全部功能) · [使用指南](docs/GUIDE.zh-CN.md) · [常见问题](#常见问题) · [Agent](#agent-reference)

</div>

<p align="center"><img src="docs/assets/hero-zh.webp" width="1100" alt="已有的订阅，在 DSH 接着用：鲸鱼少女吉祥物与 Codex 订阅账号额度界面"></p>

> [!NOTE]
> **维护频率说明**：作者日常主力已转向其他模型，近期较少使用 GPT / Codex，本项目将降低日常维护与新功能迭代频率（仍会按需跟进关键兼容性与故障修复）。欢迎提交 PR。

## 本版更新 · v3.7.0

- 在会话活动里查看运行数量、阶段、耗时、用量和结果，按任务确认取消。支持 Better Sidebar 徽标。累计 Token、最近输入和窗口上限分别显示。 (#332 · @Glacierelk)
- 在「联网与工具 → 独立子任务」可选自动匹配 DSH 适配器（按需从 npm 下载到独立缓存），或优先使用全局 Codex CLI。路径留空自动查找，保存后生效。
- Windows Skydive 新增默认关闭的「窗口直连」实验模式。使用非公开协议，服务更新可能影响兼容性。 在对话里说“用 Skydive 读出窗口里的数字”。单次批准后，点输入栏的「选取窗口」。只读，所选窗口画面和任务发给 OpenAI，使用会话账号额度。无麦克风、键鼠操作或自动重试。若宿主无法选窗，请使用本机 DSH Web。可随时停止。 (#333)

[更新日志](CHANGELOG.md#v370-zh) · [GitHub Release](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.0)

### OpenAI Sound

- `codex_sound` 完成后，可在对话卡片中播放或下载 WAV，展开文件名可查看路径。兼容原工作区内仍有文件的 v3.6.8 工具记录。 (#331)
- 在「联网与工具 → ChatGPT 连接器」选择「询问后写入」，然后说“用 Sound 生成 10 秒轻柔雨声”。支持原创纯音乐、环境音和音效，时长 0.1–180 秒。`codex_sound` 返回本地工作区的 WAV 路径。 (#331)
- Sound 使用当前会话的推理账号，独立于普通连接器账号。需要该账号提供 Sound、主机支持二进制写入且工作区可写。可能消耗额度，不会自动重发或切换付费服务。

## 核心功能

| 你想做什么 | 插件提供什么 |
| --- | --- |
| **聊天与搜索** | 用订阅登录，选择账号开放的 Codex 模型、推理档位和速度档位，使用订阅联网搜索。 |
| **管理账号与额度** | 切换账号，查看短周期与每周额度、Credits 和重置时间；在输入框看额度、接收提醒，查看历史用量。 |
| **生成与编辑图片** | 用订阅出图、圈选区域继续修改，或在可编辑草图画板上自己画、让 Agent 画。[查看实例 →](#图片与草图) |
| **在手机上继续操作** | 用 ChatGPT 手机 App 配对电脑上的 DSH，DeepSeek 等其他模型也能用。[Beta，默认关闭 →](#手机远程控制beta) |
| **使用已连接的应用** | 让 DSH 模型使用 ChatGPT 中已连接的 GitHub、Gmail、云端硬盘、日历等（默认关闭，可指定专用账号；写操作审批遵循所选模式与当前 DSH 会话权限）。 |

模型和额度以账号实际返回为准。[查看完整功能清单 →](#全部功能)

## 准备 DSH

请使用[官方 DSH](https://github.com/deepseek-ai/deepseek-harness/releases) 的兼容版本。插件发布前会验证 DSH 在 npm 上的 `latest` 和 `next` 渠道。可安装的 DSH 版本范围见[插件清单](package.json)中的 `engines.dsh`。

CLI 和 Web 的 Node.js 要求见 [DSH 官方运行说明](https://github.com/deepseek-ai/deepseek-harness#run)。官方桌面版自带运行时。使用插件需要拥有 Codex 访问权限的 ChatGPT 账户。

<details>
<summary>选择 DSH：官方桌面端、便携版或命令行</summary>

- **推荐：官方桌面端**。DeepSeek 已发布 [DeepSeek Harness 桌面版](https://www.deepseek.com/harness/)（macOS Apple Silicon、Windows 64 位，预览版、开源），无需配置 Node.js，安装后按下文在插件页面添加本插件即可。桌面端与网页版、命令行使用同一套 DSH 插件系统；本插件的端到端验收主要在网页版上完成，桌面端遇到问题请[提交 issue](https://github.com/WSL043/dsh-codex-subscription/issues)；
- 需要 Linux，或想要社区便携分发：使用 [DSH-Portable](https://github.com/WSL043/DSH-Portable)。这是面向 Windows、macOS 和 Linux 的社区便携桌面分发；
- 想按官方方式运行：查看 [DeepSeek Harness 官方说明](https://github.com/deepseek-ai/deepseek-harness#run)。

</details>

## 安装

### 在插件页面安装（推荐）

1. 打开 DSH 的 **插件 → 添加插件**。
2. 在 **包名或地址** 输入框中粘贴下面的包名（已带版本号）：

   ```text
   dsh-codex-subscription@3.7.0
   ```

3. 点击 **安装**，等待安装完成；按页面提示操作，需要重启时先保存工作。
4. 打开 **设置 → Codex 订阅**，登录 ChatGPT，然后在会话中选择 Codex 模型。

<details>
<summary>为什么包名里带版本号？</summary>

为什么要带版本号：DSH 的插件页只会安装发布满 24 小时的版本，只填包名时，新版本发布后的第一天可能装到更早的旧版，而旧版不一定兼容你的 DSH。带上版本号可以直接装到这一版；发布一天后只填 `dsh-codex-subscription` 也会装到最新正式版。其他版本号见[发布页](https://github.com/WSL043/dsh-codex-subscription/releases)。

</details>

<details>
<summary>终端安装（已能运行 dsh 命令）</summary>

```sh
dsh plugin --profile web add dsh-codex-subscription@3.7.0
```

安装完成后按提示重启 DSH，再到 **设置 → Codex 订阅** 登录。插件页面和终端均由 DSH 管理安装。

</details>

<details>
<summary>Headless 任务</summary>

先在 Web 中完成登录并选择一次 Codex 模型，再把同一个插件安装到 Headless profile：

```sh
dsh plugin --profile headless add dsh-codex-subscription@3.7.0
dsh --profile headless "只回复：ok"
```

</details>

## 界面演示

连接 ChatGPT 账号，在 DSH 里选择 Codex 模型，再回到订阅设置查看额度。

<details>
<summary>登录账号并查看订阅额度</summary>

在 **设置 → Codex 订阅 → 开始** 点击 **浏览器登录**。登录后，同一页会显示已登记账号、订阅额度和重置时间。

<p align="center"><img src="docs/assets/interface-account-zh.png" width="705" alt="浏览器登录"></p>

</details>

<details>
<summary>选择 Codex 模型并发送消息</summary>

登录后，在 **设置 → Codex 订阅 → 模型** 选择默认模型和推理等级。要为当前会话换模型，用输入框旁的模型选择器。

- **默认推理等级** 可以设置全局默认值，也能先选一个模型，再单独设定该模型的档位。“跟随全局”会沿用全局偏好，“模型默认”会采用模型目录推荐值。手动选择的会话档位优先。
- **输入框推理档位** 用下拉菜单里的勾选控制哪些档位可见。可以连续点选或选择“全部显示”，按 Esc 退出。每个模型至少保留一个常规档位。隐藏已设为默认的档位时，插件会保留原偏好，恢复显示后继续使用。Ultra 和 Persistent 只在支持时出现，Persistent 需手动选择。

<p align="center"><img src="docs/assets/interface-models-zh.png" width="705" alt="模型"></p>

</details>

<details>
<summary>五个设置页分别做什么？</summary>

| 设置页 | 在这里做什么 |
| --- | --- |
| **开始** | 登录与切换账号、各功能开关一览、订阅额度、额度显示和提醒 |
| **模型** | 默认模型、默认推理等级与模型列表、回答风格、自定义指令与推理摘要；折叠的“高级”里有上下文长度、重试、连接方式、云端压缩、审查模型 |
| **联网与工具** | 其他模型能否用订阅功能的总开关，搜索来源、有序网页读取来源、ChatGPT 连接器、Mac 和 Windows 上的 Skydive、官方 Codex 子任务 |
| **创作** | 图片生成、编辑、输入框 @生图、图片查看器，草图画板和 Agent 绘图 |
| **手机与更多** | 手机远程控制、语音对话（实验性）、本机缓存、支持诊断 |

语音对话默认关闭，在 **手机与更多** 开启后可从输入框发起，支持口头自然挂断。Linux 本机安装 GStreamer WebRTC 与 PulseAudio/PipeWire 依赖后可在原生桌面窗口直接通话；原生窗口缺少 WebRTC 时，也提供在浏览器中继续同一会话的入口。音色试听仍可使用，继续使用现有订阅，无需 API Key。

**模型感知上下文**跟随账号模型目录，刷新不会覆盖未保存的草稿。设置显示原始窗口，对话预算按官方系数预留安全空间（目录未提供时为 5%），再由 DSH 管理输出预留和压缩，无需手动扣除。额度分组以服务端实际返回为准，包括 Spark 等独立额度。

订阅请求失败时会明确报错，不会静默切换到其他付费路由。

</details>

## 图片与草图

用订阅生成图片，查看和下载原图；也可以圈选区域、填写备注后继续修改。图片生成与编辑开关在 **设置 → Codex 订阅 → 创作**。

### 草图画板（Beta）

草图画板和 Agent 绘图为 **Beta**，默认关闭，在“创作”页按需开启。手动画图点输入框的草图按钮；让 Agent 画发送 `@sketch` 加要求。

画板支持图层、原生曲线、笔刷、渐变、模糊、混合、裁剪、撤销重做和快捷键，可保存多份草稿、导出 PNG 或可编辑草稿。Agent 可对照参考图、量颜色和位置、撤销重画；画稿还可回放并录成视频。

<details>
<summary>Agent 绘图实例：鲸鱼娘</summary>

以下实例由 Agent 在草图画板上使用原生可编辑笔画绘制，没有调用生图工具。均使用相同参考图和绘图工具基线；档位、耗时不同，展示的是各一次实跑结果。

<p align="center"><b>原图</b><br><img src="docs/assets/sketch-niang-reference.webp" width="320" alt="鲸鱼娘原始参考图"></p>

<table>
<tr><th width="50%">GPT-6.3-Astra</th><th width="50%">DeepSeek-V4.1-Flash-1214</th></tr>
<tr><td><img src="docs/assets/sketch-niang-astra-6-3.png" width="320" alt="GPT-6.3-Astra 在草图画板绘制的鲸鱼娘"></td><td><img src="docs/assets/sketch-niang-deepseek-v4-1-flash-1214.png" width="320" alt="DeepSeek-V4.1-Flash-1214 在草图画板绘制的鲸鱼娘"></td></tr>
<tr><td>Medium · 14 分 1 秒<br>497 笔</td><td>High · 23 分 21 秒<br>1,044 笔</td></tr>
</table>

<table>
<tr><th width="33%">GPT-6-Astra</th><th width="33%">GPT-6.1-Sol</th><th width="33%">DeepSeek Flash</th></tr>
<tr><td><img src="docs/assets/sketch-niang-astra-compare.webp" width="280" alt="GPT-6-Astra 在草图画板绘制的鲸鱼娘"></td><td><img src="docs/assets/sketch-niang-sol-6-1.png" width="280" alt="GPT-6.1-Sol 在草图画板绘制的鲸鱼娘"></td><td><img src="docs/assets/sketch-niang-deepseek-flash.png" width="280" alt="DeepSeek Flash 在草图画板绘制的鲸鱼娘"></td></tr>
<tr><td>Medium · 20 分 57 秒<br>686 笔</td><td>High · 首轮 23 分钟<br>1,020 笔</td><td>High · 9 分 33 秒<br>623 笔</td></tr>
</table>

6.1 在连接中断后，以自动草稿和原始成功调用恢复全部笔画，再由模型确认预览并保存，未人工补画；这次结果不代表全程无故障完成。

</details>

[图片编辑与草稿保存 →](docs/GUIDE.zh-CN.md#图片生成与编辑)

## 手机远程控制（Beta）

用 ChatGPT 手机 App 的 Codex 配对电脑上的 DSH，从手机新建或继续对话、调用工具、处理审批，DeepSeek 等任意 DSH 模型都能用。

**默认关闭。** 在 **设置 → Codex 订阅 → 手机与更多 → 手机远程控制** 开启，扫码或输入手动码配对。电脑需要保持开机、联网并运行 DSH。

本功能通过 OpenAI 的远程连接服务实现第三方主机兼容。Codex 已有官方远控实现，但 DSH 接入未获官方兼容性承诺，后续服务更新可能影响使用。可以随时移除配对设备或停用。

在电脑上点击 **显示配对码**，在 ChatGPT 手机 App 的 Codex 里扫码或输入手动码。配对后可在 App 里选择电脑并发送图片。

<details>
<summary>手机上支持哪些操作？</summary>

- 查看、新建、续聊、中断、归档对话，搜索对话和对话内的关键词；
- 切换模型、推理档位和权限（工作区内修改 / 完全访问）；
- 批准工具调用或回答提问时手机直接弹出；手机掉线，重新打开会再弹一次，否则交回电脑处理；
- 回复边生成边显示；命令、文件修改（带差异）、任务清单、联网搜索、连接器调用和生成的图片用手机原生视图显示；
- 发图片，@ 搜电脑上的文件，/ 选 DSH 技能，只读 git 查看改动，用真实的文件夹选择器新建对话；
- DSH 工作区对应手机上的项目；可以从手机分叉对话，看用量额度、累计用量和上下文用量；DSH 支持 `/compact` 时还能从手机压缩上下文；
- 模型报错会显示在手机上；设置里能看到已配对的手机，随时移除。

</details>

## 全部功能

模型权限和额度以账号实际返回为准。

<details>
<summary><b>模型与搜索</b></summary>

先按任务选模型，再按需要调整推理等级和速度。推理等级控制分析投入，速度影响支持的请求如何处理，输出详略控制你希望看到的细节。在**联网与工具**中，用搜索找网页，有现成网址时用网页读取。

在输入框或模型菜单里改速度和输出详略，只保存到当前会话。插件设置里的默认值只用于新建会话，不改变已有会话；主动选择“跟随默认”的会话除外。升级前的会话以首次启用此功能时的默认值为起点。使用 Codex 订阅模型的子智能体继承 Codex 主智能体的实际速度；子模型不支持该档位时回到标准档。

在原生模型菜单的**推理账号**中，可跟随全局（默认），也可选择一个已登录账号。选择当前全局账号这一行会把它固定到本会话；选择“跟随全局账号”解除固定。固定只影响后续推理，不更改全局或连接器账号。若该账号不可用或无模型权限，请重新授权或手动改选，不会自动借用其他账号。模型列表仍由全局目录提供。输入框额度按当前会话的实际推理账号解析：固定到某账号时只显示该账号的额度，跟随全局时才显示全局活跃账号的额度，与连接器账号选择无关。切换账号或会话会立即清除旧数值并重新读取；固定账号被移除或暂时无法读取时显示“额度不可用”，不会借用全局账号。额度提醒与“本周期静音”同样按实际账号隔离；设置里的账号列表与订阅额度卡片仍保持全局语义。

等待额度重置时，在模型菜单切换到另一个推理账号，当前会话会立即结束等待并用新账号重试。固定到同一账号不会缩短等待；全局切号也只唤醒跟随全局的会话。

在「开始」的账号列表选择**编辑别名**，保存或清除当前配置中的本地名称。账号选择器会显示完整邮箱（没有邮箱时显示账号名或编号），别名与原身份并列。账号列表可点击邮箱临时隐藏它。共享屏幕前请留意；不要在别名里填写密钥。别名不改变登录或已绑定的会话。

在插件的子任务设置中，可以保留原行为、继承父会话的 Codex 身份、取启动时的全局账号，或指定账号。更改默认值只影响新任务。

**会话连接器（默认关闭）**：在「联网与工具 → ChatGPT 连接器」启用「在模型菜单中按会话设置连接器」。支持扩展的原生模型菜单会多一行，可选全局连接器、当前会话的 Codex 推理身份或固定账号，并单独收紧访问权限。关闭开关会隐藏入口并忽略会话覆盖，重新开启会恢复保存的选择。全局关闭或不允许其他模型时，相应会话不能通过该入口启用连接器。

其他模型可使用全局或固定账号；跟随推理时若无法确认 Codex 身份，工具会停止，不会借用全局账号。修改身份或权限后请重新查询工具，旧审批不能用于新身份。连接器返回的数据可能进入另一个账号或模型服务商的上下文。

**新 DSH 子代理**可以跟随全局，或单独选择账号来源（包括继承父连接器身份）与权限。首次独立配置默认为只读。子代理不能超过全局和各级父会话的权限，父级收紧即时生效；无法确认父会话时拒绝调用。仅适用于本插件提供的连接器工具，不管理原生 Codex 子进程的工具。

自动切换账号**默认关闭**。保存多个 ChatGPT 账号后，可开启**失败时自动切换账号**，在额度用尽或连续容量错误时重试。它会改变所有会话后续请求使用的当前账号，正在执行的请求可继续。额度耗尽时优先选择各有效窗口中最低剩余比例最高的账号。每步通常最多恢复重试 3 次，大账号池按备用账号数增加到最多 8 次，其中同账号最多重试 1 次；恢复机会用完后保留原始错误。

| 功能 | 你可以做什么 | 使用方式 / 条件 |
| --- | --- | --- |
| **订阅登录** | 直接登录 ChatGPT，使用 Codex 订阅模型，无需 API Key | 普通聊天无需 Codex CLI |
| **模型目录同步** | 自动读取账号可用模型与推理档位，支持手动刷新；上次成功读取的目录会按账号保存在本地，重启时可在后台刷新期间继续使用，缓存有效期为 24 小时；目录标注退役的模型会在模型名称旁显示退役日期，不会自动切换你的选择 | 新型号以账号目录开放情况为准；模型只来自账号目录，未登录或读取失败且没有有效缓存时不显示任何模型，也不使用内置列表 |
| **模型列表** | 在“模型”页中逐个显示或隐藏输入框中的模型；模型选择器沿用 DSH 官方的模型标识（如新模型徽章） | 仅影响列表显示；已选模型和请求不受影响 |
| **输入框模型菜单** | 通过 DSH 原生模型菜单扩展槽位提供速度和输出详略（旧版整块替换选择器已退休），与其他菜单扩展和平共处。 | 在“模型”中设置。保留已有的菜单偏好。 |
| **输入预测（Beta）** | 一轮回复完成后，空输入框可能建议下一句（支持服务端下发的专用预测模型与采样配置）。按 Tab 将建议放进草稿，修改后可自行发送。 | 在“模型”中开启，默认关闭。仅适用于具备预测权限的受支持 Codex 模型，额外请求可能计入用量。 |
| **默认模型** | 在“模型”页里选择每次新建会话默认使用的模型 | 写入 DSH 的默认模型设置，与在对话里切换模型是同一处；未设置时跟随 DSH 默认 |
| **默认推理等级** | 在“模型”页统一选择订阅模型的默认档位；默认跟随各模型的官方目录推荐值 | 手动选档优先；模型不支持所选档位时使用该模型的合法默认值；不更改已有会话的手动选择 |
| **推理等级** | 在输入框选择模型支持的推理档位 | 档位随模型变化 |
| **Ultra 推理** | 在适合的任务中，使用模型支持的推理等级并让 DSH 主动把独立工作分给原生子任务。 | 仅在模型和 Agent 预设支持时出现。Ultrafast 极速档控制的是速度。 |
| **Persistent 持久模式（实验性）** | 在主会话持续推进、验证并完善范围内的长周期任务，提供 `codex_sleep` 工具且有新输入时提前唤醒。 | 仅在账号目录为 GPT-6.3-Astra 开放 `persistent` 时在主会话出现；长任务会显著增加用量。 |
| **速度档位** | 在支持的模型上切换标准 / Fast；账号目录提供时还有 Ultrafast（Beta），输入框显示闪电标识 | 默认标准。Fast 和 Ultrafast 会增加用量；可选档位以当前账号和模型为准。 |
| **输出详略、自定义指令与摘要** | 选择简短、适中或详细的回答偏好，设置最多 1,500 字的自定义指令与推理摘要详略（也可经审批由 `codex_subscription_preferences` 工具调整） | 默认跟随模型；自定义指令保持单轮作用域，不破坏已缓存系统前缀 |
| **输入图片精度** | 为发送给聊天模型的图片选择低、高、原图或自动精度；对不支持 `low` 或 `original` 的模型自动回退安全精度 | 影响输入 token 用量；默认自动 |
| **原生音频输入** | 在支持音频模态的模型（如 GPT-6.3-Astra）会话中直接附带 `.wav`、`.mp3`、`.m4a`、`.ogg`、`.opus` 或 `.webm` 音频文件作为模型原生输入 | 单文件与单次请求上限 50 MiB（最多 8 个音频）；仅在模型目录声明支持 `audio` 时启用 |
| **订阅联网搜索** | 自动、Codex 或宿主提供的搜索服务 | 在“联网与工具”设置。自动按模型选来源；宿主提供共享 Web 设置时，也可在“插件 → 网页搜索与获取”中切换。页面读取单独设置。 |
| **网页读取来源** | 按指定顺序读取已知网址，与搜索来源分开设置。 | 在“联网与工具”的独立节逐行选择 Codex、HTTP、DeepSeek Fetch API 等原子来源，不包含组合来源自身。按顺序尝试，成功即停止；未列入的来源不会使用。已有行选择已用来源会交换位置，选择未用来源会替换本行；第一行不能选“停止”，非首行选择“停止”会删除本行及之后的来源。末尾“停止”行只能追加未用来源，用满后不再显示追加行。部分来源可能计费；取消或权限拒绝会终止整条链。新增来源不会自动加入，缺失或不可用来源会保留并提示。 |
| **其他模型总开关** | 一键让 DeepSeek 等非 Codex 模型的对话不再使用订阅的联网搜索、图片生成和 ChatGPT 连接器 | 设置 → Codex 订阅 → 联网与工具；默认开启，Codex 订阅模型不受影响；手机远程控制和语音由你主动开启或发起，不受它影响 |
| **搜索范围** | 选择实时 / 索引 / 缓存搜索、关闭搜索，或限定域名（服务端与本地双重过滤） | 在“联网与工具”中设置，仅适用于 Codex 订阅搜索 |
| **流无响应超时** | 设置连续没有收到流式数据时中断请求的时长 | 默认 10 分钟；不是整体回答时限 |
| **上下文预算** | 按模型使用标准、扩展或自定义上下文预算 | 受模型目录上限约束 |
| **GPT-Reserve** | 在账号开放时选择备用模型入口 | 实验性；不承诺独立备用额度 |

</details>

<details>
<summary><b>账号与额度</b></summary>

先到**开始 → 订阅额度**看剩余额度和重置时间。短周期和每周额度可以同时生效。额度去向解释过去的用量，续航预测则按最近的使用速度估算。打开输入框额度后，聊天时也能查看剩余量。

| 功能 | 你可以做什么 | 使用方式 / 条件 |
| --- | --- | --- |
| **多账号管理** | 添加、切换、移除账号或退出全部账号；无需切号即可并行查看各已保存账号额度，并支持可选的故障自动切号 | 设置 → Codex 订阅 → 开始 |
| **额度详情** | 查看短周期 / 每周额度、ChatPass 周窗口、重置时间、独立额度分组及设备/订阅限制提示 | 仅展示服务端返回的窗口与分组 |
| **额度去向** | 在额度卡片里按周或 5 小时窗口查看额度花在哪：按模型、入口、来源和触发方式拆分 | 来自官方用量报告，近似值，有一两天延迟；账号没有该报告时不显示 |
| **使用概览** | 在额度卡片里查看累计 token、单日最高、连续使用天数、最常用推理档，以及最近半年的每日用量热力图 | 来自官方使用统计；账号没有该统计时不显示 |
| **Credits 与重置卡** | 查看额外 Credits（含到期时间提示）、Credits 或美元（USD）月度消费上限和可用重置卡 | 账号返回对应数据时显示 |
| **输入框额度** | 不离开会话即可查看百分比或进度条；跟随当前会话的推理账号，提醒与静音按实际账号隔离 | 默认关闭，可选显示方式 |
| **续航预测** | 悬浮或点击输入框额度，查看按最近用量估算的用完时间 | Beta；可选，不是保证值 |
| **额度提醒** | 使用固定阈值、提前提醒，或分别设置短 / 长周期阈值 | 默认剩余 20% 提醒，可关闭 |
| **使用重置卡** | 在确认后主动使用服务端提供的重置卡 | 二次确认与等待保护，由服务端判定结果 |
| **重置后重试** | 等待已确认的短时额度重置，再继续请求 | 默认关闭；等待期间可停止 |

</details>

<details>
<summary><b>图片与草图</b></summary>

用生图创建新图，用参考图或评论标记说明要改哪里。关闭查看器会保存标记。点击**添加到输入框**后，可以检查草稿再发送。分享时导出 PNG，想保留可编辑的图层和笔触时保存原生草稿。

| 功能 | 你可以做什么 | 使用方式 / 条件 |
| --- | --- | --- |
| **图片生成** | 通过订阅生成图片（默认 GPT Image 2，可选实验性 2.5 / 2.6 Flare 与 Sunburst），需要时可生成透明背景 PNG 或动态 GIF | 默认开启，可关闭；动态 GIF 取决于账号服务开放情况 |
| **参考图编辑** | 带上会话附件或授权本地参考图继续修改作品，支持以静帧或精灵图参考输出动态 GIF | 默认开启，可关闭 |
| **图片查看与下载** | 完成的出图结果直接显示在回答后，无需展开工具过程；可缩放、拖动、适合窗口、下载校验后的原图 | 内置查看器，无需另装；旧图可能只有预览 |
| **区域标注与官方编辑工具** | 在内置查看器中一键执行去背景、擦除蒙版涂抹、画幅比例调整（1:1 / 3:4 / 9:16 / 4:3 / 16:9），或圈定编号区域备注继续编辑 | 关闭查看器会保存标注。点击“添加到输入框”可把图片、蒙版或备注加入草稿。 |
| **手绘画板** | 选择画布比例，使用钢笔、铅笔、荧光笔及橡皮 | Beta；画板默认关闭 |
| **形状与文字** | 绘制直线、箭头、形状、原生曲线，选中修改对象和文字 | 在草图画板中使用 |
| **渐变、模糊、混合与裁剪** | 填充可用线性 / 径向渐变；笔画可加模糊（发光、阴影、雾气）、混合模式（正片叠底、滤色、叠加等）和形状裁剪；图层也能设混合模式 | 都保留为可编辑属性，随移动缩放、草稿和导出保存；Agent 用 SVG 的渐变、`feGaussianBlur`、`mix-blend-mode`、`clip-path` 画出同样效果 |
| **图层与图片导入** | 分层创作，将图片加入草图继续画 | 图片作为图层管理 |
| **笔画平滑与导航** | 抬笔后平滑整条路径；拖动、缩放、撤销重做 | 快捷键可自定义和关闭 |
| **多份草稿** | 保存并重新编辑最多 20 份本地草稿 | 保存在当前浏览器 |
| **导入与导出** | 导出 PNG，或交换保留原生笔画的草稿文件 | 草稿文件可重新导入继续编辑 |
| **Agent 绘图** | 用 `@sketch` 让 Agent 绘制，查看进度并随时停止；Agent 可用 SVG 整段作画，导入为可编辑原生笔画；有参考图时可并排对比、看差异热图、局部放大、量颜色与边缘位置、撤销重画，每批画完都会返回误差变化 | Beta；默认关闭，需同时开启画板。这些工具只测量和展示，不替模型作画 |
| **绘制回放与视频** | 回放按笔画重现绘制过程。需要 WebM 时，单独点击录制，预览后保存。 | 视频先在画板里预览，点“保存视频”才会保存，不会自动下载 |
| **绘图结果回看** | 完成后向模型返回画布预览，帮助后续检查 | Beta；默认关闭，会增加图片输入用量 |

</details>

<details>
<summary><b>进阶能力与维护</b></summary>

手机远程用来在 ChatGPT 手机 App 中操作正在运行的 DSH，语音通话用来直接在会话中说话，子任务用来分派部分工作。遇到问题时，到**手机与更多 → 支持诊断**确认报告说的是哪项前提条件或近期操作。

| 功能 | 你可以做什么 | 使用方式 / 条件 |
| --- | --- | --- |
| **手机远程控制** | 在 ChatGPT 手机 App 的 Codex 里直接指挥电脑上的 DSH：新建、续聊、归档对话，切换模型和权限，回答审批和提问，DeepSeek 等任意 DSH 模型都能用 | Beta；默认关闭，设置 → Codex 订阅 → 手机与更多 → 手机远程控制，扫码或输入手动码配对 |
| **语音对话（Beta）** | 从输入框开始语音对话，支持打断与口头自然挂断；Linux 安装 GStreamer WebRTC 依赖后支持原生桌面直接通话，缺少 WebRTC 时可转到浏览器通话。 | 在“手机与更多”中开启，默认关闭。通话时按提示允许使用麦克风。 |
| **Mac 上的 Skydive（Beta）** | 通过内置本地编译的 Swift 辅助程序（校验 OpenAI 官方签名 `2DC432GLL2`）调用 Mac 版 ChatGPT 的 Skydive 操作宿主 Mac 桌面，获取 OCR 文字或目标窗口截图，并在取消/超时时自动请求 Stop。 | 仅限 macOS（26+，需安装 Xcode 命令行工具及打开 ChatGPT Skydive）；默认关闭，位于“联网与工具”，每次派发均需 DSH 单次审批。 |
| **Windows Skydive (Beta)** | 本机编译 .NET 辅助程序，检查应用包身份和前台空输入框。回传可访问文字或唯一目标窗口 PNG。 | 默认关闭。每次审批后 12 秒内切回 Skydive。任务可操作整个桌面并使用 ChatGPT 额度。状态不明确时手动核对，勿自动重发。 |
| **Codex 独立子任务** | 用订阅登录执行 Codex 子任务，并设置子任务的模型与推理等级。 | 在 DSH 插件页安装“Codex 子智能体”。按“联网与工具 → 独立子任务”的提示准备 CLI，再选择 Codex（订阅）。 |
| **云端上下文压缩** | 使用 Codex 云端压缩继续长对话，同时保留 DSH 历史与原生压缩 | Beta / 实验性；默认关闭，开启的请求使用 SSE |
| **WebSocket 连接** | 实验性复用连接和上下文传输，连接失败可回退 SSE | 默认 SSE。超过服务端通告的 WebSocket 大小上限时，发送前改走 SSE。 |
| **Auto review 官方审查模型** | DSH Auto review 改用 Codex 自带的审查模型判断工具调用，审查规则与放行流程仍由 DSH 负责 | Beta；默认关闭，账号目录提供该模型时生效 |
| **ChatGPT 连接器** | 让 DeepSeek 等任意 DSH 模型使用你在 ChatGPT 里连接的应用（GitHub、Gmail、Google 云端硬盘、日历等），可跟随当前账号或固定指定已保存账号；写入审批取决于所选模式和当前 DSH 会话权限 | 默认关闭，设置 → Codex 订阅 → 联网与工具 → ChatGPT 连接器；需先在 ChatGPT 里连接应用 |
| **支持诊断** | 生成包含近期操作和环境信息的脱敏 JSON，可复制或下载。 | 设置 → Codex 订阅 → 手机与更多 → 支持诊断。 |
| **预测缓存清理** | 查看并清理本地额度预测历史 | 保留登录、草稿、原图和共享依赖 |

</details>

<a id="agent-reference"></a>

### 供 Agent 和贡献者参考

会话、工具审批和工作区权限由 DSH 管理。订阅插件提供 Codex 请求路径，以及上面介绍的设置和工具。排查功能为什么不可用时，先核对 DSH 版本、账号能力、当前模型和设置，再追踪相关工具或请求。

[完整使用指南](docs/GUIDE.zh-CN.md) · [草图工具协议](docs/sketch-agent.md) · [设置默认值](src/preference-fields.js) · [开发与文档索引（英文）](docs/DEVELOPMENT.md)

### 切换推理强度时复用缓存

位于**设置 → Codex 订阅 → 模型 → 高级**，默认开启。切换推理强度时，可帮助受支持的模型复用缓存。关闭后仍可使用普通提示词缓存。

[工作原理与暂停条件](docs/GUIDE.zh-CN.md#reuse-cache-when-changing-effort)

## 更新与卸载

在 DSH **插件** 页面找到本插件，使用更新或卸载操作，完成后按页面提示重启。卸载插件不会删除其他插件。

<details>
<summary>终端方式</summary>

```sh
dsh plugin --profile web update dsh-codex-subscription@3.7.0
```

仅在需要卸载时运行：

```sh
dsh plugin --profile web remove dsh-codex-subscription
```

</details>

## 常见问题

<details>
<summary>和官方插件列表里的 Codex 组合包（dsh-hooks-codex）是什么关系？</summary>

没有关系，可以同时安装。官方的 Codex 等 hooks 组合包让 DSH 运行对应格式的 hooks 配置（工具调用前后自动执行的脚本）；本插件负责用 ChatGPT 订阅登录、使用 Codex 模型、查看额度、搜索、生图和手机远程控制。

</details>

<details>
<summary>电脑没有 dsh 命令，怎么安装？</summary>

直接使用 DSH 的 **插件 → 添加插件**，粘贴包名即可，无需配置终端命令。

</details>

<details>
<summary>有多个 DSH，或安装后找不到插件？</summary>

在你实际使用的 DSH 中安装。使用终端时，请从目标 DSH 环境运行命令，并确认对应的 profile；不要删除 profile 或修改系统 PATH 来强行安装。

</details>

<details>
<summary>如何反馈问题？</summary>

复现后前往 **设置 → Codex 订阅 → 手机与更多 → 支持诊断**，点击 **生成诊断** 和 **下载报告**。把生成的 JSON、复现步骤和版本信息附在[问题报告](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=install-problem.yml)里。

</details>

<details>
<summary>需要装 Codex 命令行才能用吗？</summary>

只有选择 Codex（订阅）执行独立子任务时才需要准备 CLI。普通聊天、图片和 DSH 自带的子任务可直接使用。 [安装、卸载与完整说明 →](docs/GUIDE.zh-CN.md#codex-subtask-runtime)

</details>

<a id="定位与边界"></a>
<a id="边界与支持"></a>

## 项目与支持

- **只做 ChatGPT / Codex 订阅**，并把这一件事做深：额度与预测、图片与草图、子任务、诊断；不接入其他厂商的订阅服务。
- **失败就明确报错**：不会静默切换到其他付费路由，也不会虚构账号没有返回的额度窗口。
- **跟随官方 DSH 发布**：每次发版都用官方 DSH 的 latest、next 等通道做安装、启动、卸载、重装的端到端验收；已验证的版本见 [兼容性记录](docs/DEVELOPMENT.md#compatibility)。
- 模型、额度和功能开放情况以你的账号实际返回为准；ChatGPT 后端与 DSH 可能独立变化。

本项目为社区项目，与 DeepSeek、OpenAI 无隶属或背书关系。

- 本项目的问题反馈请使用[使用问题表单](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=install-problem.yml)；
- 明确的产品建议请使用[功能建议表单](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=feature-request.yml)；
- 欢迎提交聚焦的修复和兼容性改进，具体要求见 [CONTRIBUTING.md](CONTRIBUTING.md)；
- DSH 插件交流可前往 [DeepSeek Harness Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions)。
- 敏感问题请先阅读 [SECURITY.md](SECURITY.md)。

如果这个项目对你有帮助，[点一下 Star](https://github.com/WSL043/dsh-codex-subscription/stargazers) 可以让更多 DSH 用户发现它。

<a href="https://star-history.com/#WSL043/dsh-codex-subscription&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=WSL043/dsh-codex-subscription&type=Date&theme=dark" />
    <img alt="Star 趋势" src="https://api.star-history.com/svg?repos=WSL043/dsh-codex-subscription&type=Date" />
  </picture>
</a>

[MITNC-1.0](LICENSE)

[![powered by dsh](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
