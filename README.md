# Manuscript review desk for DeepSeek Harness

**dsh-manuscript-desk** is a local-first journal manuscript review workbench for DeepSeek Harness (DSH). It keeps manuscripts as plain Markdown notes, adds a review kanban board, reviewer and deadline tracking, agent tools, and an optional Thunderbird email workflow.

> The UI is currently Chinese-first, with English and Chinese plugin metadata. The code has no build step and no runtime npm dependencies.

**Deploying with an AI agent?** Follow the step-by-step [Agent deployment playbook](docs/AGENT_DEPLOY.md) (also available in [中文](docs/AGENT_DEPLOY.zh.md)); it covers installation, `mail_assistant`/Thunderbird setup, DSH Automation scheduling and verification.

## Features

- **Review board** — full-height status columns with independent scrolling (so uneven manuscript counts stay contained), drag-to-resize column widths persisted in browser storage (double-click a handle to reset to auto-fit), drag-and-drop status changes, per-column sorting and global search. The compact filter row has two blocks: tag/journal chips on the left and an amber-tinted deadline block on the right with date inputs and `已逾期 / 7天内 / 本月 / 审稿人逾期` chips. Deadline chips show the relevant manuscript counts and apply the corresponding filter. Cards show authors, venue/category, due-date state, tags, reviewer dots and reviewer-overdue badges.
- **Manuscript detail** — edit metadata; add, edit, and remove reviewers; view emails grouped by manuscript or reviewer (newest first); view the full progress log and append progress notes.
- **Delete manuscript** — available from the detail header. The confirmation dialog requires typing the full manuscript ID. Only the Markdown note is deleted; Thunderbird emails and folders are not touched.
- **Status manager** — add, rename, reorder, and remove review stages. Renaming migrates existing manuscripts. Removing a non-empty stage requires choosing a migration target; manuscripts are moved and a progress entry is appended.
- **Email organization** — the **📬 整理邮件** toolbar button opens a panel for a one-off run or a daily DSH Automation task. Each run opens a fresh standard session, builds a manuscript index, delegates a read-only mailbox scan to `mail_assistant`, attaches only high-confidence matches, records uncertain matches as manual follow-ups, and writes a report under `邮件整理/`.
- **Agent tools** — `ms_new`, `ms_list`, `ms_get`, `ms_update_status`, `ms_attach_email`, `ms_detach_email`, and `ms_sync_folders`.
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

### First run and demo data

The default vault is `~/Manuscript Desk` (the user's home directory). It is created on demand when you create the first manuscript. To start with a populated demo, copy the bundled example:

```sh
# macOS / Linux
cp -R "examples/Manuscript Desk" "$HOME/Manuscript Desk"

# PowerShell
Copy-Item -Recurse "examples\Manuscript Desk" "$HOME\Manuscript Desk"
```

Then open the workbench and use **＋ 新建稿件** to add a manuscript, or inspect the sample board.

## Configuration

The plugin accepts these row config fields:

| Field | Default | Environment fallback | Meaning |
|---|---|---|---|
| `root` | `~/Manuscript Desk` | `DSH_MANUSCRIPT_DESK_ROOT` | Markdown vault directory |
| `account` | `account1` | `DSH_MANUSCRIPT_DESK_ACCOUNT` | Thunderbird MCP account id used by sync, folder creation and email organization |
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

## Optional Thunderbird email integration

Thunderbird MCP is deliberately **not** bundled, so the base install stays portable. If you already run `thunderbird-mcp`, add an MCP client row to your DSH profile patch. An example is included at [`examples/cordis.thunderbird-mcp.example.yml`](examples/cordis.thunderbird-mcp.example.yml):

```yaml
- insert:
    - id: mcp-thunderbird
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: thunderbird
        transport: stdio
        command: '/absolute/path/to/thunderbird-mcp'
        env:
          TB_MCP_PROFILE: full
          TB_MCP_TOOLSETS: core,organize
        toolCallTimeoutMs: 120000
        startupTimeoutMs: 30000
        failOnStartupError: false
```

Set `account` in the manuscript desk config to the account id reported by `mcp__thunderbird__list_accounts` (often `account1` for a single-account profile).

Without this row, manuscript management, the board, agent tools and the skill still work. The **同步邮件** button and automatic Thunderbird folder creation will report an error until host-visible MCP tools are available.

The **整理邮件** workflow uses a different path: it needs the `mail_assistant` tool in standard sessions, normally supplied by a scoped `mail` preset plus `@deepseek-ai/dsh-tool-subagent`. A ready-to-adapt profile example is [`examples/cordis.mail-assistant.example.yml`](examples/cordis.mail-assistant.example.yml). If you need both the organizer and the deterministic **同步邮件** button, configure both example rows. If `mail_assistant` is absent, the organizer writes that limitation into its report instead of guessing.

## Email organization and DSH Automation

Open the workbench and click **📬 整理邮件**:

- **立即整理一次** creates a fresh DSH session (configured preset, working directory from `session_cwd`), then the main session:
  1. reads the manuscript index with `ms_list` / `ms_get`;
  2. delegates a read-only scan of the configured account's INBOX over the lookback window to `mail_assistant`;
  3. attaches only high-confidence matches with `ms_attach_email`;
  4. writes a dated Markdown report under `<vault>/邮件整理/`.
- **每天自动整理** creates or updates a DSH Automation task (daily at the chosen time/timezone). It appears in DSH's Automation tasks page and can be paused, edited or inspected there. The workbench stores the managed task id in `<vault>/email-automation.json`.
- The workflow never sends or drafts mail, never deletes/moves/archives mail, and never changes read/flag state. Only review-related but uncertain emails are listed as **待人工确认**; clearly unrelated mail (recruiting, marketing, subscriptions, CI notifications) is counted under **未匹配/其他** and is not attached.

The schedule service is part of the standard DSH web composition (`@deepseek-ai/dsh-schedule`). If it is unavailable, the panel shows that both immediate and scheduled runs are disabled.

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
| `ms_update_status` | Change status/due date and append a progress entry |
| `ms_attach_email` | Associate an email by Message-ID + folder |
| `ms_detach_email` | Remove an email association |
| `ms_sync_folders` | Batch import and classify emails from manuscript folders |

The bundled skill `manuscript-review-desk` documents the status workflow, email classification, confidentiality rules, and hard safety rules (no sending mail, no deleting mail, confirm final decisions such as acceptance/rejection).

## Security and privacy

- The vault is local plain-text Markdown.
- When an agent reads manuscript data through the plugin tools, that data is sent to the configured model provider as part of the conversation. Review your journal's confidentiality policy before sending manuscript metadata to a cloud model.
- Reading email bodies through `thunderbird-mcp` sends those messages to the model provider. Prefer header-only searches when full bodies are not needed.
- The workbench contains no email-sending or email-deleting action.
- The email-organization workflow is read-only with respect to the mailbox: it only attaches matching emails to manuscript notes and writes reports. It does not send, delete, move, archive or change mail flags.
- The daily Automation task opens a new DSH session; its report and any attachments happen locally in the vault. If you use a cloud model, the email scan prompt is sent to the configured model provider.

## Development and tests

```sh
npm test           # syntax/smoke tests, YAML round-trip, classification, UI tree, routes
npm run pack:check # inspect files included in the npm tarball
```

The test suite uses temporary vaults and fixtures in `test/`; it does not touch a real manuscript vault.

Project layout:

```text
index.js       Host plugin entry: tools, panel routes, skill registration
ops.js         Vault operations and Markdown/YAML handling
mail-task.js   Prompt/helpers for email organization and Automation tasks
tools.js       Model-facing manuscript tools
routes.js      HTTP routes used by the workbench panel
client.js      Web client panel (React via DSH slots)
skill.md       Bundled review workflow skill
locale/        Plugin metadata (en, zh)
examples/      Demo vault and optional Thunderbird MCP patch
test/          Dependency-free regression tests
```

## Publishing to GitHub and npm

This directory is ready to become a repository or npm package:

1. Optionally fill in `repository`, `homepage`, `bugs`, and `author` in `package.json`.
2. Run `npm test`.
3. Publish with `npm publish` (the unscoped name `dsh-manuscript-desk` was available at packaging time; check the registry before publishing).
4. Create a GitHub repository, push the contents, and tag the release.

Do not publish the linked development copy that contains machine-specific paths; publish this `release/dsh-manuscript-desk` directory.

## License

MIT — see [LICENSE](LICENSE).
