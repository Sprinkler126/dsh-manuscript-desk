# Changelog

## 1.23.1

- Ship a separate deployment skill, isolated preflight, read-only loopback checks and CI artifacts for local installations. Refresh setup, upgrade and rollback guidance.

## 1.23.0

- Preview and organize INBOX headers using manuscript IDs and configurable MDPI-style patterns. Group new manuscripts for confirmation and support daily matching. AI organization is now opt-in.

## 1.22.2

- Start daily reminders on the selected date. Explain paused reminders when creating or editing closed manuscripts.

## 1.22.1

- Browse daily tasks for today and the two calendar days on either side.

## 1.22.0

- Record manuscript creation dates independently of review rounds and label estimates for older records.
- Add recurring calendar reminders with editable start dates, interval presets and automatic daily task refresh.

## 1.21.0

- Add 73 editable communication templates, author question matching, material checklists and copy-only Chromium extension.
- Add per-manuscript Brain Sciences reminders, recruitment counts, QC forms, office requests and round summaries.

## 1.20.0

- Reconcile missing folders and linked INBOX messages during flat-mode sync with automatic filing enabled.
- Offer manual manuscript creation for unmatched folders and preserve reviewer assignments when mail moves.

## 1.19.0

- Add ms_analysis_search for limited, read-only correspondence lookup in active manuscript sessions.
- List supplemental messages read on each result card and include their metadata in history search.

## 1.18.1

- Locate messages for analysis by filtered searches and exact Message-ID, independently of folder synchronization.
- Skip demo placeholders and allow submission for verified messages when another link cannot be resolved.

## 1.18.0

- Breaking change for agent calls. ms_update_status requires an exact version, round, current stage and note. Preview is the default. Use apply=true to commit.
- Add ms_update_reviewer for verified reviewer identity and round-specific responses.
- Handle English names, email aliases, similar manuscript IDs and recommendations. Add deployment and editorial checklists.

## 1.17.0

- Add single-manuscript mail analysis sessions, editor-reviewed changes and searchable decision history.
- Copy individual email addresses, manuscript titles, IDs and author names with a right click.

## 1.16.1

- Support root folders named by manuscript ID and retain prefixed folders.
- Add opt-in INBOX filing through Thunderbird MCP with source and unread-state checks.
- Reconcile manual folder moves on complete scans, retaining archived and confirmed links.

## 1.16.0

- Group reminders into one prioritized card per manuscript, with a separate deadline and pending invitations.
- Share a local mail association index across folder sync, manual confirmation and agent tools. Preserve archived rounds, flag ownership conflicts and report partial IMAP searches.
- Document separate host MCP and INBOX assistant deployments, read-only examples and migration checks.

## 1.15.1

- Edit archived rounds and reviewer reports with revision checks and a progress entry. Select a standard recommendation while preserving legacy values.

## 1.15.0

- Added editorial stage actions, explicit confirmations and a round history selector.
- Added reviewer shortcuts, re-invitations, extension dates, progress notes and separate invitation and review reminders.

## 1.14.0

- Added editorial tasks, reviewer targets, round history, confirmation queue, current-round metrics and DSH editorial tools.
- Added revision checks, atomic file replacement, explicit closed stages and snapshot-based status migrations.
- Preserved reviewer mail across edits and excluded archived messages from folder sync.

## 1.13.0

- Merge the separate tag filter row, deadline filter row and urgency banner into one compact filter row with two blocks: tag/journal filters on the left and a smaller, warm-toned deadline block on the right.
- Move overdue / 7-day / month / reviewer-overdue counts into their filter chips and remove the full-width urgency banner.
- Keep the date range inputs and clear actions inline with the deadline chips.

## 1.12.1

- Fix black-screen crash when a text field such as `category` is written as a numeric-looking value (e.g. `111`): keep numeric-looking YAML scalars as strings, quote them on write, and normalize string usage in the board client.

## 1.12.0

- Make board columns full-height with independent scroll bodies, so uneven manuscript counts no longer stretch the board or waste vertical space.
- Add drag-to-resize column widths (200–560 px) with persisted widths and double-click reset to auto-fit.
- Enrich manuscript cards with authors, venue/category, today-due styling and reviewer-overdue badge; improve empty-column state.

## 1.11.0

- Add the **📬 整理邮件** workbench action: creates a fresh DSH session that scans recent review-related emails with `mail_assistant`, attaches only high-confidence matches, and writes a dated report under `邮件整理/`.
- Add a **每天自动整理** option backed by DSH Automation (`@deepseek-ai/dsh-schedule`), with daily time/timezone settings and a managed-task state file.
- Add optional `session_cwd`, `agent_preset`, `email_time`, `email_timezone` and `email_lookback_hours` settings.
- Add local-date/time handling, explicit migration targets, and automation-route regression tests.
- Add an agent-facing deployment tutorial (`docs/AGENT_DEPLOY.md` / `docs/AGENT_DEPLOY.zh.md`), `AGENTS.md`, and a scoped `mail_assistant` profile example (`examples/cordis.mail-assistant.example.yml`).

## 1.10.0

- Add manuscript deletion from the detail modal with typed-ID confirmation; only the Markdown note is removed.
- Add migration target selection when removing a status that still has manuscripts.
- Add status row manuscript counts and progress entries for status migrations.
- Add local-date handling for overdue and upcoming calculations.
- Add clickable deadline banner filters and 7-day/overdue filter alignment.
- Show full progress history in the detail modal and allow appending progress notes.
- Include reviewer emails in manuscript email totals and agent tool output.
- Make the default vault path portable (`~/Manuscript Desk`) with environment/config overrides.
- Remove machine-specific paths and bundled Thunderbird MCP configuration from the open-source package.

## 1.9.0

- Initial internal version: review board, detail modal, status manager, manuscript tools, review skill, and optional Thunderbird MCP workflow.
