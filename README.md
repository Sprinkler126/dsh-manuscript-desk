# Manuscript review desk for DeepSeek Harness

**dsh-manuscript-desk** is a local-first journal manuscript review workbench for DeepSeek Harness (DSH). It keeps manuscripts as plain Markdown notes, adds a review kanban board, reviewer and deadline tracking, agent tools, and an optional Thunderbird email workflow.

> The UI is currently Chinese-first, with English and Chinese plugin metadata. The code has no build step and no runtime npm dependencies.

## Install with a DSH agent

> Install https://github.com/Sprinkler126/dsh-manuscript-desk from a persistent local checkout. Follow skills/install-manuscript-desk/SKILL.md, preserve data and verify activation. Keep optional mail and AI off for a new installation.

[Portable installer skill](skills/install-manuscript-desk/SKILL.md) · [Installation and offline packages](docs/AGENT_DEPLOY.md) · [中文](docs/AGENT_DEPLOY.zh.md)

Run `node desk-check.mjs` in a trusted checkout for a temporary preflight and exact DSH installation arguments. The plugin loads its own editorial skill. Current features include per-day task filters, recurring reminders, author communication templates, a copy-only Chromium extension and subject-based mail rules. AI mail organization is opt-in.

## Editorial workflow

[Editor and AI operations guide](docs/EDITOR_GUIDE.md) · [Deployment and upgrade](docs/AGENT_DEPLOY.md)

**Migration for agent callers.** Use ms_get to retrieve the exact manuscript ID, revision, round and current status. ms_update_status and ms_update_reviewer preview by default. Pass apply=true only for authorized changes and re-read to verify. Never convert a reviewer recommendation into an editorial decision.


[Deployment](docs/AGENT_DEPLOY.md) · [Thunderbird setup (中文)](docs/THUNDERBIRD.md) · [Architecture (中文)](docs/ARCHITECTURE.md)

Today's tasks and ms_today share one card per manuscript, sorted by priority then due date. The invitation gap accounts for pending invitations. The workbench also supports independent review rounds, historical corrections, reviewer recommendations, editorial decisions and a manual email queue. These records stay in the vault.

## Features

- **Review board** — full-height status columns with independent scrolling (so uneven manuscript counts stay contained), drag-to-resize column widths persisted in browser storage (double-click a handle to reset to auto-fit), drag-and-drop status changes, per-column sorting and global search. The compact filter row has two blocks: tag/journal chips on the left and an amber-tinted deadline block on the right with date inputs and `已逾期 / 7天内 / 本月 / 审稿人逾期` chips. Deadline chips show the relevant manuscript counts and apply the corresponding filter. Cards show authors, venue/category, due-date state, tags, reviewer dots and reviewer-overdue badges.
- **Manuscript detail** — edit metadata; add, edit, and remove reviewers; view emails grouped by manuscript or reviewer (newest first); view the full progress log and append progress notes.
- **Delete manuscript** — available from the detail header. The confirmation dialog requires typing the full manuscript ID. Only the Markdown note is deleted; Thunderbird emails and folders are not touched.
- **Status manager** — add, rename, reorder, and remove review stages. Renaming migrates existing manuscripts. Removing a non-empty stage requires choosing a migration target; manuscripts are moved and a progress entry is appended.
- **Email organization** — preview and group INBOX headers by manuscript ID, with optional daily matching. AI assistance is off by default.
- **Agent tools** — `ms_new`, `ms_list`, `ms_get`, `ms_update_status`, `ms_update_reviewer`, `ms_attach_email`, `ms_detach_email`, and `ms_sync_folders`.
- **Review workflow skill** — `manuscript-review-desk`, with status workflow rules, safety rules, and email classification conventions.
- **Markdown vault** — every manuscript is a `.md` file with YAML frontmatter under `Manuscripts/`, so the vault can be backed up, versioned, or opened in Obsidian with Dataview.
- **Optional Thunderbird integration** — configure `thunderbird-mcp` to import review emails into per-manuscript folders. Email sync is not required for the board, notes, or status workflow.

## Quick start

### Requirements

- DeepSeek Harness Desktop or Web with the plugin manager (tested with DSH `0.2.2-rc.5` on Windows).
- Node.js 20+ only for running the tests locally; DSH provides its own runtime.
- Thunderbird and `thunderbird-mcp` are optional.

### Install from a local checkout

1. Clone or download this repository:

   ```sh
   git clone https://github.com/Sprinkler126/dsh-manuscript-desk.git
   ```

2. In DSH, open the **Plugins** page and use **Add plugin** (Chinese UI: **插件** 页面中的添加插件入口), then select this repository directory. If the plugin is listed but disabled, enable it.
3. Open the sidebar entry **Manuscript review desk / 审稿工作台**.

If your DSH agent has the `plugin_manager` tool, the same local directory can be installed with `install_bundle` using its absolute path.

When a published npm package is available, install it through DSH's plugin manager using the package spec `dsh-manuscript-desk` instead of a directory.

### First run

The vault is created on demand. To try the demo, copy examples/Manuscript Desk to a new empty directory outside the repository and set root to that copy. Keep live data separate. See the [deployment playbook](docs/AGENT_DEPLOY.md) before migrating.

## Configuration

The plugin accepts these row config fields:

| Field | Default | Environment fallback | Meaning |
|---|---|---|---|
| `root` | `~/Manuscript Desk` | `DSH_MANUSCRIPT_DESK_ROOT` | Markdown vault directory |
| `account` | `account1` | `DSH_MANUSCRIPT_DESK_ACCOUNT` | Thunderbird MCP account id used by sync, folder creation and email organization |
| `auto_file` | `false` | — | In flat mode, file high-confidence INBOX matches with server MOVE. See [setup](docs/THUNDERBIRD.md). |
| `folder_mode` | `prefixed` | — | Set to `flat` for root-level manuscript IDs, retaining legacy prefixed folders |
| `folder_prefix` | `Manuscripts` | — | Thunderbird folder prefix, e.g. `Manuscripts.MS-2026-001` |
| `session_cwd` | parent of `root` | — | Working directory of sessions created by the email-organization Automation task |
| `agent_preset` | `standard` | — | Agent preset used by the email-organization task |
| `email_time` | `09:00` | — | Default daily time for the email-organization schedule |
| `email_timezone` | host timezone | — | IANA timezone for the email-organization schedule |
| `email_lookback_hours` | `24` | — | How many hours of inbox mail each email-organization run scans (1–336) |

Precedence is plugin config row → environment variable → default. `root` supports `~` expansion.

For a normal installation the defaults are enough. To change the vault location without editing DSH profile files, set the environment variable before launching DSH:

```sh
DSH_MANUSCRIPT_DESK_ROOT="/data/manuscripts" DSH_MANUSCRIPT_DESK_ACCOUNT="account1" dsh
```

The plugin row in `cordis.patch.yml` also accepts explicit config:

```yaml
- insert:
    - id: manuscript-desk
      name: 'dsh-manuscript-desk'
      config:
        root: '/data/manuscripts'
        account: account1
        folder_prefix: Manuscripts
```

## Optional Thunderbird integration

The [host MCP row](examples/cordis.thunderbird-mcp.example.yml) enables **同步邮件**. Each folder named Manuscripts.ID or Manuscripts/ID maps to a manuscript. The plugin groups by Message-ID and exact reviewer addresses, preserves existing decisions and lists partial failures by manuscript. No remote deletions propagate. A new message appearing under multiple manuscripts goes to **邮件中心** for confirmation. The default read-only example cannot create IMAP folders.

With `folder_mode: flat` and `auto_file: true`, **同步邮件** also creates missing folders and moves uniquely linked current-round INBOX mail after a complete scan. Existing legacy folders are reused. The plugin verifies Message-ID and read state after MOVE. Expand the summary to create a local manuscript for a suggested folder, enter its title, then sync again. Sync never changes editorial decisions.

The separate [mail preset](examples/cordis.mail-assistant.example.yml) and schedule service enable **AI 增强整理**, which scans INBOX only. See the [deployment playbook](docs/AGENT_DEPLOY.md) for account configuration and checks.

## Email organization and DSH Automation

Open **📬 整理邮件** to preview or apply subject matching. Existing IDs match whole tokens regardless of case. New IDs default to a journal code and 6–8 digits separated by a hyphen. In comma-separated patterns, # matches a digit, ? one alphanumeric character and * any number of alphanumeric characters. Confirm new manuscripts and run again. Multi-ID messages require manual review. Daily matching runs on the host clock while DSH is online.

AI is off by default. The plugin attempts to pause existing managed AI tasks on startup when disabled. Enable AI, save and open **AI 增强整理** for these options.

- **立即整理一次** creates a fresh DSH session (configured preset, working directory from `session_cwd`), then the main session:
  1. reads the manuscript index with `ms_list` / `ms_get`;
  2. delegates a read-only scan of the configured account's INBOX over the lookback window to `mail_assistant`;
  3. attaches only high-confidence matches with `ms_attach_email` (or `ms_file_email` for automatic filing);
  4. writes a dated Markdown report under `<vault>/邮件整理/`.
- **每天自动整理** creates or updates a DSH Automation task (daily at the chosen time/timezone). It appears in DSH's Automation tasks page and can be paused, edited or inspected there. The workbench stores the managed task id in `<vault>/email-automation.json`.
- The workflow never sends or drafts mail, only moves mail when auto_file is enabled and never deletes mail, and never changes read/flag state. Only review-related but uncertain emails are listed as **待人工确认**; clearly unrelated mail (recruiting, marketing, subscriptions, CI notifications) is counted under **未匹配/其他** and is not attached.

The schedule service is part of the standard DSH web composition (`@deepseek-ai/dsh-schedule`). If it is unavailable, the panel shows that both immediate and scheduled runs are disabled.

## Mail analysis and decisions

After organizing mail and syncing manual corrections, open 分析邮件. Enable DSH schedule and add get_email to the host Thunderbird tool allowlist alongside search_live_email. Each new session receives one manuscript's history and up to five previously unanalyzed inbound emails from its current round. Up to 2,400 characters per message go to the configured model. Attachments are excluded.

For an incomplete reply the session may call ms_analysis_search to look up linked correspondence across rounds, INBOX or the configured Sent folder. Keep list_accounts available for Sent discovery. Each analysis can request six header searches and three additional body excerpts (up to 1,600 characters each). A shared address alone never establishes ownership. Cards list the additional messages read.

Review suggestions in 分析结果. Accept to apply the displayed change or reject to leave the manuscript untouched. Both actions persist in the vault's mail-analysis/ directory. Migrate this directory with the vault. Search by date of generation or decision, title, manuscript ID, sender, or evidence. Right-click a title, ID, author, or address to copy it.

## Vault format

```text
Manuscript Desk/
├── settings.json             # status list and order
├── Manuscripts/
│   ├── MS-2026-001.md
│   └── MS-2026-002.md
├── Templates/
│   └── manuscript-template.md
└── Overview.md               # optional Obsidian Dataview overview
```

Each manuscript is a Markdown file with YAML frontmatter:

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

- The manuscript ID is used as the filename (`Manuscripts/<id>.md`); keep IDs unique and avoid path separators.
- Deleting a manuscript removes only its Markdown file. Review history is stored in that file and is therefore removed with it; back up the vault if you need an audit trail.
- Emails are referenced by Message-ID, folder and subject, not copied out of Thunderbird. Detaching an email association does not delete the Thunderbird message.

## Agent tools and skill

| Tool | Purpose |
|---|---|
| `ms_new` | Create a manuscript note |
| `ms_list` | List manuscripts; filter by status or overdue |
| `ms_get` | Read one manuscript with reviewers and grouped email lists |
| `ms_update_status` | Preview or apply a workflow action, stage correction, due date or progress entry |
| `ms_update_reviewer` | Preview or record a current reviewer response or report |
| `ms_attach_email` | Associate an email by Message-ID within the vault |
| `ms_detach_email` | Remove an email association |
| `ms_sync_folders` | Batch import and classify emails from manuscript folders |

The bundled skill `manuscript-review-desk` documents the status workflow, email classification, confidentiality rules, and hard safety rules (no sending mail, no deleting mail, confirm final decisions such as acceptance/rejection).

Additional tools include ms_today, ms_check_reviewers, ms_history and ms_queue_email. The active session uses ms_review_summary, ms_compare_revision, ms_draft_decision and ms_draft_reminder to gather evidence for summaries or drafts.

## Security and privacy

- The vault is local plain-text Markdown.
- When an agent reads manuscript data through the plugin tools, that data is sent to the configured model provider as part of the conversation. Review your journal's confidentiality policy before sending manuscript metadata to a cloud model.
- Reading email bodies through `thunderbird-mcp` sends those messages to the model provider. Prefer header-only searches when full bodies are not needed.
- The workbench contains no email-sending or email-deleting action.
- By default, the email-organization workflow is read-only with respect to the mailbox: it only attaches matching emails to manuscript notes and writes reports. It does not send, delete, move, archive or change mail flags.
- The daily Automation task opens a new DSH session; its report and any attachments happen locally in the vault. If you use a cloud model, the email scan prompt is sent to the configured model provider.

## Development and tests

Run `npm test` and `npm run pack:check` with Node.js 20+. No package install is needed. The panel in client.js calls routes.js. Agent tools in tools.js and the panel share workflow.js, mail.js and ops.js. thunderbird.js handles host IMAP queries. mail-task.js builds the session prompt. Tests use temporary vaults and simulated mail.

## License

MIT — see [LICENSE](LICENSE).
