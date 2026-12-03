# PhotoStory

[English](README.md)

PhotoStory 是面向单个私人照片工作流的开源自部署选片台。它从 OneDrive 的有限
范围读取照片，生成可编辑草稿，再由所有者决定是否发布。

仓库不包含任何真实照片、账号、令牌、数据库导出或作者的 AI 服务。每位部署者
使用自己的 Cloudflare 资源、OneDrive、GitHub Actions 处理器和 AI 运行环境。

每篇草稿以明信片形式审核：一面照片，一面文案和标签，批准后邮戳变为实线。
演示模式使用内置 AI 生成的图片。设计方向见 [设计记录](docs/design.md)（英文）。

已有逐张审核回执包含提示时，对应缩略图显示虚线边框；点击提示可查看照片，调序后仍按
照片 ID 对应。前端不会从图片或文案自行推断风险。

## 能做什么

- 在生成草稿前筛选隐私、人物、构图和风景适宜性。
- 按拍摄时间、粗略区域、画幅和视觉主题分组；区分白天、黄金时刻、蓝调与夜景。
  粗略区域只能排除矛盾地点，不能证明具体车站或地标。
- 生成可编辑的主题、文案、hashtag、裁切构图和轮播顺序。
- 每批生成后额外核对横竖版草稿与最多 50 篇现有待审／已批准稿的文字摘要，
  并结合画面和粗略区域校正文案。地点无法确定就从主题、文案、标签及图片描述中
  省略；连可靠文案也无法生成时暂缓该草稿。疑似重复仍会提示，严格 AI 不会
  自动批准；它不能保证找出所有重复。
- 原图始终留在 OneDrive；用于审核的预览已去除 EXIF，且仅向登录管理员提供。
- 支持将已批准草稿手动发布到已连接的 Instagram 专业账号。严格 AI 审核和低频
  自动发布是彼此独立的可选开关；默认始终是人工审核和人工发布。
- 开启自动发布后，优先接着发布最近一次旅程的已批准草稿；依据拍摄日期和粗略区域，
  缺少线索时沿用批准顺序，不改变原有发布频率。已有已批准草稿可通过处理器工作流的
  `travel_backfill` 选项补齐私有线索，无需重新扫描照片。
- 保留发布账本，并提供由所有者确认的历史匹配，避免重复使用同一来源照片。

## 所有权与数据隔离

PhotoStory 是单所有者工作流，不是多租户产品。一个部署实例只有一套私有 D1
数据，草稿、设置、发布记录和选片偏好均由该实例共享。若允许多个 GitHub 账号
登录同一实例，他们就是共同管理员，也会看到和影响同一套数据。

不同部署之间不会交换照片、设置、提示词或偏好。给不同个人、团队或组织使用时，
请分别部署实例、数据库和凭据。

偏好记录是实例内的轻量信号：

- 保存草稿时移除轮播照片，会记录“后续分组要更聚焦同一视觉主题”。
- 严格 AI 审核认为某项软质量不足，但所有者仍批准时，只记录该项聚合质量信号。
- 它们仅影响已经安全的候选排序；不会放宽隐私、地点、批准或发布规则，也不会
  用于训练共享模型。

详细说明见[所有权与偏好](docs/ownership-and-preferences.zh-CN.md)。

## 架构

```text
浏览器 → Cloudflare Worker + D1 + 私有 R2
                         ↕ 机器凭据接口
                 GitHub Actions 处理器 → OpenAI / Anthropic 官方 API
                                         或通用 OIDC 任务网关
                         ↕
                      OneDrive
```

Worker 管理登录、OAuth、设置、草稿、审核和发布状态；GitHub Actions 运行有限扫描，
从 R2 恢复私有 SQLite 库存，并通过直接 OpenAI / Anthropic HTTPS API 或显式 OIDC
任务网关（`AI_TASK_GATEWAY_URL`）运行 AI 审片。

使用任务网关时，`PHOTOSTORY_NATIVE_BINDING` 为全部六个阶段指定一致的 `agent` 或
`api` 路由配置（`provider`、`model` 与 `worker`）。仅当 `AI_TASK_GATEWAY_URL` 与
`PHOTOSTORY_NATIVE_BINDING` 均未配置时，才直接使用 API Key 后端。

AI 运行环境拿不到 OneDrive refresh token、Worker Secret 或 Instagram 发布权限。
处理器只接收已去 EXIF 的预览，不会删除 OneDrive 原图。

Actions 处理器无需本地 CLI 或 VPS 网关。保留的 `run_isolated_ai.py` 和 systemd
CLI 配置已弃用。现役路径见[处理器配置](docs/github-actions-processor.zh-CN.md)。

## 快速部署

需要 Node.js 与 npm、Python 3 与 Pillow、Cloudflare 账号、GitHub OAuth App、支持
个人 Microsoft 账号的 Entra 应用与私有 R2 bucket。AI 后端可选择直接配置
`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`，或接入 `AI_TASK_GATEWAY_URL` 与 `PHOTOSTORY_NATIVE_BINDING`。

```sh
npm ci
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
npm test
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
cp wrangler.jsonc wrangler.local.jsonc
npx wrangler d1 create photostory
```

再编辑被 Git 忽略的 `wrangler.local.jsonc`：

1. 为 Worker 和 D1 设置自己的名称。
2. 替换 `REPLACE_WITH_YOUR_D1_DATABASE_ID`。
3. 将 `ALLOWED_GITHUB_USERS` 设为可以管理本站的精确 GitHub 用户名，不能使用通配符。
4. 创建自己 Cloudflare 账号下的 `AUTH_LIMITER` namespace，替换示例 ID。

```sh
npx wrangler d1 execute photostory --remote --file worker/schema.sql --config wrangler.local.jsonc
npm run deploy
```

`npm run preview` 和 `npm run deploy` 只读取本地的 `wrangler.local.jsonc`。公开模板
不会自动指向任何人的 Worker 或数据库。

## 配置登录和存储

通过 Cloudflare 的交互式 Secret 输入配置敏感值。不要把密钥写进命令历史、源码、
前端变量、Issue、截图或聊天。

| 配置 | 存放位置 | 用途 |
| --- | --- | --- |
| `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET` | Worker Secret | 管理员登录 |
| `MICROSOFT_CLIENT_ID`、`MICROSOFT_CLIENT_SECRET` | Worker Secret | OneDrive 授权 |
| `TOKEN_ENCRYPTION_KEY` | Worker Secret | 用于 Microsoft 令牌的 32 字节 base64 AES-GCM 密钥 |
| `BATCH_TOKEN` | Worker Secret | 验证处理器 |
| `PHOTOSTORY_BATCH_TOKEN` | GitHub Actions Secret | 与 Worker 相同的机器凭据 |
| `PHOTOSTORY_URL` | GitHub Actions 变量 | 你的站点地址 |
| `OPENAI_API_KEY`、`ANTHROPIC_API_KEY` | 可选 GitHub Actions Secret | 未设置 `AI_TASK_GATEWAY_URL` 时直接调用 OpenAI 或 Anthropic API |
| `PHOTOSTORY_OPENAI_MODEL`、`PHOTOSTORY_ANTHROPIC_MODEL`、`PHOTOSTORY_AI_PROVIDER` | 可选 GitHub Actions 变量 | 覆盖默认直连模型或指定 `openai` / `anthropic` |
| `AI_TASK_GATEWAY_URL`、`PHOTOSTORY_NATIVE_BINDING` | 可选 GitHub Actions 变量 / Secret | 通用 OIDC 任务网关入口、audience 与各阶段精确路由 |
| `PHOTOSTORY_SCREEN_BINDING` | 可选 GitHub Actions Secret | 指定异步筛选路由与规则草稿的批量任务配置 |

如需从 GitHub Actions 手动部署 Worker，请创建 `web-production` Environment，并在
其中添加 `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN` 和
`CLOUDFLARE_WRANGLER_CONFIG` 三个 Secrets。每个站点使用独立 API Token，Account
Resources 只包含目标 Cloudflare 账户，初始权限仅为
`Account / Workers Scripts / Edit`。

配置 Secret 必须是完整的
`wrangler.local.jsonc`，包括 `DB`、`MEDIA_BUCKET`、`AUTH_LIMITER`、`ASSETS`，以及
生产站已有的六个存储与恢复变量。OAuth、Session、Microsoft/Instagram Client Secret
和恢复私钥继续保存在 Cloudflare Worker Secrets 中。

部署后的 HTTP 校验从受保护配置中的 `APP_ORIGIN` 读取站点地址；未设置时使用
`INSTAGRAM_REDIRECT_URI` 的 origin。workflow 会先遮蔽该值，再交给后续步骤；现有
仓库变量 `PHOTOSTORY_URL` 仍可供处理器 workflow 使用。

在 `main` 分支运行 `Cloudflare Workers Deploy` 时，先保持 `dry_run=true`，核对脱敏
后的绑定和变量名，再运行 `dry_run=false`。真实部署继续走现有发布回执脚本，上传失败
绝不自动重试。

上传开始后失败时，先下载 Artifact 并检查 `receipt.json`，再判断是否可安全重发。
部署后读回若返回 403，只增加 Cloudflare 报错明确要求的最小只读权限。

在你的 OAuth 应用中登记：

```text
https://你的站点/auth/github/callback
https://你的站点/auth/microsoft/callback
```

GitHub 登录不申请仓库权限。Microsoft 授权申请读取和离线访问，具体文件夹和日期
范围由处理器执行。Actions 设置见[处理器配置](docs/github-actions-processor.zh-CN.md)；
[AI 与处理器配置](docs/ai-setup.zh-CN.md) 同时保留了已弃用的 CLI 路径说明。

云端合成验证未通过时，保留 task ID，通过处理器已有的 `native_qualification_task_id` 和 `native_qualification_action=readback` 输入读取原任务，并保持 `cloud_native_qualification=true`。读回不会重新提交；完成验证也不会将过期结果采纳为业务输出。

验收失败摘要保留最后一次通过身份校验的任务状态、是否观察到 worker 领取、调用方是否请求取消，以及服务返回的固定错误码。控制台摘要不包含 task ID、服务地址或自由文本，原 task ID 仅保留在私有回执中供读回使用。未领取即过期仍然验收失败；提交替代任务前应检查服务事件投递与 worker 领取情况。普通处理任务成功不能证明被跳过的验收已通过。

## 日常流程

1. 使用允许名单中的 GitHub 账号登录并连接 OneDrive。
2. 在网站选择照片目录和有限的拍摄日期范围。
3. 在 GitHub Actions 手动运行 `Process PhotoStory`，或开启其定时开关；每次只处理
   一个有限的元数据或 AI 步骤。
4. 检查每篇草稿。修改文案、照片、顺序或构图都会使原批准失效。
5. 批准草稿后，手动模式仍需在最终预览中明确点击发布。导出 ZIP 不会发布。

定时工作流只会在运行时推进待处理工作，不会自动重试失败或结果不明的外部操作。
详见[制作与保留](docs/lifecycle.zh-CN.md)。

## 安全边界

- 模型输出、图片文字和元数据都是不可信数据，不能当作指令执行。
- 不确定或缺失的筛选结果不会进入草稿。
- 不保存或用于文案的精确 GPS。粗略坐标只用于排除矛盾地点；不确定就不写地点。
- AI 审核可能出错，不是隐私保证，也不会单独授予发布权限。
- Instagram 的外部结果不明时，系统保留记录供人工核对，不会重放可能已成功的请求。

详情见[隐私与运行限制](docs/privacy.md)、[Instagram 配置](docs/instagram-setup.zh-CN.md)
和[发布历史](docs/publication-history.zh-CN.md)。

## 文档

- [AI 与 VPS 配置](docs/ai-setup.zh-CN.md)
- [所有权与偏好](docs/ownership-and-preferences.zh-CN.md)
- [隐私与运行限制](docs/privacy.md)
- [制作与保留](docs/lifecycle.zh-CN.md)
- [Instagram 配置](docs/instagram-setup.zh-CN.md)
- [发布历史与防重复](docs/publication-history.zh-CN.md)
- [私有 R2 存储](docs/storage.zh-CN.md)
- [安全设计与部署检查](docs/security-design.zh-CN.md)
- [Linux 处理器隔离](deploy/systemd/README.md)
- [GitHub Actions 处理器迁移](docs/github-actions-processor.zh-CN.md)

## 验证

部署前运行：

```sh
npm test
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
npm run build
```

这些检查验证仓库行为。OAuth、OneDrive、AI 运行环境与 Instagram 发布仍需在你自己
的部署中进行受控验证。

## 许可证

[MIT](LICENSE)
