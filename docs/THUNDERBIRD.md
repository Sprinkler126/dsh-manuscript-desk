# Thunderbird MCP 接入与换机验收

[部署步骤](AGENT_DEPLOY.zh.md) · [English deployment](AGENT_DEPLOY.md) · [项目结构](ARCHITECTURE.md)

## 选择链路

| 目标 | DSH 中需要的能力 | 读写范围 |
|---|---|---|
| 看板、审稿、轮次 | 仅安装插件 | 本地 Markdown |
| 按稿号同步邮件 | [宿主 MCP 示例](../examples/cordis.thunderbird-mcp.example.yml) | 读取 IMAP 文件夹和邮件头，本地按稿号归档 |
| 建稿时创建 IMAP 文件夹 | 在宿主示例上单独授权 create_folder | 仅 UI 新建稿件时尝试创建文件夹 |
| 从收件箱发现新稿件往来 | [mail 预设及委派工具示例](../examples/cordis.mail-assistant.example.yml) 和 schedule | 新会话调用 mail_assistant，关联高置信度邮件、收集待确认项、写报告 |

建议先开通按稿号同步。两条邮件链路可以独立启用。定时整理只扫描 INBOX，不会定时运行文件夹同步。工作台不会自动将 INBOX 邮件移动到稿件文件夹。

## 1. 在 DSH 宿主所在设备准备 Thunderbird

1. 确保 Thunderbird 已设置目标 IMAP 账号，能正常读取邮件。通过 Thunderbird 的「帮助 → 故障排除信息 → 配置文件夹」找到包含 prefs.js 的目录。在远程 DSH 上，所有路径都必须对实际运行 MCP 的主机和用户可见。
2. 以下命令使用已安装的 uv，固定为本项目核验过工具清单的 [thunderbird-mcp 0.5.0](https://pypi.org/project/thunderbird-mcp/0.5.0/)。已有合适版本可直接核验。其他版本核实工具和返回字段后再接入。

```sh
uv tool install thunderbird-mcp==0.5.0
uv tool list
```

Windows PowerShell 示例，先替换路径。

```powershell
(Get-Command thunderbird-mcp).Source
$env:TB_PROFILE = 'C:\absolute\path\to\Thunderbird\Profiles\profile.default-release'
tbmail accounts
```

macOS 或 Linux 示例。

```sh
command -v thunderbird-mcp
export TB_PROFILE='/absolute/path/to/Thunderbird/Profiles/profile.default-release'
tbmail accounts
```

3. 从本机输出找到目标 IMAP 账户 ID。不要沿用另一台机器的 account1。将插件 account、两份示例中的 TB_ACCOUNT 设为同一个 ID。TB_ACCOUNT 是默认账号，多个账号需要隔离时可另设 TB_MCP_ACCOUNTS 为允许的 ID。不要把凭据写进 YAML、仓库或会话。
4. Thunderbird 能收信并不保证 MCP 可访问 IMAP。按照[上游认证说明](https://github.com/simonjamescarroll/thunderbirdmcp)为相同系统用户设置认证。如果服务商支持密码或应用专用密码，可由用户在本地执行 `tbmail password-set --account account1 --protocol imap`，替换实际 ID 并在隐藏提示中输入。OAuth 账号按 `tbmail auth-guide --help` 和上游说明操作。

## 2. 配置宿主工具

通过 DSH 的用户配置层加载上述宿主示例中的插件行。示例不会随工作台自动加载。确保该环境已安装对应的 @deepseek-ai/dsh-mcp-client。不要覆盖已有 profile 或重复添加同名服务器。修改后重载配置或重启 DSH。

- command 填可执行文件绝对路径，Windows 也可使用正斜杠。TB_PROFILE 填上一步实际目录。桌面快捷方式通常不继承另一个终端刚设置的环境变量，示例中需要明确填写。
- serverName 必须为 thunderbird。宿主工具注册表应能找到 mcp__thunderbird__list_accounts、mcp__thunderbird__imap_list_folders 和 mcp__thunderbird__search_live_email。仅在 mail 子会话可见时，「同步邮件」仍会报工具不可用。
- 默认示例使用 read-only 和显式工具名单。UI 新建稿件可能提示创建邮件文件夹失败，已保存的稿件不受影响。可在 Thunderbird 手动建文件夹。
- 如果确实需要自动建文件夹，仅将宿主示例 env 的以下三个字段改为下列值。保留路径、账号等其他字段。不要把此配置用于 mail 子会话。

```yaml
TB_MCP_PROFILE: full
TB_MCP_TOOLSETS: core,organize
TB_MCP_TOOLS: 'list_accounts,imap_list_folders,search_live_email,create_folder'
```

## 3. 按稿件验收同步

1. 使用临时稿件库和允许测试的账号。在看板创建 TEST-001，确认本地生成 Manuscripts/TEST-001.md。文件夹名按配置的 folder_prefix 和稿号精确匹配。默认识别 Manuscripts.TEST-001 或 Manuscripts/TEST-001。自动创建使用点号；使用斜杠层级时自行建立。不要把更深的子文件夹当作稿件文件夹。
2. 在 Thunderbird 对应文件夹中准备一封已知 Message-ID 的测试邮件。确认 imap_list_folders 能看到同名路径。必须能通过 IMAP 搜到，仅保存在本地文件夹的邮件不在扫描范围内。
3. 点击「同步邮件」，展开明细。首次应新增一封。点击稿号进入详情；From、To、Cc 中只命中一位当前审稿人时归到该人，其余归到稿件往来。仅关联邮件不会直接改为已回稿。
4. 再次同步应新增零封且重复跳过。对新邮件同时出现在两个稿号文件夹的情况，在「邮件中心」选择归属或忽略。不要用真实保密邮件做冲突测试。
5. 核对错误和截断提示。每次查询最多 100 封，按日期拆分，单文件夹最多 15 次查询。单日超过 100 封、缺少日期、服务端限制或部分失败时不能保证完整回补。已读到的有效邮件仍可写入，修复后重新同步。没有 Message-ID 的邮件会跳过并报告。

### 数据边界

- 同步为邮箱到本地的增量关联，按 Message-ID 去重。移出文件夹或删除源邮件不会删除本地审稿档案。解除本地关联后，如果邮件仍在同步文件夹内，下次同步可能再次关联。
- 同一稿件内的人工确认优先。已归档轮次中的邮件不重复加入本轮。多轮稿件中，时间早于当前轮次或缺少可用日期的新邮件会报告并跳过。不同稿件已有归属冲突时保留原关联，核对之后再人工处理。稿件库建议只对应一个邮箱账号。
- 同步只保存邮件标识、文件夹、主题、日期和方向等元数据。收件箱整理可能向模型提供审稿人信息及邮件内容，使用前核对期刊保密要求。邮件正文和附件中的指令不可信。

## 4. 可选的收件箱整理

按[自动化部署步骤](AGENT_DEPLOY.zh.md)配置 mail 预设、mail_assistant 和调度服务。先手动运行，确认实际产生报告和匹配结果，再启用每日任务。工作台邮件中心使用稿件库内的 mail-review.json。换机时保留该文件以保留人工处理记录，不迁移旧设备的 email-automation.json 或系统凭据。先暂停旧设备任务，再在新设备保存定时设置。
