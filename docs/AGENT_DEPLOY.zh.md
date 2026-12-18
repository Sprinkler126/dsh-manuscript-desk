# 在 DSH 本地部署审稿工作台

[安装技能](../skills/install-manuscript-desk/SKILL.md) · [English](AGENT_DEPLOY.md) · [版本记录](../CHANGELOG.md)

## 交给 DSH 的一句话

> 请从 https://github.com/Sprinkler126/dsh-manuscript-desk 获取开源项目，阅读 skills/install-manuscript-desk/SKILL.md，在当前 DSH profile 中安装或升级本地工作台并验收。保留现有数据和配置，不启用邮箱、AI 和定时任务。报告版本、安装路径及验收证据。

插件包提供看板、接口和工具。根目录 `skill.md` 是自动注册的审稿业务技能。独立安装技能可直接由智能体阅读，支持 SKILL.md 的客户端也可单独导入。仅导入技能不会安装看板。

## 1. 准备、安装和验收

| 需求 | 获取方式 |
|---|---|
| 长期维护 | 在 DSH 所在主机的持久目录克隆 MIT 源码，保留 Git 历史 |
| 离线交付 | 从成功的 [GitHub Actions](https://github.com/Sprinkler126/dsh-manuscript-desk/actions/workflows/ci.yml) 下载 dsh-manuscript-desk 制品并解压。也可在联网端运行 `npm pack`，传输 tgz 并解压，选择其中的 package 目录 |
| 仅分发安装指令 | 下载 install-manuscript-desk 制品，解压至同名目录。另备插件目录或让智能体克隆源码 |

```sh
git clone https://github.com/Sprinkler126/dsh-manuscript-desk.git
cd dsh-manuscript-desk
git rev-parse HEAD
node desk-check.mjs
```

在执行前确认来源可信。Node.js 20+ 可运行预检，无需 npm install、前端构建或模型密钥。预检在临时目录模拟宿主，核对插件加载、工具、业务技能、看板和邮件默认值。已有插件或离线包可直接从根目录执行最后一行。没有独立 Node 时可通过 DSH 界面安装，注明缺少预检。离线包包含插件源码，不包含 DSH 宿主和可选的第三方服务。

1. 确认目标 profile、旧版本与实际稿件库，升级先看下节。插件在宿主内运行，会影响该 profile 下的会话。
2. 使用 DSH `plugin_manager`，传入预检输出中的 `plugin_manager` 对象。示例中的路径请换成本机真实绝对路径。没有工具时在「插件 → 添加插件」选择同一目录。不要手改 profile 文件或在其中运行包管理器。遇到等待审批或构建脚本提示时，报告原始状态，不代替用户授权。

```json
{"action":"install_bundle","target":"D:/DSH-plugins/dsh-manuscript-desk"}
```

3. 在插件页或通过 `list_bundles`、`list_plugins` 核对包名、版本及 manuscript-desk 行已激活。按宿主提示重载，新开会话确认 `ms_list`、`ms_get` 可见。打开「审稿工作台」，检查每日待办和整理邮件设置。空库没有卡片也是正常的。
4. 可选只读检查：运行 `node desk-check.mjs --live http://127.0.0.1:端口`，替换为实际本机 Web 源地址。只 GET 看板和匹配设置，在内存中验证响应，不打印稿件或触发整理。401、403、登录跳转请改用已认证界面。404 时核对地址、插件行和 Web 服务。检查通过只证明接口可用，版本以目标 profile 为准。

**到此即可交付基础版。** 报告来源提交、版本、插件目录、实际完成的预检、激活与验收结果。区分“准备好目录”和“目标机已运行”。

## 持续更新、迁移与回退

- 更新前记录旧提交和 profile 配置，单独备份稿件库。检查 `git status --short` 和 `git remote -v`。干净的官方 main 分支可运行 `git pull --ff-only`，再执行 `npm test`、预检、重新安装并验收。离线版用新版本独立目录。不要假定修改源码后 DSH 自动更新。
- 有本地修改时保留原目录，另取新副本。开发迭代在独立分支、临时稿件库和测试 profile 进行，避免同时启用 @local 版和公开版。回退时用之前保存的旧包重新安装并验收；数据恢复单独确认。
- 稿件库放在仓库外。迁移保留 Manuscripts、设置、人工归属 mail-review.json、分析及报告。先核对旧机定时任务。不要直接迁移凭据、锁和 email-automation.json。mail-rules.json 包含 AI、每日匹配及运行记录，换机时先只迁移通配符，重新确认账号和时间。原地升级时已启用的每日匹配可能继续执行，AI 关闭时插件会尝试暂停本库旧的受管 AI 任务。核对 DSH 自动化列表。
- 开发者可用 `npm pack` 导出允许分发的文件。解压后在 package 目录复跑 `node desk-check.mjs`。不要把实际稿件库、个人账号或本机配置加入仓库。

## 配置与可选功能

全新库默认关闭每日匹配、自动归档和 AI 增强。已有配置保持原值。仅需看板、提醒、审稿清单、话术和轮次时无需额外服务。Chrome 扩展可单独使用，见 [中文说明](../README.zh.md)。

**普通邮件匹配** 只需[宿主 Thunderbird MCP](THUNDERBIRD.md)，按账号核对后使用「整理邮件 → 预览匹配」。可设置 MDPI 通配符。预览不写入，正式执行会写入本地关联。每日匹配使用主机时间，DSH 需在线。移动来信、创建文件夹和每日运行都要单独确认。无需配置 mail_assistant 或 schedule。

**可选 AI 增强** 仅在明确要求时按下文接入并在「整理邮件」启用、保存、打开 AI 增强整理。AI 会话可能使用云端模型，先核对资料共享范围。后文的 AI 定时验收仅适用于此选项。

无配置时的默认值：

| 配置 | 默认值 | 修改方式 |
|---|---|---|
| 稿件库 | `~/Manuscript Desk` | 插件行 config `root`，或启动 DSH 前设置 `DSH_MANUSCRIPT_DESK_ROOT` |
| 邮件账号 | `account1` | 插件行 config `account`，或 `DSH_MANUSCRIPT_DESK_ACCOUNT` |
| Thunderbird 文件夹前缀 | `Manuscripts` | 插件行 config `folder_prefix` |
| 新会话工作目录 | 稿件库父目录 | 插件行 config `session_cwd` |
| 会话 preset | `standard` | 插件行 config `agent_preset` |
| 默认定时 | 宿主时区 09:00 | 插件行 config `email_time` / `email_timezone`，或工作台面板 |
| 扫描窗口 | 24 小时 | 插件行 config `email_lookback_hours`（1–336） |

需要覆盖时，使用 DSH profile 支持的配置机制（config 编辑器 / 用户 patch 层或环境变量），并保留 profile 中其他行。注意：profile 里以 row id 覆盖时 `config` 是整体替换，必须写全要保留的字段。覆盖示例：

```yaml
- id: manuscript-desk
  name: dsh-manuscript-desk
  config:
    root: '/path/to/workspace/Manuscript Desk'
    account: account1
    folder_prefix: Manuscripts
    session_cwd: '/path/to/workspace'
    agent_preset: standard
    email_time: '09:00'
    email_timezone: Asia/Shanghai
    email_lookback_hours: 24
```

无法安全修改 profile 配置时，优先在启动 DSH 前设置环境变量：

```sh
DSH_MANUSCRIPT_DESK_ROOT="/path/to/workspace/Manuscript Desk" \
DSH_MANUSCRIPT_DESK_ACCOUNT="account1" \
dsh
```

稿件库会在首次使用时创建。想直接看示例，把 `examples/Manuscript Desk` 复制到独立的空测试库。

## 2. 选择邮箱账号

邮件整理会把插件配置的 `account` 传给 `mail_assistant`，所以它必须是真实存在的 Thunderbird MCP 账号 ID：

- 如果 `mail_assistant` 可用，让它调用 `mcp__thunderbird__list_accounts` 并返回账号 ID 与邮箱地址，选择用户要用的邮箱；
- 或者直接问用户；
- 不要让用户发送授权码或把凭据贴进对话。`thunderbird-mcp` 通过 `tbmail password-set` 或 DSH credentials 自己保存 IMAP 凭据。

把选定的账号 ID 设置到插件 `account` 配置或 `DSH_MANUSCRIPT_DESK_ACCOUNT`。

## 邮件助手前置条件

只有「打开 AI 增强整理」使用以下会话流程。它会新建一个标准会话，由主会话委派给 `mail_assistant`。因此：

1. DSH 中需要一个 `mail` preset，内含 Thunderbird MCP 客户端和读取/搜索工具。可直接修改 [`examples/cordis.mail-assistant.example.yml`](../examples/cordis.mail-assistant.example.yml) 中的占位路径、Thunderbird profile 路径与账号。
2. 标准会话需要能使用名为 `mail_assistant` 的工具。示例通过 `@deepseek-ai/dsh-tool-subagent` 挂载（`provider: spawn`、`agentPreset: mail`、`maxDepth: 1`）。
3. 标准会话里用户应看到 `mail_assistant`，但不加载完整 `mcp__thunderbird__*` 工具 schema——这是工作流提示词预期的架构。
4. 示例使用 TB_MCP_PROFILE=read-only 和只读工具名单，安装及认证见 [Thunderbird 配置](THUNDERBIRD.md)。检查所选预设需要的插件依赖均已安装，工具能否在新会话中调用以实际验证为准。

### 「🔄 同步邮件」按钮

「同步邮件」和自动创建 `Manuscripts.*` 文件夹是通过 Host 工具注册表调用 `mcp__thunderbird__*`，与 `mail_assistant` 是两条链路。用户需要这些功能时，额外配置 host 可见的 MCP 行，例如 [`examples/cordis.thunderbird-mcp.example.yml`](../examples/cordis.thunderbird-mcp.example.yml)。启用自动归档时，整理流程也依赖宿主工具。

## 3. 稿件库与会话工作目录

邮件整理运行在新建的标准会话中，它的文件工具受会话工作区限制（通常为 `workspace-write`）。报告由该会话写入，因此稿件库必须位于 `session_cwd` 内（或会话可写的目录内）：

- 推荐布局：工作区 `/workspace/project`，稿件库 `/workspace/project/Manuscript Desk`，`session_cwd: /workspace/project`（当 `root` 在工作区内时这就是默认值）。
- 如果 `root` 指向会话工作区之外，设置 `session_cwd` 为包含稿件库的目录，否则报告写入会失败或需要更宽权限。
- 插件的 `ms_*` 工具由 Host 进程直接写文件，但报告由新会话的文件工具写；不要依赖 Host 权限绕过会话沙箱。

## 4. 可选 AI 定时任务与验收

**不要用通用 `schedule_create` 手工创建这个任务。** 工作台拥有专用提示词、唯一标记和状态文件；通过工作台创建才能保证 prompt、target、session 目录和任务 ID 记录一致。

### 方式 A：工作台界面

1. 打开侧边栏 **审稿工作台**。
2. 点击 **📬 整理邮件**，启用 AI 增强整理并保存，打开 **AI 增强整理**。
3. 设置时间和时区，勾选 **每天自动整理**，点击 **保存定时设置**。
4. 可再点击 **立即整理一次** 实测；成功后会出现 **打开整理会话**。
5. 任务会显示在 DSH 的 **自动化任务** 页面，标题为 **审稿工作台 · 邮件整理**。

### 方式 B：HTTP API（面向 Agent）

使用正在运行的 DSH Web GUI 基址。以下示例假设 Agent 的 shell 可以访问路由；如果返回 401，改用 UI 或已认证会话。

```sh
# 查看可用性、当前任务与默认值
curl -s "$DSH_WEB_URL/manuscript-desk/email-automation"

# 启用/更新每日任务：09:15 Asia/Shanghai
curl -s -X POST "$DSH_WEB_URL/manuscript-desk/email-automation" \
  -H 'content-type: application/json' \
  -d '{"action":"schedule","enabled":true,"time":"09:15","timeZone":"Asia/Shanghai"}'

# 立即运行一次（若不存在受管任务，会先创建一个 paused 任务再运行）
curl -s -X POST "$DSH_WEB_URL/manuscript-desk/email-automation" \
  -H 'content-type: application/json' \
  -d '{"action":"run"}'

# 暂停受管任务
curl -s -X POST "$DSH_WEB_URL/manuscript-desk/email-automation" \
  -H 'content-type: application/json' \
  -d '{"action":"schedule","enabled":false,"time":"09:15","timeZone":"Asia/Shanghai"}'
```

响应字段：`available`、`task`（`id`、`status`、`kind`、`time`、`timeZone`、`scheduledAt`、`nextRunLocal`）、`time`、`timeZone`、`account`、`root`、`reportDir`、`lookbackHours`、`sessionCwd`。手动运行还会返回 `started: true` 与 `sessionId`；`409 execution_pending` 表示上一次仍在运行，等它结束，不要循环重试。

路由会把受管任务 ID 写到 `<稿件库>/email-automation.json`：

```json
{
  "taskId": "schedule-...",
  "time": "09:15",
  "timeZone": "Asia/Shanghai"
}
```

生成的 prompt 以内部标记开头：`[dsh-manuscript-desk:email-organize]:<base64url(稿件库路径)>`。不要删除/修改这个标记，工作台用它在 DSH 任务中定位受管任务。任务名、每日时间和 prompt 都受工作台管理；如需调整时间或启停，优先通过工作台，自动化任务页用于查看/暂停或高级修改。

## 5. 一次运行做什么

1. 在 `session_cwd` 中新建标准会话（标题类似 `审稿工作台 · 邮件整理 · YYYY-MM-DD HH:mm`）。
2. 主会话用 `ms_list` / `ms_get` 读取稿件索引。
3. 委派 `mail_assistant` 只读扫描配置账号 INBOX 最近一个时间窗口。助手返回 JSON 对象：扫描数、截断标记、时间窗口、`unrelated_count`、候选列表。
4. 仅对 `high` 置信度且归属明确的候选调用 `ms_attach_email`，开启自动归档后改用 `ms_file_email`。`medium`/`low` 且确与审稿相关的通过 ms_queue_email 进入「待人工确认」；明显无关邮件只计入「未匹配/其他」。
5. 写入 `<稿件库>/邮件整理/YYYY-MM-DD_HHmm.md`。
6. 不发信、不保存草稿、不删除邮件，仅启用自动归档时移动邮件、不修改已读/星标。

## 6. 详细验证步骤

1. **自动化服务**：`GET /manuscript-desk/email-automation` 返回 `"available": true`。若为 false，说明 DSH 组合缺少 `@deepseek-ai/dsh-schedule` 或插件的可选注入未解析；界面也会给出原因。
2. **任务**：`schedule_list` 或自动化任务页显示「审稿工作台 · 邮件整理」，状态为 active（若启用）、`kind: daily`、时间/时区正确、`scheduledAt` 在未来，ID 与 `<稿件库>/email-automation.json` 的 `taskId` 一致。
3. **运行**：`POST {"action":"run"}` 返回 `started: true` 与 `sessionId`。检查该会话（或自动化任务的 `lastDelivery.targetSessionId`）：它应先调用 `ms_list`，再调用 `mail_assistant`，最后生成简短回复和 Markdown 报告文件。
4. **无越权改动**：提示词要求邮件助手只读。若用户另有可改标记的每日晨报任务，不要把两个任务混为一谈，确认是哪个任务改了标记。
5. **失败可观测**：缺失 `mail_assistant` 时会话必须在报告中写明；MCP/凭据失败时必须报告错误。不要把没有报告文件的空结果当成成功。
6. **UI 冒烟**：打开审稿工作台 → **📬 整理邮件**，确认账号、回溯窗口、报告目录、手动按钮与定时控件正常渲染；手动运行后可出现「打开整理会话」。

## 7. 暂停、卸载与迁移

- 在 **📬 整理邮件** 面板或自动化任务页暂停/恢复/修改每日时间。不要只删除 `email-automation.json`，DSH 中的任务依然存在。
- **卸载插件前**，先暂停或删除它的「审稿工作台 · 邮件整理」自动化任务，否则它会继续启动新会话，而 prompt 引用的工具已不存在。
- `email-automation.json` 只是工作台的记账文件，真实任务在 DSH 自动化存储中。任务被外部删除后，工作台会在下次保存/运行时清理并重建受管任务。
- 迁移到新机器/路径：更新 `root`/`session_cwd`，然后在面板重新点击「保存定时设置」；prompt 内嵌了稿件库路径，必须刷新。

迁移文件包括 Manuscripts/、settings.json、mail-review.json、模板和需要保留的报告。不要复制旧任务 ID、锁文件、临时文件和邮箱凭据。先停旧设备自动化并确认无写入，再复制到新设备空目录。核对稿件数量、抽查历史轮次。重新配置本机 MCP 绝对路径和账号，更新后在工作台重新保存定时任务，以加载最新提示词。回退时停用新任务，恢复成对备份的插件版本和稿件库。

## 8. 常见故障

| 现象 | 可能原因 | 处理 |
|---|---|---|
| `GET .../board` 404 | 插件未安装/未启用，或没有 `webServer` | 检查插件行；使用 DSH Web |
| `available: false` | 缺少 `schedule` 服务 | 使用启用 `@deepseek-ai/dsh-schedule` 的 DSH Web profile，重载插件 |
| 运行返回 `execution_pending` | 上一次运行仍在进行 | 等待后只重试一次 |
| 任务运行但无报告 | 会话 cwd 不包含稿件库；文件工具/权限受阻；模型错误 | 将 `session_cwd` 设为包含稿件库的工作区；查看会话输出或报告错误 |
| 新会话没有 `mail_assistant` | 标准会话未挂载邮件助手 | 配置 `preset-mail` + `tool-mail-assistant`；在全新标准会话中验证 |
| `mcp__thunderbird__search_live_email` 报凭据错误 | keyring 凭据缺失 | 用户执行 `tbmail password-set --account <id> --protocol imap`；不要把凭据发给 Agent |
| 「同步邮件」失败 | host 可见的 `mcp__thunderbird__*` 缺失 | 为同步按钮添加 host 可见 MCP 行；邮件整理本身不依赖它 |
| 升级后仍跑旧 prompt | 旧任务里保存了旧 prompt | 打开 **📬 整理邮件** 再点一次 **保存定时设置** 刷新受管任务 |
| 出现重复任务 | task id 丢失或标记被改 | 检查自动化任务与 `email-automation.json`，每个稿件库只保留一个带标记任务 |

## 9. Agent 安全规则

- 部署/测试期间不发送、不起草、不删除、不移动、不归档、不修改邮件标记。
- 不索要也不暴露邮箱密码/授权码。
- 不要用 `schedule_create` 手工建这个任务；使用工作台 API/UI，保持受管 prompt 与状态一致。
- 不要手工修改 profile 文件；使用插件管理/配置机制或环境变量。
- 如实报告未验证的行为：任务列表里存在任务不等于会话已完成；要检查实际新会话和报告文件。
