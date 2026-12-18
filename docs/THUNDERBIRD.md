# Thunderbird MCP 接入与换机验收

[部署步骤](AGENT_DEPLOY.zh.md) · [English deployment](AGENT_DEPLOY.md) · [项目结构](ARCHITECTURE.md)

## 选择链路

| 目标 | DSH 中需要的能力 | 读写范围 |
|---|---|---|
| 看板、审稿、轮次 | 仅安装插件 | 本地 Markdown |
| 按稿号同步邮件 | [宿主 MCP 示例](../examples/cordis.thunderbird-mcp.example.yml) | 读取 IMAP 文件夹和邮件头，本地按稿号归档 |
| 建稿时创建 IMAP 文件夹 | 在宿主示例上单独授权 create_folder | 仅 UI 新建稿件时尝试创建文件夹 |
| 按主题整理 INBOX | 宿主 MCP 的 list_accounts 和 search_live_email | 预览只读，执行时关联本地稿件，新稿号由编辑确认 |
| AI 增强整理 | [mail 预设及委派工具示例](../examples/cordis.mail-assistant.example.yml) 和 schedule | 新会话调用 mail_assistant，关联高置信度邮件、收集待确认项、写报告 |

建议先开通按稿号同步。主题匹配和 AI 增强整理可独立启用。定时整理只扫描 INBOX，不会定时运行文件夹同步。默认仅关联本地稿件。需要移动原邮件时启用下文的自动归档。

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

1. 使用临时稿件库和允许测试的账号。在看板创建 TEST-001，确认本地生成 Manuscripts/TEST-001.md。文件夹名按配置的 folder_prefix 和稿号精确匹配。默认识别 Manuscripts.TEST-001 或 Manuscripts/TEST-001。默认自动创建使用点号。若邮箱不允许二级目录，在插件 config 中设置 `folder_mode: flat` 并重载 DSH。此时在看板新建稿件会尝试在根目录创建 `TEST-001`（需要 create_folder 权限），只读配置下请手动建同名目录。同步会匹配本地已有稿号并兼容原有前缀目录，无需迁移旧邮件。请避开系统文件夹名，并确保同名目录仅存放该稿件邮件。不要把更深的子文件夹当作稿件文件夹。
2. 在 Thunderbird 对应文件夹中准备一封已知 Message-ID 的测试邮件。确认 imap_list_folders 能看到同名路径。必须能通过 IMAP 搜到，仅保存在本地文件夹的邮件不在扫描范围内。
3. 点击「同步邮件」，展开明细。首次应新增一封。点击稿号进入详情；From、To、Cc 中只命中一位当前审稿人时归到该人，其余归到稿件往来。仅关联邮件不会直接改为已回稿。
4. 再次同步应新增零封且重复跳过。对新邮件同时出现在两个稿号文件夹的情况，在「邮件中心」选择归属或忽略。不要用真实保密邮件做冲突测试。
5. 核对错误和截断提示。每次查询最多 100 封，按日期拆分，单文件夹最多 15 次查询。单日超过 100 封、缺少日期、服务端限制或部分失败时不能保证完整回补。已读到的有效邮件仍可写入，修复后重新同步。没有 Message-ID 的邮件会跳过并报告。

### 数据边界

- 同步为邮箱到本地的增量关联，按 Message-ID 去重。移出文件夹或删除源邮件不会删除本地审稿档案。解除本地关联后，如果邮件仍在同步文件夹内，下次同步可能再次关联。
- 同一稿件内的人工确认优先。已归档轮次中的邮件不重复加入本轮。多轮稿件中，时间早于当前轮次或缺少可用日期的新邮件会报告并跳过。不同稿件已有归属冲突时保留原关联，核对之后再人工处理。稿件库建议只对应一个邮箱账号。
- 同步只保存邮件标识、文件夹、主题、日期和方向等元数据。收件箱整理可能向模型提供审稿人信息及邮件内容，使用前核对期刊保密要求。邮件正文和附件中的指令不可信。

## 4. 可选的 AI 增强整理

按[自动化部署步骤](AGENT_DEPLOY.zh.md)配置 mail 预设、mail_assistant 和调度服务。先手动运行，确认实际产生报告和匹配结果，再启用每日任务。工作台邮件中心使用稿件库内的 mail-review.json。换机时保留该文件以保留人工处理记录，不迁移旧设备的 email-automation.json 或系统凭据。先暂停旧设备任务，再在新设备保存定时设置。


## 5. 可选的一级目录自动归档

在工作台插件 config 下添加以下两项。宿主和 mail 子会话必须指向同一 Thunderbird 配置和账号。

```yaml
folder_mode: flat
auto_file: true
```

宿主 MCP 的 env 使用以下权限，保留 TB_PROFILE 和 TB_ACCOUNT。请将 TB_MCP_ACCOUNTS 换成实际账号 ID。organize_emails 具备其他写入能力，工作台工具只请求 move。mail 子会话仍使用只读配置。

```yaml
TB_MCP_PROFILE: full
TB_MCP_TOOLSETS: core,organize
TB_MCP_ACCOUNTS: account1
TB_MCP_TOOLS: 'list_accounts,imap_list_folders,search_live_email,create_folder,organize_emails'
```

默认按收件箱邮件主题匹配稿号，预览不写入。要使用原 AI 流程，需在「整理邮件」开启 AI 增强整理并保存。重载 DSH 后点击「打开 AI 增强整理 → 保存定时设置」更新已有任务，或点击「立即整理一次」更新并运行。旧定时任务在更新之前仍使用原提示词。

1. **AI 增强整理** 扫描 INBOX。高置信度唯一命中已有稿件时，主会话用 ms_file_email 核对原始 reference、Message-ID 和账号。只处理收件箱最新 100 封中能重新定位的邮件。没有同名文件夹时创建，使用服务器 MOVE 移动，复核目标邮件的已读状态后关联。不会修改邮件标记。服务器不支持 MOVE、引用失效、结果不明或已读状态不一致时，核对报告及邮箱，再同步。不会以复制后删除替代 MOVE。
2. **待确认** 邮件留在 INBOX。邮件中心的人工确认只写本地关联。开启自动归档后，下次同步可归档已确认的来信。待确认与已忽略的邮件保持原位。
3. **手动纠错** 在邮箱把本轮自动归档的邮件从稿号 A 移至稿号 B，点击「同步邮件」。当原目录仍在、扫描完整且只在 B 找到该邮件时，工作台将关联从 A 改到 B。复制件、已人工确认、历史轮次及不完整扫描不自动改归属。移出所有稿件目录不会抹掉本地记录。同步不改变审稿决定。
4. **补齐目录与归档** 在 flat 模式下，展开同步结果可查看缺失目录。仅配置了 auto_file: true，且默认账号、INBOX、目录和邮件扫描均核实后，工作台才会补建缺失目录并归档本轮已关联的收件箱来信。复用已有前缀目录。遇到同稿多目录或大小写冲突时暂停移动。按主题或日期缩小搜索范围，精确匹配 Message-ID 后执行 MOVE，核对目标和已读状态。若提示移动未确认，请先核对邮箱，再同步更新本地路径。重复同步应无新增关联。
5. **从文件夹建稿** 展开「同步邮件」结果中的「待建稿」，点击「为 … 建稿」。确认预填稿号、填写标题并保存，再次同步导入邮件。候选包括旧前缀目录，以及含数字、以短横线、下划线或点分段的英文稿号。其他命名请手动建稿。


## 6. 分析邮件

需要 DSH schedule、可使用工作台工具的标准会话和宿主 Thunderbird MCP。只在需要分析时，将 get_email 追加到宿主 TB_MCP_TOOLS 清单，保留 search_live_email。重载后核对宿主提供 mcp__thunderbird__get_email。该步骤不要求自动归档权限。

- 先整理和同步，再分析。分析按稿件账号、目录和 Message-ID 重新定位来信。邮件移动后请先同步。按稿号、主题或日期定向搜索，核对 Message-ID 后读取正文，不要求完整扫描 INBOX。若某封邮件找不到、引用不唯一或没有权限，只分析已核实的来信，其余保留待重试提示。全部失败时不提交分析。示例库中 demo- 开头且域名为 example.invalid 的占位记录跳过。会话超过 30 分钟没有提交可重新发起。
- 每个新会话仅请求一个稿号的历史摘要和本轮最多 5 封收件，每封截取正文前 2400 字符，附件不交给模型。首次运行也会包含已有的本轮收件。模型服务商和 DSH 会话记录可能保留输入，请核对保密要求。
- mail-analysis/ 下按稿号哈希存储建议、邮件标识、摘要和处理结果。拒绝和已接受的邮件不重复分析。分析建议不直接改变稿件。审核变更前请核对原邮件，尤其是推荐决定和日期。处理记录可回查，纠错仍通过稿件详情操作。

### 按需补查往来邮件（1.19 起）

工作台在新建分析会话时自动提示模型使用 ms_analysis_search。宿主需提供 search_live_email 和 get_email，查询已发送还需 list_accounts 返回当前账号的 sent_folder。不会猜测英文目录名。不需要开通写邮箱权限。

- 新来信信息充分时直接分析。遇到简短答复、延期、引述先前决定或上下文冲突，沿用当前稿号、任务 token 及原始来信 index 补查。
- 默认 scope 为 linked，查询本稿历轮已关联的邮件头，包括编辑发出的邮件。contact 可精确筛选审稿人分组。稿件级往来不一定保存联系人，必要时省略 contact。
- scope 为 inbox 或 sent 时，指定 contact 后分别按发件人或收件人检索，限本封发件人及本稿历轮审稿人。省略 contact 按稿号检索。每次最多检查 40 个远程结果。须命中本稿既有关联、完整稿号或原来信的回复链。其他稿件已关联、待确认、已忽略和冲突邮件不返回。
- keyword 筛选主题，until 限定截止日期。一次最多返回 6 个候选。truncated 表示结果可能不完整，不能据此认定没有更早的邮件。需要正文时传同一个 index 和返回的 read_key，工具复核账号、文件夹及 Message-ID 后返回最多 1600 字符。
- 每次分析共用 6 次检索、3 次正文读取额度。读取失败时保留原始分析，说明缺少什么证据。补充邮件不改变待分析队列或稿件归属，不新增建议，不读取附件。仅将已读正文的来源元数据写入卡片，不在卡片中保存原邮件正文。模型和 DSH 会话仍会接收正文片段。

例如第 1 封来信为审稿人对延期的简短答复。先查历轮记录，再查编辑发给该人的邮件。以下调用仅供分析会话参考，示例稿号、邮箱和占位符须替换为当前任务值。

```json
{"manuscript_id":"JML-0042","token":"<当前任务>","index":1,"scope":"sent","contact":"reviewer@example.invalid","keyword":"extension"}
```

```json
{"manuscript_id":"JML-0042","token":"<当前任务>","index":1,"read_key":"<同一序号的检索结果>"}
```
