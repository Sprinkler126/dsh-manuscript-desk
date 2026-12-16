# 面向 Agent 的部署教程

本教程面向被要求「在另一台 DSH 实例上安装 dsh-manuscript-desk，并启用定时邮件整理」的其他 AI Agent（或管理员）。本包无需构建、无运行时 npm 依赖。

在 DSH `0.2.2-rc.5`（Windows Desktop）上验证过；界面标签以中文 DSH 为准，括号内给英文。

## 1.19 安装与升级要点

1. 先暂停旧设备的整理任务，备份整个稿件库。迁移 Manuscripts/、settings.json、mail-review.json、mail-analysis/ 和需要的报告，保留原稿号、大小写和文件编码。不要迁移 email-automation.json、凭据和临时锁文件。
2. 按下文安装，或在现有安装目录更新代码后重载 DSH。确认 package.json 版本、editor-tools.js、analysis.js 和管理工具均可用。不要同时启用本地版和公开版。
3. 在无邮箱权限的临时目录运行 npm test。确认 test/editor-regression.mjs 和 test/analysis-regression.mjs 均通过。用 ms_get 查询一个明确允许的样例，核对 revision、round、actions 和 reviewer_id。按[编辑手册](EDITOR_GUIDE.md)先做一次预览，确认 applied=false 且原稿不变。
4. 只需编辑和 AI 状态修改时无需接邮箱。同步、自动归档、分析的配置分别见 [Thunderbird 手册](THUNDERBIRD.md)。分析需在宿主工具名单加 get_email，保留 list_accounts 以发现已发送目录。标准会话可见 ms_analysis_input、ms_analysis_search、ms_analysis_submit。使用旧版工具白名单的设备需补上 ms_analysis_search，重载后新建分析会话。先用只读测试账号验证，再根据需求启用自动归档。
5. 已有定时任务请重新保存设置，更新英文邮件识别规则。核对新设备任务时间、时区和下次运行时间。旧版脚本不能再只传 status，必须使用新版校验字段并检查 applied。

## 验收清单

不要只装完就结束，逐项确认：

- [ ] 插件包已安装，插件行 `include:manuscript-desk` 处于 active。
- [ ] `GET <DSH_WEB_URL>/manuscript-desk/board` 返回 `{"ok":true,...}`。
- [ ] 如果要做邮件整理：
  - [ ] DSH 提供 `schedule` 服务；`GET <DSH_WEB_URL>/manuscript-desk/email-automation` 返回 `"available": true`。
  - [ ] 标准会话能拿到 `mail_assistant` 工具（见「邮件助手前置条件」）。
  - [ ] 插件的 `account` 与要扫描的 Thunderbird 账号一致。
  - [ ] 稿件库路径与 `session_cwd` 配置正确，新会话能够写入报告。
  - [ ] DSH 自动化任务中存在「审稿工作台 · 邮件整理」任务，且 active/paused 状态符合预期。
  - [ ] 手动运行一次能创建会话并写入 `<稿件库>/邮件整理/YYYY-MM-DD_HHmm.md`，报告无工具错误才算通过。

任何情况下不要把邮箱授权码、密码放进提示词、报告、仓库或对话。

## 部署顺序

先验证本地看板。只需要按稿号归档时，接入[宿主 Thunderbird MCP](THUNDERBIRD.md)，通过两次同步验收后即可结束。仅需只读 INBOX 整理时跳过宿主行，配置 mail 预设和调度服务。两种功能都需要时分别验证。项目结构见[模块说明](ARCHITECTURE.md)。

## 1. 安装插件包

1. 克隆仓库。最后一步用于本机验证，需要 Node.js 20+，未安装 Node 时可跳过测试，直接使用 DSH 加载插件目录。无需 npm install。

   ```sh
   git clone https://github.com/Sprinkler126/dsh-manuscript-desk.git
   cd dsh-manuscript-desk
   npm test
   ```

2. 如果当前 Agent 有 `plugin_manager` 工具，用本地绝对路径安装：

   ```json
   {
     "action": "install_bundle",
     "target": "D:\\path\\to\\dsh-manuscript-desk"
   }
   ```

   只有已发布 npm 包时才使用包名 `dsh-manuscript-desk` 或 tarball。不要手工复制到 profile，不要手工改 profile 的 `package.json` / `cordis.patch.yml`。

3. 如果没有 `plugin_manager`，把本地目录告诉用户，请用户在 **插件 → 添加插件**（Plugins → Add plugin）中选择该目录并启用。不要为了获得工具去改 preset。

4. 确认插件行 `include:manuscript-desk` / 模块 `dsh-manuscript-desk` 为 active，然后打开工作台或请求：

   ```text
   GET <DSH_WEB_URL>/manuscript-desk/board
   ```

   返回 404 说明插件或 Web 路由未生效；返回 401 说明需要浏览器会话认证，改用 UI 或已认证会话验证，不要寻找 token。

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

稿件库会在首次使用时创建。想直接看示例，把 `examples/Manuscript Desk` 复制到配置的稿件库路径。

## 2. 选择邮箱账号

邮件整理会把插件配置的 `account` 传给 `mail_assistant`，所以它必须是真实存在的 Thunderbird MCP 账号 ID：

- 如果 `mail_assistant` 可用，让它调用 `mcp__thunderbird__list_accounts` 并返回账号 ID 与邮箱地址，选择用户要用的邮箱；
- 或者直接问用户；
- 不要让用户发送授权码或把凭据贴进对话。`thunderbird-mcp` 通过 `tbmail password-set` 或 DSH credentials 自己保存 IMAP 凭据。

把选定的账号 ID 设置到插件 `account` 配置或 `DSH_MANUSCRIPT_DESK_ACCOUNT`。

## 邮件助手前置条件

工作台的「📬 整理邮件」不直接读 IMAP。它会新建一个标准会话，由主会话委派给 `mail_assistant`。因此：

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

## 4. 创建并验证定时任务

**不要用通用 `schedule_create` 手工创建这个任务。** 工作台拥有专用提示词、唯一标记和状态文件；通过工作台创建才能保证 prompt、target、session 目录和任务 ID 记录一致。

### 方式 A：工作台界面

1. 打开侧边栏 **审稿工作台**。
2. 点击 **📬 整理邮件**。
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
