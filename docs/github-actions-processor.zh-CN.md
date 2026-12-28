# GitHub Actions 处理器配置

[English](github-actions-processor.md) | 简体中文

网站使用 Cloudflare Worker 和 D1，GitHub Actions 运行有限的扫描、选片与发布步骤，私有 SQLite 库存保存在 R2。

## 网关配置

将 `PHOTOSTORY_URL` 设为 Worker 的源地址，将 Worker 的 `BATCH_TOKEN` 保存为
GitHub Actions Secret `PHOTOSTORY_BATCH_TOKEN`。将仓库或组织变量
`AI_GATEWAY_URL` 设为网关的 HTTPS 源地址，省略 API 路径。

在网关用仓库数字 ID、`workflow_ref` 和 `refs/heads/main` 注册
`.github/workflows/processor.yml`，允许 `schedule`、`workflow_dispatch` 两种事件
和下表中的两个场景。共享 Action 通过 GitHub OIDC 换取短期 `AI_GATEWAY_TOKEN`。

| 场景 | 阶段 |
| --- | --- |
| `vision` | 筛选、交叉复核、严格复核、发布前复核 |
| `quality_text` | 分组与草稿撰写、标签翻译 |

处理器发送非流式请求，使用内嵌 JPEG 和封闭的 JSON Schema，并在本地校验响应。
遇到 `quota_exhausted` 时静默跳过本次运行，其他网关错误会导致运行失败。处理器不重试网关请求。

## 在 main 上验证

手动运行 **Process PhotoStory**，设置 `inspect_runtime=true` 可检查任务状态和库存大小。
单独验证网关时设置 `gateway_qualification=true`，再将 `qualification_stage` 设为单个阶段
或 `all`。验证任务只使用合成数据和实际业务的输出格式，不读取处理器的业务密钥。

## 库存快照与定时处理

从旧 VPS 切换到 GitHub Actions 前，先停止本地 timer 并让运行中的批次结束。在受限主机上运行一次 `scripts/cloud_inventory.py seed --directory <state-dir>` 导入一致性快照并用 `status` 核对。

验证通过后设置 `PHOTOSTORY_PROCESSOR_ENABLED=true`，启用定时处理。GitHub 的定时可能晚几小时，可以用外部定时器以 `as_schedule=true` 触发；这种运行同样受该变量控制，其他手动运行不受影响。快照加密或隔离存放在私有 `MEDIA_BUCKET`（单份上限 24 MiB），与 D1 进度原子提交，旧快照按七天限额清理。
