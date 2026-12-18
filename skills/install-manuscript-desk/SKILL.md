---
name: install-manuscript-desk
description: 在 DeepSeek Harness (DSH) 中从开源仓库或离线插件目录安装、升级、回退或排查审稿工作台 dsh-manuscript-desk。用于部署与验收，日常稿件操作使用 manuscript-review-desk。
---

# 安装 DSH 审稿工作台

目标是把本地插件装入用户指定的 DSH profile，并验证工作台。只要求研究或准备安装包时，停在预检。用户未要求邮箱功能时，不配置 MCP、模型、归档或定时任务。

## 确认来源

1. 使用用户给定的源码或已解压的插件目录。没有本地副本时，在持久工作区执行 `git clone https://github.com/Sprinkler126/dsh-manuscript-desk.git`。不要把项目放进 DSH profile、稿件库或临时目录。离线安装不需要 Git。
2. 进入同时含有 `package.json`、`cordis.patch.yml` 和 `index.js` 的根目录，核对包名 `dsh-manuscript-desk`、来源、版本及补丁。安装技能目录不能作为插件目录。读取仓库 AGENTS.md 和 docs/AGENT_DEPLOY.zh.md；英文见 docs/AGENT_DEPLOY.md。
3. 升级前记录旧版、来源、配置和稿件库位置，备份稿件库。检查旧的本地版和公开版是否并存。已启用定时匹配的旧库可能在加载时继续运行，AI 关闭时旧受管 AI 任务可能被暂停。迁移前核实授权和任务状态。仅对干净、来源正确的 Git 副本执行 `git pull --ff-only`，有本地改动时保留并另取新副本。不要覆盖个人配置。

## 预检与安装

- 在信任源码后用 Node.js 20+ 运行 `node desk-check.mjs`。它只在临时库加载插件，输出版本及本机绝对路径的 plugin_manager 参数。失败时先解决原始错误。无需 npm install 或构建。没有独立 Node 时可核对文件并使用 DSH 内置运行时，注明预检未执行。
- 确认工具属于目标 DSH。已有同版正常运行时直接验收。否则调用 DSH 的 `plugin_manager`，使用预检输出中 `plugin_manager` 对象本身，action 为 `install_bundle`，target 为上述根目录绝对路径。审批或构建待确认时保留原状态，不自行授权。不要改 profile 文件、绕过权限或同时激活两个版本。
- 无此工具时给出实际目录，指引在目标 DSH「插件 → 添加插件」选择此目录。不得把准备好文件说成已安装。

## 验收与交付

在目标 profile 核对插件行 manuscript-desk 已激活，按宿主提示重载并新开会话。查看工作台能否打开、每日待办与「整理邮件」设置能否加载，确认 ms_list、ms_get 可用。无需创建稿件或读取邮件。有本机 DSH Web 地址时可用 `node desk-check.mjs --live <本机源地址>` 辅助验证。登录受限时使用已认证界面，不索取令牌。只报告验证结论，别输出稿件、邮件或密钥。

区分已预检、已安装、已验收。给出实际版本、来源提交（若有）、安装目录、已验证能力及未通过的步骤。失败时保留错误，不循环安装。需要回退时使用已记录的旧版目录重新安装并重新验收，不自动覆盖数据。只有用户要求邮件功能时，再按 docs/THUNDERBIRD.md 从只读预览开始。
