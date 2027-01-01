# QuotaRadar 设计与架构

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.1（草案） |
| 日期 | 2026-12-31 |
| 产品定位 | 聚合个人在多个 AI / Agent 平台账户中的额度、积分与用量 |
| 部署假设 | 本地优先、单用户，预留多租户 SaaS 演进 |

## 1. 背景与目标

### 1.1 要解决的问题

个人开发者或重度 AI 用户通常同时使用多个平台：有的按预付费余额计费，有的按月订阅并限制每 5 小时或每周用量，有的按 token 用量出账，还有的按“请求数 / credits / premium requests”计量。

额度信息分散在不同控制台，口径和重置周期各不相同，导致：

- 查看全部账户状态需要逐个平台打开、登录和翻找；
- 难以判断“现在是否快用完”“能否撑到下次重置”；
- 余额、套餐额度、按量花费混在一起时容易误判；
- Token 过期或同步失败没有感知，直到服务不可用才发现。

QuotaRadar 用一个看板回答五个问题：**还有多少、已经用了多少、什么时候重置、什么时候会用完、现在是否需要处理。**

### 1.2 产品目标

- 聚合多个平台账户的余额、套餐窗口额度、按量用量和限流状态；
- 每个数字都能追溯来源、同步时间与置信度；
- 支持自动同步、手动录入、本地采集三种接入方式；
- 提供趋势、耗尽预测和阈值 / 异常告警；
- 默认本地部署，凭据最小化收集并加密保存。

### 1.3 非目标

- 不替换各平台官方账单系统，不作为最终结算依据；
- 不读取用户的对话内容、提示词或模型输出；
- 首版不做团队成本分摊、发票管理或多租户 SaaS；
- 首版不做 LLM 请求代理，代理仅作为后续可选采集增强；
- 不通过保存平台密码、绕过验证码或规避风控来采集数据。

### 1.4 设计原则

1. **口径优先于聚合**：不同性质的额度不直接相加。
2. **可信优先于好看**：缺失显示缺失，估算标注估算，过期标注过期，不制造精确假象。
3. **官方接口优先**：只读最小权限；非官方方式仅作为明确告知、用户主动启用的实验能力。
4. **采集与展示解耦**：连接器只负责取数与映射，归一化、存储、告警各自独立。
5. **模块化单体优先**：先保证清晰边界和可交付性，不提前拆微服务。
6. **本地优先**：凭据和数据默认掌握在用户手里，云端多租户按需演进。

### 1.5 核心设计决策

| 决策 | 选择 | 理由 |
| --- | --- | --- |
| 指标统一方式 | `QuotaBucket` 额度桶模型 | 统一表达余额、套餐窗口、花费与限流，同时保留原始口径 |
| 初始部署形态 | 本地优先、单用户 | 涉及敏感凭据，降低信任与合规成本 |
| 系统形态 | 模块化单体 + 独立 Worker 进程 | 外部同步慢且易失败，不能阻塞看板；暂不引入微服务 |
| 采集来源 | 官方 API / OAuth 优先，本地 Agent 补充，手动兜底 | 个人订阅额度普遍缺少公开配额 API |
| 数据写入 | 原始快照 + 标准化样本双写 | 支持排障、映射升级回放与契约测试 |
| 告警与预测 | 简单可解释的规则 + 线性外推 | 可验证、易调参，避免低数据量下过度承诺 |

## 2. 领域模型：QuotaBucket

### 2.1 为什么不是统一的 `balance`

各平台返回的“额度”至少包含四类互不等价的东西：

- 现金 / 预付余额，例如账户里剩余的 12.40 USD；
- 套餐内额度，例如 5 小时滚动窗口内可发送 60 次请求；
- 按量花费，例如本月 API 已产生 18.30 USD 成本；
- 瞬时限流，例如 RPM / TPM 剩余量。

把这些字段塞进同一个 `balance` 会造成重复计算和错误结论。领域核心统一抽象为 **QuotaBucket（额度桶）**：一个连接账户下，可稳定标识的一段额度或用量。

### 2.2 字段定义

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `bucketKey` | string | 账户内稳定标识，例如 `cash:USD`、`plan:pro:rolling_5h`、`spend:2026-12` |
| `category` | enum | `cash_balance`、`included_allowance`、`metered_spend`、`rate_limit` |
| `unit` | string | 原始计量单位：`USD`、`CNY`、`credits`、`requests`、`tokens` 等 |
| `window` | object | `none`、固定周期或滚动窗口；含 `windowStart`、`windowEnd`、`resetAt`、时区 |
| `limit` | decimal? | 周期总额度；平台未提供时可空 |
| `used` | decimal? | 周期已用；平台未提供时可空 |
| `remaining` | decimal? | 剩余额度；平台未提供时可空 |
| `scope` | object? | 适用范围，例如模型、功能、项目 |
| `label` | string | 面向用户的展示名称 |
| `source` | enum | `official_api`、`oauth`、`local_agent`、`manual`、`estimated` |
| `confidence` | enum | `exact`、`derived`、`estimated`、`stale` |
| `observedAt` | timestamp | 平台侧观测时间（若有） |
| `receivedAt` | timestamp | QuotaRadar 接收时间，作为新鲜度判断基准 |

`window` 的三种形态：

- `none`：无周期概念，如预付余额、一次性 credits；
- `fixed`：固定周期，如自然月账单或每月 1 日重置的套餐；
- `rolling`：滚动窗口，如最近 5 小时、最近 7 天；`resetAt` 随最早一次使用变化。

### 2.3 示例

预付余额：

```json
{
  "bucketKey": "cash:USD",
  "category": "cash_balance",
  "unit": "USD",
  "window": { "type": "none" },
  "remaining": "12.40",
  "source": "official_api",
  "confidence": "exact"
}
```

滚动窗口套餐额度：

```json
{
  "bucketKey": "plan:pro:rolling_5h",
  "category": "included_allowance",
  "unit": "requests",
  "window": {
    "type": "rolling",
    "duration": "PT5H",
    "resetAt": "2026-12-31T15:20:00Z"
  },
  "limit": "60",
  "used": "42",
  "remaining": "18",
  "source": "local_agent",
  "confidence": "exact"
}
```

### 2.4 强制规则

1. **聚合限制**：只允许在同币种、同 `category` 的桶之间求和。例如“现金余额合计”只包含 `cash_balance`。
2. **不混合账户体系**：同一平台的订阅套餐与 API 预付费属于不同账户体系，可在同一平台分组下展示，但不得相加。
3. **不伪造缺失值**：平台只返回剩余额度时，不反推 `limit`、`used` 或百分比。
4. **币种处理**：默认按原币种分别展示；跨币种换算仅作为展示选项，必须标注汇率、换算时间和“估算”。
5. **限流单列**：`rate_limit` 不进入余额或额度统计，仅在平台卡片或详情中作为瞬时观测展示。
6. **单调性处理**：样本值下降时识别为窗口重置或额度补充，不计算为负消费。
7. **账户去重**：相同平台、相同外部账户标识的重复凭据合并或提示，避免同一额度重复计入。

## 3. 数据来源与能力分层

### 3.1 来源分类

接入每个平台前先完成一次 capability spike，并维护能力矩阵。连接向导在用户输入凭据前，必须明确告知“该平台哪些指标能自动同步、哪些只能手动或估算”。

| 数据类别 | 平台示例（以当前官方文档与实测为准） | 获取难度 | 推荐方案 |
| --- | --- | --- | --- |
| 预付余额 / credits | OpenRouter、DeepSeek、Moonshot、SiliconFlow 等 | 低 | 服务端使用只读 API Key 定时查询 |
| API 账单 / 用量成本 | OpenAI、Anthropic 等提供 usage / cost 报表的平台 | 中 | 使用具备 admin 或 usage 权限的 Key，小时或日级拉取 |
| 订阅套餐窗口额度 | Claude Pro/Max、ChatGPT/Codex、GitHub Copilot 等 | 高 | 多数暂无面向个人的稳定公开配额 API；通过官方 OAuth 或本地 Agent 尽力而为 |
| 客户端产品额度 | Cursor、Windsurf 等 | 高 | 手动录入、本地用量估算；浏览器扩展仅作为可选实验能力 |
| 瞬时限流 | 各 API 响应头中的 RPM / TPM 等 | 只观测 | 不纳入账户额度，单独展示 |

### 3.2 来源优先级

```text
官方只读 API > 官方 OAuth > 本地 Agent 使用官方客户端能力 > 手动录入 > 本地日志 / 代理估算
```

- 高优先级来源可用时，不启用低优先级来源。
- 同一额度桶被多个来源写入时，以显式配置的来源优先级为准，避免互相覆盖。
- 浏览器扩展、页面抓取、会话复用默认不启用，仅在对应平台完成条款评估且用户明确授权后作为实验性连接器。

### 3.3 能力矩阵

每个平台在 `packages/connectors/<provider>/manifest` 中声明：

- 支持的认证方式；
- 可采集的 `category` 与 `scope`；
- 最小轮询间隔；
- 支持的刷新 / 撤销方式；
- 已知限制，例如“仅支持个人账户”“不提供历史数据”“重置时间需本地计算”。

前端连接向导直接读取该清单，而不是为每个平台写死说明。

## 4. 总体架构

### 4.1 架构图

```mermaid
flowchart LR
  subgraph Client["客户端"]
    Web["Web 看板 / PWA"]
    Agent["本地采集 Agent"]
  end

  subgraph Server["QuotaRadar 服务端"]
    API["API / BFF"]
    Sched["同步调度器"]
    Queue[["任务队列"]]
    Worker["采集 Worker"]
    Norm["归一化与聚合"]
    Alert["预测 / 告警引擎"]
    Vault["凭据保险箱"]
  end

  PG[(PostgreSQL)]
  Providers[(各服务商官方接口)]

  Web -->|"HTTP + SSE"| API
  API --> PG
  API --> Queue
  Sched --> Queue
  Queue --> Worker
  Worker --> Vault
  Worker -->|"固定 HTTPS 域名"| Providers
  Agent -->|"仅上报指标"| API
  Agent -->|"使用本机已授权凭据"| Providers
  Worker --> Norm
  Norm --> PG
  Norm --> Alert
  Alert --> API
```

### 4.2 模块职责

| 模块 | 职责 | 关键约束 |
| --- | --- | --- |
| Web 看板 | 总览、平台卡片、历史曲线、连接管理、告警规则 | 不接触平台密钥；展示来源与新鲜度 |
| API / BFF | 认证、看板读模型、连接管理、OAuth 回调、Agent 配对、SSE | 不直接请求服务商接口 |
| 同步调度器 | 按连接能力、轮询周期、退避策略生成任务 | 带随机抖动，避免整点惊群 |
| 任务队列 | 解耦外部同步与 HTTP 请求 | MVP 可直接基于 PostgreSQL |
| 采集 Worker | 解密凭据、调用连接器、处理超时与错误 | 与 API 分进程；同连接互斥执行 |
| 连接器运行时 | 加载平台模块，校验输入，输出标准观测 | 固定域名白名单；不直接写告警状态 |
| 归一化与聚合 | 观测校验、额度桶识别、样本写入、读模型刷新 | 幂等；严格单位与空值校验 |
| 凭据保险箱 | 信封加密、密钥版本、Token 刷新 | 解密仅存在于 Worker 内存 |
| 预测与告警引擎 | 消耗速率、耗尽预测、阈值与异常规则、通知去重 | 可解释；低置信度不触发确定性告警 |
| 本地 Agent | 访问本机官方客户端授权与状态，上报指标 | 凭据统计不出本机；只向外发起连接 |
| PostgreSQL | 业务数据、配置、样本、原始快照、审计 | 凭据密文与业务数据分表 |

### 4.3 部署进程

MVP 建议一个代码仓库、三个进程角色：

- `web`：提供前端静态资源与页面；
- `api`：HTTP API、SSE、调度器可同进程启动，或调度器作为轻量独立进程；
- `worker`：执行同步任务、归一化、告警评估与通知发送。

即使部署在同一台机器，也保持 API 与 Worker 独立进程，避免外部调用卡住看板。

## 5. 连接器体系

### 5.1 连接器接口

```ts
type Capability = "balance" | "usage" | "plan_windows" | "rate_limits";

interface Connector {
  manifest: {
    id: string;
    auth: "api_key" | "oauth" | "local_agent" | "manual";
    capabilities: Capability[];
    minPollSeconds: number;
    docsUrl?: string;
  };
  validate(input: AuthInput): Promise<AccountIdentity>;
  collect(ctx: CollectContext): Promise<{
    observations: Observation[];
    raw: unknown;
  }>;
}

interface Observation {
  bucketKey: string;
  category: "cash_balance" | "included_allowance" | "metered_spend" | "rate_limit";
  unit: string;
  window: WindowSpec;
  label: string;
  limit?: string;
  used?: string;
  remaining?: string;
  resetAt?: string;
  scope?: Record<string, string>;
  source: "official_api" | "oauth" | "local_agent" | "manual" | "estimated";
  confidence: "exact" | "derived" | "estimated";
  observedAt?: string;
}
```

### 5.2 设计约束

- 连接器只做“取数 + 映射”，不访问数据库、不发送通知、不读取其他连接。
- 每个连接器维护版本号；映射规则变化时 bump 版本，便于回放原始快照。
- 原始响应先脱敏再保存：移除 Token、Cookie、邮箱、组织名等，默认短期保留。
- 连接器必须通过固定 fixture 的契约测试，测试数据为脱敏后的真实响应或手工构造的边界响应。
- 第三方连接器若未来开放，必须与核心连接器隔离运行；MVP 只接受内置连接器。
- 所有服务端请求只能访问该连接器声明并审核过的官方固定域名。

### 5.3 本地 Agent 模式

本地 Agent 用于覆盖“额度信息只存在于本机官方客户端 / CLI”的订阅产品。

流程：

1. 用户在网页进入“添加本地采集”，服务端生成一次性配对码并展示。
2. 用户在目标电脑启动 Agent，输入配对码完成配对；Agent 获得长期令牌并保存到系统 Keychain。
3. Agent 仅主动向外连接服务端（长轮询或 WebSocket），领取同步任务，服务端不主动连入用户电脑。
4. Agent 使用本机已有的官方客户端授权查询用户自己的账户，或调用官方客户端提供的状态查询能力。
5. Agent 只上报标准化后的额度指标（Observation），不上传凭据、Cookie、日志原文或对话内容。
6. 用户可在网页查看 Agent 在线状态、最后同步时间、采集项，并随时撤销配对。

边界：

- 仅使用用户本人已授权且官方客户端自身可用的查询方式；
- 不保存平台密码，不绕过验证码、MFA、风控或访问控制，不做抓包解密；
- 平台条款不允许或接口不稳定时，连接器标记为实验性，默认关闭，并展示风险说明；
- 服务端直连的官方 API 可用时，优先使用服务端连接器，不要求用户安装 Agent。

### 5.4 可选的采集增强

- **本地 OpenAI 兼容代理**：用户可选择把部分请求经由本地代理转发，精确观测经过代理的 token 用量和估算成本。仅覆盖经过代理的流量，必须标注“部分覆盖”。
- **日志 / 遥测导入**：导入官方客户端用量日志或 OpenTelemetry 数据，作为 `estimated` 来源。
- **浏览器扩展**：仅对无任何官方接口的平台作为实验能力，读取用户已登录页面上的自身额度；必须明确授权、隔离运行、可一键停用，不作为核心链路。

## 6. 同步流程与策略

### 6.1 一次同步的数据流

1. 调度器为到期连接创建同步任务，任务进入队列。
2. Worker 获取任务并尝试获取该连接的互斥锁，避免并发重复同步。
3. 从保险箱解密凭据；若 Token 临近过期则先刷新。
4. 调用连接器 `validate`（仅首次或凭据更新后）与 `collect`，设置连接 / 请求超时。
5. 保存脱敏原始快照，并将 `Observation[]` 交给归一化器校验、合并为额度桶。
6. 幂等写入 `metric_samples`，更新 `quota_buckets`、连接健康状态与看板读模型。
7. 告警引擎基于新样本评估规则；条件状态变化时产生告警或恢复事件。
8. 通过 SSE 推送同步结果，前端局部刷新受影响平台卡片。

### 6.2 轮询周期

| 类型 | 建议周期 | 说明 |
| --- | --- | --- |
| 预付余额 / credits | 5–15 分钟 | 接口轻量；临近阈值时缩短 |
| API 用量 / 账单成本 | 30–60 分钟 | 平台通常按小时或日聚合，无需高频 |
| 订阅套餐窗口 | 5–15 分钟 | 经本地 Agent 或官方 OAuth 获取 |
| 限流观测 | 事件驱动或随同步附带 | 仅作瞬时展示，不保存长期高频序列 |
| 历史对账 | 每日一次 | 校正用量与花费，更新日级汇总 |

调度要求：

- 所有周期加随机抖动，避免同一平台大量账户在同一秒请求。
- 同一连接同一时刻只运行一个同步任务；重复触发直接复用进行中的任务。
- 按平台维度设置令牌桶，遵守服务商限流。
- 用户手动同步需要限频，并展示上次手动同步时间。

### 6.3 失败处理

- **超时 / 网络错误 / 429 / 5xx**：指数退避 + 抖动，达到阈值后熔断一段时间。
- **401 / 403**：不重试；标记凭据失效或权限不足，通知用户重新授权。
- **429**：尊重 `Retry-After`（若提供），并降低该平台后续请求速率。
- **解析失败 / 字段缺失**：保留上次成功样本，连接器标记降级；上报错误类型，不把缺失值写成 0。
- **熔断恢复**：半开状态仅允许少量试探请求，成功后再恢复常规周期。

### 6.4 新鲜度与状态

连接状态：

- `healthy`：最近一次同步成功；
- `degraded`：连续失败或使用降级解析；
- `auth_required`：凭据失效、权限不足或用户撤销授权；
- `paused`：用户主动暂停；
- `disabled`：平台连接器被禁用或已删除。

样本新鲜度：

- `fresh`：在预期周期内；
- `stale`：超过预期周期约 2–3 倍未成功更新；
- `expired`：超过更长时间，仅作为历史参考。

看板始终保留上次成功值，但必须明确显示“数据来自 2 小时前，已过期”，不能与新鲜数据看起来一样。

## 7. 数据模型与存储

### 7.1 核心表

| 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `users` | `id`, `display_name`, `created_at` | MVP 单用户可仅保留一条本地用户记录 |
| `connections` | `id`, `provider_id`, `external_account_id`, `auth_type`, `capabilities`, `status`, `poll_interval_seconds`, `last_success_at`, `last_error_code` | 一个平台账户的连接配置与健康状态 |
| `credentials` | `connection_id`, `ciphertext`, `nonce`, `key_version`, `scopes`, `expires_at` | 与业务表分离；仅 Worker 可读 |
| `quota_buckets` | `id`, `connection_id`, `bucket_key`, `category`, `unit`, `window_kind`, `window_rule`, `scope`, `label` | `unique(connection_id, bucket_key)` |
| `metric_samples` | `id`, `bucket_id`, `observed_at`, `received_at`, `window_start`, `window_end`, `reset_at`, `limit_value`, `used_value`, `remaining_value`, `source`, `confidence`, `raw_snapshot_id`, `sample_hash` | 追加写，按月分区；金额使用 `NUMERIC` 或最小货币单位整数，禁止浮点 |
| `raw_snapshots` | `id`, `connection_id`, `connector_version`, `collected_at`, `payload_redacted`, `expires_at` | 原始脱敏响应，用于排障与映射回放 |
| `sync_runs` | `id`, `connection_id`, `trigger`, `started_at`, `finished_at`, `status`, `error_code`, `http_status`, `duration_ms`, `sample_count` | 同步可观测性 |
| `alert_rules` | `id`, `bucket_id?`, `type`, `threshold`, `channel_ids`, `enabled`, `quiet_hours` | 规则可作用于单个桶或同平台一组桶 |
| `alert_events` | `id`, `rule_id`, `bucket_id`, `window_key`, `state`, `triggered_at`, `resolved_at`, `dedupe_key` | 记录触发与恢复状态 |
| `notification_channels` | `id`, `type`, `config_encrypted`, `enabled` | Webhook / 邮件 / 桌面推送等 |
| `audit_logs` | `id`, `actor`, `action`, `target`, `metadata`, `created_at` | 连接、断开、导出、规则变更等审计 |

### 7.2 写入与保留策略

- **幂等**：同步任务带幂等键；样本按 `bucket_id + observed_at + sample_hash` 去重。
- **不可变样本**：`metric_samples` 只追加不更新；重置识别由读取侧或物化视图处理。
- **双时间**：平台观测时间用于画曲线，服务器接收时间用于判断新鲜度和排查时钟偏差。
- **分区**：`metric_samples` 按月分区；`raw_snapshots` 可按周分区或直接定期清理。
- **保留建议**：原始快照保留 7–30 天；全分辨率样本保留 30–90 天；之后按小时 / 天聚合长期保留。
- **彻底删除**：删除连接时在同一事务或可重试任务中清除凭据、原始快照、样本、桶和告警规则，并记录审计日志。
- **备份**：备份包含密文和主密钥保护下的数据；恢复时必须使用对应主密钥，否则凭据需重新授权。

### 7.3 聚合与读模型

看板不需要每次实时扫描明细表，可维护按连接 / 用户维度的读模型或物化视图：

- `latest_samples`：每个桶的最新有效样本；
- 平台卡片摘要：连接状态、桶列表、需关注项、最后同步时间；
- 汇总区：
  - 各币种现金余额合计（仅 `cash_balance`，同币种）；
  - 各币种本月按量花费（仅 `metered_spend` 且当前窗口）；
  - 需关注项数量（由告警条件计算，而非金额大小）；
  - 不提供跨口径的“总额度”。

## 8. API 设计

所有接口返回 JSON，错误使用统一结构 `{ code, message, requestId }`。本地模式使用会话 Cookie 或本地访问令牌；云端模式后续接入 OIDC。

| 方法与路径 | 用途 |
| --- | --- |
| `GET /api/providers` | 平台目录、认证方式、能力矩阵与限制说明 |
| `GET /api/dashboard` | 总览摘要、平台卡片、需关注项、最后同步时间 |
| `GET /api/connections` | 连接列表与健康状态 |
| `POST /api/connections` | 创建 API Key 类连接 |
| `POST /api/connections/:id/verify` | 校验凭据并识别外部账户 |
| `POST /api/oauth/:provider/start` | 启动 OAuth（PKCE + state） |
| `GET /api/oauth/:provider/callback` | OAuth 回调，仅服务端处理 |
| `POST /api/connections/:id/sync` | 手动触发同步（限频） |
| `GET /api/connections/:id/buckets` | 当前额度桶与最新样本 |
| `GET /api/connections/:id/history` | 按桶和时间范围查询历史样本 |
| `POST /api/connections/manual/buckets` | 创建或更新手动额度桶 |
| `POST /api/agent/pair` | 生成 / 完成本地 Agent 配对 |
| `GET /api/agents` | Agent 在线状态、最后同步时间、撤销配对 |
| `DELETE /api/connections/:id?purge=true` | 断开连接；`purge=true` 时清除历史数据 |
| `GET /api/alert-rules`、`POST /api/alert-rules`、`PATCH /api/alert-rules/:id` | 告警规则管理 |
| `GET /api/alert-events` | 告警触发与恢复历史 |
| `GET /api/events` | SSE：同步完成、连接状态变化、告警事件 |

接口约定：

- API 响应绝不返回明文凭据；凭据字段只写不读，展示时仅返回掩码和状态。
- 看板接口返回服务端计算的读模型，避免前端自行拼接口径。
- 手动触发同步返回任务 ID，结果通过 SSE 或轮询同步状态获取。
- 所有写操作需要 CSRF 防护；本地模式也校验访问令牌。

## 9. 前端看板设计

### 9.1 信息结构

1. **顶部摘要**
   - 需关注项（按严重级别排序）；
   - 各币种现金余额合计（分币种显示）；
   - 本月 API 花费（分币种显示）；
   - 最近刷新时间与全局同步按钮。
2. **平台卡片列表**，默认按风险排序，而非按平台字母序：
   - 平台名称、账户标识、连接状态；
   - 每个额度桶的已用 / 剩余、周期进度、重置倒计时；
   - 来源徽标（官方 API / 本地 Agent / 手动 / 估算）与新鲜度；
   - 快捷操作：立即同步、查看详情、暂停、断开。
3. **平台详情**
   - 历史使用曲线与重置点；
   - 按模型 / 功能拆分（来源支持时）；
   - 同步记录、错误原因、凭据授权范围；
   - 规则配置入口。
4. **连接向导**
   - 先展示能力矩阵和所需权限；
   - 再根据认证方式展示 API Key、OAuth 或本地 Agent 配对流程；
   - 连接完成后展示“已经同步到什么、还有什么需要手动维护”。
5. **告警与设置**
   - 规则列表、触发历史、通知渠道、静默时段、数据保留与导出 / 清除。

### 9.2 展示规范

- 每个卡片必须显示“最后更新时间”，过期数据要有明确视觉标识。
- 只有 `limit` 与 `used` 都可信时才展示百分比进度；否则只展示已有数值。
- 不显示“总余额”跨币种直接相加的单一数字；如需折算，必须标注“按某时间汇率估算”。
- 失败时保留旧值并标记 `stale`，不得闪现为 0 或空白。
- 凭证输入框只写不读，提交后仅显示状态和掩码。
- 颜色和文案要区分“余额不足”“周期额度接近用尽”“同步失败”“凭据过期”四类问题。

## 10. 预测与告警

### 10.1 消耗速度与耗尽预测

采用可解释的线性外推，不引入机器学习：

- **滚动窗口**：取最近 1–24 小时（按可用样本自适应）的单位时间消耗速率，估算 `剩余额度 / 速率` 得到预计耗尽时间。
- **固定周期**：按当前周期内的有效消耗速率外推期末消耗与期末剩余；若缺失 `limit` 则不计算期末剩余。
- **余额桶**：若同时有稳定的按量花费数据，可估算按当前速度还能使用多久；否则只做阈值提醒。
- **可信度门控**：样本数不足、刚发生窗口重置、长时间无使用、速率波动过大时，不输出预测或标记低置信度。
- 预测文案应带依据，例如：“按最近 6 小时速度，预计 3 小时后用尽”。

### 10.2 告警规则类型

| 规则 | 触发条件 |
| --- | --- |
| 低余额 | `cash_balance` 的 `remaining` 低于固定阈值（按币种配置） |
| 额度使用率 | 固定周期桶的 `used / limit` 超过阈值（如 80% / 95%） |
| 预计重置前耗尽 | 滚动或固定窗口的预计耗尽时间早于 `resetAt` 且置信度足够 |
| 异常消耗 | 单位时间消耗显著高于自身历史基线，或余额异常下降 |
| 同步异常 | 连续同步失败、熔断、长期无成功同步 |
| 授权到期 | OAuth / API Key 即将过期或已失效 |
| 重置提醒（可选） | 周期即将重置但额度大量未使用 |

### 10.3 状态与通知

- 告警是有状态事件：正常 → 触发 → 恢复，只在状态变化时发送通知。
- `dedupeKey` 建议由 `rule_id + bucket_id + window_key + state` 构成，同一窗口周期不重复触发。
- 支持冷却时间与静默时段；恢复通知可单独开关。
- 发送失败进入重试队列，不影响额度同步；连续失败在系统中标记通知渠道异常。
- 通知渠道：Webhook、邮件、桌面 / 移动推送（如 ntfy、Bark），后续扩展飞书、Slack、企业微信。

## 11. 安全、隐私与合规

### 11.1 威胁与控制

| 资产 / 风险 | 控制措施 |
| --- | --- |
| 平台 API Key / OAuth Token 泄露 | 每连接独立 DEK，AES-256-GCM 加密；KEK 存于环境变量、系统 Keychain 或 KMS，不与数据库同处；密钥版本化并支持轮换 |
| 凭据进入日志或前端 | 日志统一脱敏；API 永不返回明文；前端只在内存中短暂持有用户输入；错误信息不包含请求头和响应原文 |
| 本地 Agent 被冒充 | 一次性配对码 + 可撤销的 Agent 令牌 + 过期轮换；令牌存系统 Keychain；云端模式可加 mTLS |
| 服务端请求被诱导访问内网 | 连接器固定官方域名白名单；禁止用户任意指定服务端抓取地址；自定义 Base URL 单独评估并阻断回环、内网、链路本地和云元数据地址 |
| XSS / CSRF | 本地会话令牌、SameSite Cookie、CSRF Token、严格 CSP；不将凭据写入 `localStorage` |
| 供应链风险 | MVP 仅内置连接器；锁定依赖、依赖审计；未来第三方连接器需隔离运行与权限声明 |
| 数据过度收集 | 只采集额度、用量和必要的账户标识；不采集对话、提示词、补全内容 |

### 11.2 权限最小化

- API Key 连接器只申请余额 / 用量读取权限；能在平台侧创建只读 Key 的，引导用户创建只读 Key。
- 账单 / 成本接口通常需要更高权限，必须在连接向导中明确提示权限范围和用途。
- OAuth 使用 PKCE 与 `state`，只请求额度 / 账单所需 scope；客户端密钥不进入前端。
- 本地 Agent 只读取完成同步所必需的本机状态，不上传原始凭据。

### 11.3 数据生命周期

- 原始响应默认保留 7–30 天，可配置为立即丢弃。
- 用户可导出全部额度历史为 JSON / CSV，可一键断开并彻底清除。
- 删除连接后撤销或弃用对应凭据引用，并提示用户在平台侧轮换已暴露的 Key。
- 明确记录审计日志：谁在何时添加、修改、暂停、断开或清除了哪个连接，不记录凭据内容。

### 11.4 合规边界

- 优先使用平台官方公开 API 与 OAuth。
- 对未公开支持个人配额查询的平台，若采用本地官方客户端能力或实验性连接器，必须在界面中披露来源、稳定性和可能的条款风险，由用户主动启用。
- 不提供绕过验证码、MFA、访问控制、风控或解密流量来获取数据的能力。
- 平台条款明确禁止的采集方式不予实现。

## 12. 技术选型与部署

### 12.1 参考技术栈

仓库当前为空，建议直接采用 TypeScript 单仓，减少前端、API、连接器之间的类型重复。

| 层 | 建议 |
| --- | --- |
| 前端 | Next.js + React + Tailwind CSS + ECharts / Recharts |
| 后端 | Fastify 或 NestJS 模块化单体；Zod 校验；OpenAPI 文档 |
| 异步任务 | pg-boss（基于 PostgreSQL）或 BullMQ + Redis；MVP 优先 pg-boss 减少依赖 |
| 数据库 | PostgreSQL 16 + Drizzle ORM；样本表按月分区 |
| 本地 Agent | Go 或 Rust 编译为单二进制，负责系统 Keychain、托盘与出站连接 |
| 测试 | Vitest、Testcontainers、MSW / 本地 mock server、Playwright |
| 部署 | Docker Compose 启动 web / api / worker / postgres；Agent 单独安装 |

### 12.2 目录结构

```text
apps/
  web/                 看板前端
  api/                 HTTP API、SSE、OAuth 回调、配对
  worker/              同步、归一化、告警与通知
  local-agent/         本地采集 Agent
packages/
  domain/              QuotaBucket、Observation、校验规则
  connector-sdk/       连接器接口、契约测试工具、公共 HTTP 客户端
  connectors/
    openrouter/        示例：按平台拆分的连接器
    deepseek/
    ...
  db/                  数据模型、迁移、查询
infra/
  docker-compose.yml
docs/
  QuotaRadar-设计与架构.md
```

### 12.3 部署形态

#### 本地优先模式（默认）

- Docker Compose 启动 `web`、`api`、`worker`、`postgres`；
- 默认只监听 `127.0.0.1`，首次启动生成本地访问令牌；
- 主密钥通过系统 Keychain、环境文件（权限 600）或 Docker secret 注入；
- 备份为加密的数据库导出；主密钥不与备份存放在同一位置。

#### 家庭服务器模式

- 部署在同一局域网主机，反向代理启用 TLS；
- 必须启用登录认证，不裸露数据库和 Worker 管理端口；
- 用户电脑安装 Agent 时，Agent 只主动向服务端发起出站连接。

#### 云端 SaaS 模式（后续）

- 增加多租户隔离（行级隔离或独立 schema）、每租户 KMS 密钥、OIDC 登录、OAuth 回调域名、审计与配额；
- 本地 Agent 仍保持只出站、可撤销、最小权限；
- 在单用户核心稳定前，不提前建设多租户能力。

### 12.4 关键配置项

```text
DATABASE_URL=postgres://...
APP_BASE_URL=http://127.0.0.1:3000
QUOTA_MASTER_KEY=...            # 仅在服务端 / Keychain，禁止入库或提交到仓库
RAW_SNAPSHOT_RETENTION_DAYS=14
SAMPLE_FULL_RESOLUTION_DAYS=90
LOG_LEVEL=info
```

## 13. 测试与可观测性

### 13.1 测试重点

- **连接器契约测试**：每个平台使用脱敏真实响应 fixture，覆盖正常、空值、字段缺失、限流、鉴权失败、响应结构变化。
- **归一化测试**：验证单位、币种、空值、窗口类型、重置识别、重复样本去重。
- **告警状态测试**：验证触发一次、恢复通知、冷却时间和静默时段。
- **API 安全测试**：凭据不回显、越权访问、SSRF 白名单、CSRF、XSS。
- **端到端测试**：用 mock 服务商完成“添加连接 → 同步 → 看板展示 → 触发告警 → 断开清除”的完整流程。
- **本地 Agent 测试**：配对、令牌保存、断线重连、撤销后拒绝上报、只上报指标。

### 13.2 可观测性

- 结构化日志字段：`requestId`、`connectionId`、`provider`、`connectorVersion`、`jobId`、`errorCode`；禁止输出 Token、Cookie、完整响应体。
- 指标：同步成功率、同步耗时、样本写入量、过期连接数、连续失败次数、告警触发 / 恢复数、通知发送失败数、队列积压。
- 健康检查：`/healthz` 存活、`/readyz` 数据库与队列可用。
- 审计日志与同步运行日志分离，便于问题追踪和用户自查。

## 14. 实施路线与验收

### 阶段 0：可行性验证

目标：证明“取数 → 归一化 → 看板卡片”链路成立。

- 完成首批 2–3 个平台的 capability spike 与能力矩阵；
- 确定 `QuotaBucket`、`Observation` 与连接器接口；
- 实现连接器契约测试与 fixture 机制；
- 完成最小 Web 看板原型。

退出标准：至少 2 个平台可从官方接口获取额度并在看板正确展示，来源、时间、口径清晰。

### 阶段 1：MVP

范围：

- 5–8 个官方 API 连接器（优先余额 / credits 类）；
- 总览页、平台卡片、详情页、历史曲线；
- 手动额度连接器；
- 凭据信封加密、连接状态、同步失败标记；
- 本地部署（Docker Compose）与备份说明；
- 基础审计与彻底删除。

退出标准：

- 新用户 5 分钟内接入 3 个平台并看到有效数据；
- 同步失败时旧值保留且标记过期，不归零；
- 聚合只发生在同币种、同类别桶之间；
- 任意 API 响应和界面均不泄露明文凭据；
- 断开并清除后无残留凭据与样本。

### 阶段 2：订阅额度与主动提醒

范围：

- 本地 Agent 与配对、撤销、在线状态；
- 2 个订阅制平台的套餐窗口采集（如 Claude Code / Codex 类官方本机能力，按实际可行性选择）；
- 消耗速度与耗尽预测；
- 告警规则、Webhook / 邮件 / 桌面通知、静默时段；
- 告警去重与恢复通知。

退出标准：

- 订阅窗口的已用、剩余、重置时间在看板正确展示；
- 本地 Agent 全程不上传凭据，撤销后无法继续上报；
- 告警同一状态只触发一次，恢复可通知；
- 低置信度预测不产生确定性告警。

### 阶段 3：可选增强

- 本地 OpenAI 兼容代理或日志导入，作为“部分覆盖、估算来源”；
- 浏览器扩展仅面向确无 API 的少数平台做实验支持；
- 更多连接器与价格表；
- 如确有需要，再演进多租户 SaaS 与团队视图。

## 15. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 平台无公开额度 API 或接口变更 | 部分平台无法自动同步或突然失效 | 能力矩阵提前告知；手动降级；连接器健康告警；fixture 契约测试；原始快照回放 |
| 非官方采集引发条款或封号风险 | 用户账户受损、产品不可用 | 官方接口优先；实验能力默认关闭、逐平台评估、明确风险提示；不绕过访问控制 |
| 额度口径误读 | 用户做出错误决策 | 强制 QuotaBucket 分类；不跨口径求和；缺失、估算、过期显式标注 |
| 凭据泄露 | 用户账户被未授权使用 | 本地优先；信封加密；KEK 与数据库分离；最小权限；日志脱敏；可轮换与撤销 |
| 平台限流或封禁请求 | 同步失败甚至账户受限 | 单连接互斥；平台级令牌桶；抖动；指数退避；熔断；手动同步限频 |
| 同步任务堆积 | 看板数据陈旧 | API 与 Worker 分进程；队列积压监控；按优先级调度；失败任务隔离 |
| 时区和重置时间误算 | 告警提前或滞后 | 以平台返回的重置时间为准；保存原始时区；固定周期按平台时区计算；不以本地时间猜测 |
| 备份与主密钥丢失 | 恢复后凭据不可用 | 文档明确主密钥与备份分离保存；恢复后允许重新授权，不影响历史样本 |

## 16. 待决策事项

1. 首批接入平台名单与优先级：先覆盖余额类，还是同时验证一个订阅窗口类平台？
2. 默认币种展示：分币种并列，还是提供可选的人民币 / 美元折算视图？
3. 本地 Agent 的实现语言与分发方式：Go 单二进制、Rust，还是 Tauri 桌面壳？
4. 是否将本地代理作为正式产品能力，还是长期保持“可选估算来源”？
5. 多租户 SaaS 的启动时机，以及是否允许托管模式下使用本地 Agent。
6. 平台条款评估流程：由谁维护每个连接器的合规状态与风险提示。

---

**总结**：QuotaRadar 的核心不是“把多个页面拼在一起”，而是用 `QuotaBucket` 统一口径、用连接器隔离平台差异、用本地 Agent 补齐订阅额度，并在每个数字上保留来源与新鲜度。实施顺序应为：**先做“官方余额 + 手动兜底”的可靠 MVP，再做订阅窗口与告警预测，最后才考虑代理和实验性采集。**
