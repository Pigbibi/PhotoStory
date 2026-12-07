# AGENTS.md

## 项目是什么

开源自建的照片整理台，服务固定的私人照片流程：从 OneDrive 读有限范围的照片，把合适的风景照整理为可编辑草稿并保留人工复核。

## 技术栈

React / Vite 前端，Cloudflare Worker 提供 API，Python 照片处理脚本依赖见 `scripts/requirements.txt`。

## 目录

- `src/`：前端与服务；`worker/`：Cloudflare API；`scripts/`：照片处理与发布工具
- `runtime/`：运行时；`deploy/`：systemd 部署；`docs/`：文档（`docs/design.md` 为设计方向）；`tests/`：测试

## 本地验证

```bash
npm ci
npm test
npm run build
python scripts/check_hygiene.py
```

## 命名与文档

- 通用开发者资料默认英文，业务/本地化资料用目标读者语言；新增文档小写 `-` 连接，中文后缀 `.zh-CN.md`；不提交审计报告、复盘或进度快照。
- <!-- repository-files:begin -->
  - 公开仓（有 `LICENSE`）需备 `CONTRIBUTING.md`、`SECURITY.md`、`CODE_OF_CONDUCT.md` 与下划线命名的 issue/PR 模板；私有仓至少备 `SECURITY.md`（公私 `SECURITY.md` 边界分离）。
  <!-- repository-files:end -->

## 不要做

- 不扩大 OneDrive 读取范围；不跳过人工复核直接发布；不在日志或报错里输出照片内容、文件路径或账号信息。

<!-- content-boundary:begin -->
- 公开材料不写真实资源名、账号或可反查哈希/截断 ID；配置从 `vars.*`/环境变量读取，示例用 `gs://<bucket>/...`、`<account-id>` 等占位值。
- 改动干净度以 `git diff` 和 `git ls-files` 为准，不以 `.gitignore` 当证据。
<!-- content-boundary:end -->

## 提交与 PR

- Branch `<type>/<topic>`; never push directly to the default branch or force-push reviewed branches.
- English Conventional Commits (`feat|fix|docs|refactor|test|chore|perf|ci`, <=72 chars) and English PR descriptions (problem, changes, verification, risk, AI tool/model).
- Risk labels: `risk:low` for docs/tests/ordinary checks; `risk:high` + `needs-owner-approval` for protected paths. Agents must never add/remove `owner-approved` (use `agent-approved` only when self-clearing; `owner-approved` wins).
