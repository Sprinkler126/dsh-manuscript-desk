# DSH 审稿工作台（dsh-manuscript-desk）

**dsh-manuscript-desk** 是面向 DeepSeek Harness（DSH）的本地优先期刊审稿工作台。稿件以纯 Markdown 笔记保存，工作台提供审稿看板、审稿人与截止日期管理、Agent 工具，并可选接入 Thunderbird 邮件流。

> 界面当前以中文为主，插件元数据提供中英文。无需构建步骤，也没有运行时 npm 依赖。

English README: [README.md](README.md)

**让其他 Agent 来部署？** 请按 [面向 Agent 的部署教程](docs/AGENT_DEPLOY.zh.md)（英文版：[AGENT_DEPLOY.md](docs/AGENT_DEPLOY.md)）逐步执行，包含安装、`mail_assistant`/Thunderbird 配置、DSH 自动化任务创建与验证。

## 1.19 快速导航

- **换机安装**请按[部署与验收](docs/AGENT_DEPLOY.zh.md)配置插件、可选邮箱和定时任务。
- **请 AI 协助改稿**先看[编辑操作手册与 JSON 示例](docs/EDITOR_GUIDE.md)。本版更新工具默认只预览。旧脚本必须先用 ms_get 获取版本、轮次和阶段，明确传 apply=true 才会写入。
- **英文稿件**保留原稿号、英文标题、作者拼写和邮箱。搜索可不区分大小写、常见重音及弯引号。写入仍需核对准确稿号与邮箱。


[新设备部署](docs/AGENT_DEPLOY.zh.md) · [Thunderbird 接入与验收](docs/THUNDERBIRD.md) · [项目结构和数据流](docs/ARCHITECTURE.md)

今日待办按稿号聚合。每篇稿件只占一张卡，按最高优先级归入紧急处理、需要我操作、等待他人或即将到期。截止时间与回稿、待回稿、邀请中人数同卡显示。邮件待确认单独计数。

## 编辑流程

1. 新稿从初审开始。打开详情中的「轮次与决定」，选择送外审、退稿或小修。选择后核对阶段、期限和说明，再点确认。新阶段的截止日期留空会清除旧日期。
2. 添加审稿人，登记邀请和截止日期。对方回复后点「接受邀请」或「拒绝邀请」。已接受者可以延期、退出或登记回稿。延期默认加七天，可改日期后保存。点「编辑」可更正误记状态，回稿后可补录推荐决定和意见。所有操作只更新本地记录。
3. 意见不一致时可补邀。收齐后由编辑决定提交终审、返修或退稿。未收齐时提前结束外审会显示提醒。退修时可设置作者期限。
4. 返修到达后点「登记作者回复」，先保存作者回复或修订稿引用，再选择重新外审或编辑复核。两条路径均归档上一轮，再进入新轮次。原审稿人需逐人复邀，不自动继承接受状态。点击 R1 历史查看上一轮记录。
5. 终审可录用、退稿、退修或送回外审。结稿后停止待办并锁定审稿人编辑。阶段下拉框和拖动看板只用于更正阶段，不生成决定或新轮次。手动更正后请检查本轮决定是否也需修正。
6. 快捷操作按默认阶段名匹配。改名后仍可通过顶部下拉框更正阶段，并在本轮记录里补录决定。
7. 在「轮次与决定」选择 R1 等历史轮次，通过「编辑轮次」修改日期、归档阶段、目标人数、决定、回复和附件。通过「更正审稿人」修改审稿人资料、意见与推荐决定。可补录、移除历史审稿人，移除后邮件转入该轮稿件往来。更正会追加进度记录，不改变当前阶段。
8. 当前与历史审稿人均在「已回稿」时显示推荐决定下拉框，可选录用、小修、大修、退稿或未填写。旧稿中的其他值保留为原记录。

## 工作台使用说明

- 「今日待办」按逾期、待处理和未来七天截止排序。邀请满五个自然日提醒，默认目标为两份意见。点待办进入稿件详情。
- 点击「轮次与决定」右上角的「本轮设置」，设置目标人数并补充材料。附件只保存引用。
- 「状态」勾选结稿阶段。旧设置首次按完整名称识别，拟录用保留在审。审稿统计仅覆盖各篇当前轮次，缺失起止日期的记录不计入均值。
- 「邮件中心」处理新版整理任务通过 ms_queue_email 提交的线索，保存在稿件库 mail-review.json。已有定时任务需在插件中重新保存一次以更新提示词。旧 Markdown 报告不自动导入。确认和忽略只写本地文件。
- 询问 DSH 今日待办、审稿意见共识、返修逐条回应或决定信草稿。由当前会话根据已录入文本生成，附件内容需另外提供。遵守期刊保密要求。
- 旧稿无需批量转换，首次写入会补充审稿人标识。发现版本冲突时请重新打开详情再编辑。文件锁协调插件写入，外部编辑器不参与锁定。若进程异常中断，确认无写入进程后再处理残留的 .lock 文件。

## 功能

- **审稿看板**：状态列撑满高度、各自独立滚动（各阶段稿件数量不一致也不会撑乱布局），支持拖动列边缘调整列宽并记住宽度（双击恢复自动宽度）、拖拽流转、按列排序和全局搜索。筛选区压缩为一行两块：左侧是标签/期刊筛选，右侧是暖色紧凑截止日期块（日期输入 +「已逾期 / 7天内 / 本月 / 审稿人逾期」快捷筛选，按钮上直接显示对应稿件数量）。卡片展示作者、期刊/类别、到期状态、标签、审稿人状态点和审稿逾期提示。
- **稿件详情**：编辑元数据；新增、编辑、删除审稿人；按稿件或审稿人分组查看来往邮件（按日期倒序）；查看完整进度记录并直接追加进展备注。
- **删除稿件**：详情头部提供删除入口，确认弹窗要求输入完整稿号；只删除稿件 Markdown 笔记，不删除 Thunderbird 中的邮件或文件夹。
- **状态管理**：新增、重命名、调整顺序和移除审稿阶段。重命名会迁移现有稿件；移除有稿件的状态时必须选择迁移目标，保存后统一迁移并追加进度记录。
- **邮件整理**：工具栏「📬 整理邮件」按钮可立即整理一次，也可创建每日 DSH 自动化任务。每次运行会打开一个新的标准会话：读取稿件索引 → 委派 `mail_assistant` 只读扫描邮箱 → 只关联高置信度的审稿相关邮件 → 在稿件库的 `邮件整理/` 写报告，不确定的邮件进入待人工确认。
- **Agent 工具**：`ms_new`、`ms_list`、`ms_get`、`ms_update_status`、`ms_update_reviewer`、`ms_attach_email`、`ms_detach_email`、`ms_sync_folders`。
- **审稿工作流 skill**：`manuscript-review-desk`，包含状态流、邮件归类规则、保密提示和硬规则。
- **Markdown 稿件库**：每篇稿件是 `Manuscripts/` 下的 `.md` 文件，带 YAML frontmatter，可备份、版本管理，也可用 Obsidian + Dataview 打开。
- **可选 Thunderbird 集成**：配置 `thunderbird-mcp` 后可按稿件文件夹同步审稿邮件；不配置也能使用看板、详情、状态管理和稿件工具。

## 快速开始

### 环境要求

- 已安装插件管理器的 DeepSeek Harness Desktop 或 Web（在 DSH `0.2.2-rc.5` + Windows 上验证）。
- 仅本地运行测试时需要 Node.js 20+；DSH 自带运行时。
- Thunderbird 与 `thunderbird-mcp` 为可选项。

### 从本地目录安装

1. 克隆或下载本仓库：

   ```sh
   git clone https://github.com/Sprinkler126/dsh-manuscript-desk.git
   ```

2. 打开 DSH 的 **插件** 页面，选择添加/安装本地插件，指向本仓库目录；如插件显示为禁用，请启用。
3. 打开侧边栏的 **审稿工作台**。

如果当前 Agent 提供 `plugin_manager` 工具，也可以用该目录的绝对路径调用 `install_bundle`。

发布到 npm 后，可在 DSH 插件管理器中直接使用包名 `dsh-manuscript-desk` 安装。

### 示例与迁移

首次建稿会创建稿件库。演示时把 examples/Manuscript Desk 复制到新的空目录，把 root 指向副本，避免与正式库混用。仓库根目录和稿件库目录需要分开。迁移前先备份，按[部署手册](docs/AGENT_DEPLOY.zh.md)迁移数据与任务。

## 配置项

插件行支持以下配置：

| 字段 | 默认值 | 环境变量 | 含义 |
|---|---|---|---|
| `root` | `~/Manuscript Desk` | `DSH_MANUSCRIPT_DESK_ROOT` | 稿件库目录 |
| `account` | `account1` | `DSH_MANUSCRIPT_DESK_ACCOUNT` | 同步、创建文件夹和邮件整理使用的 Thunderbird MCP 账号 ID |
| `auto_file` | `false` | — | 配合 flat 开启 [AI 自动归档](docs/THUNDERBIRD.md#5-可选的一级目录自动归档) |
| `folder_mode` | `prefixed` | — | 设为 `flat` 时在邮箱根目录使用稿号，兼容旧前缀目录 |
| `folder_prefix` | `Manuscripts` | — | Thunderbird 文件夹前缀，例如 `Manuscripts.MS-2026-001` |
| `session_cwd` | `root` 的父目录 | — | 邮件整理自动化任务创建会话时使用的工作目录 |
| `agent_preset` | `standard` | — | 邮件整理任务使用的 Agent preset |
| `email_time` | `09:00` | — | 邮件整理默认每日运行时间 |
| `email_timezone` | 宿主时区 | — | 邮件整理定时任务的 IANA 时区 |
| `email_lookback_hours` | `24` | — | 每次整理扫描最近多少小时的邮件（1–336） |

优先级：插件行 config > 环境变量 > 默认值。`root` 支持 `~` 展开。

普通使用默认值即可。不想编辑 DSH profile 文件时，可在启动 DSH 前设置环境变量：

```sh
DSH_MANUSCRIPT_DESK_ROOT="/data/manuscripts" DSH_MANUSCRIPT_DESK_ACCOUNT="account1" dsh
```

也可以在 `cordis.patch.yml` 的插件行显式配置：

```yaml
- insert:
    - id: manuscript-desk
      name: 'dsh-manuscript-desk'
      config:
        root: '/data/manuscripts'
        account: account1
        folder_prefix: Manuscripts
```

## Thunderbird 邮件联动

| 入口 | 需要配置 | 功能 |
|---|---|---|
| 同步邮件 | [宿主 MCP](examples/cordis.thunderbird-mcp.example.yml) | 按稿号匹配文件夹，读取邮件头，逐稿显示新增、更新、跳过、待确认和错误 |
| 整理邮件 | [mail 预设与委派工具](examples/cordis.mail-assistant.example.yml) 和 schedule | 用 mail_assistant 扫描 INBOX，写本地报告 |
| 邮件中心 | 稿件库 | 人工选择稿件和审稿人，确认或忽略 |

默认配置下同步只读邮箱。启用 `folder_mode: flat` 和 `auto_file: true` 后，「同步邮件」还会补建缺失的稿号目录，并将本轮已关联、仍在收件箱的来信归档。展开结果可为未建稿的目录补建本地稿件。首次接入先读[配置步骤与验证用例](docs/THUNDERBIRD.md)。

## 邮件整理与 DSH 自动化任务

打开审稿工作台，点击工具栏的 **📬 整理邮件**：

- **立即整理一次**：创建一个新的 DSH 会话（使用配置的 preset 和工作目录 `session_cwd`），主会话会：
  1. 用 `ms_list` / `ms_get` 读取稿件索引；
  2. 委派 `mail_assistant` 只读扫描配置账号 INBOX 最近一段时间；
  3. 只把高置信度匹配邮件用 `ms_attach_email`（开启自动归档时使用 `ms_file_email`）关联到稿件；
  4. 在 `<稿件库>/邮件整理/` 写入带时间的 Markdown 报告。
- **每天自动整理**：在 DSH 自动化任务中创建或更新一个每日任务（可设置时间和时区）。任务会出现在 DSH 的「自动化任务」页面，可在那里暂停、修改或查看运行记录。工作台把受管任务的 id 存在 `<稿件库>/email-automation.json`。
- 整理流程不发送、不保存草稿、不删除邮件，仅启用自动归档时移动邮件，也不修改已读/星标状态。只有「确与审稿相关但归属不确定」的邮件会列入报告的「待人工确认」；招聘、营销、订阅、CI 通知等明显无关邮件只计入「未匹配/其他」，不会自动关联。

自动化任务依赖标准 DSH Web 组合自带的 `@deepseek-ai/dsh-schedule` 服务；如果当前 DSH 未启用该服务，面板会明确提示，无法启动或设置定时整理。

## 分析邮件与处理记录

1. 先「整理邮件」。若发现错分，在邮箱中移动到正确的稿号目录，再「同步邮件」。在「邮件中心」核对尚未确定的归属。
2. 点「分析邮件」进入「分析结果」，选择单稿或批量分析。每篇稿件使用独立的 DSH 新会话。首次覆盖进行中稿件本轮已关联的收件，之后只分析没有结果的新来信。每篇每次最多 5 封，按日期从早到晚处理。剩余邮件可继续分析。分析不自动运行。
3. 核对卡片上的邮件主题、发件人、依据与建议。接受才会写入稿件。审稿人建议大修只登记回稿和推荐意见。无法确认的建议只能追加备注。拒绝保留卡片，稿件不变。稿件版本变化会阻止应用旧建议，可标为失效后重新分析。
4. 默认显示今天生成或处理的记录。选日期或「全部日期」，再按稿号、标题、审稿人、发件地址、主题、Message-ID、分析依据等搜索。接受与拒绝都有时间记录。右键点击稿号、标题、作者或邮箱可复制对应值。

当新邮件只写了 “I agree” 或提到上次邀请时，AI 可通过 ms_analysis_search 按需查阅本稿既往邮件、收件箱及已发送。先看摘要，再按需读取正文。结果卡片可展开「AI 补查的往来邮件」，回查实际读过正文的来源。补查不关联或移动邮件，也不为旧邮件新增建议。

宿主 MCP 需额外提供 get_email，详见[分析设置](docs/THUNDERBIRD.md#6-分析邮件)。分析会将稿件摘要、最近进度和邮件正文片段发给配置的模型。换机时请一并迁移稿件库下的 mail-analysis/，其中包含处理历史和去重记录，删除稿件不会自动清除此目录。

## 稿件库格式

```text
Manuscript Desk/
├── settings.json             # 状态列表与顺序
├── Manuscripts/
│   ├── MS-2026-001.md
│   └── MS-2026-002.md
├── Templates/
│   └── manuscript-template.md
└── Overview.md               # 可选的 Obsidian Dataview 总览
```

每篇稿件是带 YAML frontmatter 的 Markdown 文件：

```yaml
---
type: manuscript
manuscript_id: MS-2026-001
title: 示例稿件
authors: 张三; 李四
status: 外审
due: "2026-12-20"
journal: 示例期刊
category: 研究论文
reviewers:
  - name: 张教授
    affiliation: 示例大学
    email: zhang@example.edu
    status: 邀请中
    invited_date: "2026-12-15"
    due_date: "2026-12-28"
    emails: []
tags:
  - manuscript
emails: []
---
```

- 稿号会作为文件名（`Manuscripts/<稿号>.md`），请保持唯一，不要包含路径分隔符。
- 删除稿件只会移除对应的 `.md` 文件；进度记录保存在该文件中，也会一并删除，需要留档请先备份稿件库。
- 邮件记录只保存 Message-ID、文件夹和主题等关联信息，不会从 Thunderbird 复制邮件内容；解除邮件关联也不会删除 Thunderbird 中的原邮件。

## Agent 工具与 skill

| 工具 | 用途 |
|---|---|
| `ms_new` | 新建稿件笔记 |
| `ms_list` | 列出稿件，可按状态或是否超期筛选 |
| `ms_get` | 读取稿件、审稿人和分组邮件清单 |
| `ms_update_status` | 预览或执行正式流转、阶段更正、稿件截止或备注 |
| `ms_update_reviewer` | 预览或登记本轮审稿人接受、拒审或回稿 |
| `ms_attach_email` | 按稿件库内的 Message-ID 关联邮件 |
| `ms_detach_email` | 解除邮件关联 |
| `ms_sync_folders` | 批量同步并归类稿件文件夹中的邮件 |

其他工具包括 `ms_today`、`ms_check_reviewers`、`ms_history`、`ms_queue_email`，以及供当前会话汇总材料和拟稿的 `ms_review_summary`、`ms_compare_revision`、`ms_draft_decision`、`ms_draft_reminder`。

内置 skill `manuscript-review-desk` 记录了状态流、邮件归类、保密提示和硬规则（禁止发信、禁止删信、录用/退稿需用户确认）。

## 安全与隐私

- 稿件库是本地纯文本 Markdown。
- Agent 通过插件工具读取稿件信息时，这些内容会随对话发送给所配置的模型服务商；请先确认期刊保密要求。
- 通过 `thunderbird-mcp` 读取邮件正文时，邮件内容会发送给模型服务商；不需要全文时优先只搜索邮件头。
- 工作台不提供发信或删信操作。
- 默认邮件整理对邮箱只读：只把匹配邮件关联到稿件笔记并写报告，不发信、不删除、不移动、不归档、不修改已读/星标。
- 每日自动化任务会创建一个新的 DSH 会话；报告和关联操作都在本地稿件库完成。若使用云端模型，整理提示词会发送给所配置的模型服务商。

## 开发与测试

Node.js 20+，无需安装 npm 依赖。执行 `npm test` 和 `npm run pack:check`。后端由 routes.js 与 tools.js 共用 workflow.js、mail.js 和 ops.js，涉及邮件的外部调用集中在 thunderbird.js 和宿主路由。详见[模块说明](docs/ARCHITECTURE.md)。

## 许可证

MIT，详见 [LICENSE](LICENSE)。
