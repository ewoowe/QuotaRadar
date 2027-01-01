# QuotaRadar 额度雷达

个人 AI 账户额度聚合看板。当前接入 **腾讯 WorkBuddy**、**DeepSeek 开放平台**、**Trae CN**、**豆包工作**、**Qoder CN**、**Loomy（讯飞 Loomy）**、**蚂蚁数科 MaaS（Token Plan）**、**七牛云** 与 **火山方舟（Volcengine Ark）**：WorkBuddy 展示积分、可用批次与到期时间，DeepSeek 展示官方账户余额，Trae 展示积分、套餐与周期消耗，豆包工作展示可用点数、套餐 / 赠送构成与额度批次，Qoder CN 展示 Credits、套餐与资源包到期明细，Loomy 展示可用积分、近 7 天消耗、消耗构成与积分明细，蚂蚁数科 MaaS 展示 Token Plan for Agent 的可用 Credits、额度消耗与套餐包明细，七牛云展示财务中心资源包余量、有效期、当月用量与资源包明细，火山方舟默认通过抖音授权扫码登录展示模型开通状态与免费推理 / 数据权限资源包额度。

> 本 README 描述**当前实际实现**：单进程 Fastify 服务、进程内快照缓存、原生前端看板，加上本机浏览器扩展 / Playwright 采集。
> 早期目标设计草案见 [QuotaRadar 设计与架构](docs/QuotaRadar-%E8%AE%BE%E8%AE%A1%E4%B8%8E%E6%9E%B6%E6%9E%84.md)（PostgreSQL、独立 Worker、任务队列、SSE、登录鉴权、告警预测等），**尚未实现**，不能据此判断当前架构与能力。

## 当前实际架构

当前是一个本地优先的单进程模块化单体，没有数据库、消息队列、独立 Worker 进程、SSE 或用户鉴权：

```text
用户本机
├─ 浏览器看板 web/（原生 HTML / CSS / JS，无需前端构建）
│    └─ 每 60 秒轮询九个平台接口；当前平台标签存 localStorage
├─ 浏览器扩展 extension/（MV3，在已登录页面 MAIN world 取数）
│    └─ POST /api/ingest/workbuddy（仅上报额度，不上传 Cookie）
│
└─ 单进程 Node.js + Fastify（默认 127.0.0.1:3000，src/index.ts → src/app.ts）
     ├─ HTTP 路由与静态资源：/api/*、/healthz、web/ 白名单
     ├─ QuotaService：WorkBuddy 优先快照 / Cookie 缓存
     ├─ DeepSeekService：API Key 余额缓存
     ├─ AntDigitalService：蚂蚁数科 MaaS 登录 Cookie / 浏览器会话额度缓存
     ├─ QiniuService：七牛云金融资源包 Cookie / 浏览器会话额度缓存
     ├─ ArkService：火山方舟模型开通管理 Cookie / 浏览器会话额度缓存
     ├─ TraeService / QoderService / DoubaoWorkService / LoomyService：最近一次采集快照
     ├─ PlaywrightWorkBuddyCollector ─┐
     ├─ TraePlaywrightCollector ──────┤
     ├─ QoderPlaywrightCollector ─────┤ 按需启动本机 Chrome / Edge
     ├─ DoubaoWorkPlaywrightCollector ┤（各自独立持久化 Profile、登录截图、定时采集）
     ├─ LoomyPlaywrightCollector ─────┤
     ├─ AntDigitalPlaywrightCollector ┤
     ├─ QiniuPlaywrightCollector ─────┤
     └─ ArkPlaywrightCollector ───────┘
     ┌──────────────┼──────────────────────────────────────────────────────────────┐
 官方 HTTPS     网页私有接口                                                         网页私有接口
 api.deepseek.com  www.workbuddy.cn / www.trae.cn / qoder.com.cn / loomy.xunfei.cn / maas.antdigital.com / portal.qiniu.com / console.volcengine.com  www.doubao.com
 /user/balance     /billing/meter/* · CheckLogin · /api/v2/me/... · /api/workspace/* · /api/v1/tenants/...  /alice/.../overview/
```

运行时状态全部在进程内存中，凭据与登录态只落在本机文件：

| 模块 | 取数方式 | 内存状态 | 新鲜度与降级 |
| --- | --- | --- | --- |
| `QuotaService` | 手动 Cookie 服务端请求，或扩展/Playwright 推送快照 | 一个优先快照槽位 + Cookie 结果缓存 | 优先快照覆盖 Cookie 查询；Cookie 缓存 TTL 为 `QUOTA_CACHE_TTL_SECONDS`；优先快照超过 `max(10 分钟, 2.5×PLAYWRIGHT_POLL_SECONDS)` 标记 `stale: true`；失败时保留上次快照，401 清除 Cookie 缓存 |
| `DeepSeekService` | 官方 `GET /user/balance`（Bearer API Key） | 按 `QUOTA_CACHE_TTL_SECONDS`（默认 60 秒）缓存 | `force: true` 绕过缓存；失败保留旧快照并标记过期，401 清除缓存 |
| `AntDigitalService` | 接收蚂蚁数科 Playwright Collector 的浏览器会话快照，或网页 Cookie 直连 `maas.antdigital.com` 的 `userInfo`、`credit/plan/overview` 与 `credit/plan/packages` | Playwright 快照优先槽位 + Cookie 结果缓存（默认 60 秒） | Playwright 快照优先返回，超过 `max(10 分钟, 2.5×PLAYWRIGHT_POLL_SECONDS)` 标记过期；Cookie 无效或登录态过期（401/403/登录跳转）清除缓存并返回 `auth_required` |
| `QiniuService` | 接收七牛云 Playwright Collector 的浏览器会话快照，或网页 Cookie 直连 `portal.qiniu.com` 的资源包列表与当月用量接口 | Playwright 快照优先槽位 + Cookie 结果缓存（默认 60 秒） | Playwright 快照优先返回并标记过期；Cookie 无效或登录态过期（401/403 / SSO 跳转）清除缓存并返回 `auth_required` |
| `ArkService` | 接收火山方舟 Playwright Collector 的浏览器会话快照，或网页 Cookie 直连 `console.volcengine.com` 的 `ListModelActivations` 接口 | Playwright 快照优先槽位 + Cookie 结果缓存（默认 60 秒） | Playwright 快照优先返回并标记过期；Cookie 缺少 `csrfToken`、无登录态（401 / `NotLogin` / `InvalidCSRFToken`）或登录跳转时清除缓存并返回 `auth_required` |
| `TraeService` / `QoderService` / `DoubaoWorkService` / `LoomyService` | 仅接收各自 Playwright Collector（或 Qoder / 豆包工作 / Loomy Cookie 直连）采集结果 | 最近一次快照 | 超过同一个 `ingestStaleAfterMs` 标记 `stale: true`；无快照时返回 `not_configured` |
| 八个 Playwright Collector | `chromium.launchPersistentContext` 按需启动浏览器，页面内执行取数 JS | 登录状态、二维码截图、定时器、进行中的任务 | 登录/采集各串行去重；采集结束立即 `context.close()`；自动同步间隔 `PLAYWRIGHT_POLL_SECONDS`，启动时若已有 Profile 会先采集一次 |

约定：

- 所有额度接口返回统一封装 `{ status, snapshot, stale, cached, checkedAt, error }`，`status` 为 `ok` / `not_configured` / `auth_required` / `error`；领域模型定义在 `src/core/types.ts`（`QuotaBucket`、各平台 `Snapshot`、`QuotaEnvelope`）。
- 数据来源由 `bucket.source` 标识：`playwright`、`browser_extension`、`web_session`（手动 Cookie）、`official_api`（DeepSeek）；`confidence` 表示原值/推算程度。
- 每个 Service 用单个 `inFlight` Promise 合并并发请求；Playwright 的 `startLogin` / `syncNow` 同样串行去重。
- 安全边界：Fastify 仅注册 `web/` 白名单静态资源路由并下发 CSP 与 `X-Content-Type-Options` 等响应头；`/api/` 与额度响应设置 `cache-control: no-store`；日志脱敏 Cookie、Authorization 与 Set-Cookie；`/api/ingest/workbuddy` 校验 `Origin` 并限制请求体大小。
- 主题：看板支持浅色、深色与跟随系统三种主题模式，顶栏「主题模式」菜单可随时切换并保存到浏览器 `localStorage`（`quota-radar:theme`）；默认跟随系统 `prefers-color-scheme`，系统主题变化时自动同步。`theme-init.js` 在样式加载前设置主题，避免深色主题下首屏闪白。在线/离线/同步等状态点使用主题无关色（`--status-*`），在浅色、深色与跟随系统主题下保持颜色一致。

## 接入方式

WorkBuddy 的「套餐与用量」页面使用网页登录态访问未公开的计费接口，官方目前没有面向个人账户的额度查询 API。项目提供三种接入方式：

| 方式 | 是否需要复制 Cookie | 说明 |
| --- | --- | --- |
| **Playwright 浏览器采集（推荐，可自动）** | 不需要 | 后端启动真实 Chrome，首次在页面显示二维码扫码登录；登录态保存在本机浏览器 Profile，之后按间隔自动采集，无需每次手动点击 |
| 浏览器扩展 | 不需要 | 在你已登录的 WorkBuddy 标签页内取数，只把额度结果发送给本机；目前需要每次点击扩展同步 |
| 手动 Cookie（备用） | 需要 | 服务端直接调用 WorkBuddy 接口；若运行环境与浏览器网络不一致，可能被 WorkBuddy 拒绝（401） |

> 如果官方页面在浏览器里能正常打开，但服务端使用同一份 Cookie 仍返回 `401 invalid_token`，请使用 Playwright 或浏览器扩展方式。

扩展只调用 WorkBuddy 网页本身使用的三个接口：

- `POST /billing/meter/get-user-resource-summary`
- `POST /billing/meter/get-user-resource-free-packages`
- `POST /billing/meter/get-user-resource-paid-packages`

这些是网页内部接口，**不是公开 API**，官方调整后可能失效。请仅在你本人已登录的账户上使用，并自行评估平台条款与风控风险。

## DeepSeek 接入（官方余额 API）

已核对 DeepSeek 官方文档：`GET https://api.deepseek.com/user/balance` 是**官方公开余额接口**，使用 API Key（`Authorization: Bearer`）即可读取。官方示例直接使用 HTTPS 请求（官方 OpenAI/Anthropic 兼容 SDK 面向对话，没有独立的余额方法），因此 DeepSeek 集成直接调用该官方接口，**不需要 Playwright**。

- 配置 API Key：在 <https://platform.deepseek.com/api_keys> 创建 API Key，可在看板 DeepSeek 标签页直接粘贴并点击「保存并检测」（后端写入 `.secrets/deepseek.api_key`，权限 600）；也可以手动写入该文件或设置环境变量 `DEEPSEEK_API_KEY`。API Key 无效或已失效时看板会返回接入页，重新粘贴即可；点击「清除凭据」会删除 Key 文件、清空余额缓存并返回接入页。若设置了环境变量，在页面保存或清除后在当前进程内以页面操作为准（服务重启后恢复环境变量优先）。
- 返回值：`is_available`、`balance_infos[]`（币种 CNY/USD、总余额 `total_balance`、未过期赠金 `granted_balance`、充值余额 `topped_up_balance`）。
- 看板展示：主余额（默认优先 CNY，多币种时其他币种附注显示）、充值余额、赠金余额、账户是否可调用 API。
- 限制：**官方 API 只提供余额**，不提供累计消费、Token 用量、分模型或按 API Key 的明细。`https://platform.deepseek.com/usage` 的用量数据来自网页私有接口（需要网页登录态 `userToken`），不属于官方 API；DeepSeek 卡片保留该官方页面的跳转链接。

## Trae 接入（Playwright 网页用量）

已核对 Trae 官方文档：TRAE 企业版 OpenAPI 仅向企业旗舰版管理员开放（`app_id` / `app_secret` + 企业权限），个人版用量页 `https://www.trae.cn/dashboard#usage` 没有公开 API。因此 Trae 采用与 WorkBuddy 相同的 Playwright 网页采集方式：

- 首次登录：点击 Trae 标签页的「启动 Trae 扫码登录」，后端打开 `https://www.trae.cn/dashboard#usage` 并展示豆包 / 飞书 App 登录二维码；扫码成功后自动采集一次。
- 登录态保存在 `.secrets/trae-profile/`（标记文件 `.secrets/trae-playwright-session.json`，会话 Cookie 另存为 `.secrets/trae-playwright-cookies.json`，权限 600），之后按 `PLAYWRIGHT_POLL_SECONDS` 自动采集。
- 凭据管理：Trae 用量接口除了 Cookie 还需要页面请求头 `Cloud-IDE-JWT`，因此不使用粘贴 Cookie / API Key 的直连方式，改以扫码登录产生的本机浏览器 Profile 作为凭据；页面提供「清除凭据」按钮，可清理 `.secrets/trae-profile/`、登录标记、会话 Cookie 文件、二维码截图与内存快照并返回扫码登录页。登录态失效（`TRAE_AUTH_REQUIRED`）时同样会清空旧快照与登录标记并回到登录页，避免继续展示旧账户数据；重新扫码即可提供新的登录态。
- 展示内容：剩余积分 / 总积分 / 已用积分、当前套餐名称与到期时间、近 30 天消耗（`query_user_usage_window`）以及当前积分包列表（来自 `user_current_entitlement_list`）。
- 限制：Trae 个人用量接口属于网页私有接口（页面内 `Cloud-IDE-JWT` + Cookie），非官方公开 API，可能随平台改版失效；详细明细以官方页面为准。
- 复用 Playwright 的浏览器配置：`PLAYWRIGHT_CHANNEL`、`PLAYWRIGHT_EXECUTABLE_PATH`、`PLAYWRIGHT_HEADLESS`、`PLAYWRIGHT_POLL_SECONDS`、`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`；Profile 目录单独由 `TRAE_PROFILE_DIR` 控制。

## Qoder CN 接入（Playwright 网页用量）

Qoder CN 个人版没有公开的个人用量 API（官方 OpenAPI 面向组织 / 成员维度，需组织 API Key）。官网账号用量页 `https://qoder.com.cn/account/usage` 使用阿里云登录态与页面 `window.csrfToken`。登录页是阿里云账号登录（账号密码 / 手机验证码），无头模式下无法直接输入，因此推荐使用**手动 Cookie 直连**，Playwright 仅作为备用：

- 直连 Cookie（推荐，无需浏览器）：在 Qoder CN 标签页的接入指引（或登录失效提示）中直接**粘贴 Cookie 到页面输入框**，点击「保存并采集」，后端会校验（识别 Set-Cookie 误复制、空值）并写入 `.secrets/qoder.cookie`（权限 600），随后立即直连采集一次；也可以手动写入该文件或设置环境变量 `QODER_COOKIE`。后端启动与定时同步会用 Node `fetch` 携带 Cookie 直连 `GET /api/v2/me/usages/big_model_credits` 与 `GET /api/v1/me/userplan`，全程不启动 Chrome；点「启动 Qoder CN 登录」也会优先直连并立即完成。Cookie 无效或过期时返回 `QODER_AUTH_REQUIRED`，同时清空当前快照与登录标记并回到登录/接入页，重新粘贴即可；数据页和登录页都有「清除凭据」按钮，会删除 Cookie 文件、内存快照和本平台 Playwright 会话并返回接入页。
- Playwright 登录（备用）：无 Cookie 时点击「启动 Qoder CN 登录」，后端打开用量页并跳转阿里云登录页；提供 Cookie 时会先把 Cookie 导入浏览器 Profile 再尝试采集，导入失败会回退到登录页截图轮询。无头模式下只能展示登录页截图，**无法在截图中输入账号密码**；如需在页面内输入账号密码，请设置 `PLAYWRIGHT_HEADLESS=false` 在运行后端那台机器的浏览器窗口中登录，或改用上面的 Cookie 直连。
- 实际取数接口：`GET /api/v2/me/usages/big_model_credits`（携带 Cookie 与 `X-CSRF-TOKEN`，Token 取自 `qoder_csrf_token` Cookie 或页面 `window.csrfToken`），并附带 `GET /api/v1/me/userplan` 获取方案名称与下次刷新日期；订阅接口失败时仍保留 Credits 数据并给出提示。
- 登录态保存在 `.secrets/qoder-profile/`（标记文件 `.secrets/qoder-playwright-session.json`），之后按 `PLAYWRIGHT_POLL_SECONDS` 自动采集。
- 展示内容：总 Credits（剩余 / 已用 / 总额）、套餐 Credits（Plan）、加量资源包（Add-on）与专属资源包（Dedicated）分组，以及资源包明细和到期时间；`expires_at` 的 `9999-12-31` 哨兵值会被忽略为“未返回到期时间”。
- 同步阶段在页面内拦截图片 / 字体 / 媒体资源，采集结束立即关闭浏览器上下文。
- 限制：Qoder CN 用量接口属于网页私有接口，非官方公开 API，可能随平台改版失效；登录走阿里云账号体系，详细用量以 [Qoder CN 官方用量页](https://qoder.com.cn/account/usage) 为准。
- 复用 Playwright 的浏览器配置：`PLAYWRIGHT_CHANNEL`、`PLAYWRIGHT_EXECUTABLE_PATH`、`PLAYWRIGHT_HEADLESS`、`PLAYWRIGHT_POLL_SECONDS`、`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`；Profile 目录单独由 `QODER_PROFILE_DIR` 控制。

## Loomy 接入（网页积分与用量）

Loomy（讯飞 Loomy，`https://loomy.xunfei.cn/profile/usage`）个人用量页没有公开 API。QuotaRadar 读取同一套网页接口，展示**个人积分**：可用积分（长期积分 + 今日可用积分）、今日 / 昨日 / 近 7 天消耗、按功能消耗构成、最近消耗记录与最近积分入账。

- 直连 Cookie（推荐，无需浏览器）：在 Loomy 标签页的接入指引（或登录失效提示）中**粘贴 Cookie 到页面输入框**，点击「保存并采集」，后端会校验（必须包含 `loomy_web_session`，识别 Set-Cookie 误复制）并写入 `.secrets/loomy.cookie`（权限 600），随后立即直连采集一次；也可以手动写入该文件或设置环境变量 `LOOMY_COOKIE`。Cookie 等同于登录态，请勿提交到 Git。Cookie 无效或过期时会返回 `LOOMY_AUTH_REQUIRED`，清空当前快照与登录标记并回到登录/接入页；数据页和登录页都有「清除凭据」按钮，会删除 Cookie 文件、内存快照和本平台 Playwright 会话并返回接入页。
- Playwright 登录（备用）：无 Cookie 时点击「启动 Loomy 登录」，后端打开 `loomy.xunfei.cn/profile/usage` 并跳转登录页。Loomy 登录方式是**手机号 + 短信验证码**：无头模式下只能展示登录页截图，无法在截图中输入手机号；如需在页面内登录，请设置 `PLAYWRIGHT_HEADLESS=false` 在运行后端那台机器的可见浏览器窗口中操作，或改用 Cookie 直连。已有 Cookie 时会先导入浏览器 Profile 再尝试采集，导入失败会回退到登录页截图轮询。
- 实际取数接口（均为 `https://loomy.xunfei.cn/api/workspace` 下的网页私有接口，登录态来自 `loomy_web_session` Cookie；除账号接口外会附带 `x-loomy-expected-user-id` 请求头）：
  - `GET /auth/me`：当前用户 ID 与脱敏手机号；`GET /auth/profile`：昵称（可选）；
  - `GET /auth/points-summary`：长期积分、今日可用积分、每日签到状态与重置时间；
  - `GET /points/usage`：近 7 天每日积分消耗、合计、今日 / 昨日 / 日均与较昨日变化；
  - `GET /points/consumption?pageNo=1&pageSize=10&view=chat|other`：按会话汇总的消耗（含功能 breakdown）与最近非会话消耗记录；
  - `GET /points/records?pageNo=1&pageSize=10&direction=credit`：最近积分入账（`ledgerId` 重复项会去重展示）。
  - 个人资料、消耗记录或积分明细接口失败时，仅影响对应区块并给出「数据提示」，积分余额与 7 天用量仍正常显示。
- 登录态保存在 `.secrets/loomy-profile/`（标记文件 `.secrets/loomy-playwright-session.json`）或 `.secrets/loomy.cookie`，之后按 `PLAYWRIGHT_POLL_SECONDS` 自动采集；页面提供「清除凭据」按钮统一清理 Cookie、Profile、登录标记与内存快照。
- 展示内容：可用积分（长期 + 今日）、今日消耗与较昨日变化、近 7 天柱状图、消耗功能构成（最近 10 个会话与 10 条其他消耗聚合）、最近消耗记录与最近积分入账。当前仅展示个人积分，不包含团队积分。
- 限制：Loomy 用量接口属于网页私有接口，非官方公开 API，可能随平台改版失效；Cookie 过期时返回 `LOOMY_AUTH_REQUIRED`，重新粘贴即可；详细用量以 [Loomy 官方用量页](https://loomy.xunfei.cn/profile/usage) 为准。
- 复用 Playwright 的浏览器配置：`PLAYWRIGHT_CHANNEL`、`PLAYWRIGHT_EXECUTABLE_PATH`、`PLAYWRIGHT_HEADLESS`、`PLAYWRIGHT_POLL_SECONDS`、`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`；Profile 目录单独由 `LOOMY_PROFILE_DIR` 控制。

## 蚂蚁数科 MaaS 接入（Token Plan 网页 Credits）

蚂蚁数科 MaaS 的 `https://maas.antdigital.com/console/token-plan-agent`（「我的订阅」→ Token Plan for Agent）没有面向个人账户的公开额度 API。QuotaRadar 支持**支付宝扫码登录（Playwright 持久化会话）**与**备用 Cookie 直连**两种方式读取同一套私有接口，展示可用 Credits、总额度、累计 / 本月消耗、生效套餐数量与套餐包明细（总量、已用、剩余、有效期、来源、扣减状态）。

- 扫码登录（推荐）：在蚂蚁数科 MaaS 标签页点击「启动蚂蚁数科扫码登录」，后端用 Playwright 打开 `https://maas.antdigital.com/console/token-plan-agent`，未登录时跳转到数字科技统一登录页（`cloudauth.cloud.alipay.com`，默认「支付宝快捷扫码登录」）。无头模式下看板展示登录二维码（截取登录页的二维码 canvas），用支付宝 App 扫码并在手机上确认，页面跳回 `maas.antdigital.com` 后自动采集额度并把登录态持久化到 `.secrets/antdigital-profile` 与 `.secrets/antdigital-playwright-cookies.json`（会话 Cookie 文件，权限 600），之后按 `PLAYWRIGHT_POLL_SECONDS` 定时采集；需要账密 / 手机号登录时设置 `PLAYWRIGHT_HEADLESS=false` 在有头窗口切换登录方式。
- 扫码登录生命周期：等待登录时看板显示二维码与「刷新登录页」「取消登录」；登录成功后显示「立即采集」「重新登录」「清除凭据」；登录等待超时或会话失效时返回登录/接入页，需要重新扫码。重新登录会重建 Profile 并清空旧会话与缓存。
- 直连 Cookie（备用，无需启动浏览器）：在蚂蚁数科 MaaS 标签页的接入指引（或登录失效提示）中**粘贴 Cookie 到页面输入框**，点击「保存并采集」，后端会先清理旧 Playwright 会话，再校验（拒绝 Set-Cookie 响应头与空内容）并写入 `.secrets/antdigital.cookie`（权限 600），随后立即调用 `GET /onexapi/common/spi/userInfo` → `GET /api/v1/tenants/{tenantId}/credit/plan/overview` → `GET /api/v1/tenants/{tenantId}/credit/plan/packages` 采集一次；也可以手动写入该文件或设置环境变量 `ANTDIGITAL_COOKIE`。
- Cookie 获取：在浏览器登录 `https://maas.antdigital.com/console/token-plan-agent`（数字科技统一登录，支持支付宝扫码 / 账密 / 手机号），打开开发者工具 Network，刷新页面，从任一发往 `maas.antdigital.com` 的请求（如 `/onexapi/common/spi/userInfo`）的 Request Headers 复制完整 `Cookie` 请求头。Cookie 等同于登录态，请勿提交到 Git。
- 失效与清理：Cookie 无效或登录态过期时接口返回 `ANTDIGITAL_AUTH_REQUIRED`，Playwright 采集鉴权失败时清空当前快照、登录标记与 Profile 登录状态并返回 `expired`；看板都会回到登录/接入页，页面停止自动轮询，重新扫码或粘贴即可。数据页、登录/接入页和浏览器采集面板都有「清除凭据」按钮，会删除 `.secrets/antdigital.cookie`、运行时覆盖、`.secrets/antdigital-profile`、登录标记、会话 Cookie 文件与内存快照并返回登录/接入页。
- 复用 Playwright 的浏览器配置：`PLAYWRIGHT_CHANNEL`、`PLAYWRIGHT_EXECUTABLE_PATH`、`PLAYWRIGHT_HEADLESS`、`PLAYWRIGHT_POLL_SECONDS`、`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`；Profile 目录单独由 `ANTDIGITAL_PROFILE_DIR` 控制。
- 限制：相关接口属于网页私有接口，非官方公开 API，可能随平台改版失效；请仅在本机个人账户使用，并以 [蚂蚁数科 MaaS 官方 Token Plan 页面](https://maas.antdigital.com/console/token-plan-agent) 为准。

## 七牛云接入（财务资源包与当月用量）

七牛云控制台财务中心的 `https://portal.qiniu.com/financial/orders/respack-mgr/all`（资源包管理）没有面向个人账户的公开额度 API。QuotaRadar 支持**微信扫码登录（Playwright 持久化会话）**与**备用 Cookie 直连**两种方式读取同一套门户私有接口，展示有效资源包余量（按主计量单位汇总）、资源包数量与 30 天内到期提醒、当月资源包用量（累计结余 / 本月已用 / 本月剩余）以及资源包明细（名称、状态、类型、区域、可用时段、有效期、分配方式、订单号、总量 / 已用 / 剩余）。

- 扫码登录（推荐）：在七牛云标签页点击「启动七牛云扫码登录」，后端用 Playwright 打开 `https://portal.qiniu.com/financial/orders/respack-mgr/all`，未登录时依次跳转到门户 `/signin` 与七牛云 SSO 登录页（`sso.qiniu.com`）。登录页默认是账号密码登录；无头模式会自动点击「微信登录」并把图片 `img.qr_code_img` 二维码截到看板，用微信扫一扫确认后页面回调 `portal.qiniu.com`，自动采集资源包与当月用量并把登录态持久化到 `.secrets/qiniu-profile` 与 `.secrets/qiniu-playwright-cookies.json`（会话 Cookie 文件，权限 600），之后按 `PLAYWRIGHT_POLL_SECONDS` 定时采集；需要账号密码 / 短信验证码登录时设置 `PLAYWRIGHT_HEADLESS=false`，在有头窗口操作即可（看板展示登录页整页截图）。
- 扫码登录生命周期：等待登录时看板显示二维码与「刷新登录页」「取消登录」；登录成功后显示「立即采集」「重新登录」「清除凭据」；登录等待超时或会话失效时返回登录/接入页，需要重新扫码。重新登录会清理旧 Cookie、重建 Profile 并清空旧会话与缓存。
- 直连 Cookie（备用，无需启动浏览器）：在七牛云标签页的接入指引（或登录失效提示）中**粘贴 Cookie 到页面输入框**，点击「保存并采集」，后端会先清理旧 Playwright 会话，再校验（拒绝 Set-Cookie 响应头与空内容）并写入 `.secrets/qiniu.cookie`（权限 600），随后立即调用 `POST /api/proxy/finance/janus/api/proxy/respack/v1/respack/list`（按 `page_size=100` 最多翻 10 页）与 `GET /api/proxy/finance/janus/api/proxy/respack/v1/respack/month-overview` 采集一次；也可以手动写入该文件或设置环境变量 `QINIU_COOKIE`。
- Cookie 获取：在浏览器登录 `https://portal.qiniu.com/financial/orders/respack-mgr/all`，打开开发者工具 Network，刷新页面，从任一发往 `portal.qiniu.com` 的请求（如 `respack/list` 或 `month-overview`）的 Request Headers 复制完整 `Cookie` 请求头。Cookie 等同于登录态，请勿提交到 Git。
- 数据口径：主卡片从有效资源包（使用中 / 未开始）中选取数量最多的计量单位（如 `GB`、`万次`）汇总总量、已用与剩余；不会把不同计量单位直接相加，存在多个单位时会给出数据提示；已用完 / 已过期资源包不计入主卡片，但仍保留在资源包明细中。当月用量接口失败时仅影响当月用量区块并给出提示，资源包余量与明细正常显示。
- 失效与清理：Cookie 无效或登录态过期时接口返回 `QINIU_AUTH_REQUIRED`，Playwright 采集鉴权失败时清空当前快照、登录标记与 Profile 登录状态并返回 `expired`；看板都会回到登录/接入页，页面停止自动轮询，重新扫码或粘贴即可。数据页、登录/接入页和浏览器采集面板都有「清除凭据」按钮，会删除 `.secrets/qiniu.cookie`、运行时覆盖、`.secrets/qiniu-profile`、登录标记、会话 Cookie 文件与内存快照并返回登录/接入页。
- 复用 Playwright 的浏览器配置：`PLAYWRIGHT_CHANNEL`、`PLAYWRIGHT_EXECUTABLE_PATH`、`PLAYWRIGHT_HEADLESS`、`PLAYWRIGHT_POLL_SECONDS`、`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`；Profile 目录单独由 `QINIU_PROFILE_DIR` 控制。
- 限制：相关接口属于网页私有接口，非官方公开 API，可能随平台改版失效；请仅在本机个人账户使用，并以 [七牛云财务中心资源包页面](https://portal.qiniu.com/financial/orders/respack-mgr/all) 为准。

## 火山方舟接入（模型开通管理与免费推理额度）

火山方舟控制台开通管理页 `https://console.volcengine.com/ark/region:cn-beijing/openManagement?LLM=%7B%7D&advancedActiveKey=model` 没有面向个人账户的公开额度 API。QuotaRadar 支持**抖音授权扫码登录（Playwright 持久化会话，默认方式）**与**备用 Cookie 直连**两种方式读取同一套控制台私有接口，展示可用免费推理额度汇总、免费总额度 / 已消耗 / 已过期回收、已开通模型数，以及模型免费额度与开通状态明细（免费推理额度、数据权限资源包、已用与剩余 tokens）。

- 扫码登录（推荐，默认抖音授权）：在火山方舟标签页点击「启动火山方舟扫码登录」，后端用 Playwright 打开上述开通管理页面。未登录时自动点击页面「登录」按钮打开登录弹窗，并在「其他登录方式」中点击抖音图标跳转到 `open.douyin.com/platform/oauth/pc/auth` 授权页，把 178×178 的二维码截到看板；使用抖音 App 扫码并在手机上确认授权后，页面回调 `signin.volcengine.com` 并回到 `console.volcengine.com`，后端自动调用 `POST /api/top/ark/cn-beijing/2024-01-01/ListModelActivations` 采集并把登录态持久化到 `.secrets/ark-profile` 与 `.secrets/ark-playwright-cookies.json`（会话 Cookie 文件，权限 600，包含 `.volcengine.com` 域的 `csrfToken` 会话 Cookie，重启浏览器后自动恢复），之后按 `PLAYWRIGHT_POLL_SECONDS` 定时采集。
- 扫码登录生命周期：等待登录时看板显示抖音授权二维码与「刷新登录页」「取消登录」；登录成功后显示「立即采集」「重新登录」「清除凭据」；登录等待超时、Cookie 失效或登录态过期时返回登录/接入页，需要重新扫码。重新登录会清理旧 Cookie、重建 Profile 并清空旧会话与缓存。
- 直连 Cookie（备用，无需启动浏览器）：在火山方舟标签页的接入指引（或登录失效提示）中**粘贴 Cookie 到页面输入框**，点击「保存并采集」，后端会先清理旧 Playwright 会话，再校验（拒绝 Set-Cookie 响应头、空内容与缺少 `csrfToken`）并写入 `.secrets/ark.cookie`（权限 600），随后立即调用 `ListModelActivations`（`PageSize=100` 自动分页）采集一次；也可以手动写入该文件或设置环境变量 `ARK_COOKIE`。请求时会把 Cookie 里的 `csrfToken` 同步放到 `X-Csrf-Token` 请求头。
- Cookie 获取：在浏览器登录火山方舟控制台并打开开通管理页，打开开发者工具 Network，刷新页面或切换模型标签，从任一发往 `console.volcengine.com` 的接口请求（如 `ListModelActivations`）的 Request Headers 复制完整 `Cookie` 请求头（必须包含 `csrfToken`）。Cookie 等同于登录态，请勿提交到 Git。
- 数据口径：`ListModelActivations` 返回的每个模型按 `InferenceFreeUsage`（或 `InitialInferenceFreeUsage`）加上 `ResourcePackItems` / `FreeResourcePackItems` 中 `FreeInference` 与 `DataPermission` 类型资源包的 `Total`、`Consumed`、`Reclaimed` 汇总；免费剩余额度按 `Total - Consumed - Reclaimed` 计算，汇总额度为各模型之和（各模型免费额度独立计算）。已开通状态映射 `State=Available`（兼容 `Activated` / `Enabled`）。卡片优先列出已开通或带免费额度的模型，其余模型数量在汇总中体现；最终额度与开通状态以控制台为准。
- 失效与清理：Cookie 无效、缺少 `csrfToken`、登录态过期或接口返回 401 / `NotLogin` / `InvalidCSRFToken` / 登录跳转时返回 `ARK_AUTH_REQUIRED`；Playwright 采集鉴权失败时清空当前快照、登录标记、会话 Cookie 文件与 Profile 登录状态并返回 `expired`。看板都会回到登录/接入页，页面停止自动轮询，重新扫码或粘贴即可。数据页、登录/接入页和浏览器采集面板都有「清除凭据」按钮，会删除 `.secrets/ark.cookie`、运行时覆盖、`.secrets/ark-profile`、登录标记、`.secrets/ark-playwright-cookies.json` 与内存快照并返回登录/接入页。
- 复用 Playwright 的浏览器配置：`PLAYWRIGHT_CHANNEL`、`PLAYWRIGHT_EXECUTABLE_PATH`、`PLAYWRIGHT_HEADLESS`、`PLAYWRIGHT_POLL_SECONDS`、`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`；Profile 目录单独由 `ARK_PROFILE_DIR` 控制。
- 限制：相关接口属于网页私有接口，非官方公开 API，可能随平台改版失效；请仅在本机个人账户使用，并以 [火山方舟控制台开通管理页面](https://console.volcengine.com/ark/region:cn-beijing/openManagement?LLM=%7B%7D&advancedActiveKey=model) 为准。

## 豆包工作接入（Playwright 网页额度）

豆包工作与豆包订阅的额度管理页 `https://www.doubao.com/member/quota-management` 没有面向个人账户的公开 API。提供浏览器 Cookie 后，QuotaRadar 可**完全不启动 Playwright**，直接用 Node 请求该私有 `overview` 接口；未提供 Cookie 时再回退到 Playwright 扫码登录：

- 直连 Cookie（推荐）：在豆包工作标签页的接入指引中直接**粘贴 Cookie 到页面输入框**，点击「保存并采集」，后端会校验（要求包含 `sessionid` / `sessionid_ss` / `sid_tt` / `sid_guard`，识别 Set-Cookie 误复制）并写入 `.secrets/doubao-work.cookie`（权限 600），随后立即直连采集一次；也可以手动写入该文件或设置 `DOUBAO_WORK_COOKIE`。启动及定时同步直接通过 `fetch` 携带 Cookie 调用 `overview` 接口，无需启动 Chrome；点「启动豆包工作扫码登录」也会优先直连并立即完成。若 Cookie 无效或过期，会清空快照与登录标记并回到登录/接入页；数据页和登录页都有「清除凭据」按钮，会删除 Cookie 文件、内存快照和豆包工作自己的 Playwright 会话（不会动到 Trae Profile）并返回接入页。
- 首次登录（无 Cookie 时）：点击豆包工作标签页的「启动豆包工作扫码登录」，后端通过 Playwright 打开豆包额度管理页并展示豆包 / 飞书 App 登录二维码；扫码成功后需在手机上点击确认登录，确认后自动采集一次。二维码约 60 秒自动刷新；若手机确认期间豆包返回 `2156`/`2157`（服务繁忙）或 `2046`（账号安全验证），后端会保留当前二维码继续轮询并在面板显示提示，不把二维码错误地作废。若页面提示“身份验证 / 请使用抖音 APP 扫码验证”，请改用**已登录的抖音 App** 扫描同一张二维码（豆包账号通用），通常可以完成确认。
- 复用豆包 SSO：如果本机已通过 Trae 登录过同一个豆包账号，首次启动豆包工作登录时会优先复用 `TRAE_PROFILE_DIR` 中已有的豆包登录态（复制到独立的 `DOUBAO_WORK_PROFILE_DIR`），无需重复扫码即可读取额度；如需切换到其他豆包账号，点击「重新登录」会清除当前 Profile 并重新扫码。
- 登录诊断：每次启动扫码登录都会覆盖写入 `.secrets/doubao-work-login-debug.log`（Trae 对应 `.secrets/trae-login-debug.log`），记录二维码参数、`check_qrconnect` 返回状态与错误码、页面状态变化；不包含 Cookie、Token 或二维码图片，可用于定位扫码确认失败原因。
- 登录态保存在 `.secrets/doubao-work-profile/`（标记文件 `.secrets/doubao-work-playwright-session.json`），之后按 `PLAYWRIGHT_POLL_SECONDS` 自动采集；`DOUBAO_WORK_PROFILE_DIR` 可单独指定 Profile 目录。
- 展示内容：可用点数（套餐 + 赠送）、套餐剩余 / 赠送剩余构成、当前订阅名称与到期时间（如「免费体验」「标准套餐」），以及按到期时间排序的套餐 / 赠送额度批次（可加载更多）。
- 采集接口为 `POST /alice/commerce/sale/subscription/overview/`（页面内部使用的私有接口，随版本参数返回完整额度数据），非官方公开 API，可能随平台改版失效；请仅在本机个人账户使用，并以 [豆包额度管理页](https://www.doubao.com/member/quota-management) 为准。
- 复用 Playwright 的浏览器配置：`PLAYWRIGHT_CHANNEL`、`PLAYWRIGHT_EXECUTABLE_PATH`、`PLAYWRIGHT_HEADLESS`、`PLAYWRIGHT_POLL_SECONDS`、`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`；Profile 目录单独由 `DOUBAO_WORK_PROFILE_DIR` 控制，是否无头可由 `DOUBAO_WORK_HEADLESS` 单独覆盖（见下文有头登录）。

### 豆包工作有头浏览器登录（可选）

如果扫码确认持续被风控拦截，可在运行后端的那台机器上用可见 Chrome 登录：

1. 确保该机器有桌面显示环境（X11 / Wayland；SSH 需带 X11 转发，或在桌面终端启动）。
2. 在 `.env` 中设置 `DOUBAO_WORK_HEADLESS=false`（仅影响豆包工作，WorkBuddy / Trae 仍按 `PLAYWRIGHT_HEADLESS` 运行），或直接以 `DOUBAO_WORK_HEADLESS=false npm run dev` 启动。
3. 重启后端，在看板豆包工作标签页点「启动豆包工作扫码登录」或「重新扫码登录」。
4. 后端会打开一个可见的 Chrome 窗口显示豆包登录页；请用手机 App 扫描**这个窗口里的二维码**并在手机确认，登录成功后窗口会自动关闭、看板显示额度。若本机已登录豆包但风控仍要求验证，也可以直接在该窗口里完成抖音/手机号验证。
5. 登录完成后可把 `DOUBAO_WORK_HEADLESS` 改回 `true` 以节省内存；登录态已持久化在 `.secrets/doubao-work-profile/` 中。若后台无头同步再次被风控拒绝，保持 `false` 即可。

> 注意：同一 Profile 同时只能被一个 Chrome 进程使用，登录窗口打开期间不要重复点击「立即采集」或再次启动登录。

### 豆包工作手动 Cookie（直连模式，无需 Playwright）

如果你已在自己的浏览器登录豆包网页，可直接复用该登录凭证，后端用 Node `fetch` 直连 `overview` 接口，不启动 Chrome、不依赖 Playwright 页面签名，也避免了扫码风控问题：

1. 在浏览器打开并登录 <https://www.doubao.com/member/quota-management>，确认页面能看到可用额度。
2. F12 → **Network** → 筛选 `overview`，找到返回 200 的请求，复制其 **Request Headers** 中的完整 `Cookie`（需包含 `sessionid` / `sessionid_ss` / `sid_tt` / `sid_guard` 等登录态）。
3. 打开看板的 **豆包工作** 标签页，把 Cookie 粘贴到接入指引下方的输入框，点击「保存并采集」；后端会校验并写入 `.secrets/doubao-work.cookie`（权限 600），立即直连采集一次。也可以手动写入该文件（可带 `Cookie:` 前缀，或每行一对 `key=value`），或设置 `DOUBAO_WORK_COOKIE`（优先于文件）。
4. 之后启动和定时同步会自动通过 Cookie 直连采集；点「启动豆包工作扫码登录」也会优先直连并立即完成。若 Cookie 失效，看板会提示重新粘贴；点「清除 Cookie」可删除该文件并回退到 Playwright 二维码登录。

> Cookie 等同于登录态，请勿提交到 Git、粘贴到公开渠道或发送给他人。`.secrets/` 与 `.env` 已在 `.gitignore` 中。

## 当前能力

- 查询 WorkBuddy 剩余积分、总额度、已用积分与使用进度
- 按到期时间展示积分批次：赠送/免费积分、加量包
- 最近到期提醒与剩余时间
- 浏览器扩展一键同步：无需复制 Cookie，不上传 Cookie（Chrome / Edge / Firefox）
- Playwright 后端浏览器采集：扫码登录一次后定时自动采集，支持“立即采集”与刷新额度
- 采集数据过期提示、登录失效提示与重新扫码入口
- DeepSeek 官方余额查询：总余额、充值余额、赠金余额、账户可用状态（官方 API Key，无需浏览器）
- Trae 网页用量采集：豆包 / 飞书扫码登录一次后，定时读取积分、套餐、积分包与近 30 天消耗
- 豆包工作网页额度采集：豆包 / 飞书扫码登录一次后，定时读取可用点数、套餐 / 赠送构成、订阅到期时间与额度批次
- Qoder CN 网页用量采集：阿里云账号登录一次后，定时读取 Credits、套餐 / 资源包分组与资源包到期时间
- Loomy 网页积分与用量采集：Cookie 直连或手机号验证码登录一次后，定时读取可用积分、近 7 天消耗、消耗构成与积分明细
- 蚂蚁数科 MaaS 网页额度采集：支付宝扫码登录（Playwright 持久化会话，自动定时采集并展示二维码）或 Cookie 直连读取 Token Plan for Agent 的可用 Credits、总额度、累计 / 本月消耗、生效套餐数量与套餐包明细
- 七牛云网页资源包采集：微信扫码登录（Playwright 持久化会话，无头模式自动切换微信登录并展示二维码）或 Cookie 直连读取财务中心资源包余量、有效期、当月用量与资源包明细
- 火山方舟网页模型额度采集：默认抖音授权扫码登录（Playwright 持久化会话，自动打开登录弹窗并选择抖音授权）或 Cookie 直连读取模型开通状态、免费推理额度与数据权限资源包明细
- 左侧平台标签菜单：在 WorkBuddy、DeepSeek、Trae、Qoder CN、豆包工作、Loomy、蚂蚁数科 MaaS、七牛云与火山方舟之间切换当前视图（选择保存在 `localStorage`），顶部刷新按钮只刷新当前平台，后台同步与每 60 秒的前端轮询继续运行
- 手动 Cookie / API Key 备用通道，凭据缺失/无效/上游异常完整提示
- 各凭据平台提供「清除凭据」按钮：后台清理已保存的 Key / Cookie、登录标记、浏览器会话与内存快照，接口返回 `not_configured`，页面立即回到登录/接入页，可粘贴新的凭据；Key 或 Cookie 无效时同样返回登录/接入页
- 本地运行，默认监听 `127.0.0.1:3000`

暂未实现：数据库、任务队列、独立 Worker 进程、SSE、登录鉴权、持久化历史、趋势预测、告警通知、多账户。成功快照只保存在进程内存中；服务重启后，Playwright 模式如果已有登录 Profile 与登录标记文件会自动启动同步，扩展模式需要重新点击一次同步。

## 快速开始

要求 Node.js >= 24（当前在 Node 24.22 验证）。启动脚本使用 Node 的 `--use-env-proxy` 参数，会自动遵循 shell 环境中的 `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`。直接执行 `node dist/index.js` 不会启用该参数，建议使用下面的 npm 脚本。

```bash
npm install
cp .env.example .env
npm run dev
```

打开 <http://127.0.0.1:3000>。左侧是 **WorkBuddy / DeepSeek / Trae / Qoder CN / 豆包工作 / Loomy / 蚂蚁数科 / 七牛云 / 火山方舟** 九个平台标签，当前视图保存在浏览器 `localStorage`；顶部「刷新额度」只刷新当前平台，后台自动采集和每 60 秒的轮询不受切换影响。首次没有数据时，WorkBuddy 视图显示接入指引及其下方的 **Playwright 浏览器采集** 面板，其他平台视图各自显示接入指引。

DeepSeek 接入最简单：在 <https://platform.deepseek.com/api_keys> 创建 API Key，切换到左侧 **DeepSeek** 标签，直接粘贴到接入页输入框并点击「保存并检测」（后端写入 `.secrets/deepseek.api_key`，权限 600）；也可以手动写入该文件后点击「重新检测」，不需要浏览器或 Playwright。API Key 无效时会停留在接入页；点击「清除凭据」可删除 Key 并返回接入页重新粘贴。

Trae 接入：在左侧切换到 **Trae** 标签，点击「启动 Trae 扫码登录」，使用豆包 / 飞书 App 扫描二维码；登录成功后自动采集并在后台定时更新。

Qoder CN 接入（推荐 Cookie 直连）：在你自己的浏览器登录 `https://qoder.com.cn/account/usage`，复制请求的完整 `Cookie` 请求头，切换到 **Qoder CN** 标签粘贴到接入指引的输入框并点击「保存并采集」，后端会写入 `.secrets/qoder.cookie` 并立即采集，无需浏览器或扫码。也可点击「启动 Qoder CN 登录」走 Playwright：无头模式只显示登录页截图（无法输入账号密码），需要在页面内输入账号密码时请设置 `PLAYWRIGHT_HEADLESS=false`。

豆包工作接入：在左侧切换到 **豆包工作** 标签，点击「启动豆包工作扫码登录」，使用豆包 / 飞书 App 扫描二维码；登录成功后自动采集可用点数、套餐与赠送额度，并在后台定时更新。也可以直接粘贴 Cookie；Cookie 无效时会回到登录/接入页，页面上的「清除凭据」可清理 Cookie 与浏览器登录态。

Loomy 接入（推荐 Cookie 直连）：在你自己的浏览器或 Loomy 桌面端登录 `https://loomy.xunfei.cn`，从请求头复制包含 `loomy_web_session` 的完整 `Cookie`，切换到 **Loomy** 标签粘贴到接入指引的输入框并点击「保存并采集」，后端会写入 `.secrets/loomy.cookie` 并立即采集。也可点击「启动 Loomy 登录」走 Playwright：无头模式只显示登录页截图（无法输入手机号），需要输入手机号和短信验证码时请设置 `PLAYWRIGHT_HEADLESS=false`。

蚂蚁数科接入（支付宝扫码登录 / Cookie 直连）：在左侧切换到 **蚂蚁数科** 标签，点击「启动蚂蚁数科扫码登录」，用支付宝 App 扫描看板中显示的二维码并在手机上确认，登录成功后会自动采集 Token Plan for Agent Credits 与套餐包明细并定时更新；登录态保存在 `.secrets/antdigital-profile`，可在浏览器采集面板点击「立即采集」「重新登录」或「清除凭据」。也可以在你自己的浏览器登录 `https://maas.antdigital.com/console/token-plan-agent`，从任一 `maas.antdigital.com` 请求的 Request Headers 复制完整 `Cookie`，粘贴到接入指引的输入框并点击「保存并采集」（写入 `.secrets/antdigital.cookie`）；Cookie 无效或扫码登录失效时会回到登录/接入页，点击「清除凭据」可删除本机 Cookie、浏览器 Profile 与缓存并重新登录或粘贴。

七牛云接入（微信扫码登录 / Cookie 直连）：在左侧切换到 **七牛云** 标签，点击「启动七牛云扫码登录」，无头模式会自动切换到「微信登录」并展示二维码，用微信扫一扫并在手机上确认，登录成功后自动采集财务中心资源包余量、当月用量与明细并定时更新；登录态保存在 `.secrets/qiniu-profile`，可在浏览器采集面板点击「立即采集」「重新登录」或「清除凭据」。也可以在你自己的浏览器登录 `https://portal.qiniu.com/financial/orders/respack-mgr/all`，从任一 `portal.qiniu.com` 请求的 Request Headers 复制完整 `Cookie`，粘贴到接入指引的输入框并点击「保存并采集」（写入 `.secrets/qiniu.cookie`）；Cookie 无效或扫码登录失效时会回到登录/接入页，点击「清除凭据」可删除本机 Cookie、浏览器 Profile 与缓存并重新登录或粘贴。

火山方舟接入（默认抖音授权扫码 / Cookie 直连）：在左侧切换到 **火山方舟** 标签，点击「启动火山方舟扫码登录」，后端会打开控制台开通管理页并自动点击登录弹窗中的抖音授权图标，用抖音 App 扫描看板显示的二维码并在手机上确认；登录成功后自动采集模型开通状态、免费推理额度与资源包明细并定时更新，登录态保存在 `.secrets/ark-profile` 与 `.secrets/ark-playwright-cookies.json`，可在浏览器采集面板点击「立即采集」「重新登录」或「清除凭据」。也可以在你自己的浏览器登录 `https://console.volcengine.com/ark/region:cn-beijing/openManagement?LLM=%7B%7D&advancedActiveKey=model`，从任一 `console.volcengine.com` 请求的 Request Headers 复制包含 `csrfToken` 的完整 `Cookie`，粘贴到接入指引的输入框并点击「保存并采集」（写入 `.secrets/ark.cookie`）；Cookie 无效或扫码登录失效时会回到登录/接入页，点击「清除凭据」可删除本机 Cookie、浏览器 Profile、会话 Cookie 文件与缓存并重新登录或粘贴。

### 方式一：Playwright 浏览器采集（自动定时）

后端通过 `playwright-core` 驱动本机已安装的 Google Chrome（默认 `PLAYWRIGHT_CHANNEL=chrome`，可改为 `msedge` 或设置 `PLAYWRIGHT_EXECUTABLE_PATH`）。不需要下载 Playwright 自带浏览器，但运行后端的环境必须安装 Chrome / Edge。

1. 保持 `npm run dev`（或 `npm run start:prod`）运行，打开看板。
2. 滚动到页面底部的 **Playwright 浏览器采集** 面板，点击「启动 Playwright 登录」。后端会启动浏览器、打开 WorkBuddy 官方登录页，并在面板中显示微信登录二维码（首次启动大约需要 15–25 秒）。
3. 用手机微信扫码并确认登录。后端检测到登录成功后会自动在页面内采集一次额度，看板随即显示数据。
4. 登录态保存在本机 `.secrets/workbuddy-profile/` 浏览器 Profile 与 `.secrets/workbuddy-playwright-cookies.json`（会话 Cookie 文件，权限 600）中，之后后端会按 `PLAYWRIGHT_POLL_SECONDS`（默认 300 秒）自动采集。也可以在面板中点击「立即采集」，或在数据来源为 Playwright 时点击右上角「刷新额度」。
5. 登录失效时面板会提示需要重新登录，点击「重新扫码登录」即可；「重新登录」会清除当前 Profile 并重新生成二维码。

说明：

- 默认 `PLAYWRIGHT_HEADLESS=true`（无头模式），通过看板上的二维码截图扫码。若当前环境的风控拒绝无头浏览器，或你希望直接在有头窗口里登录，请设置 `PLAYWRIGHT_HEADLESS=false`；浏览器窗口会打开在**运行后端的那台机器**的显示器上（需要存在图形界面/显示环境）。
- 二维码有效期有限，过期时点击「刷新二维码」会重新加载登录页；等待扫码默认超时 8 分钟（`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`）。
- 需要保持后端运行；`PLAYWRIGHT_POLL_SECONDS=0` 可关闭定时采集，只保留手动「立即采集」。
- Profile 目录、登录标记与会话 Cookie 文件在 `.secrets/` 下，已被 `.gitignore` 忽略，不会上传。删除 `.secrets/workbuddy-profile/`、`.secrets/workbuddy-playwright-session.json` 和 `.secrets/workbuddy-playwright-cookies.json` 即可退出登录。
- 测试命令：`npm test` 覆盖了 API 路由与归一化；真实扫码登录依赖你的微信与 WorkBuddy 账号，需要在浏览器中实际完成。

#### 内存优化

- 后端不会常驻浏览器：定时采集和手动采集都是按需启动 Chrome，采集完成后立即 `context.close()`，空闲时没有 Playwright/Chrome 进程。
- 定时/手动采集不会加载完整 WorkBuddy SPA：Playwright 在官方 `https://www.workbuddy.cn/profile/plans-usage` 地址上返回一个极简的同源空 HTML（URL、Origin、Referer、Cookie 与正常页面一致），然后只执行三个额度接口请求，不加载 React、监控、图片或字体。
- 同步阶段使用较小视口（320×240）、禁用 GPU/软件光栅、扩展、后台网络、组件更新、同步、音频，限制渲染进程数并关闭磁盘/媒体缓存；同步上下文还会阻止 Service Worker 注册。
- 实测单次采集约 2–3 秒（完整页面约 9 秒）；Chrome 进程组 PSS 峰值约 200–300MB（完整页面约 400MB+，随 Chrome 版本和系统浮动）。当前保留 Chrome 多进程模型，没有使用 `--single-process` 这类不稳定参数。
- 登录扫码等待期间浏览器必须保持打开以完成微信登录轮询，此时内存高于采集阶段；登录成功或取消后立即关闭。
- 如果希望完全不多开一个 Chrome，可使用浏览器扩展模式（复用已有浏览器标签页），代价是需要手动点击同步。

### 方式二：浏览器扩展（手动点击同步）

扩展是 Chromium / Firefox 通用版本（MV3，`api = browser ?? chrome`），支持 Chrome、Edge 与 Firefox 128+。

#### Chrome / Edge

1. 地址栏打开 `chrome://extensions`（Edge 为 `edge://extensions`）。
2. 打开右上角「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择项目中的 `extension/` 目录。

#### Firefox

1. 地址栏打开 `about:debugging#/runtime/this-firefox`。
2. 点击「临时载入附加组件」，选择 `extension/manifest.json`。
3. Firefox 的临时附加组件在浏览器重启后会失效，需要重新载入。若要长期使用，需要用 Mozilla 账号在 addons.mozilla.org 签名（可选 unlisted 自分发），或在 Firefox Developer Edition / ESR 中按企业策略允许未签名扩展；本项目目前未提供已签名安装包。
4. 请保持 WorkBuddy 标签页为当前标签页再点击扩展图标（Firefox 通过 `activeTab` 授权访问当前页面）。

#### 首次同步

1. 在浏览器登录并打开 <https://www.workbuddy.cn/profile/plans-usage>，确认页面能看到「套餐与用量」。
2. 保持该标签页为当前标签页，点击浏览器工具栏的 **QuotaRadar** 扩展图标。地址确认是 `http://127.0.0.1:3000`（如修改了端口请同步修改），点击「同步到 QuotaRadar」。
3. 回到看板刷新页面即可看到额度；之后每次点击扩展同步，看板最多一分钟内自动更新。

扩展请求额度接口时使用当前标签页的主世界上下文，Cookie 由浏览器自动携带；扩展只把三个接口的额度响应发送到本机 `/api/ingest/workbuddy`，不会读取或上传 Cookie。若扩展提示 WorkBuddy 返回 401，请先在 WorkBuddy 页面确认登录状态或重新登录。

### 生产模式

```bash
npm run build
npm run start:prod
```

常用脚本：

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发模式（Node watch + tsx） |
| `npm run start` | 以 tsx 运行源码 |
| `npm run build` | 编译到 `dist/` |
| `npm run start:prod` | 运行编译产物 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm test` | 运行 Vitest 测试 |

## 数据流

### WorkBuddy · Playwright 模式（后端真实浏览器）

```text
看板点击「启动 Playwright 登录」/ 后台定时器
  └─ playwright-core 启动持久化 Chrome Profile（.secrets/workbuddy-profile）
       ├─ 未登录：打开 WorkBuddy 登录页，元素截图微信二维码 → 看板展示 → 轮询直到扫码完成
       └─ 已登录：打开 profile/plans-usage，在页面上下文内请求 summary / free / paid
            └─ buildWorkBuddySnapshotFromIngest 归一化 → QuotaService 内存优先快照 → 看板展示
```

### WorkBuddy · 浏览器扩展模式（手动上报）

```text
浏览器已登录的 workbuddy.cn 页面
  └─ 扩展在页面 MAIN world 内请求 summary / free / paid 三个接口
       └─ 扩展 popup 把额度响应 POST 到 http://127.0.0.1:3000/api/ingest/workbuddy
            └─ 服务端校验并归一化为统一额度快照，写入 QuotaService 内存优先快照
                 └─ GET /api/quota 与看板展示
```

### DeepSeek（官方余额 API）

```text
.api_key 文件 / DEEPSEEK_API_KEY 环境变量
  └─ DeepSeekService → GET https://api.deepseek.com/user/balance（Bearer）
       └─ normalizeDeepSeekBalance → 内存缓存（QUOTA_CACHE_TTL_SECONDS）→ GET /api/deepseek/quota
```

### Trae（Playwright 网页用量）

```text
看板点击「启动 Trae 扫码登录」/ 后台定时器
  └─ playwright-core 启动独立持久化 Profile（.secrets/trae-profile）
       ├─ 未登录：打开 www.trae.cn/dashboard#usage，截图豆包 / 飞书二维码 → 轮询登录
       └─ 已登录：CheckLogin + 捕获页面 Cloud-IDE-JWT → user_current_entitlement_list 与 query_user_usage_window
            └─ normalizeTraeSnapshot → TraeService 内存快照 → GET /api/trae/quota 与看板展示
```

### Qoder CN（Playwright 网页用量）

```text
看板点击「启动 Qoder CN 登录」/ 后台定时器
  └─ playwright-core 启动独立持久化 Profile（.secrets/qoder-profile）
       ├─ 未登录：打开 qoder.com.cn/account/usage → 阿里云登录页，截图登录页 → 等待账号登录
       └─ 已登录：页面内 GET /api/v2/me/usages/big_model_credits（Cookie + X-CSRF-TOKEN）
                  + GET /api/v1/me/userplan（套餐名称与刷新日期）
            └─ normalizeQoderSnapshot → QoderService 内存快照 → GET /api/qoder/quota 与看板展示
```

### Loomy（网页积分与用量）

```text
看板点击「启动 Loomy 登录」/ 后台定时器 / 保存 Cookie
  ├─ Cookie 直连（优先）：读取 .secrets/loomy.cookie 或 LOOMY_COOKIE
  │    └─ GET /api/workspace/auth/me → /auth/points-summary → /points/usage
  │       + 可选 /auth/profile、/points/consumption（chat/other）、/points/records
  └─ Playwright 回退：启动独立持久化 Profile（.secrets/loomy-profile）
       ├─ 未登录：打开 loomy.xunfei.cn/profile/usage → 手机号验证码登录页，截图登录页轮询
       └─ 已登录：页面内调用同一组 /api/workspace/* 接口
            └─ normalizeLoomySnapshot → LoomyService 内存快照 → GET /api/loomy/quota 与看板展示
```

### 蚂蚁数科 MaaS（网页 Credits 与套餐）

```text
方式一：扫码登录（推荐）
看板点击「启动蚂蚁数科扫码登录」
  └─ AntDigitalPlaywrightCollector 启动持久化 Profile（.secrets/antdigital-profile）
       ├─ 未登录：跳转 cloudauth.cloud.alipay.com → 截图支付宝二维码到看板 → 每 2 秒轮询回跳
       └─ 已登录：从 context.cookies 拼 Cookie → AntDigitalClient 采集 → acceptSnapshot（优先快照）
            └─ normalizeAntDigitalSnapshot → AntDigitalService → 定时 syncNow + 写登录标记

方式二：Cookie 直连（备用）
看板粘贴 Cookie / 手动写入文件 / ANTDIGITAL_COOKIE
  └─ AntDigitalService 读取 .secrets/antdigital.cookie 或环境变量
       └─ AntDigitalClient（Node fetch，携带 Cookie）
            ├─ GET https://maas.antdigital.com/onexapi/common/spi/userInfo（获取 tenantId / userId）
            ├─ GET /api/v1/tenants/{tenantId}/credit/plan/overview（Credits 余额、消耗、生效套餐）
            └─ GET /api/v1/tenants/{tenantId}/credit/plan/packages（套餐包明细，可选降级）
                 └─ normalizeAntDigitalSnapshot → acceptDirectSnapshot → GET /api/antdigital/quota 与看板展示
```

### 七牛云（财务资源包与当月用量）

```text
方式一：微信扫码登录（推荐）
看板点击「启动七牛云扫码登录」
  └─ QiniuPlaywrightCollector 启动持久化 Profile（.secrets/qiniu-profile）
       ├─ 未登录：打开 portal.qiniu.com/financial/orders/respack-mgr/all → 跳转 sso.qiniu.com 登录页
       │    └─ 无头模式自动切换到「微信登录」→ 截取 img.qr_code_img 二维码到看板 → 每 2 秒轮询回跳
       └─ 已登录：从 context.cookies 拼 Cookie → QiniuClient 采集 → acceptSnapshot（优先快照）
            ├─ POST .../respack/v1/respack/list（分页拉取资源包清单）
            └─ GET  .../respack/v1/respack/month-overview（当月用量，失败仅告警）
                 └─ normalizeQiniuSnapshot → QiniuService → 定时 syncNow + 写登录标记

方式二：Cookie 直连（备用）
看板粘贴 Cookie / 手动写入文件 / QINIU_COOKIE
  └─ QiniuService 读取 .secrets/qiniu.cookie 或环境变量
       └─ QiniuClient（Node fetch，携带 Cookie）
            ├─ POST https://portal.qiniu.com/api/proxy/finance/janus/api/proxy/respack/v1/respack/list
            └─ GET  https://portal.qiniu.com/api/proxy/finance/janus/api/proxy/respack/v1/respack/month-overview
                 └─ normalizeQiniuSnapshot → acceptDirectSnapshot → GET /api/qiniu/quota 与看板展示
```

### 火山方舟（模型开通管理与免费推理额度）

```text
方式一：抖音授权扫码登录（默认）
看板点击「启动火山方舟扫码登录」
  └─ ArkPlaywrightCollector 启动持久化 Profile（.secrets/ark-profile）并恢复会话 Cookie 文件
       ├─ 未登录：打开 console.volcengine.com/ark/.../openManagement
       │    ├─ 自动点击「登录」打开弹窗，再点击「其他登录方式」中的抖音图标
       │    ├─ 跳转 open.douyin.com/platform/oauth/pc/auth → 截取 img.semi-image-img 二维码到看板
       │    └─ 每 2 秒轮询回跳 console.volcengine.com；抖音扫码确认后自动回调
       └─ 已登录：从 context.cookies 拼 Cookie（含 csrfToken）→ ArkClient 采集 → acceptSnapshot（优先快照）
            └─ POST https://console.volcengine.com/api/top/ark/cn-beijing/2024-01-01/ListModelActivations（X-Csrf-Token）
                 └─ normalizeArkSnapshot → ArkService → 定时 syncNow + 写登录标记与会话 Cookie 文件

方式二：Cookie 直连（备用）
看板粘贴 Cookie / 手动写入文件 / ARK_COOKIE
  └─ ArkService 读取 .secrets/ark.cookie 或环境变量
       └─ ArkClient（Node fetch，携带 Cookie 与 X-Csrf-Token）
            └─ POST https://console.volcengine.com/api/top/ark/cn-beijing/2024-01-01/ListModelActivations（分页）
                 └─ normalizeArkSnapshot → acceptDirectSnapshot → GET /api/ark/quota 与看板展示
```

- Playwright 与扩展上报共用同一个“优先快照”槽位：最近一次成功采集/上报的快照生效，并覆盖 Cookie 查询结果；只要存在优先快照，`GET /api/quota` 和 `POST /api/quota/refresh` 都不会再尝试服务端 Cookie 查询。
- 来源通过 `bucket.source` 区分：Playwright 为 `"playwright"`，扩展为 `"browser_extension"`，手动 Cookie 为 `"web_session"`；Trae / Qoder CN 为 `"playwright"`（Loomy 使用 Playwright 时为 `"playwright"`、Cookie 直连时为 `"web_session"`），DeepSeek 为 `"official_api"`；蚂蚁数科 MaaS、七牛云与火山方舟的 Playwright 浏览器会话为 `"playwright"`、手动 Cookie 为 `"web_session"`。
- 优先快照与各 Playwright 快照超过有效期未更新时（默认至少 10 分钟，且不短于 2.5 个 Playwright 采集周期），接口返回 `stale: true`，看板显示过期提示。
- `POST /api/ingest/workbuddy` 仅接受 `https://www.workbuddy.cn`、`chrome-extension://` / `moz-extension://` / `safari-web-extension://` 来源或不带 `Origin` 的本机请求；其他网页来源会被 403 拒绝。
- 服务重启后内存中的快照会丢失：Playwright 模式若已有登录 Profile 与登录标记文件会自动重新采集；DeepSeek、蚂蚁数科 MaaS、七牛云与火山方舟会在下次轮询时重新查询；扩展模式需要重新点击一次同步。
- 凭据清理与登录失效：`DELETE /api/*/cookie`、`DELETE /api/deepseek/key` 会清理文件、运行时覆盖、内存快照与对应平台的浏览器登录态；Trae 的浏览器登录态通过 `DELETE /api/trae/credentials` 清理。Key / Cookie 无效或 Trae 登录态失效时（`auth_required`）清空快照与登录标记并让看板回到接入/登录页，避免继续展示旧账户数据；蚂蚁数科 MaaS、七牛云与火山方舟 Cookie 无效时返回 `auth_required`，Playwright 会话鉴权失败时状态变为 `expired` 并清空快照与登录标记，看板同样回到登录/接入页。

## 手动 Cookie（备用）

可直接在 WorkBuddy 看板接入页粘贴，也可手动写入文件；要求运行 QuotaRadar 的环境与浏览器访问 WorkBuddy 的网络环境一致。

1. 打开 <https://www.workbuddy.cn/profile/plans-usage> 并登录。
2. F12 → **Network** → 筛选 `get-user-resource-summary`，找到 **状态码 200** 的请求。
3. 从该请求的 **Request Headers** 复制完整 `Cookie`（必须包含 `session=...` 与 `session_2=...`）。不要复制 Response Headers / 响应 Cookie 里空值、1970 年过期的 `session`，那是服务端清除会话的指令。
4. 打开看板的 **WorkBuddy** 标签页，把 Cookie 粘贴到接入页（或登录失效页）下方的输入框，点击「保存并采集」；后端会校验并写入 `.secrets/workbuddy.cookie`（权限 600），立即查询一次。也可以手动写入 `.secrets/workbuddy.cookie` 或设置环境变量 `WORKBUDDY_COOKIE`：

```text
Cookie: session=...; session_2=...; uid=...
```

也可以省略 `Cookie:` 前缀，或把每对 `key=value` 写在一行。服务端每次查询都会重新读取该文件，更新后无需重启服务。不要填写账号密码。Cookie 无效或过期时，WorkBuddy 页面会回到接入/登录页；页面上的「清除凭据」会删除 Cookie 文件、Playwright 会话与内存缓存（包括扩展上报的优先快照）并返回接入页。保存新的 Cookie 时会先清理旧的 Playwright 登录态，避免旧会话覆盖新凭据。若设置了环境变量，在页面保存或清除后在当前进程内以页面操作为准（服务重启后恢复环境变量优先）。

Cookie 文件权限建议为 `600`：

```bash
mkdir -p .secrets && chmod 700 .secrets
chmod 600 .secrets/workbuddy.cookie
```

> Cookie 等同于登录态，请勿提交到 Git、粘贴到公开渠道或发送给他人。`.secrets/` 与 `.env` 已在 `.gitignore` 中。

## 配置项

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址；本地使用不要改成 `0.0.0.0` |
| `PORT` | `3000` | 监听端口；若修改，扩展里的本机地址也要同步修改 |
| `LOG_LEVEL` | `info` | 日志级别；`silent` 可关闭日志 |
| `WORKBUDDY_COOKIE_FILE` | `.secrets/workbuddy.cookie` | 手动 Cookie 文件路径 |
| `WORKBUDDY_COOKIE` | 无 | 直接提供 Cookie 请求头；优先于文件（页面保存/清除后在当前进程内覆盖环境变量） |
| `DEEPSEEK_API_KEY_FILE` | `.secrets/deepseek.api_key` | DeepSeek API Key 文件路径（看板粘贴保存也写入这里） |
| `DEEPSEEK_API_KEY` | 无 | 直接提供 DeepSeek API Key；优先于文件（页面保存/清除后在当前进程内覆盖环境变量） |
| `QUOTA_CACHE_TTL_SECONDS` | `60` | Cookie / DeepSeek 查询成功结果的缓存秒数（上报模式不受此项影响） |
| `WORKBUDDY_PROFILE_DIR` | `.secrets/workbuddy-profile` | Playwright 持久化 Chrome Profile 目录 |
| `TRAE_PROFILE_DIR` | `.secrets/trae-profile` | Trae Playwright 持久化 Chrome Profile 目录 |
| `QODER_PROFILE_DIR` | `.secrets/qoder-profile` | Qoder CN Playwright 持久化 Chrome Profile 目录 |
| `QODER_COOKIE_FILE` | `.secrets/qoder.cookie` | Qoder CN 手动 Cookie 文件路径（直连模式） |
| `QODER_COOKIE` | 无 | 直接提供 Cookie 请求头；优先于文件（页面保存/清除后在当前进程内覆盖环境变量） |
| `LOOMY_PROFILE_DIR` | `.secrets/loomy-profile` | Loomy Playwright 持久化 Chrome Profile 目录 |
| `LOOMY_COOKIE_FILE` | `.secrets/loomy.cookie` | Loomy 手动 Cookie 文件路径（直连模式，需包含 `loomy_web_session`） |
| `LOOMY_COOKIE` | 无 | 直接提供 Cookie 请求头；优先于文件（页面保存/清除后在当前进程内覆盖环境变量） |
| `ANTDIGITAL_PROFILE_DIR` | `.secrets/antdigital-profile` | 蚂蚁数科 MaaS Playwright 持久化 Chrome Profile 目录（扫码登录） |
| `ANTDIGITAL_COOKIE_FILE` | `.secrets/antdigital.cookie` | 蚂蚁数科 MaaS 手动 Cookie 文件路径（直连模式） |
| `ANTDIGITAL_COOKIE` | 无 | 直接提供蚂蚁数科 MaaS Cookie 请求头；优先于文件（页面保存/清除后在当前进程内覆盖环境变量） |
| `QINIU_PROFILE_DIR` | `.secrets/qiniu-profile` | 七牛云 Playwright 持久化 Chrome Profile 目录（微信扫码登录） |
| `QINIU_COOKIE_FILE` | `.secrets/qiniu.cookie` | 七牛云手动 Cookie 文件路径（直连模式） |
| `QINIU_COOKIE` | 无 | 直接提供七牛云 Cookie 请求头；优先于文件（页面保存/清除后在当前进程内覆盖环境变量） |
| `ARK_PROFILE_DIR` | `.secrets/ark-profile` | 火山方舟 Playwright 持久化 Chrome Profile 目录（抖音授权扫码登录） |
| `ARK_COOKIE_FILE` | `.secrets/ark.cookie` | 火山方舟手动 Cookie 文件路径（直连模式，需包含 `csrfToken`） |
| `ARK_COOKIE` | 无 | 直接提供火山方舟 Cookie 请求头；优先于文件（页面保存/清除后在当前进程内覆盖环境变量） |
| `DOUBAO_WORK_PROFILE_DIR` | `.secrets/doubao-work-profile` | 豆包工作 Playwright 持久化 Chrome Profile 目录 |
| `DOUBAO_WORK_HEADLESS` | 同 `PLAYWRIGHT_HEADLESS` | 豆包工作单独控制是否无头；设为 `false` 打开可见 Chrome 窗口登录 |
| `DOUBAO_WORK_COOKIE_FILE` | `.secrets/doubao-work.cookie` | 豆包工作手动 Cookie 文件路径 |
| `DOUBAO_WORK_COOKIE` | 无 | 直接提供 Cookie 请求头；优先于文件（页面保存/清除后在当前进程内覆盖环境变量） |
| `PLAYWRIGHT_CHANNEL` | `chrome` | playwright-core 使用的浏览器通道，可设为 `msedge` |
| `PLAYWRIGHT_EXECUTABLE_PATH` | 无 | 直接指定 Chrome/Chromium 可执行文件；设置后忽略 `PLAYWRIGHT_CHANNEL` |
| `PLAYWRIGHT_HEADLESS` | `true` | `true` 后台无头模式（二维码显示在看板）；`false` 打开有头浏览器窗口 |
| `PLAYWRIGHT_POLL_SECONDS` | `300` | Playwright 自动采集间隔秒数；`0` 关闭定时采集 |
| `PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS` | `480` | 等待扫码登录的超时秒数（范围 60–3600） |

启动时按顺序读取 `.env.local`、`.env`（`src/config.ts` 的 `loadEnvFiles`），优先级为：shell 环境变量 > `.env.local` > `.env`。两者都已被 `.gitignore` 忽略。

## API

| 方法与路径 | 说明 |
| --- | --- |
| `GET /healthz` | 健康检查 |
| `GET /api/quota` | 读取当前额度封装；有优先快照时返回最近一次上报/采集的数据 |
| `POST /api/quota/refresh` | Cookie 模式强制查询；有优先快照时返回当前快照 |
| `POST /api/workbuddy/cookie` | 保存看板粘贴的 WorkBuddy Cookie 到 `.secrets/workbuddy.cookie`、清理旧 Playwright 会话与优先快照后立即查询，请求体 `{ "cookie": "..." }` |
| `DELETE /api/workbuddy/cookie` | 清除 `.secrets/workbuddy.cookie`、运行时覆盖、内存快照（缓存与扩展/Playwright 优先快照）、登录标记与 WorkBuddy Playwright Profile，返回接入/登录页 |
| `GET /api/deepseek/quota` | DeepSeek 官方余额封装（API Key 查询，按 `QUOTA_CACHE_TTL_SECONDS` 缓存，默认 60 秒） |
| `POST /api/deepseek/refresh` | 强制查询 DeepSeek 官方余额接口 |
| `POST /api/deepseek/key` | 保存看板粘贴的 DeepSeek API Key 到 `.secrets/deepseek.api_key`、清空旧缓存并立即检测，请求体 `{ "apiKey": "sk-..." }`（也支持 `Authorization: Bearer` 形式）；连续无效时返回 `quota.status: "auth_required"` |
| `DELETE /api/deepseek/key` | 清除 DeepSeek API Key 文件、运行时覆盖与内存缓存，之后 `GET /api/deepseek/quota` 返回 `not_configured` |
| `GET /api/antdigital/quota` | 蚂蚁数科 MaaS Credits 与套餐包封装（Playwright 快照优先，否则 Cookie 直连缓存） |
| `POST /api/antdigital/refresh` | 有直连 Cookie 时强制查询 `userInfo`、`credit/plan/overview` 与 `credit/plan/packages`；否则立即用 Playwright 采集一次 |
| `POST /api/antdigital/cookie` | 先清理 Playwright 会话，再保存看板粘贴的蚂蚁数科 MaaS Cookie 到 `.secrets/antdigital.cookie`、清空旧快照并立即采集，请求体 `{ "cookie": "..." }`；Cookie 无效时返回 `quota.status: "auth_required"` 并让看板回到登录/接入页 |
| `DELETE /api/antdigital/cookie` | 清除 `.secrets/antdigital.cookie`、运行时覆盖、`.secrets/antdigital-profile`、登录标记与内存快照，之后 `GET /api/antdigital/quota` 返回 `not_configured` 并返回登录/接入页 |
| `GET /api/antdigital/playwright/status` | 蚂蚁数科 MaaS Playwright 登录与采集状态（含 `loggedIn`、`loginState`、`loginActive`、`hasScreenshot`、`screenshotVersion`、`pollSeconds`、`headless`） |
| `POST /api/antdigital/playwright/login/start` | 启动蚂蚁数科 MaaS 支付宝扫码登录，请求体可选 `{ "reset": true }` 重建 Profile 并重新加载二维码 |
| `POST /api/antdigital/playwright/login/cancel` | 取消等待中的蚂蚁数科 MaaS 扫码登录并关闭登录浏览器上下文 |
| `GET /api/antdigital/playwright/login/screenshot` | 当前蚂蚁数科 MaaS 登录二维码 / 登录页 PNG |
| `POST /api/antdigital/playwright/sync` | 立即用保存的 Cookie 或 Playwright 持久化会话采集一次蚂蚁数科 MaaS 额度 |
| `GET /api/qiniu/quota` | 七牛云资源包余量与当月用量封装（Playwright 快照优先，否则 Cookie 直连缓存） |
| `POST /api/qiniu/refresh` | 有直连 Cookie 时强制查询资源包列表与当月用量；否则立即用 Playwright 采集一次 |
| `POST /api/qiniu/cookie` | 先清理 Playwright 会话，再保存看板粘贴的七牛云 Cookie 到 `.secrets/qiniu.cookie`、清空旧快照并立即采集，请求体 `{ "cookie": "..." }`；Cookie 无效时返回 `quota.status: "auth_required"` 并让看板回到登录/接入页 |
| `DELETE /api/qiniu/cookie` | 清除 `.secrets/qiniu.cookie`、运行时覆盖、`.secrets/qiniu-profile`、登录标记与内存快照，之后 `GET /api/qiniu/quota` 返回 `not_configured` 并返回登录/接入页 |
| `GET /api/qiniu/playwright/status` | 七牛云 Playwright 登录与采集状态（含 `loggedIn`、`loginState`、`loginActive`、`hasScreenshot`、`screenshotVersion`、`pollSeconds`、`headless`） |
| `POST /api/qiniu/playwright/login/start` | 启动七牛云微信扫码登录，请求体可选 `{ "reset": true }` 清理旧 Cookie 与 Profile 并重新加载二维码 |
| `POST /api/qiniu/playwright/login/cancel` | 取消等待中的七牛云扫码登录并关闭登录浏览器上下文 |
| `GET /api/qiniu/playwright/login/screenshot` | 当前七牛云微信登录二维码 / 登录页 PNG |
| `POST /api/qiniu/playwright/sync` | 立即用保存的 Cookie 或 Playwright 持久化会话采集一次七牛云资源包与当月用量 |
| `GET /api/ark/quota` | 火山方舟模型开通状态与免费推理额度封装（Playwright 快照优先，否则 Cookie 直连缓存） |
| `POST /api/ark/refresh` | 有直连 Cookie 时强制调用 `ListModelActivations`；否则立即用 Playwright 采集一次 |
| `POST /api/ark/cookie` | 先清理 Playwright 会话，再校验并保存看板粘贴的火山方舟 Cookie 到 `.secrets/ark.cookie`、清空旧快照并立即采集，请求体 `{ "cookie": "..." }`（必须包含 `csrfToken`）；Cookie 无效时返回 `quota.status: "auth_required"` 并让看板回到登录/接入页 |
| `DELETE /api/ark/cookie` | 清除 `.secrets/ark.cookie`、运行时覆盖、`.secrets/ark-profile`、登录标记、会话 Cookie 文件与内存快照，之后 `GET /api/ark/quota` 返回 `not_configured` 并返回登录/接入页 |
| `GET /api/ark/playwright/status` | 火山方舟 Playwright 登录与采集状态（含 `loggedIn`、`loginState`、`loginActive`、`hasScreenshot`、`screenshotVersion`、`pollSeconds`、`headless`） |
| `POST /api/ark/playwright/login/start` | 启动火山方舟抖音授权扫码登录，请求体可选 `{ "reset": true }` 清理旧 Cookie 与 Profile 并重新加载二维码 |
| `POST /api/ark/playwright/login/cancel` | 取消等待中的火山方舟扫码登录并关闭登录浏览器上下文 |
| `GET /api/ark/playwright/login/screenshot` | 当前火山方舟抖音授权二维码 / 登录页 PNG |
| `POST /api/ark/playwright/sync` | 立即用保存的 Cookie 或 Playwright 持久化会话采集一次火山方舟模型额度 |
| `GET /api/trae/quota` | Trae 最近一次采集的积分与用量封装 |
| `GET /api/trae/playwright/status` | Trae Playwright 登录与采集状态 |
| `POST /api/trae/playwright/login/start` | 启动或重启 Trae 扫码登录，请求体可选 `{ "reset": true }` |
| `POST /api/trae/playwright/login/cancel` | 取消等待中的 Trae 扫码登录 |
| `GET /api/trae/playwright/login/screenshot` | 当前 Trae 登录二维码 PNG |
| `POST /api/trae/playwright/sync` | 立即用 Playwright 采集一次 Trae 积分与用量 |
| `DELETE /api/trae/credentials` | 清除 Trae 本机浏览器 Profile、登录标记、截图与内存快照，返回扫码登录页 |
| `GET /api/qoder/quota` | Qoder CN 最近一次采集的 Credits 与资源包封装 |
| `GET /api/qoder/playwright/status` | Qoder CN Playwright 登录与采集状态 |
| `POST /api/qoder/playwright/login/start` | 启动或重启 Qoder CN 账号登录，请求体可选 `{ "reset": true }` |
| `POST /api/qoder/playwright/login/cancel` | 取消等待中的 Qoder CN 登录 |
| `GET /api/qoder/playwright/login/screenshot` | 当前 Qoder CN 登录页截图 PNG |
| `POST /api/qoder/cookie` | 保存看板粘贴的 Qoder CN Cookie 到 `.secrets/qoder.cookie`，清空旧快照并清理旧 Playwright 会话后立即直连采集，请求体 `{ "cookie": "..." }` |
| `DELETE /api/qoder/cookie` | 清除 `.secrets/qoder.cookie`、运行时覆盖、内存快照、登录标记与 Qoder CN Playwright Profile，返回接入/登录页 |
| `POST /api/qoder/playwright/sync` | 立即用 Playwright 采集一次 Qoder CN Credits 与资源包 |
| `GET /api/loomy/quota` | Loomy 最近一次采集的积分与用量封装 |
| `GET /api/loomy/playwright/status` | Loomy Playwright 登录与采集状态 |
| `POST /api/loomy/playwright/login/start` | 启动或重启 Loomy 手机号验证码登录，请求体可选 `{ "reset": true }` |
| `POST /api/loomy/playwright/login/cancel` | 取消等待中的 Loomy 登录 |
| `GET /api/loomy/playwright/login/screenshot` | 当前 Loomy 登录页截图 PNG |
| `POST /api/loomy/cookie` | 保存看板粘贴的 Loomy Cookie 到 `.secrets/loomy.cookie`，清空旧快照并清理旧 Playwright 会话后立即直连采集，请求体 `{ "cookie": "..." }` |
| `DELETE /api/loomy/cookie` | 清除 `.secrets/loomy.cookie`、运行时覆盖、内存快照、登录标记与 Loomy Playwright Profile，返回接入/登录页 |
| `POST /api/loomy/playwright/sync` | 立即同步一次 Loomy 积分与用量（优先 Cookie 直连，否则 Playwright） |
| `GET /api/doubao-work/quota` | 豆包工作最近一次采集的点数与额度封装 |
| `GET /api/doubao-work/playwright/status` | 豆包工作 Playwright 登录与采集状态 |
| `POST /api/doubao-work/playwright/login/start` | 启动或重启豆包工作扫码登录，请求体可选 `{ "reset": true }` |
| `POST /api/doubao-work/playwright/login/cancel` | 取消等待中的豆包工作扫码登录 |
| `GET /api/doubao-work/playwright/login/screenshot` | 当前豆包工作登录二维码 PNG |
| `POST /api/doubao-work/cookie` | 保存看板粘贴的豆包工作 Cookie 到 `.secrets/doubao-work.cookie`，清空旧快照并清理旧 Playwright 会话后立即直连采集，请求体 `{ "cookie": "..." }` |
| `DELETE /api/doubao-work/cookie` | 清除 `.secrets/doubao-work.cookie`、运行时覆盖、内存快照、登录标记与豆包工作自己的 Playwright Profile（不影响 Trae），返回接入/登录页 |
| `POST /api/doubao-work/playwright/sync` | 立即用 Playwright 采集一次豆包工作点数与额度 |
| `OPTIONS /api/ingest/workbuddy` | 扩展跨域预检 |
| `POST /api/ingest/workbuddy` | 接收浏览器扩展上报的 WorkBuddy 额度响应 |
| `GET /api/workbuddy/playwright/status` | Playwright 采集状态：登录/二维码/采集/上次同步/错误 |
| `POST /api/workbuddy/playwright/login/start` | 启动或重启扫码登录，请求体可选 `{ "reset": true }`（清除旧 Profile 与登录标记） |
| `POST /api/workbuddy/playwright/login/cancel` | 取消等待中的扫码登录并关闭浏览器 |
| `GET /api/workbuddy/playwright/login/screenshot` | 当前登录页/微信二维码 PNG（无截图时 404） |
| `POST /api/workbuddy/playwright/sync` | 立即用 Playwright 采集一次；返回统一额度封装 |

`/api/ingest/workbuddy` 请求体：

```json
{
  "summary": { "code": 0, "data": { "Packages": [] } },
  "freePackages": { "code": 0, "data": { "Accounts": [] } },
  "paidPackages": { "code": 0, "data": { "Accounts": [] } }
}
```

`freePackages` / `paidPackages` 允许为 `null`，服务端会用 summary 汇总并给出“到期明细可能不完整”的提示；`summary` 必须为成功响应，否则返回 400 `WORKBUDDY_INGEST_INVALID`。

`GET /api/quota` 返回统一状态封装：

```json
{
  "status": "ok",
  "snapshot": {
    "provider": "workbuddy",
    "fetchedAt": "2026-12-31T04:00:00.000Z",
    "account": { "isPaidUser": true },
    "bucket": {
      "limit": 4500,
      "used": 1640,
      "remaining": 2860,
      "unit": "credits",
      "source": "browser_extension",
      "confidence": "exact"
    },
    "expiry": {
      "nextExpiresAt": "2027-01-02T02:00:00.000Z",
      "nextRemaining": 50,
      "nextLabel": "每日签到",
      "activeBatchCount": 3,
      "batches": []
    }
  },
  "stale": false,
  "cached": true,
  "checkedAt": "2026-12-31T04:00:00.000Z",
  "error": null
}
```

所有平台的额度接口都使用这个封装；`status` 可能为：

- `ok`：有可用快照（Playwright、扩展上报、Cookie 查询或 DeepSeek 官方 API 查询成功）；
- `not_configured`：该平台尚未配置凭据或尚未登录（如 `WORKBUDDY_NOT_CONFIGURED`、`DEEPSEEK_NOT_CONFIGURED`、`TRAE_NOT_CONFIGURED`、`QODER_NOT_CONFIGURED`、`DOUBAO_WORK_NOT_CONFIGURED`、`LOOMY_NOT_CONFIGURED`）；
- `auth_required`：凭据过期或无权访问，对应缓存被清除（`WORKBUDDY_AUTH_REQUIRED`、`DEEPSEEK_AUTH_REQUIRED`、`TRAE_AUTH_REQUIRED`、`QODER_AUTH_REQUIRED`、`LOOMY_AUTH_REQUIRED`）；
- `error`：网络、超时、上游格式或业务错误；若之前有成功结果，会带 `snapshot` 并令 `stale: true`。Playwright 登录失效时返回 `WORKBUDDY_PLAYWRIGHT_AUTH_REQUIRED` / `TRAE_AUTH_REQUIRED`，同样保留上次快照供看板显示，同时在对应面板提示重新扫码。

错误码示例：`WORKBUDDY_*`（`NOT_CONFIGURED`、`AUTH_REQUIRED`、`COOKIE_READ_FAILED`、`NETWORK_ERROR`、`TIMEOUT`、`UPSTREAM_HTTP_ERROR`、`UPSTREAM_BUSINESS_ERROR`、`UPSTREAM_INVALID_RESPONSE`、`INGEST_INVALID`、`PLAYWRIGHT_NOT_LOGGED_IN`、`PLAYWRIGHT_LOGIN_PENDING`、`PLAYWRIGHT_AUTH_REQUIRED`、`PLAYWRIGHT_ERROR`）、`DEEPSEEK_*`（`NOT_CONFIGURED`、`KEY_READ_FAILED`、`AUTH_REQUIRED`、`NETWORK_ERROR`、`TIMEOUT`、`UPSTREAM_*`）、`TRAE_*`、`QODER_*`（`NOT_CONFIGURED`、`NOT_LOGGED_IN`、`LOGIN_PENDING`、`AUTH_REQUIRED`、`ERROR`、`UPSTREAM_*`、`NETWORK_ERROR`）、`DOUBAO_WORK_*`、`LOOMY_*`（`NOT_CONFIGURED`、`NOT_LOGGED_IN`、`LOGIN_PENDING`、`AUTH_REQUIRED`、`ERROR`、`UPSTREAM_*`、`NETWORK_ERROR`）、`FORBIDDEN_ORIGIN`、`INTERNAL_ERROR`，以及登录启动失败的 `PLAYWRIGHT_LOGIN_START_FAILED` / `TRAE_PLAYWRIGHT_LOGIN_START_FAILED` / `QODER_PLAYWRIGHT_LOGIN_START_FAILED` / `DOUBAO_WORK_PLAYWRIGHT_LOGIN_START_FAILED` / `LOOMY_PLAYWRIGHT_LOGIN_START_FAILED`。

成功快照的来源：WorkBuddy Playwright 模式 `bucket.source: "playwright"`、扩展上报 `"browser_extension"`、Cookie 模式 `"web_session"`；Trae 为 `provider: "trae"`、`bucket.source: "playwright"`、`bucket.category: "included_allowance"`，响应还包含 `planName`、`planExpiresAt`、`windowUsage` 与 `packs[]`；Qoder CN 为 `provider: "qoder"`、`bucket.source: "playwright"`、`bucket.category: "included_allowance"`、`bucket.unit: "credits"`，响应还包含 `planName`、`nextRefreshAt`、`planQuota`、`resourceQuota`、`dedicatedQuota` 与 `packs[]`；Loomy 为 `provider: "loomy"`、`bucket.key: "loomy:points"`、`bucket.unit: "积分"`、`bucket.source: "web_session" | "playwright"`、`bucket.category: "included_allowance"`，`bucket.remaining` 为长期积分与今日可用积分之和（`limit` / `used` 为 `null`），响应还包含 `account`（昵称 / 脱敏手机号）、`permanentPoints`、`dailyPoints`、`dailyResetAt`、`dailyCheckIn`、`usage`（`todayPoints`、`yesterdayPoints`、`weekTotal`、`average`、`changePercent`、`days[]`）、`consumption`（`byPurpose[]`、`recent[]`）与 `credits`（`total`、`recent[]`）；DeepSeek 为 `provider: "deepseek"`、`bucket.category: "cash_balance"`、`bucket.unit: "CNY" | "USD"`、`bucket.source: "official_api"`，响应还包含 `isAvailable`、`balances[]`（total/granted/toppedUp）与 `primaryCurrency`。

## 目录结构

```text
.env.example                     环境变量示例
package.json                     依赖与 npm 脚本（Node >= 24）
src/
  index.ts                         启动入口：装配全部 Service / Collector 并启动 Fastify
  app.ts                           Fastify 应用、API、CORS、安全响应头与静态资源路由
  config.ts                        环境变量解析（.env.local → .env）
  core/
    types.ts                       统一额度桶 / 快照 / 状态封装类型
    errors.ts                      ProviderError 与错误码
  providers/deepseek/
    constants.ts                   官方余额接口地址、用量页链接、来源说明
    api-key.ts                     DeepSeek API Key 读取与格式规范化
    client.ts                      官方 GET /user/balance 客户端
    normalize.ts                   余额响应归一化为 cash_balance 快照
  providers/trae/
    constants.ts                   Trae 用量页、登录检查与权益/用量接口地址
    in-page.ts                     页面内 CheckLogin 与 Trae 权益/用量采集 JS 字符串
    normalize.ts                   权益包与用量窗口归一化为 Trae 快照
  providers/qoder/
    constants.ts                   Qoder CN 用量页与私有接口地址、来源说明
    cookie.ts                      手动 Cookie 读取、解析与会话检查（直连模式）
    client.ts                      Cookie 直连用量 / 订阅接口客户端
    in-page.ts                     页面内 Credits 用量与 userplan 采集 JS 字符串
    normalize.ts                   套餐/资源包额度归一化为 Qoder 快照
  providers/loomy/
    constants.ts                   Loomy 用量页、workspace 接口、功能/来源标签与来源说明
    cookie.ts                      手动 Cookie 读取、解析与 loomy_web_session 检查
    client.ts                      Cookie 直连积分 / 用量 / 消耗 / 积分明细客户端
    in-page.ts                     页面内 /api/workspace/* 采集 JS 字符串
    normalize.ts                   积分余额、7 天用量、消耗与积分入账归一化为 Loomy 快照
  providers/antdigital/
    constants.ts                   蚂蚁数科 MaaS 页面与接口地址、来源说明
    cookie.ts                      蚂蚁数科 Cookie 读取、解析与 Set-Cookie 校验
    client.ts                      Cookie 直连 userInfo / overview / packages 客户端
    normalize.ts                   Credits、套餐与账号归一化为蚂蚁数科快照
  providers/qiniu/
    constants.ts                   七牛云财务资源包页面与接口地址、来源说明
    cookie.ts                      七牛云 Cookie 读取、解析与 Set-Cookie 校验
    client.ts                      Cookie 直连资源包列表（分页）与当月用量客户端
    normalize.ts                   资源包、有效期与当月用量归一化为七牛云快照
  providers/ark/
    constants.ts                   火山方舟开通管理页、ListModelActivations 接口地址与来源说明
    cookie.ts                      火山方舟 Cookie 读取、解析、csrfToken 提取与 Set-Cookie 校验
    client.ts                      Cookie 直连 ListModelActivations 客户端（分页，X-Csrf-Token）
    normalize.ts                   模型免费推理 / 数据权限资源包与开通状态归一化为火山方舟快照
  providers/doubao-work/
    constants.ts                   豆包额度管理页与 overview 接口地址
    in-page.ts                     页面内豆包额度 overview 采集 JS 字符串
    normalize.ts                   套餐/赠送额度归一化为豆包工作快照
  providers/workbuddy/
    constants.ts                   固定接口地址、来源说明
    cookie.ts                      手动 Cookie 读取、格式化与会话检查
    client.ts                      服务端 HTTP 客户端（超时、401、业务错误）
    parse.ts                       响应包解包与 Accounts 列表提取
    normalize.ts                   汇总 + 批次归一化为统一额度快照
    ingest.ts                      校验扩展/Playwright 上报数据并归一化
    in-page.ts                     在 WorkBuddy 页面内执行采集的 JS 字符串
  services/
    cookie-file.ts                 看板粘贴 Cookie / API Key 的校验、落盘（权限 600）与删除
    quota-service.ts               缓存、优先快照、并发合并、失败降级
    deepseek-service.ts            DeepSeek 余额缓存、并发合并、失败降级
    trae-service.ts                Trae 最近一次采集快照与过期状态
    qoder-service.ts               Qoder CN 最近一次采集快照与过期状态
    doubao-work-service.ts         豆包工作最近一次采集快照与过期状态
    loomy-service.ts               Loomy 最近一次采集快照与过期状态
    antdigital-service.ts          蚂蚁数科 MaaS Playwright 快照优先槽位与 Cookie 结果缓存
    qiniu-service.ts               七牛云 Playwright 快照优先槽位与 Cookie 结果缓存
    ark-service.ts                 火山方舟 Playwright 快照优先槽位与 Cookie 结果缓存
    playwright-collector.ts        WorkBuddy Playwright 登录会话、二维码截图、定时采集
    trae-playwright-collector.ts   Trae Playwright 登录会话、二维码截图、定时采集
    qoder-playwright-collector.ts  Qoder CN Playwright 登录会话、二维码截图、定时采集
    doubao-work-playwright-collector.ts 豆包工作 Playwright 登录会话、二维码截图、定时采集
    loomy-playwright-collector.ts  Loomy Playwright 登录会话、登录页截图、定时采集（优先 Cookie 直连）
    antdigital-playwright-collector.ts 蚂蚁数科 MaaS 支付宝扫码会话、二维码截图、定时采集
    qiniu-playwright-collector.ts  七牛云微信扫码会话、二维码截图、定时采集
    ark-playwright-collector.ts    火山方舟抖音授权扫码会话、二维码截图、定时采集
extension/
  manifest.json                    Chromium / Firefox 通用 MV3 清单
  popup.html / popup.css / popup.js 扩展弹窗与页面内取数
  icons/                           扩展图标（16 / 48 / 128）
web/
  index.html / styles.css / app.js / theme-init.js / favicon.svg
                                   本地看板与静态资源（无需前端构建）
dist/                             npm run build 编译产物（被 .gitignore 忽略）
test/
  fixtures/                        合成测试数据（不含真实账户信息）
  *.test.ts                        Vitest 测试
docs/
  QuotaRadar-设计与架构.md           目标设计草案（非当前实现）
```

## 已知限制

- 依赖 WorkBuddy 网页未公开接口与字段名；若平台改版，可能出现 `UPSTREAM_INVALID_RESPONSE` / `UPSTREAM_BUSINESS_ERROR` 或扩展/Playwright 报错，需要更新映射。
- DeepSeek 使用官方余额接口，只提供余额（总余额/充值/赠金）与 `is_available`，不提供累计消费、Token 用量或分模型明细；多币种时主卡片默认展示 CNY（否则取第一个币种），其他币种仅作附注。
- Trae 个人版没有公开用量 API，使用 Playwright 在已登录用量页内采集（`Cloud-IDE-JWT` + Cookie），属于网页私有接口；登录二维码需用豆包 / 飞书 App 扫码，无法在本项目中改用微信扫码。
- Trae 近 30 天消耗来自 `query_user_usage_window`；若 Trae 调整该接口参数或权限，卡片仍会显示权益接口中的积分/套餐数据，并给出用量窗口缺失提示。
- 豆包工作额度来自豆包订阅 / 额度管理页的私有 `overview` 接口（需要登录 Cookie 与页面版本查询参数），不提供公开 API；接口参数或返回结构变化时可能出现 `DOUBAO_WORK_UPSTREAM_ERROR` / `DOUBAO_WORK_ERROR` 或部分数据缺失，请以官方额度管理页为准。
- Qoder CN 个人用量没有公开 API，使用 Playwright 在已登录账号用量页内调用 `/api/v2/me/usages/big_model_credits` 与 `/api/v1/me/userplan`（阿里云登录态 + `X-CSRF-TOKEN`）；接口调整后可能出现 `QODER_UPSTREAM_ERROR` / `QODER_ERROR` 或字段缺失，请以官方用量页为准。资源包接口只给聚合到期明细，`expires_at` 为 `9999-12-31` 的哨兵值不视为真实到期时间。
- Loomy 个人用量没有公开 API，使用 `/api/workspace/*` 下的网页私有接口（`loomy_web_session` Cookie）；接口调整后可能出现 `LOOMY_UPSTREAM_ERROR` / `LOOMY_ERROR` 或部分区块缺失。消耗构成与最近记录基于接口返回的最近 10 个会话与 10 条非会话消耗，并非全量历史；个人积分不含团队积分。登录方式为手机号 + 短信验证码，无头模式无法直接输入，推荐 Cookie 直连。
- 七牛云个人财务资源包与当月用量没有公开 API，使用 `portal.qiniu.com` 的网页私有接口（资源包列表与当月概览）；接口调整后可能出现 `QINIU_UPSTREAM_ERROR` / `QINIU_ERROR` 或字段缺失。资源包可能存在 `GB`、`万次` 等不同计量单位，看板主卡片只按一个主单位汇总，不会跨单位相加；当月用量与资源包实际状态请以七牛云控制台为准。无头模式只展示微信登录二维码，账号密码 / 短信验证码登录请设置 `PLAYWRIGHT_HEADLESS=false` 在有头窗口操作。
- 火山方舟模型开通管理与免费额度没有公开 API，使用 `console.volcengine.com` 的网页私有接口 `ListModelActivations`（需要登录 Cookie 与 `X-Csrf-Token`）；接口调整后可能出现 `ARK_UPSTREAM_*` / `ARK_ERROR` 或字段缺失。卡片汇总的是模型免费推理额度与数据权限资源包，不包含付费后付费账单；各模型额度独立计算，最终以火山方舟控制台为准。自动点击登录弹窗中的抖音图标依赖当前页面类名 `.logo_6519b.Douyin`，若页面改版请设置 `PLAYWRIGHT_HEADLESS=false` 在有头窗口手动点击抖音授权登录。
- 当前每个平台只支持单账户 / 单 API Key；WorkBuddy、Trae、Qoder CN、豆包工作、Loomy、蚂蚁数科 MaaS、七牛云与火山方舟各自使用独立 Playwright Profile。
- 成功快照只保存在内存，未持久化历史样本；服务重启后 Playwright 如有登录 Profile 会自动重新采集，扩展模式需要重新同步。
- 优先快照超过有效期未更新会标记为过期；扩展模式需要再次点击扩展同步，Playwright 模式按 `PLAYWRIGHT_POLL_SECONDS` 自动采集。
- Playwright 需要运行后端的环境安装 Chrome/Edge（`playwright-core` 不自带浏览器）；首次登录需要扫描二维码，二维码默认 8 分钟过期。
- Playwright 登录态保存在 `.secrets/workbuddy-profile/`，同一时间只能有一个后端实例使用该 Profile；若同一 Profile 被其他 Chrome 进程占用会启动失败。
- Playwright 采集需要临时启动 Chrome，即使做了轻量页面和内存参数优化，峰值内存仍由 Chrome 多进程基线决定（数百 MB 级）；扫码登录等待期间浏览器保持开启，占用更高。
- WorkBuddy 可能对无头浏览器或自动化环境有风控限制；如扫码登录成功但采集仍返回 401，请尝试 `PLAYWRIGHT_HEADLESS=false`（需要显示环境）或改用浏览器扩展。
- 积分批次最多取前 100 条（`PageSize=100`），普通个人账户通常足够。
- 页面中的到期时间按浏览器本地时区展示，服务端将 WorkBuddy 无时区时间视为北京时间（UTC+8）。
- 浏览器扩展在 Chrome/Edge 中以 Load unpacked 加载、在 Firefox 中以临时附加组件加载，均未上架应用商店；Firefox 长期使用需要自行签名。
- Firefox 需要 128 及以上版本（依赖 `scripting.executeScript` 的 `world: "MAIN"`）。若扩展弹窗提示找不到 WorkBuddy 页面，请把 WorkBuddy 标签页切到当前标签页后再点击扩展。

## 排错

| 现象 | 处理 |
| --- | --- |
| 页面提示 `NetworkError` / 「无法连接 QuotaRadar 本地服务」 | 后端没有运行，或页面是通过静态文件预览打开的。在项目根目录保持 `npm run dev` 运行，并通过 `http://127.0.0.1:3000` 访问 |
| 扩展提示「没有找到已打开的 WorkBuddy 页面」 | 先在浏览器打开并登录 `https://www.workbuddy.cn/profile/plans-usage`，再点击扩展图标 |
| 扩展提示 WorkBuddy 返回 401 | 在 WorkBuddy 页面确认能看到「套餐与用量」；必要时退出后重新登录，再刷新页面同步 |
| 扩展提示无法连接本机 QuotaRadar | 确认 `npm run dev` 正在运行，扩展里填写的地址与浏览器访问看板的地址一致；修改端口后需同步修改扩展设置 |
| Playwright 面板提示无法启动浏览器 | 运行后端的环境未找到 Chrome/Edge。安装 Google Chrome，或设置 `PLAYWRIGHT_CHANNEL=msedge` / `PLAYWRIGHT_EXECUTABLE_PATH` 后重启服务 |
| Playwright 面板一直显示「正在启动浏览器…」或登录后没有二维码截图 | 首次加载 WorkBuddy 登录页可能需要十几秒；若 30 秒后仍无二维码，点击「刷新二维码」。也可设置 `PLAYWRIGHT_HEADLESS=false` 直接在桌面窗口登录（需要显示环境） |
| Playwright 扫码后提示需要重新登录 / 401 | WorkBuddy 会话或风控可能拒绝当前环境。先在浏览器确认该账号能打开「套餐与用量」；再尝试有头模式 `PLAYWRIGHT_HEADLESS=false`，仍不行则使用浏览器扩展 |
| Playwright 提示浏览器 Profile 被占用 / 启动失败 | 同一 `.secrets/workbuddy-profile` 只能被一个后端实例使用，关闭其他运行 QuotaRadar 的进程或使用不同 `WORKBUDDY_PROFILE_DIR` |
| 看板提示「Playwright 采集数据已过期」或「浏览器扩展数据已过期」 | Playwright：点击右上角「刷新额度」或面板「立即采集」；扩展：打开 WorkBuddy 页面点击扩展图标重新同步 |
| DeepSeek 卡片提示「接入 DeepSeek 官方余额 API」 | 尚未配置 API Key：直接在 DeepSeek 接入页粘贴 `sk-...` 并点击「保存并检测」（也可以写入 `.secrets/deepseek.api_key` 或设置 `DEEPSEEK_API_KEY` 后点击「重新检测」） |
| DeepSeek 卡片提示 API Key 无效或已失效 | 看板会自动回到接入页。在 `platform.deepseek.com` 确认 Key 有效且账户可用，重新粘贴新的 Key 并「保存并检测」；旧 Key 可先点「清除凭据」清掉 |
| DeepSeek 卡片提示累计消费/用量看不到 | 官方余额 API 不提供这些数据，只能点击卡片底部的官方用量页面链接查看 `platform.deepseek.com/usage` |
| Trae 登录二维码无法显示 / 页面空白 | 首次从 Trae 首页跳转豆包登录需要几秒；点击「刷新二维码」。若仍空白，尝试 `PLAYWRIGHT_HEADLESS=false` 或检查 `api.trae.cn` / `accounts.doubao.com` 是否可访问 |
| Trae 扫码后提示登录成功但未获取到授权信息 | 页面尚未发出带 `Cloud-IDE-JWT` 的请求，刷新二维码重试；仍失败时用有头模式登录一次 |
| Trae 卡片提示「用量窗口接口暂不可用」 | `query_user_usage_window` 可能调整了参数或权限；积分与套餐仍会显示，详细用量请前往 `www.trae.cn/dashboard#usage` |
| Trae 登录态失效 | 在 Trae 标签页点击「清除凭据」清理旧浏览器会话后重新扫码，或直接点击「重新扫码登录」，使用豆包 / 飞书 App 重新扫码；若手机确认后显示「二维码获取失败」，可查看 `.secrets/trae-login-debug.log` 中 `qrconnect_response` / `qrconnect_transient` 的 `status` / `error_code` / `description`。如为 `error_code=7`（访问太频繁），后端会自动暂停轮询 5 秒并保留当前二维码，等待数十秒后再扫码；若出现 `auth_header_timeout` 则属于 Trae 页面授权头未捕获 |
| Qoder CN 登录页无法显示 / 页面空白 | 首次跳转阿里云登录页可能需要十几秒；点击「刷新登录页」。若仍空白，尝试 `PLAYWRIGHT_HEADLESS=false` 或检查 `qoder.com.cn` / `g.alicdn.com` / `o.alicdn.com` 是否可访问 |
| Qoder CN 无头模式无法输入账号密码 | 登录页截图只是展示，无法交互。推荐改用 Cookie 直连：从你自己浏览器已登录的用量页复制 Cookie，在看板 Qoder CN 标签页粘贴并点击「保存并采集」；或设置 `PLAYWRIGHT_HEADLESS=false` 在后端机器的可见窗口里登录 |
| Qoder CN 粘贴 Cookie 提示「复制的是 Set-Cookie 响应头」 | 复制到了 Response Headers。请在 Network 里选中返回 200 的请求，从 **Request Headers** 里复制完整 `Cookie` 再粘贴 |
| Qoder CN 提示 Cookie 已失效 / `QODER_AUTH_REQUIRED` | Cookie 会过期：看板会清空当前快照并回到登录/接入页。重新从已登录的 `qoder.com.cn/account/usage` 请求复制完整 Cookie（含 `qoder_csrf_token`），在原地粘贴「保存并采集」即可；也可以先点「清除凭据」 |
| 点击「清除凭据」后页面没有回到登录页 / 仍显示旧数据 | 正常应清理 Cookie / Key 文件、内存快照与登录标记并立即回到接入页；若接口失败页面会保留原数据并在卡片/面板提示错误，请查看服务日志后重试 |
| Qoder CN 卡片提示「订阅接口暂不可用」 | `/api/v1/me/userplan` 暂时失败，Credits 主余额与资源包仍正常显示；稍后点击「刷新额度」重试，方案名称与刷新日期以官方用量页为准 |
| Loomy 无头模式无法输入手机号 / 验证码 | 登录页截图无法交互。推荐改用 Cookie 直连：从已登录的 Loomy 浏览器或桌面端复制含 `loomy_web_session` 的 Cookie，在 Loomy 标签页粘贴并点击「保存并采集」；或设置 `PLAYWRIGHT_HEADLESS=false` 在后端机器的可见窗口里用手机号验证码登录 |
| Loomy 粘贴 Cookie 提示「缺少登录态 loomy_web_session」 | Cookie 不完整或复制到了 Response Headers。请在 Network 里选中返回 200 的 `loomy.xunfei.cn` 请求，从 **Request Headers** 复制完整 `Cookie`（至少包含 `loomy_web_session=...`）再粘贴 |
| Loomy 提示登录失效 / `LOOMY_AUTH_REQUIRED` | `loomy_web_session` 已过期：看板会回到登录/接入页。重新登录 Loomy 后复制新的 Cookie 值，原地粘贴「保存并采集」；也可以先点「清除凭据」或改走 Playwright 登录 |
| Loomy 卡片提示某区块「接口暂不可用」 | 个人资料、会话消耗、消耗记录或积分明细接口失败时仅隐藏对应区块并给出数据提示，积分余额与 7 天用量仍正常显示；稍后点击「刷新额度」重试 |
| 豆包工作登录二维码无法显示 / 页面空白 | 首次加载豆包登录页可能需要十几秒；点击「刷新二维码」。若仍空白，尝试 `PLAYWRIGHT_HEADLESS=false` 或检查 `www.doubao.com` / `accounts.doubao.com` 是否可访问 |
| 豆包工作提示「二维码失效」或扫码后未登录成功 | 二维码有效期约 60 秒，扫描后需要在手机上点击确认登录；若手机确认期间出现 `2156`/`2157` 服务繁忙，后端会保留当前二维码继续等待，此时请改用**已登录的抖音 App** 扫描同一张二维码完成身份验证（豆包账号通用）；若出现 `2046` 请在手机抖音 App 按提示完成安全验证。超时后后端会自动刷新二维码并更新面板。若仍失败，请查看 `.secrets/doubao-work-login-debug.log` 中 `qrconnect_response` / `qrconnect_transient` 的 `status` / `error_code` / `description`，并确认手机与电脑网络正常、时间准确；点击「刷新二维码」或「重新扫码登录」重试。如本机 Trae 已登录同一豆包账号，点击登录时会自动复用已有豆包登录态，无需扫码 |
| 豆包工作登录态失效 | 在豆包工作标签页点击「重新扫码登录」，使用豆包 / 飞书 App 重新扫码 |
| 豆包工作卡片提示接口异常或缺少批次明细 | 豆包额度管理页接口可能调整了参数或返回结构；重新扫码或稍后重试，并前往 `www.doubao.com/member/quota-management` 核对 |
| 七牛云登录页显示账号密码而不是二维码 | 无头模式会自动点击「微信登录」并等待 `img.qr_code_img` 二维码元素；若页面加载慢或改版，点击「刷新登录页」重试，或设置 `PLAYWRIGHT_HEADLESS=false` 在可见窗口手动登录 |
| 七牛云粘贴 Cookie 提示「Set-Cookie 响应头」 | 复制到了 Response Headers。请在 Network 里选中返回 200 的 `portal.qiniu.com` 请求，从 **Request Headers** 复制完整 `Cookie` 再粘贴 |
| 七牛云提示登录态失效 / `QINIU_AUTH_REQUIRED` | Cookie 已过期或扫码登录失效：看板会清空快照并回到登录/接入页。重新微信扫码登录，或从已登录控制台重新复制 Cookie 粘贴；也可先点击「清除凭据」清理旧会话 |
| 七牛云卡片提示「当月资源包用量暂不可用」 | `/respack/month-overview` 接口暂时失败，资源包余量与明细仍会显示；稍后点击右上角「刷新额度」重试，并在七牛云财务中心核对当月用量 |
| 火山方舟登录页未显示抖音授权二维码 | 后端会自动点击「登录」并在「其他登录方式」中点击抖音图标跳转 `open.douyin.com` 授权页；若页面加载慢或改版，点击「刷新登录页」重试，或设置 `PLAYWRIGHT_HEADLESS=false` 在可见窗口手动点击抖音授权登录 |
| 火山方舟粘贴 Cookie 提示缺少 `csrfToken` 或登录失效 / `ARK_AUTH_REQUIRED` | 请从已登录 `console.volcengine.com` 的 `ListModelActivations` 等接口 Request Headers 复制完整 `Cookie`（必须包含 `csrfToken`），不要复制 Response Headers；若登录态已过期，先重新抖音扫码登录或点「清除凭据」清理旧会话再粘贴 |
| 火山方舟卡片提示接口错误或额度为 0 | 接口路径为 `/api/top/ark/cn-beijing/2024-01-01/ListModelActivations`，需要有效登录 Cookie 与匹配的 `X-Csrf-Token`；若账号未开通模型或没有免费额度会显示 0 并列出模型开通状态，可点击卡片底部链接到控制台核对 |
| 手动 Cookie 提示「登录态无效或已失效」 | 确认 Cookie 来自返回 200 的 `get-user-resource-summary` 请求的 **Request Headers**，且包含 `session` / `session_2`；若浏览器页面正常但服务端仍返回 401，请改用 Playwright 或浏览器扩展 |
| 手动 Cookie 提示「Cookie 中缺少登录会话」 | 复制到了统计/路由 Cookie，请按“手动 Cookie”步骤重新复制完整请求 Cookie |

> 说明：WorkBuddy 在会话无效时会返回 401 `invalid_token`，并通过 `Set-Cookie: session=; ...; Path=/billing` 清空浏览器里的计费会话 Cookie。响应 Cookie 里的空值、1970 年过期项是清除指令，不是可用凭据。
