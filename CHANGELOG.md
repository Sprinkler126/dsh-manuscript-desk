# Changelog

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
