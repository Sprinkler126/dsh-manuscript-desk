# 审稿工作台（Manuscript Review Desk）操作规程

本技能描述以稿件为核心的期刊审稿工作流，以及在 DSH 中使用 `dsh-manuscript-desk` 插件时必须遵守的规则。

## 工具总览

### 稿件工具（本插件提供）

| 工具 | 用途 |
|---|---|
| `ms_new` | 新建稿件笔记 |
| `ms_list` | 列出稿件（可按状态/超期筛选） |
| `ms_get` | 读取单篇稿件完整信息与关联邮件 |
| `ms_update_status` | 更新稿件状态/截止日期，自动写进度记录 |
| `ms_attach_email` | 把一封邮件关联到稿件（Message-ID + 文件夹） |
| `ms_detach_email` | 从稿件移除邮件关联 |
| `ms_sync_folders` | 批量同步并归类 Thunderbird 邮件 |

### 邮件工具（可选，取决于是否接入 thunderbird-mcp）

若 DSH 已接入 `thunderbird-mcp`，工具前缀为 `mcp__thunderbird__`。常用工具：

- `mcp__thunderbird__search_email` — 搜索本地索引（主题/发件人/正文关键词），离线可用
- `mcp__thunderbird__search_live_email` — 实时 IMAP 搜索（确保最新），支持 `account`/`folder`/`unread` 过滤
- `mcp__thunderbird__get_email` — 读取邮件正文（会发送给云端模型，见保密提示）
- `mcp__thunderbird__get_email_reference` — 获取邮件的 `thunderbird://` 引用链接
- `mcp__thunderbird__list_folders` — 列出本地索引中的文件夹
- `mcp__thunderbird__imap_list_folders` — 实时列出 IMAP 文件夹
- `mcp__thunderbird__update_email_flags` — 修改邮件标志（已读 `\Seen`、星标 `\Flagged`）
- `mcp__thunderbird__draft_email` — 起草新邮件（不发送）
- `mcp__thunderbird__draft_reply` — 起草回复（不发送）
- `mcp__thunderbird__save_draft_to_thunderbird` — 存草稿到 Thunderbird 草稿箱
- `mcp__thunderbird__mail_status` — 检查索引状态和账号配置
- `mcp__thunderbird__reindex` — 增量更新本地索引

邮件工具使用插件配置项 `account` 指定的账号（默认 `account1`）。如果不确定当前账号 ID，先调用 `mcp__thunderbird__list_accounts` 查看并向用户确认；不要读取其他账号。

## 邮件文件夹与同步

Thunderbird 中每篇稿件使用一个一层文件夹，例如：

```
Manuscripts.MS-2026-001   → 该稿件的全部往来邮件
```

- 把邮件拖进该文件夹后，可用工作台工具栏的「同步邮件」按钮，或调用 `ms_sync_folders`（传入 `folders` 数组，邮件头含 `from`/`to`/`cc`）。
- **审稿人自动聚类**：`from`/`to`/`cc` 中出现某位审稿人的邮箱（稿件的 `reviewers[].email`）→ 该邮件归到这位审稿人的 `emails`；未命中任何审稿人（包括自发自收、作者邮件等）→ 归到稿件层 `emails`。
- 邮件换文件夹/归属变化时会从旧位置移到新位置；同一 Message-ID 不重复记录。
- 若未配置 `thunderbird-mcp`，稿件管理、看板和状态流转仍可正常使用，邮件同步不可用。

## 审稿状态流

状态列表可在工作台的「状态」管理中新增、重命名、删除或调整顺序（保存在稿件库的 `settings.json`）。重命名会自动迁移已有稿件；删除状态时需为现有稿件选择迁移目标。

```
初审 → 外审 → 返修 → 终审 → 录用
                            ↘ 退稿
```

任何状态都可直接流转到「退稿」。状态更新使用 `ms_update_status`，同时在 `note` 中写明原因。

## 典型工作流

### 1. 新稿到达

1. 确认稿号（如 MS-2026-042），如无稿号可按期刊规范生成。
2. `ms_new` 创建笔记，填写标题、作者、截止日期。
3. 如已接入邮件工具，用 `mcp__thunderbird__search_live_email` 搜索相关邮件（主题含稿号或标题关键词，并传入配置的账号）。
4. 对每封相关邮件调用 `ms_attach_email` 进行关联（Message-ID + 文件夹）。
5. 确认关联无误后告知用户。

### 2. 关联今日新收邮件

1. `mcp__thunderbird__search_live_email` 或 `mcp__thunderbird__reindex` 后 `search_email` 搜索最近 N 天邮件。
2. 对每封邮件读取主题/发件人，推断所属稿件（主题中通常含稿号或关键词）。
3. 对推断结果逐条确认，不确定时向用户说明，**不得擅自关联**。
4. 确认后批量调用 `ms_attach_email`。

### 3. 状态推进

1. 收到外审意见邮件 → `ms_update_status` 将状态改为「返修」，note 中说明意见数量。
2. 作者返修稿到达 → `ms_attach_email` 关联新邮件，`ms_update_status` 记录返修时间。
3. 终审通过 → `ms_update_status` 改为「录用」（需用户确认）。

### 4. 检索超期外审

```
ms_list(status="外审", overdue_only=true)
```

列出截止日期已过的外审稿件，提示用户跟进。

### 5. 获取邮件引用链接

```
mcp__thunderbird__get_email_reference(message_id="<abc@example.com>", folder="INBOX", account="<configured-account>")
```

返回 `thunderbird://` 链接，可嵌入笔记或日报，点击即跳转 Thunderbird。

### 6. 邮件整理（工作台「整理邮件」按钮 / DSH 自动化任务）

工作台工具栏的「整理邮件」按钮和「邮件整理」自动化任务会打开一个新的标准会话，流程如下：

1. 主会话先用 `ms_list` / `ms_get` 读取稿件索引（稿号、标题、作者、审稿人邮箱）。
2. 委派 `mail_assistant` 只读扫描配置账号的 INBOX 最近一段时间（默认 24 小时）的邮件；邮件助手只返回候选和匹配依据，不修改邮件。
3. 主会话只对高置信度的候选调用 `ms_attach_email`；确与审稿相关但归属不确定的邮件写入报告「待人工确认」，明显无关邮件只计入「未匹配/其他」。
4. 在稿件库的 `邮件整理/` 写入一份带时间的 Markdown 报告。
5. 全程禁止发信、保存草稿、删除/移动/归档邮件、修改已读或星标状态。

## 硬规则（必须严格遵守）

1. **禁止发送邮件**：绝对不调用 `send_email`、`send_draft`、`send_draft_via_provider` 或任何带发件语义的工具，哪怕用户提出要求。如需起草回信，只允许 `draft_email` + `save_draft_to_thunderbird`，且必须明确告知用户。

2. **禁止删除邮件**：绝对不调用任何删除邮件的操作。`organize_emails` 只用于移动/归档，且需用户确认。

3. **状态更新需用户确认**：在调用 `ms_update_status` 将状态改为「录用」或「退稿」之前，必须先向用户确认，列出稿件信息和拟变更内容，收到明确同意后方可执行。

4. **邮件关联须有把握**：批量关联邮件时，对于无法确定归属的邮件，必须列出并询问用户，不得猜测后静默关联。

5. **写操作仅限稿件库目录**：稿件写入 `Manuscripts/`，邮件整理报告写入 `邮件整理/`，不写其他路径。

6. **邮件正文含保密信息**：调用 `get_email` 读取正文前，提醒用户邮件正文会发送给云端模型。建议优先用 `search_email`/`search_live_email`（返回主题/发件人/摘要），只在必要时才读全文。

7. **只使用配置的邮件账号**：所有邮件工具调用都传插件配置的账号（默认 `account1`）；除非用户明确指定另一个账号，否则禁止读取其他账号的邮件。

## 常用查询示例

```
# 列出所有外审稿件
ms_list(status="外审")

# 查看 MS-2026-001 的所有关联邮件
ms_get(manuscript_id="MS-2026-001")

# 搜索含稿号的邮件（实时）
mcp__thunderbird__search_live_email(query="MS-2026-001", account="<configured-account>")

# 超期外审稿件
ms_list(overdue_only=true, status="外审")

# 获取某封邮件的 thunderbird:// 链接
mcp__thunderbird__get_email_reference(message_id="<abc@journal.com>", folder="INBOX", account="<configured-account>")

# 给邮件加星标（挂到某稿件时一并标记）
mcp__thunderbird__update_email_flags(message_id="<abc@journal.com>", folder="INBOX", account="<configured-account>", add_flags=["\\Flagged"])
```
