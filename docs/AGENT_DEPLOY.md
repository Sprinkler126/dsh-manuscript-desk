# Agent deployment playbook

This guide is for an AI agent (or a human administrator) asked to install **dsh-manuscript-desk** on another DSH instance and to enable its scheduled email-organization workflow. It assumes DSH with the plugin manager and a standard Web configuration. The package has no build step and no runtime npm dependencies.

Validated against DSH `0.2.2-rc.5` (Windows Desktop). UI labels below use the Chinese DSH labels where known; English labels are given in parentheses.

## Upgrade to 1.19

Pause the old schedule and back up the vault. Keep Manuscripts/, settings.json, mail-review.json and mail-analysis/. Do not migrate automation task IDs, credentials or lock files. Reload one copy of the plugin. Run npm test in the checkout, then verify that ms_get returns revision, round, actions and reviewer IDs. Follow the [editor guide](EDITOR_GUIDE.md) for a preview without writing. Legacy status-only calls need updating.

Basic status tools require no mailbox. For analysis expose get_email, search_live_email and list_accounts in the host MCP. Allow ms_analysis_input, ms_analysis_search and ms_analysis_submit in new standard sessions. Re-save existing schedules to refresh English classification rules. Keep the assistant read-only.

## Outcome checklist

Do not stop after installation. Confirm every applicable item:

- [ ] Bundle is installed and the plugin row `include:manuscript-desk` is active.
- [ ] `GET <DSH_WEB_URL>/manuscript-desk/board` returns `{"ok":true,...}`.
- [ ] If email organization is requested:
  - [ ] DSH exposes the `schedule` service; `GET <DSH_WEB_URL>/manuscript-desk/email-automation` has `"available": true`.
  - [ ] Standard sessions have the `mail_assistant` tool (see [Mail assistant prerequisites](#mail-assistant-prerequisites)).
  - [ ] The plugin's `account` matches the Thunderbird account that should be scanned.
  - [ ] The vault path and `session_cwd` are set so the new session can write reports.
  - [ ] A **review desk email organizer** task exists in DSH Automation and is in the intended active/paused state.
  - [ ] A test run creates a session and writes `<vault>/邮件整理/YYYY-MM-DD_HHmm.md` (or records a clear tool error in that report).

Never put mail credentials in prompts, reports, repository files, or this conversation.

## 1. Install the bundle

1. Clone the repository (or use a local checkout):

   ```sh
   git clone https://github.com/Sprinkler126/dsh-manuscript-desk.git
   ```

2. If you have the `plugin_manager` tool, install the bundle from its absolute directory path:

   ```json
   {
     "action": "install_bundle",
     "target": "D:\\path\\to\\dsh-manuscript-desk"
   }
   ```

   Use the published package spec (`dsh-manuscript-desk` or an npm tarball) only if it has been published. Do not copy the package manually into the profile and do not edit the profile's `package.json` or `cordis.patch.yml` by hand.

3. If `plugin_manager` is unavailable, give the user the checkout path and ask them to use **插件 → 添加插件** (Plugins → Add plugin), selecting that directory, and enable the plugin. Do not try to change presets to obtain tools.

4. Verify the plugin row is active. The row is `include:manuscript-desk` (module `dsh-manuscript-desk`). Then open the workbench in DSH or check:

   ```text
   GET <DSH_WEB_URL>/manuscript-desk/board
   ```

   A `404` means the plugin or its web routes are not active. A `401` means the local HTTP call needs the browser session; in that case verify through the UI or an authenticated session instead of searching for tokens.

The bundle defaults work without configuration:

| Setting | Default | Where to change |
|---|---|---|
| vault | `~/Manuscript Desk` | row config `root`, or `DSH_MANUSCRIPT_DESK_ROOT` env var before DSH launch |
| mail account | `account1` | row config `account`, or `DSH_MANUSCRIPT_DESK_ACCOUNT` env var |
| Thunderbird folder prefix | `Manuscripts` | row config `folder_prefix` |
| session directory | parent of the vault | row config `session_cwd` |
| session preset | `standard` | row config `agent_preset` |
| default schedule | `09:00` in the host timezone | row config `email_time`, `email_timezone`, or the workbench panel |
| scan window | 24 hours | row config `email_lookback_hours` (1–336) |

Use the profile's supported configuration mechanism (the profile patch/config editor or the environment variables) when overriding these; preserve all other rows. Because row `config` is replaced wholesale by a patch, include every field you want to keep. Example override shape:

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

Prefer environment variables when you cannot safely edit profile configuration:

```sh
DSH_MANUSCRIPT_DESK_ROOT="/path/to/workspace/Manuscript Desk" \
DSH_MANUSCRIPT_DESK_ACCOUNT="account1" \
dsh
```

The vault is created on first use. To start with demo notes, copy `examples/Manuscript Desk` to the configured vault path.

## 2. Choose the mailbox account

For email organization, the plugin's `account` is passed to `mail_assistant`; it must match a real Thunderbird MCP account id.

- If `mail_assistant` is available, ask it to run `mcp__thunderbird__list_accounts` and report the account ids and email addresses; choose the mailbox the user wants.
- Alternatively, ask the user which account to use.
- Never ask for an authorization code or paste credentials into a prompt. `thunderbird-mcp` stores its own IMAP credential through `tbmail password-set` or the DSH credentials mechanism.

Set the chosen id through the plugin's `account` config or `DSH_MANUSCRIPT_DESK_ACCOUNT`.

## Mail assistant prerequisites

The workbench's **📬 整理邮件** action does not read IMAP directly. It creates a standard session and asks that session to delegate to `mail_assistant`. Therefore:

1. A `mail` preset must exist with a Thunderbird MCP client and read/search tools. A ready-to-adapt example is [`examples/cordis.mail-assistant.example.yml`](../examples/cordis.mail-assistant.example.yml). Replace the placeholder executable path, Thunderbird profile path, and account id.
2. A tool named `mail_assistant` must be available to standard sessions. The example mounts it with `@deepseek-ai/dsh-tool-subagent` (`provider: spawn`, `agentPreset: mail`, `maxDepth: 1`).
3. In standard sessions the user should see `mail_assistant` but not the full `mcp__thunderbird__*` schema. This is the architecture the workflow prompt expects.
4. The sample restricts Thunderbird MCP to a read-only tool list. Verify the preset dependencies are installed. Both immediate and scheduled INBOX organization require the DSH schedule service.

### Folder sync and machine setup

1. On the DSH host, configure an IMAP account in Thunderbird. Find its profile folder containing prefs.js. With uv installed, run `uv tool install thunderbird-mcp==0.5.0` ([upstream package](https://pypi.org/project/thunderbird-mcp/0.5.0/)). Resolve the executable with `(Get-Command thunderbird-mcp).Source` or `command -v thunderbird-mcp`. Set TB_PROFILE to that directory and run `tbmail accounts` locally. Match the actual account ID across TB_ACCOUNT and the plugin account option. Configure authentication under the same OS user using the [upstream guide](https://github.com/simonjamescarroll/thunderbirdmcp).
2. Apply the [host row](../examples/cordis.thunderbird-mcp.example.yml) via DSH configuration. Replace both absolute paths and account ID. Keep serverName thunderbird. Avoid duplicate instances in the same scope. The host must expose list_accounts, imap_list_folders and search_live_email under mcp__thunderbird__. Automatic filing requires the host row as well.
3. The read-only example cannot create folders. Create Manuscripts.TEST-001 or Manuscripts/TEST-001 on IMAP manually. To opt into automatic dot-separated folder creation on panel creation only, set TB_MCP_PROFILE=full, TB_MCP_TOOLSETS=core,organize and TB_MCP_TOOLS=list_accounts,imap_list_folders,search_live_email,create_folder on the host row only. Keep the assistant read-only. For automatic filing set folder_mode to flat and auto_file to true, add organize_emails to the host list and save the schedule again. The host verifies the INBOX reference and unread flag and requires atomic MOVE.
4. In a test vault create TEST-001, sync a folder containing a known message and repeat. Expect one local association and no new association on retry. Check warnings for missing IDs, conflicts and partial failures. Each folder receives up to 15 date-window queries of 100 headers each. A single day exceeding 100 results may remain incomplete. Existing associations are retained when mail is removed from the server. The organizer only scans INBOX and does not run folder sync.

## 3. Vault and session working directory

The organizer runs in a fresh standard session. Its file tools are confined to the session workspace (normally `workspace-write`). The report is written by that session, so the vault should be inside `session_cwd` (or inside a directory the session can write to).

- Good layout: workspace `/workspace/project`, vault `/workspace/project/Manuscript Desk`, `session_cwd: /workspace/project` (the default when `root` is inside that workspace).
- If you point `root` at a directory outside the session workspace, set `session_cwd` to a directory that contains the vault, or the report write will fail or require a wider permission.
- The plugin's own `ms_*` tools write through the host process, but the report is written through the fresh session's file tools. Do not rely on host permissions to bypass the session sandbox.

## 4. Create and verify the scheduled task

**Do not create this task with the generic `schedule_create` agent tool by hand.** The workbench owns a specific prompt, a unique marker, and a state file. Creating a task through the workbench guarantees the right prompt, target, session directory, and task id bookkeeping.

### Option A — workbench UI

1. Open **审稿工作台** in the sidebar.
2. Click **📬 整理邮件**.
3. Set the time and timezone, enable **每天自动整理**, and click **保存定时设置**.
4. Optionally click **立即整理一次** to verify the flow immediately. The modal then offers **打开整理会话** when the runtime can navigate to the new session.
5. The task appears on DSH's **自动化任务** (Automation tasks) page under the title **审稿工作台 · 邮件整理**.

### Option B — HTTP API (for agents)

Use the base URL of the running DSH Web GUI. The example below assumes the route is reachable from the agent's shell; if it returns `401`, use the UI or an authenticated browser/session instead.

```sh
# Inspect availability, current task and defaults
curl -s "$DSH_WEB_URL/manuscript-desk/email-automation"

# Enable/update the daily task at 09:15 Asia/Shanghai
curl -s -X POST "$DSH_WEB_URL/manuscript-desk/email-automation" \
  -H 'content-type: application/json' \
  -d '{"action":"schedule","enabled":true,"time":"09:15","timeZone":"Asia/Shanghai"}'

# Run one immediate session (creates a paused managed task first if none exists)
curl -s -X POST "$DSH_WEB_URL/manuscript-desk/email-automation" \
  -H 'content-type: application/json' \
  -d '{"action":"run"}'

# Pause the managed task
curl -s -X POST "$DSH_WEB_URL/manuscript-desk/email-automation" \
  -H 'content-type: application/json' \
  -d '{"action":"schedule","enabled":false,"time":"09:15","timeZone":"Asia/Shanghai"}'
```

Expected response fields: `available`, `task` (with `id`, `status`, `kind`, `time`, `timeZone`, `scheduledAt`, `nextRunLocal`), `time`, `timeZone`, `account`, `root`, `reportDir`, `lookbackHours`, `sessionCwd`. A manual run also returns `started: true` and `sessionId` when the runtime created a session. `409 execution_pending` means a previous run still holds the task slot; wait rather than retrying in a loop.

The route writes the managed task id to `<vault>/email-automation.json`:

```json
{
  "taskId": "schedule-...",
  "time": "09:15",
  "timeZone": "Asia/Shanghai"
}
```

The generated task prompt starts with an internal marker of the form `[dsh-manuscript-desk:email-organize]:<base64url(vault)>`. Do not edit or remove this marker; the workbench uses it to find its managed task. The task name, daily schedule, and prompt are managed by the workbench; edit time/active state through the workbench, and use the Automation page only for viewing/pausing or advanced changes.

## 5. What a run does

1. A fresh standard session is created (title like `审稿工作台 · 邮件整理 · YYYY-MM-DD HH:mm`) in `session_cwd`.
2. The main session reads the manuscript index with `ms_list` / `ms_get`.
3. It delegates a **read-only** INBOX scan of the configured account over the lookback window to `mail_assistant`. The assistant returns a JSON object with scanned count, truncation flag, window, `unrelated_count`, and candidates.
4. Only `high` confidence candidates with a clear manuscript match are attached with `ms_attach_email` (or `ms_file_email` for automatic filing). `medium` / `low` review-related candidates are reported for manual confirmation. Clearly unrelated mail is counted under 未匹配/其他.
5. The session writes `<vault>/邮件整理/YYYY-MM-DD_HHmm.md`.
6. The workflow never sends/drafts, deletes, or changes read/flag state. Moves require opt-in automatic filing.

## 6. Verification checklist in detail

1. **Schedule service**: `GET /manuscript-desk/email-automation` → `"available": true`. If false, the DSH composition lacks `@deepseek-ai/dsh-schedule` or the plugin's optional injection did not resolve; check the DSH profile's plugins/automation support. The UI will show the same reason.
2. **Task**: `schedule_list` (or the Automation page) shows `审稿工作台 · 邮件整理` with `status: active` (if enabled), `kind: daily`, the requested time in the requested timezone, and a future `scheduledAt`. The id equals `<vault>/email-automation.json`'s `taskId`.
3. **Run**: `POST {"action":"run"}` returns `started: true` and a `sessionId`. Check the session (or the Automation task's `lastDelivery.targetSessionId`). The session should call `ms_list`, then `mail_assistant`. It ends with a short report and the Markdown file should exist.
4. **No unintended mailbox changes**: the prompt instructs the assistant to stay read-only. If the user additionally configured a flag-capable daily-digest workflow, do not conflate the two tasks; check which task changed flags.
5. **Failure report**: if `mail_assistant` is missing, the session must say so in the report; if MCP/credentials fail, the report must include the error. Do not accept an empty success with no report file.
6. **UI smoke test**: open **审稿工作台**, click **📬 整理邮件**, confirm the account, lookback, report directory, manual button and schedule controls render. A manual run shows the "打开整理会话" action when navigation is available.

## 7. Pausing, uninstalling and migration

- Pause/resume or change the daily time in the **📬 整理邮件** modal (or the Automation tasks page). Do not just delete `email-automation.json`; the DSH task still exists.
- **Before removing the bundle**, pause or delete its `审稿工作台 · 邮件整理` Automation task. Otherwise it will keep launching sessions whose prompt refers to tools that no longer exist.
- `email-automation.json` is only bookkeeping for the workbench; the real task lives in DSH Automation storage. If the task was deleted externally, the workbench clears/recreates its managed task on the next save/run.
- Moving the vault to a new machine/path: update `root`/`session_cwd`, then save the schedule again from the panel; the generated prompt embeds the vault path.

Before migration pause the old task and back up the vault. Copy Manuscripts, settings.json, mail-review.json, templates and reports to an empty directory. Exclude lock files, credentials and email-automation.json. Check manuscript counts and archived rounds. Reconfigure the new paths and account ID, then save the schedule again to refresh its prompt.

## 8. Common failures

| Symptom | Likely cause | Fix |
|---|---|---|
| `GET .../board` 404 | plugin not installed/enabled, or no `webServer` service | verify plugin row; use DSH Web | 
| `available: false` | `schedule` service absent | use a DSH Web profile with `@deepseek-ai/dsh-schedule`; reload plugin |
| run returns `execution_pending` | previous run is still active | wait, then retry once |
| task runs but no report | session cwd does not contain vault; fs tools/permissions blocked; model error | set `session_cwd` to workspace containing vault; read session output/report error |
| `mail_assistant` unavailable | mail preset/tool not configured in standard sessions | add `preset-mail` + `tool-mail-assistant` (see example); verify in a fresh standard session |
| `mcp__thunderbird__search_live_email` credential error | keyring credential missing | user runs `tbmail password-set --account <id> --protocol imap`; never paste credentials to the agent |
| 同步邮件 fails | host-visible `mcp__thunderbird__*` tools missing | add the host-visible MCP row for sync; organizer itself does not need it |
| stale prompt after upgrade | existing task stores its prompt | open **📬 整理邮件** and click **保存定时设置** again to refresh the managed task prompt |
| task duplicates | task id lost or marker changed | inspect Automation tasks and `email-automation.json`; keep one marked task for the vault |

## 9. Agent safety rules

- Never send, draft, delete, move, archive, or flag mail while deploying or testing this bundle.
- Never ask for or expose mailbox passwords/authorization codes.
- Do not create the automation task with `schedule_create`; use the workbench API/UI so its managed prompt and state remain consistent.
- Do not modify the profile's files manually; use plugin management/config mechanisms or environment variables.
- Report unverified runtime behavior honestly: the schedule service being present and a task being listed does not prove a session completed. Check the actual new session and the report file.
