# 项目结构与数据流

仓库根目录即 DSH 插件包。直接加载 ESM 文件，无需打包前端。运行时代码、示例、用户数据分离。

| 模块 | 维护范围 |
|---|---|
| package.json、cordis.patch.yml、index.js | 插件标识、服务注入、工具和 Web 路由注册 |
| client.js | DSH 工作台、详情和操作表单、待办、邮件中心、统计 |
| routes.js | /manuscript-desk 下的面板 API、阶段迁移、调度任务、宿主工具调用 |
| editor-tools.js | AI 协助修改的版本、轮次、身份校验与预览，复用 workflow.js 的状态流转 |
| tools.js、skill.md | Agent 工具参数和输出、操作规程 |
| workflow.js | 待办聚合、统计、阶段动作、历史更正、审稿人校验 |
| ops.js、storage.js | Markdown 读写、配置、版本检查、文件锁与原子替换 |
| thunderbird.js | 通过宿主 MCP 查 IMAP 文件夹、分段读取邮件头、识别方向 |
| mail.js | 按稿件批量导入、同一稿件库内的 Message-ID 归属、待确认队列、关联与解除 |
| analysis-search.js | 核对本稿关联、账号、回复链及往来邮箱，筛选可补查的邮件头 |
| analysis.js | 单稿会话、来信匹配、变更校验和按稿号保存的处理记录 |
| desk-check.mjs、skills/install-manuscript-desk/ | 临时库预检、本机接口验证、智能体安装流程 |
| ae.js、phrases.js、extension/ | 初审清单、作者沟通、话术和浏览器复制 |
| mail-rules.js | 收件箱主题匹配、可配置通配符、每日匹配和归档 |
| mail-task.js | 定时任务标记、时间、委派 mail_assistant 的会话提示词 |
| examples/、docs/、test/ | 脱敏示例、部署与运维说明、隔离测试 |

## 从看板到稿件

GET /manuscript-desk/board 读取稿件列表，overview 计算每篇的回稿、待回稿、邀请中人数和一个最高优先级。今日待办及 ms_today 共用结果。稿件截止时间为附加信息，每个稿号最多一张卡。补邀数为目标人数减已承诺人数再减邀请中人数，最低为零。承诺人数包含已回稿、已接受和仍在审稿的逾期人员。已结稿排除在待办之外。

前端保存详情时携带 revision。当前轮数据在 Markdown 文件头顶层，历史在 rounds 数组。更正历史不改变当前轮，进度记录在 Markdown 正文。每次写入通过同目录临时文件替换；插件间协作锁不能阻止外部编辑器写入。不要在多台设备同时编辑同一份同步目录。

## 邮件链路

```text
同步邮件 → POST /sync → mail.js 的 syncMailbox → thunderbird.js → DSH 宿主 Thunderbird MCP
         → syncFolders → mail.js → 稿件 Markdown / mail-review.json

按稿号整理 → POST /mail-rules → 宿主 MCP 读取 INBOX 邮件头 → 预览或本地关联及可选归档
AI 增强整理 → POST /email-automation → DSH schedule → 新会话
         → ms_list / ms_get → mail_assistant → mail 预设 Thunderbird MCP
         → ms_file_email（可选宿主 MOVE）/ ms_attach_email / ms_queue_email → 本地关联或待确认 + Markdown 报告

分析邮件 → POST /analysis → 每稿独立的一次性 schedule 任务
         → ms_analysis_input → 宿主 MCP 查找邮件、读取正文片段
         → 按需 ms_analysis_search → 先查询邮件头，再按 read_key 读取补充正文
         → ms_analysis_submit → mail-analysis/ 下的稿件分析记录
接受或拒绝 → POST /analysis → 保存处理结果，只有接受才写稿件

人工确认 → POST /mail-review → mail.js → 关联到稿件或所选审稿人
```

上图省略 /manuscript-desk 前缀。同步先读邮件头，在 flat 自动归档模式下核对目录、补建并按 Message-ID 移动已关联的本轮收件箱来信，再持有本地队列锁检查归属和提交，网络查询期间不占用稿件写锁。每次按稿件写入，部分成功可重试。ms_sync_folders 接收调用者提供的邮件头，本身不连接 Thunderbird。dry_run 为 true 时不落稿件或队列数据。宿主与子会话权限分别配置，详见 [Thunderbird 接入与验收](THUNDERBIRD.md)。

## 换机与开发

- 新部署直接选择克隆目录或解压包中包含 package.json 的目录。不要把用户稿件库放进 Git 仓库。examples 下的文件仅供测试。
- 修改后运行 `npm test` 与 `npm run pack:check`。新增 JS 运行时模块需更新 package.json 的 files 和清单测试。测试使用临时库和模拟 MCP，不需要邮箱凭据。
- [中文部署手册](AGENT_DEPLOY.zh.md) · [English guide](AGENT_DEPLOY.md)
