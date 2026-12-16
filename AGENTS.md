# Agent instructions

For editorial changes, read [the editor guide](docs/EDITOR_GUIDE.md) and skill.md. Resolve one exact manuscript and current round with ms_get. Use ms_update_reviewer for invitation responses and reports. Use ms_update_status for manuscript changes. Preview, apply only the authorized changes, then verify by re-reading. Do not edit the vault files directly. A reviewer recommendation does not authorize an editorial decision.


If you are an agent asked to deploy or upgrade this plugin on a DSH instance, read:

- English: [docs/AGENT_DEPLOY.md](docs/AGENT_DEPLOY.md)
- 中文: [docs/AGENT_DEPLOY.zh.md](docs/AGENT_DEPLOY.zh.md)

For deterministic folder sync, follow [Thunderbird setup and verification](docs/THUNDERBIRD.md). This uses host-visible MCP tools, independently of the scheduled mail assistant. Start with the read-only example. Confirm the actual account and profile on the target machine and test two syncs against a test manuscript. Keep production vaults outside the Git checkout.

Quick rules for deployment agents:

1. Install with `plugin_manager` `install_bundle` using the repository path (or the published package spec). Do not hand-edit profile `package.json` or `cordis.patch.yml`.
2. The base workbench needs no config. Defaults: vault `~/Manuscript Desk`, account `account1`, preset `standard`, session cwd = parent of the vault.
3. For scheduled email organization, verify `GET <DSH_WEB_URL>/manuscript-desk/email-automation` returns `available: true`. This requires DSH's `@deepseek-ai/dsh-schedule` service.
4. Email organization requires a `mail_assistant` tool available to standard sessions, normally configured with a `mail` preset plus `@deepseek-ai/dsh-tool-subagent`; see `examples/cordis.mail-assistant.example.yml`. The plugin does not bundle Thunderbird MCP.
5. Create/update the automation task through the workbench API or UI (`POST /manuscript-desk/email-automation` with `action: "schedule"`), not with the generic `schedule_create` tool. The workbench owns the prompt marker and `<vault>/email-automation.json` task id.
6. Ensure the vault is inside `session_cwd` (or a writable workspace) so the new session can write its report under `邮件整理/`.
7. Before removing the bundle, pause/delete its "审稿工作台 · 邮件整理" DSH Automation task.
8. During installation and deployment checks use a read-only mailbox profile: never send, draft, delete, move, archive or flag mail. Never request or expose mailbox credentials.
9. Verify an actual run: new session created, `ms_list`/`mail_assistant` called, report file written, and no unintended mailbox changes. Task existence alone is not execution proof.
