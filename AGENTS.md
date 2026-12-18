# Agent instructions

For editorial changes, read [the editor guide](docs/EDITOR_GUIDE.md) and skill.md. Resolve one exact manuscript and current round with ms_get. Use ms_update_reviewer for invitation responses and reports. Use ms_update_status for manuscript changes. Preview, apply only the authorized changes, then verify by re-reading. Do not edit the vault files directly. A reviewer recommendation does not authorize an editorial decision.


## Install, upgrade or diagnose DSH

Follow [the portable installer skill](skills/install-manuscript-desk/SKILL.md) and the [English](docs/AGENT_DEPLOY.md) or [Chinese](docs/AGENT_DEPLOY.zh.md) guide. The repository root is the DSH bundle. The root skill.md is registered by the plugin for editorial work.

- Default to local-only. Run node desk-check.mjs from the trusted package root for a disposable preflight and exact plugin_manager arguments. Use DSH install_bundle or Plugins → Add plugin. Never modify the profile files by hand.
- Check activation and the board in the target profile. Preflight alone does not prove installation. Do not print board contents, credentials or user data.
- Only configure mail when requested. Start with [read-only Thunderbird setup](docs/THUNDERBIRD.md). AI and daily matching are independent opt-ins. Do not run live mail operations to test an installation.
- For development, run npm test and test the npm pack output outside the checkout. Keep all real vaults outside the repository.
