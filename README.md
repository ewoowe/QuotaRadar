# QuotaRadar 额度雷达

个人 AI 账户额度聚合看板：在本机一个页面里集中查看多个 AI 平台的积分、余额、资源包与用量，支持扫码登录、Cookie / API Key 直连、自动定时采集、平台独立开关、首页到期概览、明暗主题与凭据一键清除。

当前接入 **WorkBuddy**、**DeepSeek 开放平台**、**Trae CN**、**Qoder CN**、**Loomy（讯飞 Loomy）**、**豆包工作**、**蚂蚁数科 MaaS（Token Plan）**、**七牛云** 与 **火山方舟（Volcengine Ark）** 九个平台。项目采用本地优先的单进程模块化单体架构：TypeScript + Fastify 后端、原生 HTML / CSS / ES Modules 前端（无需前端构建），以及按需启动的本机 Chrome Playwright 浏览器采集。

> 本项目为个人自用的非官方集成工具，与各平台官方无关。除 DeepSeek 使用官方余额 API 外，其余平台均读取网页登录态下的私有接口，平台改版后可能失效。请仅在自己已登录的个人账户上使用，并自行评估各平台服务条款与风控规则。

## 支持平台

| 平台 | 取数方式 | 登录 / 凭据方式 | 主要展示内容 | 默认凭据位置 |
| --- | --- | --- | --- | --- |
| WorkBuddy | 网页私有计费接口 | Playwright 微信扫码（推荐）或 Cookie 直连 | 剩余 / 总额 / 已用积分、积分批次与到期时间 | `.secrets/workbuddy-profile/`、`.secrets/workbuddy.cookie` |
| DeepSeek | 官方余额 API | API Key | 总余额、充值余额、赠金余额、可用状态 | `.secrets/deepseek.api_key` |
| Trae CN | 网页私有用量接口（Cookie + `Cloud-IDE-JWT`） | Playwright 豆包 / 飞书扫码 | 积分与套餐、近 30 天消耗、仍有余额的积分包 | `.secrets/trae-profile/` |
| Qoder CN | 网页私有用量接口 | Cookie 直连（推荐）或 Playwright 阿里云登录 | Credits、套餐、加量 / 专属资源包与到期时间 | `.secrets/qoder.cookie`、`.secrets/qoder-profile/` |
| Loomy | 网页私有积分接口 | Cookie 直连（推荐）或 Playwright 手机号验证码登录 | 可用积分、近 7 天消耗、消耗构成与记录 | `.secrets/loomy.cookie`、`.secrets/loomy-profile/` |
| 豆包工作 | 网页私有额度接口 | Cookie 直连（推荐）或 Playwright 豆包 / 飞书扫码 | 可用点数、套餐 / 赠送构成、订阅与额度批次 | `.secrets/doubao-work.cookie`、`.secrets/doubao-work-profile/` |
| 蚂蚁数科 MaaS | 网页私有 Token Plan 接口 | 支付宝扫码（推荐）或 Cookie 直连 | 可用 Credits、总额 / 消耗、套餐包明细 | `.secrets/antdigital-profile/`、`.secrets/antdigital.cookie` |
| 七牛云 | 门户私有财务接口 | 微信扫码（推荐）或 Cookie 直连 | 资源包余量、有效期、当月用量与明细 | `.secrets/qiniu-profile/`、`.secrets/qiniu.cookie` |
| 火山方舟 | 控制台私有接口 | 抖音授权扫码（默认）或 Cookie 直连 | 模型开通状态、免费推理 / 数据权限额度与明细 | `.secrets/ark-profile/`、`.secrets/ark.cookie` |

主要特性：

- **首页概览**：默认首页汇总所有已启用平台的重要信息：顶部六张时间窗口指标卡分别显示今日到期（标签为今日周几）、明日到期（标签为明日周几）、三日到期（含今天共 3 天，标签为第 3 天周几）、本周内到期（至本周日，标签为剩余天数）、未来一周到期（含今天共 7 天）与本月内到期（标签为月底月/日）；「到期提醒」按今日 / 明日 / 三日 / 本周内 / 未来一周 / 本月内 / 更晚七个不重叠分区列出即将到期且仍有剩余的积分批次、积分包、资源包与套餐包（每条只列出一次）；「重置提醒」列出 Loomy 今日积分与 Qoder 套餐周期重置提醒；「平台状态与余额」按左侧平台列表相同顺序展示所有平台（含已关闭）的接入状态、当前余额与最近到期时间；点击任意条目或平台卡片可跳转到对应平台，右上角按钮变为「刷新全部额度」按顺序刷新全部已启用平台。
- **统一看板**：左侧顶部为首页概览入口，下方平台标签使用各平台官方原始图标；当前视图（`overview` 或平台 ID）保存在浏览器 `localStorage`，各平台页面复用同一套卡片、状态机、凭据表单与浏览器登录面板，平台差异由薄扩展提供。
- **两种采集方式**：支持 Playwright 扫码登录后的本机定时采集，也支持在页面粘贴 Cookie / API Key 后由后端直连查询；DeepSeek 仅使用官方 API Key。
- **平台独立开关**：左侧每个平台列表行内都有独立开关。侧栏按启用状态分为「已启动」与「未启动」两个分区，关闭的平台自动落入「未启动」分区。关闭后前台停止请求并取消在途请求，后端停止该平台定时采集，但已保存的凭据、浏览器 Profile 与登录态继续保留。
- **凭据清除与失效回退**：需要粘贴 Key / Cookie 的平台以及使用浏览器登录态的平台均提供「清除凭据」按钮；清除后后台删除本机凭据、登录标记、浏览器会话与内存快照并返回接入 / 登录页。Key / Cookie 失效或登录态过期时同样回到接入 / 登录页，不再展示旧账户数据。
- **明暗主题**：支持浅色、深色与跟随系统三种模式，默认跟随系统；在线 / 离线 / 同步状态点使用主题无关色，在三种主题下保持颜色一致。
- **本地优先**：默认只监听 `127.0.0.1`，凭据仅写入本机 `.secrets/` 目录，无数据库、无遥测、无外部上报。

## 快速开始

### 环境要求

- Node.js >= 24（启动脚本使用 Node 的 `--use-env-proxy` 参数，会遵循 shell 中的 `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`）。
- npm（项目提供 `package-lock.json`）。
- Google Chrome 或 Microsoft Edge：仅在启用 Playwright 浏览器采集的平台需要；`playwright-core` 不下载自带浏览器，使用系统已安装的浏览器。

### 安装与启动

```bash
npm install
cp .env.example .env
npm run dev
```

打开 <http://127.0.0.1:3000>。只做 DeepSeek 接入时无需安装浏览器依赖，直接在 DeepSeek 接入页粘贴 API Key 并点击「保存并检测」即可。

生产模式：

```bash
npm run build
npm run start:prod
```

> 直接执行 `node dist/index.js` 不会启用 `--use-env-proxy`，建议始终通过 npm 脚本启动。

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发模式（Node watch + tsx） |
| `npm run start` | 以 tsx 运行源码 |
| `npm run build` | TypeScript 编译到 `dist/` |
| `npm run start:prod` | 运行编译产物 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm test` | 运行 Vitest 全量测试 |
| `npm run test:watch` | 以 watch 模式运行测试 |

### 首次接入

1. 启动服务后打开看板默认进入「首页概览」，在左侧切换到目标平台标签按接入指引操作。
2. 按页面接入指引操作：使用扫码登录，或在输入框粘贴 Cookie / API Key 并点击保存按钮。DeepSeek、Qoder CN、Loomy、豆包工作推荐 Cookie / API Key 直连；WorkBuddy、Trae、蚂蚁数科、七牛云、火山方舟优先使用扫码登录。
3. 登录或保存成功后会自动采集一次，并在后台按间隔自动更新；平台页右上角「刷新额度」只刷新当前平台，首页概览的「刷新全部额度」会依次刷新全部已启用平台。
4. 需要更换凭据时点击页面上的「清除凭据」，清理完成后会回到接入 / 登录页，再粘贴或扫码即可。

各平台的详细接入步骤、权限要求与数据口径见下文「平台接入指南」。

## 界面与交互约定

- **首页概览**：默认视图，侧栏顶部入口与九个平台并列，选中状态同样存入 `localStorage`（`quota-radar:active-platform` 的 `overview` 值）。概览直接从各平台运行时最近一次成功快照聚合，不新增后端接口：顶部六张时间窗口指标卡均为从当前时刻起的累计计数——今日到期（今天内，标签显示今日周几）、明日到期（明天内，标签显示明日周几）、三日到期（含今天共 3 个自然日，标签显示第 3 天周几）、本周内到期（至本周日 23:59:59，标签显示到周末剩余天数，周日显示「今天截止」）、未来一周到期（含今天共 7 个自然日，标签「共 7 天」）、本月内到期（至本月最后一天，标签显示月底月/日，如「1 月 31 日」）；「到期提醒」使用七个不重叠分区按时间顺序列出每条到期项（今日 / 明日 / 三日 / 本周内 / 未来一周 / 本月内 / 更晚），每个条目只出现一次，分区标题复用对应时间窗口标签并注明不含上方已列出的更近日期，单分区最多展示 12 / 12 / 12 / 10 / 10 / 10 / 6 条，超出时提示前往平台查看完整明细；「重置提醒」列出 Loomy 今日可用积分重置与 Qoder 套餐 Credits 刷新；「平台状态与余额」展示所有平台（含已关闭）的接入状态、余额、最近到期/重置与最近同步时间，卡片顺序与左侧平台列表（启用/停用分区与拖拽排序后的实际顺序）保持一致，标题旁显示正常数与已启用数。点击任意到期条目、重置提醒或平台卡片都会切换到对应平台视图；在首页概览点击右上角「刷新全部额度」会按顺序刷新全部已启用平台。点击左侧具体平台标签时，顶部概览说明段落自动隐藏，只保留主标题，返回首页概览后恢复显示。
- **平台标签与分区**：侧栏顶部为首页概览入口，下方动态生成九个平台入口，选中状态存入 `localStorage`（`quota-radar:active-platform`）。平台按开关状态分为「已启动」与「未启动」两个分区并显示数量；切换平台不会中断已启用平台的后台同步，前端每 60 秒轮询一次已启用平台的额度接口。
- **平台开关**：左侧每个平台列表行内有独立开关，状态持久化在后端 `data/platform-settings.json`（可用 `PLATFORM_SETTINGS_FILE` 覆盖）。关闭后平台自动移入「未启动」分区，从轮询与后台自动采集中退出，页面显示「已关闭」且刷新按钮禁用；重新开启后立即恢复加载与定时采集并移入「已启动」分区末尾。
- **平台排序**：同一分区内可拖动平台行右侧手柄调整顺序（也支持聚焦手柄后用 `ArrowUp` / `ArrowDown` / `Home` / `End` 移动），顺序保存在浏览器 `localStorage`（`quota-radar:platform-order`，结构为 `{ "enabled": [...], "disabled": [...] }`）；跨分区拖拽不会生效，启用状态变化时自动迁移到对应分区。
- **凭据语义**：页面保存或清除凭据只影响当前平台。页面操作会在当前进程内覆盖同名环境变量，服务重启后仍以环境变量优先；凭据文件默认权限 `600`。
- **登录失效**：`auth_required` 状态下看板清空该平台旧快照与登录标记并回到接入 / 登录页；部分平台浏览器采集鉴权失败时状态转为 `expired` 并返回登录页，页面停止自动轮询。
- **主题**：顶栏「主题模式」菜单提供浅色、深色、跟随系统，选择保存在 `localStorage`（`quota-radar:theme`）；`theme-init.js` 在样式加载前应用主题，避免深色模式首屏闪白。
- **状态颜色**：在线 / 离线 / 同步等状态点统一使用 `--status-*` 颜色变量，不随浅色、深色或系统主题改变。

## 架构与实现

当前实现是本地优先的单进程模块化单体，没有数据库、任务队列、独立 Worker、SSE 或用户登录鉴权：

```text
用户本机浏览器
└─ 前端看板 web/（原生 HTML / CSS / ES Modules，无需构建）
     ├─ js/core/：通用壳、平台运行时、状态机、浏览器登录面板、卡片组件
     ├─ js/platforms/：9 个平台薄扩展（元数据 / 接口 / 文案 / 凭据表单 / 卡片渲染）
     └─ 每 60 秒轮询已启用平台；读取 /api/platforms 判断平台开关

单进程 Node.js + Fastify（默认 127.0.0.1:3000）
├─ src/index.ts / app.ts / config.ts：按 ProviderManifest 装配运行时、注册路由、解析环境变量
├─ src/core/：通用额度类型、错误、凭据源与凭据落盘、通用额度缓存服务、平台开关存储、日志控制
├─ src/browser/：通用 Playwright 生命周期引擎 ProviderPlaywrightCollector 与 Cookie Jar
└─ src/providers/registry.ts：9 个平台适配清单，驱动配置、运行时与 HTTP 路由
     └─ src/providers/<id>/：adapter.ts（窄适配清单）+ playwright.ts（浏览器窄钩子）
          + client / normalize / service / cookie / in-page 等平台实现

本地文件
├─ .secrets/：Cookie 文件、API Key 文件、Playwright Profile、登录标记、会话 Cookie 文件
└─ data/platform-settings.json：平台启用开关状态（已被 .gitignore 忽略）
```

### 通用架构与平台适配分离

- `ProviderManifest`（`src/providers/contracts.ts`）描述平台 ID、配置项、额度 / 刷新 / 凭据路由能力、浏览器状态与运行时工厂；`src/app.ts`、`src/config.ts`、`src/index.ts` 只按清单驱动，不包含平台分支。
- `src/core/` 与 `src/browser/` 不感知具体平台。平台差异收口在 `src/providers/<id>/adapter.ts` 与 `src/providers/<id>/playwright.ts` 的窄钩子中；
- 通用 `ProviderQuotaService` 负责缓存 TTL、Playwright 优先快照槽位、过期阈值、并发请求合并、错误降级与凭据失效处理。各平台 Service 继承它并注入客户端与归一化函数。
- 通用 `ProviderPlaywrightCollector` 负责持久化 Profile 启动、登录二维码 / 截图轮询、串行登录与采集、定时同步、停止 / 恢复自动同步，以及采集结束后关闭浏览器上下文。每个平台通过 `BrowserProviderAdapter` 提供入口 URL、登录等待钩子、页面采集逻辑与文案。
- 前端 `web/js/core/` 统一生成侧栏与面板、维护平台状态机并渲染卡片、接入页、登录失效页、扫码等待面板、凭据表单和清除凭据入口；`overview.js` 以纯函数从各平台快照聚合六个到期时间窗口的累计计数、七个不重叠明细分区、重置提醒与平台状态摘要；`platform-order.js` 以纯函数维护双分区顺序；`web/js/platforms/<id>.js` 只提供元数据、接口路径、文案、凭据字段与卡片明细渲染。

### 运行时行为

- **凭据优先级**：运行时页面覆盖 > 环境变量 > 凭据文件。`credential-source.ts` 统一读取，`credential-file.ts` 负责 `600` 权限落盘与删除。
- **快照与缓存**：所有额度接口返回统一封装 `{ status, snapshot, stale, cached, checkedAt, error }`。`status` 为 `ok`、`not_configured`、`auth_required` 或 `error`；`cached` 表示命中进程内缓存。
- **Playwright 优先快照**：浏览器采集成功后的快照进入优先槽位并覆盖 Cookie 查询结果；优先快照超过 `max(10 分钟, 2.5 × PLAYWRIGHT_POLL_SECONDS)` 未更新时标记 `stale: true`。Cookie 直连结果默认缓存 `QUOTA_CACHE_TTL_SECONDS`（60 秒），401 / 403 / 登录跳转等鉴权失败会清空缓存与快照并返回 `auth_required`。
- **来源标识**：`bucket.source` 区分 `playwright`、`web_session`（手动 Cookie）与 `official_api`（DeepSeek），`bucket.confidence` 表示原值或推算程度。通用类型在 `src/core/types.ts`（`QuotaBucket`、`QuotaEnvelope` 等），各平台快照类型在 `src/providers/<id>/types.ts`。
- **进程生命周期**：成功快照只保存在内存。启动时按已启用平台恢复自动同步：Playwright 平台若已有 Profile 与登录标记会先采集一次；禁用平台不会启动定时采集。服务退出时优雅关闭浏览器上下文并停止定时器。
- **浏览器按需启动**：定时与手动采集按需启动 Chrome，采集完成立即 `context.close()`；等待扫码期间浏览器保持打开。同一 Profile 不能被多个 Chrome 进程同时使用。
- **日志**：`ProductionLogController` 关闭 Fastify 逐请求访问、404 与重复监听日志，只输出启动就绪（监听地址、启用 / 关闭平台列表）、优雅关闭以及 500 请求错误（方法、路径、错误名与消息）；不记录 Cookie、Authorization、Set-Cookie、凭据路径或二维码内容。`LOG_LEVEL=info` 输出全部生产日志，`warn` 仅错误，`silent` 关闭运行日志。
- **安全边界**：静态资源使用 `web/` 白名单并下发 CSP、`X-Content-Type-Options`、`Referrer-Policy` 等响应头；`/api/` 响应设置 `cache-control: no-store`。服务没有鉴权，只应监听本机回环地址。

### 通用数据流

```text
浏览器看板
  └─ GET /api/<platform>/quota 或 POST 刷新 / 同步
       ├─ Cookie / API Key 直连：读取凭据源 → Node fetch 官方或网页接口
       │    → normalize 归一化 → ProviderQuotaService 缓存与状态处理
       └─ Playwright：ProviderPlaywrightCollector 启动持久化 Chrome
            → 页面登录 / 页面内取数 → normalize 归一化 → acceptSnapshot 优先快照
       └─ 返回统一 QuotaEnvelope → 通用卡片与平台明细渲染
```

## 平台接入指南

### WorkBuddy

WorkBuddy 的「套餐与用量」页面使用未公开的网页计费接口，官方目前没有面向个人账户的额度查询 API。提供两种接入方式：

- **Playwright 浏览器采集（推荐）**：点击「启动 WorkBuddy 扫码登录」，后端启动真实 Chrome 打开登录页并在看板展示微信二维码；登录成功后自动采集积分、批次与到期信息，登录态持久化在 `.secrets/workbuddy-profile/`、登录标记与会话 Cookie 文件（`.secrets/workbuddy-playwright-cookies.json`，权限 600），之后按 `PLAYWRIGHT_POLL_SECONDS` 自动采集。
- **手动 Cookie（备用）**：服务端直接调用计费接口；若运行环境与浏览器网络不一致，可能被 WorkBuddy 拒绝（401）。如果浏览器能正常打开页面但服务端使用同一份 Cookie 返回 `401 invalid_token`，请改用 Playwright 方式。

Playwright 浏览器采集只调用 WorkBuddy 网页使用的三个接口（均为网页内部接口，非公开 API）：

- `POST /billing/meter/get-user-resource-summary`
- `POST /billing/meter/get-user-resource-free-packages`
- `POST /billing/meter/get-user-resource-paid-packages`

采集同步会在官方页面地址返回极简同源空 HTML，只执行以上接口请求，不加载完整 SPA、图片、字体或监控脚本；采集结束后立即关闭上下文。

#### WorkBuddy 手动 Cookie（备用）

1. 打开 <https://www.workbuddy.cn/profile/plans-usage> 并登录。
2. 打开浏览器开发者工具 Network，筛选 `get-user-resource-summary`，找到状态码 200 的请求。
3. 从该请求的 **Request Headers** 复制完整 `Cookie`（必须包含 `session=...` 与 `session_2=...`）。不要复制 Response Headers 或响应 Cookie 里空值、1970 年过期的 `session`，那是服务端清除会话的指令。
4. 在看板 WorkBuddy 接入页粘贴 Cookie 并点击「保存并采集」；后端校验后写入 `.secrets/workbuddy.cookie`（权限 600）并立即查询。也可以手动写入文件或设置 `WORKBUDDY_COOKIE`：

```text
Cookie: session=...; session_2=...; uid=...
```

也可以省略 `Cookie:` 前缀，或把每对 `key=value` 写在一行。服务端每次查询都会重新读取文件，更新后无需重启。Cookie 无效或过期时页面会回到接入 / 登录页；点「清除凭据」会删除 Cookie 文件、运行时覆盖、内存快照、登录标记与 WorkBuddy Playwright 会话并返回接入页。保存新 Cookie 时会先清理旧 Playwright 登录态，避免旧会话覆盖新凭据。若设置了环境变量，页面保存或清除后在当前进程内以页面操作为准，服务重启后恢复环境变量优先。

```bash
mkdir -p .secrets && chmod 700 .secrets
chmod 600 .secrets/workbuddy.cookie
```

### DeepSeek

DeepSeek 使用官方公开余额接口 `GET https://api.deepseek.com/user/balance`，使用 API Key（`Authorization: Bearer`）读取，不需要浏览器或 Playwright。

- 在 <https://platform.deepseek.com/api_keys> 创建 API Key，可在看板 DeepSeek 标签页粘贴并点击「保存并检测」；后端写入 `.secrets/deepseek.api_key`（权限 600）并立即查询。也可以写入该文件或设置 `DEEPSEEK_API_KEY`。
- API Key 无效或失效时返回接入页，可重新粘贴；点击「清除凭据」会删除 Key 文件、运行时覆盖与余额缓存并返回接入页。设置了环境变量时，页面保存或清除在当前进程内优先，重启后恢复环境变量优先。
- 展示 `is_available`、总余额、未过期赠金与充值余额；多币种时主卡片默认优先 CNY，其他币种在附注展示。
- 限制：官方 API 只提供余额，不提供累计消费、Token 用量、分模型或按 API Key 的明细；这些数据需前往 <https://platform.deepseek.com/usage> 查看。

### Trae CN

Trae 企业版 OpenAPI 仅面向企业旗舰版管理员，个人版用量页 `https://www.trae.cn/dashboard#usage` 没有公开 API，因此使用 Playwright 网页采集：

- 点击「启动 Trae 扫码登录」，后端打开用量页并展示豆包 / 飞书 App 登录二维码，扫码成功后自动采集一次。
- 登录态保存在 `.secrets/trae-profile/`（含登录标记与会话 Cookie 文件，权限 600）。用量接口除 Cookie 外还需要页面请求头 `Cloud-IDE-JWT`，因此不提供 Cookie 直连方式。
- 页面提供「清除凭据」按钮，会清理 Profile、登录标记、会话 Cookie 文件、二维码截图与内存快照并返回扫码登录页。登录态失效（`TRAE_AUTH_REQUIRED`）时会清空旧快照与登录标记并回到登录页，避免继续展示旧账户数据。
- 展示剩余 / 总 / 已用积分、当前套餐与到期时间、近 30 天消耗（`query_user_usage_window`）以及积分包列表（`user_current_entitlement_list`）。已用完或已失效（`ent_status=2`）的积分包不展示；失效包跳过且不计入额度汇总，已用完包仅计入总额 / 已用汇总、不进入展示列表。
- 限制：采集依赖网页私有接口，可能随平台改版失效；近 30 天用量接口失败时仍显示权益数据并给出提示；详细明细以官方用量页为准。

### Qoder CN

Qoder CN 个人版没有公开的个人用量 API，官网账号用量页 `https://qoder.com.cn/account/usage` 使用阿里云登录态与页面 `window.csrfToken`。推荐使用 Cookie 直连，Playwright 作为备用：

- **Cookie 直连（推荐，无需浏览器）**：在 Qoder CN 接入页粘贴完整 Cookie 并点击「保存并采集」，后端校验（识别 Set-Cookie 误复制与空值）后写入 `.secrets/qoder.cookie`（权限 600）并立即采集；也可写入文件或设置 `QODER_COOKIE`。后端使用 Node `fetch` 调用 `GET /api/v2/me/usages/big_model_credits`（携带 `X-CSRF-TOKEN`，取自 `qoder_csrf_token` Cookie）与 `GET /api/v1/me/userplan`（套餐名称与下次刷新日期），全程不启动 Chrome。
- **Playwright 登录（备用）**：无 Cookie 时点击「启动 Qoder CN 登录」，后端打开用量页并跳转阿里云登录页；已有 Cookie 时会先导入浏览器 Profile 再尝试采集，导入失败回退到登录页截图轮询。无头模式只能展示登录页截图，无法在截图中输入账号密码；需要页面内登录时设置 `PLAYWRIGHT_HEADLESS=false` 在运行后端那台机器的可见窗口操作。
- 登录态保存在 `.secrets/qoder-profile/`；登录标记文件为 `.secrets/qoder-playwright-session.json`。Cookie 无效或过期时返回 `QODER_AUTH_REQUIRED`，清空快照与登录标记并回到接入 / 登录页。「清除凭据」会删除 Cookie 文件、运行时覆盖、内存快照、登录标记与 Qoder CN Playwright Profile。
- 展示总 Credits（剩余 / 已用 / 总额）、套餐 Credits、加量资源包与专属资源包分组及到期明细；`expires_at` 为 `9999-12-31` 的哨兵值视为未返回到期时间。
- 限制：网页私有接口可能随平台改版失效；订阅接口失败时仍保留 Credits 数据并提示；详细用量以官方用量页为准。

### Loomy（讯飞 Loomy）

Loomy 个人用量页 `https://loomy.xunfei.cn/profile/usage` 没有公开 API，QuotaRadar 读取同一套网页接口展示个人积分：

- **Cookie 直连（推荐，无需浏览器）**：在 Loomy 接入页粘贴完整 Cookie（必须包含 `loomy_web_session`）并点击「保存并采集」，后端校验后写入 `.secrets/loomy.cookie`（权限 600）并立即采集；也可写入文件或设置 `LOOMY_COOKIE`。Cookie 无效或过期时返回 `LOOMY_AUTH_REQUIRED`，清空快照与登录标记并回到接入 / 登录页。
- **Playwright 登录（备用）**：点击「启动 Loomy 登录」，后端打开用量页并跳转登录页。登录方式为手机号 + 短信验证码，无头模式只能展示登录页截图，无法在截图中输入手机号；需要页面内登录时设置 `PLAYWRIGHT_HEADLESS=false` 在运行后端那台机器的可见窗口操作。
- 登录态保存在 `.secrets/loomy-profile/`（登录标记 `.secrets/loomy-playwright-session.json`）或 `.secrets/loomy.cookie`。页面「清除凭据」统一删除 Cookie、运行时覆盖、Profile、登录标记与内存快照并返回接入页。
- 取数接口均为 `https://loomy.xunfei.cn/api/workspace` 下的网页私有接口（除账号接口外附带 `x-loomy-expected-user-id`）：
  - `GET /auth/me`、`GET /auth/profile`：当前用户与昵称；
  - `GET /auth/points-summary`：长期积分、今日可用积分、每日签到状态与重置时间；
  - `GET /points/usage`：近 7 天每日消耗、合计、今日 / 昨日 / 日均与较昨日变化；
  - `GET /points/consumption?pageNo=1&pageSize=10&view=chat|other`：最近会话与其他消耗；
  - `GET /points/records?pageNo=1&pageSize=10&direction=credit`：最近积分入账（`ledgerId` 重复项去重）。
- 个人资料、消耗记录或积分明细接口失败时只影响对应区块并给出数据提示，积分余额与 7 天用量仍正常显示。当前仅展示个人积分，不包含团队积分；消耗构成基于最近 10 个会话与 10 条其他消耗，并非全量历史。

### 豆包工作

豆包工作 / 豆包订阅的额度管理页 `https://www.doubao.com/member/quota-management` 没有公开 API，支持 Cookie 直连与 Playwright 扫码登录两种方式：

- **Cookie 直连（推荐）**：在豆包工作接入页粘贴 Cookie 并点击「保存并采集」，后端校验（需包含 `sessionid` / `sessionid_ss` / `sid_tt` / `sid_guard`，识别 Set-Cookie 误复制）后写入 `.secrets/doubao-work.cookie`（权限 600）并直接调用 `POST /alice/commerce/sale/subscription/overview/` 采集，无需启动 Chrome；也可写入文件或设置 `DOUBAO_WORK_COOKIE`。Cookie 无效或过期时清空快照与登录标记并回到接入 / 登录页；点击「清除凭据」会删除 Cookie 文件、运行时覆盖、内存快照、登录标记与豆包工作自己的 Playwright 会话（不影响 Trae Profile）。
- **Playwright 扫码登录（无 Cookie 时）**：点击「启动豆包工作扫码登录」，后端打开额度管理页展示豆包 / 飞书 App 登录二维码，扫码后在手机上确认登录即可采集。二维码约 60 秒自动刷新；若手机确认期间返回 `2156` / `2157`（服务繁忙）或 `2046`（账号安全验证），后端会保留当前二维码继续轮询并在面板提示，此时可改用已登录的抖音 App 扫描同一张二维码完成验证。
- **复用豆包 SSO**：若本机通过 Trae 登录过同一豆包账号，首次启动豆包工作登录时会优先复用 `TRAE_PROFILE_DIR` 中的豆包登录态（复制到独立的 `DOUBAO_WORK_PROFILE_DIR`）；切换账号时点击「重新登录」清除当前 Profile 后重新扫码。
- 登录态保存在 `.secrets/doubao-work-profile/`（登录标记 `.secrets/doubao-work-playwright-session.json`），`DOUBAO_WORK_PROFILE_DIR` 可单独指定目录。每次启动扫码登录会覆盖写入 `.secrets/doubao-work-login-debug.log`（记录二维码状态与错误码，不含 Cookie、Token 或二维码图片）。
- 展示可用点数（套餐 + 赠送）、套餐 / 赠送构成、当前订阅名称与到期时间，以及按到期时间排序的额度批次（支持加载更多）。
- 扫码确认持续被风控拦截时，可设置 `DOUBAO_WORK_HEADLESS=false` 在运行后端那台机器的桌面环境打开可见 Chrome 窗口完成登录；有头模式仅影响豆包工作，其他平台仍按 `PLAYWRIGHT_HEADLESS` 运行。同一 Profile 同时只能被一个 Chrome 进程使用，登录窗口打开期间不要重复点击「立即采集」或再次启动登录。

### 蚂蚁数科 MaaS

蚂蚁数科 MaaS 的 `https://maas.antdigital.com/console/token-plan-agent`（「我的订阅」→ Token Plan for Agent）没有面向个人账户的公开额度 API，支持支付宝扫码登录与 Cookie 直连：

- **支付宝扫码登录（推荐）**：点击「启动蚂蚁数科扫码登录」，后端用 Playwright 打开 Token Plan 页面，未登录时跳转到数字科技统一登录页（`cloudauth.cloud.alipay.com`），看板截取并展示二维码；用支付宝 App 扫码确认后自动采集，登录态持久化到 `.secrets/antdigital-profile/`、登录标记与会话 Cookie 文件 `.secrets/antdigital-playwright-cookies.json`（权限 600）。等待登录时可刷新登录页或取消登录；超时或会话失效会回到登录 / 接入页。需要账密或手机号登录时设置 `PLAYWRIGHT_HEADLESS=false` 在可见窗口切换方式。
- **Cookie 直连（备用）**：在蚂蚁数科接入页粘贴完整 Cookie 并点击「保存并采集」，后端先清理旧 Playwright 会话，再校验（拒绝 Set-Cookie 响应头与空内容）并写入 `.secrets/antdigital.cookie`（权限 600），随后依次调用 `GET /onexapi/common/spi/userInfo`、`GET /api/v1/tenants/{tenantId}/credit/plan/overview` 与 `GET /api/v1/tenants/{tenantId}/credit/plan/packages`；也可写入文件或设置 `ANTDIGITAL_COOKIE`。
- 展示可用 Credits、总额度、累计 / 本月消耗、生效套餐数量以及套餐包明细（总量、已用、剩余、有效期、来源、扣减状态）。
- Cookie 无效或登录态过期时返回 `ANTDIGITAL_AUTH_REQUIRED`；Playwright 鉴权失败时清空快照、登录标记与 Profile 登录状态并返回 `expired`。看板都会回到登录 / 接入页并停止自动轮询。「清除凭据」会删除 Cookie 文件、运行时覆盖、Profile、登录标记、会话 Cookie 文件与内存快照。
- 限制：相关接口属于网页私有接口，可能随平台改版失效，请以官方页面为准。

### 七牛云

七牛云控制台财务中心资源包管理页 `https://portal.qiniu.com/financial/orders/respack-mgr/all` 没有面向个人账户的公开额度 API，支持微信扫码登录与 Cookie 直连：

- **微信扫码登录（推荐）**：点击「启动七牛云扫码登录」，后端打开资源包管理页，未登录时依次跳转门户 `/signin` 与七牛云 SSO 登录页（`sso.qiniu.com`）。无头模式会自动点击「微信登录」并把 `img.qr_code_img` 二维码截到看板；用微信扫码确认后自动采集，登录态持久化到 `.secrets/qiniu-profile/`、登录标记与会话 Cookie 文件 `.secrets/qiniu-playwright-cookies.json`（权限 600）。需要账号密码 / 短信验证码登录时设置 `PLAYWRIGHT_HEADLESS=false` 在有头窗口操作。
- **Cookie 直连（备用）**：在七牛云接入页粘贴完整 Cookie 并点击「保存并采集」，后端先清理旧 Playwright 会话，再校验（拒绝 Set-Cookie 响应头与空内容）并写入 `.secrets/qiniu.cookie`（权限 600），随后调用 `POST /api/proxy/finance/janus/api/proxy/respack/v1/respack/list`（`page_size=100`，最多翻 10 页）与 `GET /api/proxy/finance/janus/api/proxy/respack/v1/respack/month-overview`；也可写入文件或设置 `QINIU_COOKIE`。
- 主卡片从有效资源包（使用中 / 未开始）中选取数量最多的计量单位（如 `GB`、`万次`）汇总总量、已用与剩余，不会跨单位直接相加；存在多个单位时给出数据提示。已用完 / 已过期资源包不计入主卡片，但保留在资源包明细中。当月用量接口失败时只影响对应区块并提示。
- 展示有效资源包余量、资源包数量与 30 天内到期提醒、当月用量（累计结余 / 本月已用 / 本月剩余）与资源包明细（名称、状态、类型、区域、可用时段、有效期、分配方式、订单号、总量 / 已用 / 剩余）。
- Cookie 无效或过期时返回 `QINIU_AUTH_REQUIRED`；Playwright 鉴权失败时清空快照、登录标记与 Profile 登录状态并返回 `expired`，看板回到登录 / 接入页。「清除凭据」会删除 Cookie 文件、运行时覆盖、Profile、登录标记、会话 Cookie 文件与内存快照。

### 火山方舟

火山方舟控制台开通管理页 `https://console.volcengine.com/ark/region:cn-beijing/openManagement?LLM=%7B%7D&advancedActiveKey=model` 没有面向个人账户的公开额度 API，默认使用抖音授权扫码登录，也支持 Cookie 直连：

- **抖音授权扫码登录（默认）**：点击「启动火山方舟扫码登录」，后端打开开通管理页。未登录时自动点击「登录」并在「其他登录方式」中选择抖音图标，跳转到 `open.douyin.com/platform/oauth/pc/auth` 授权页，把二维码截到看板；抖音 App 扫码确认后页面回调控制台并自动调用 `ListModelActivations` 采集。登录态持久化到 `.secrets/ark-profile/`、登录标记与会话 Cookie 文件 `.secrets/ark-playwright-cookies.json`（权限 600，包含 `.volcengine.com` 域的 `csrfToken` 会话 Cookie）。
- **Cookie 直连（备用）**：在火山方舟接入页粘贴完整 Cookie 并点击「保存并采集」，后端先清理旧 Playwright 会话，再校验（拒绝 Set-Cookie 响应头、空内容与缺少 `csrfToken`）并写入 `.secrets/ark.cookie`（权限 600），随后调用 `POST /api/top/ark/cn-beijing/2024-01-01/ListModelActivations`（`PageSize=100` 自动分页），并把 Cookie 中的 `csrfToken` 同步到 `X-Csrf-Token` 请求头；也可写入文件或设置 `ARK_COOKIE`，但必须包含 `csrfToken`。
- 展示可用免费推理额度汇总、免费总额度 / 已消耗 / 已过期回收、已开通模型数，以及模型免费推理额度、数据权限资源包、已用与剩余 tokens 和开通状态。额度按各模型 `InferenceFreeUsage` / `InitialInferenceFreeUsage` 与 `ResourcePackItems` / `FreeResourcePackItems` 汇总，免费剩余为 `Total - Consumed - Reclaimed`；各模型额度独立计算，最终以控制台为准。
- Cookie 无效、缺少 `csrfToken`、登录态过期或接口返回 401 / `NotLogin` / `InvalidCSRFToken` / 登录跳转时返回 `ARK_AUTH_REQUIRED`；Playwright 鉴权失败时清空快照、登录标记、会话 Cookie 文件与 Profile 登录状态并返回 `expired`，看板回到登录 / 接入页。「清除凭据」会删除 Cookie 文件、运行时覆盖、Profile、登录标记、会话 Cookie 文件与内存快照。
- 限制：自动点击抖音登录弹窗依赖页面类名 `.logo_6519b.Douyin`，页面改版时可能失败，可设置 `PLAYWRIGHT_HEADLESS=false` 在有头窗口手动点击抖音授权登录。

所有 Playwright 平台共用全局配置 `PLAYWRIGHT_CHANNEL`、`PLAYWRIGHT_EXECUTABLE_PATH`、`PLAYWRIGHT_HEADLESS`、`PLAYWRIGHT_POLL_SECONDS`、`PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS`，各自的 Profile 目录可通过平台专属 `*_PROFILE_DIR` 覆盖。登录二维码 / 登录页截图默认等待超时 8 分钟；`PLAYWRIGHT_POLL_SECONDS=0` 可关闭定时采集，只保留手动采集。

## 配置项

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址；本地使用不要改成 `0.0.0.0` |
| `PORT` | `3000` | 监听端口 |
| `LOG_LEVEL` | `info` | 运行日志级别；`info` 输出启动就绪、关闭与 500 错误，`warn` 仅错误，`silent` 关闭运行日志 |
| `QUOTA_CACHE_TTL_SECONDS` | `60` | Cookie / API 查询成功结果的缓存秒数；Playwright 优先快照不受影响 |
| `PLATFORM_SETTINGS_FILE` | `data/platform-settings.json` | 平台开关持久化文件路径 |
| `WORKBUDDY_COOKIE_FILE` | `.secrets/workbuddy.cookie` | WorkBuddy 手动 Cookie 文件路径 |
| `WORKBUDDY_COOKIE` | 无 | 直接提供 WorkBuddy Cookie；优先于文件（页面操作当前进程内覆盖） |
| `WORKBUDDY_PROFILE_DIR` | `.secrets/workbuddy-profile` | WorkBuddy Playwright 持久化 Profile 目录 |
| `DEEPSEEK_API_KEY_FILE` | `.secrets/deepseek.api_key` | DeepSeek API Key 文件路径 |
| `DEEPSEEK_API_KEY` | 无 | 直接提供 DeepSeek API Key；优先于文件（页面操作当前进程内覆盖） |
| `TRAE_PROFILE_DIR` | `.secrets/trae-profile` | Trae Playwright 持久化 Profile 目录 |
| `QODER_PROFILE_DIR` | `.secrets/qoder-profile` | Qoder CN Playwright 持久化 Profile 目录 |
| `QODER_COOKIE_FILE` | `.secrets/qoder.cookie` | Qoder CN 手动 Cookie 文件路径 |
| `QODER_COOKIE` | 无 | 直接提供 Qoder CN Cookie；优先于文件（页面操作当前进程内覆盖） |
| `LOOMY_PROFILE_DIR` | `.secrets/loomy-profile` | Loomy Playwright 持久化 Profile 目录 |
| `LOOMY_COOKIE_FILE` | `.secrets/loomy.cookie` | Loomy 手动 Cookie 文件路径（需包含 `loomy_web_session`） |
| `LOOMY_COOKIE` | 无 | 直接提供 Loomy Cookie；优先于文件（页面操作当前进程内覆盖） |
| `DOUBAO_WORK_PROFILE_DIR` | `.secrets/doubao-work-profile` | 豆包工作 Playwright 持久化 Profile 目录 |
| `DOUBAO_WORK_HEADLESS` | 同 `PLAYWRIGHT_HEADLESS` | 豆包工作单独控制是否无头；`false` 打开可见 Chrome 窗口 |
| `DOUBAO_WORK_COOKIE_FILE` | `.secrets/doubao-work.cookie` | 豆包工作手动 Cookie 文件路径 |
| `DOUBAO_WORK_COOKIE` | 无 | 直接提供豆包工作 Cookie；优先于文件（页面操作当前进程内覆盖） |
| `ANTDIGITAL_PROFILE_DIR` | `.secrets/antdigital-profile` | 蚂蚁数科 MaaS Playwright 持久化 Profile 目录 |
| `ANTDIGITAL_COOKIE_FILE` | `.secrets/antdigital.cookie` | 蚂蚁数科 MaaS 手动 Cookie 文件路径 |
| `ANTDIGITAL_COOKIE` | 无 | 直接提供蚂蚁数科 MaaS Cookie；优先于文件（页面操作当前进程内覆盖） |
| `QINIU_PROFILE_DIR` | `.secrets/qiniu-profile` | 七牛云 Playwright 持久化 Profile 目录 |
| `QINIU_COOKIE_FILE` | `.secrets/qiniu.cookie` | 七牛云手动 Cookie 文件路径 |
| `QINIU_COOKIE` | 无 | 直接提供七牛云 Cookie；优先于文件（页面操作当前进程内覆盖） |
| `ARK_PROFILE_DIR` | `.secrets/ark-profile` | 火山方舟 Playwright 持久化 Profile 目录 |
| `ARK_COOKIE_FILE` | `.secrets/ark.cookie` | 火山方舟手动 Cookie 文件路径（需包含 `csrfToken`） |
| `ARK_COOKIE` | 无 | 直接提供火山方舟 Cookie；优先于文件（页面操作当前进程内覆盖） |
| `PLAYWRIGHT_CHANNEL` | `chrome` | playwright-core 使用的浏览器通道，可设为 `msedge` |
| `PLAYWRIGHT_EXECUTABLE_PATH` | 无 | 直接指定 Chrome / Chromium 可执行文件；设置后忽略 `PLAYWRIGHT_CHANNEL` |
| `PLAYWRIGHT_HEADLESS` | `true` | `true` 为无头模式（二维码显示在看板）；`false` 打开可见浏览器窗口 |
| `PLAYWRIGHT_POLL_SECONDS` | `300` | Playwright 自动采集间隔秒数；`0` 关闭定时采集 |
| `PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS` | `480` | 等待扫码登录的超时秒数，范围 60–3600 |

启动时按顺序读取 `.env.local`、`.env`（`src/config.ts`），优先级为：shell 环境变量 > `.env.local` > `.env`。`.env`、`.env.local`、`.secrets/` 与 `data/` 均已在 `.gitignore` 中。可参考 `.env.example` 了解各平台凭据与采集说明。

## API

所有平台路由由 `ProviderManifest` 通用注册，路径与能力如下。

### 通用接口

| 方法与路径 | 说明 |
| --- | --- |
| `GET /healthz` | 健康检查 |
| `GET /api/platforms` | 读取九个平台的启用开关状态 `{ "platforms": { "<id>": true } }` |
| `PUT /api/platforms/:id` | 设置指定平台开关，请求体 `{ "enabled": false }`；关闭停止后台定时采集，开启恢复，凭据与登录态保留 |

### 平台额度与凭据路由

| 平台 id | 额度读取 | 强制刷新 | 凭据保存 / 清除 | 浏览器接口前缀 |
| --- | --- | --- | --- | --- |
| `workbuddy` | `GET /api/quota` | `POST /api/quota/refresh` | `POST` / `DELETE /api/workbuddy/cookie` | `/api/workbuddy/playwright` |
| `deepseek` | `GET /api/deepseek/quota` | `POST /api/deepseek/refresh` | `POST` / `DELETE /api/deepseek/key` | 无 |
| `trae` | `GET /api/trae/quota` | `POST /api/trae/playwright/sync` | `DELETE /api/trae/credentials` | `/api/trae/playwright` |
| `qoder` | `GET /api/qoder/quota` | `POST /api/qoder/playwright/sync` | `POST` / `DELETE /api/qoder/cookie` | `/api/qoder/playwright` |
| `loomy` | `GET /api/loomy/quota` | `POST /api/loomy/playwright/sync` | `POST` / `DELETE /api/loomy/cookie` | `/api/loomy/playwright` |
| `doubao-work` | `GET /api/doubao-work/quota` | `POST /api/doubao-work/playwright/sync` | `POST` / `DELETE /api/doubao-work/cookie` | `/api/doubao-work/playwright` |
| `antdigital` | `GET /api/antdigital/quota` | `POST /api/antdigital/refresh` | `POST` / `DELETE /api/antdigital/cookie` | `/api/antdigital/playwright` |
| `qiniu` | `GET /api/qiniu/quota` | `POST /api/qiniu/refresh` | `POST` / `DELETE /api/qiniu/cookie` | `/api/qiniu/playwright` |
| `ark` | `GET /api/ark/quota` | `POST /api/ark/refresh` | `POST` / `DELETE /api/ark/cookie` | `/api/ark/playwright` |

补充说明：

- 除 WorkBuddy 沿用 `/api/quota`、`/api/quota/refresh` 历史路径外，其余平台额度路径为 `/api/<id>/quota`。
- `POST .../cookie` 请求体为 `{ "cookie": "..." }`；`POST /api/deepseek/key` 请求体为 `{ "apiKey": "sk-..." }`（也支持 `Authorization: Bearer` 形式）。保存成功后会清理旧浏览器会话与旧快照并立即采集一次；保存的 Cookie 校验失败时返回 `quota.status: "auth_required"` 并让看板回到接入页。
- `DELETE .../cookie`、`DELETE /api/deepseek/key` 与 `DELETE /api/trae/credentials` 清理对应凭据文件、运行时覆盖、浏览器 Profile / 登录标记 / 会话 Cookie 与内存快照，之后 `GET` 额度接口返回 `not_configured`。
- `POST /api/<id>/refresh` 语义：WorkBuddy 与 DeepSeek 强制直连查询（WorkBuddy 有 Playwright 优先快照时返回当前快照）；蚂蚁数科、七牛云、火山方舟有 Cookie 时强制直连查询，否则立即用 Playwright 采集一次。
- 八个带浏览器的平台（`workbuddy`、`trae`、`qoder`、`loomy`、`doubao-work`、`antdigital`、`qiniu`、`ark`）共享以下 Playwright 路由：
  - `GET /api/<id>/playwright/status`：登录与采集状态，包含 `loggedIn`、`loginState`、`loginActive`、`hasScreenshot`、`screenshotVersion`、`pollSeconds`、`headless`、上次同步与错误信息等；
  - `POST /api/<id>/playwright/login/start`：启动或重启登录，请求体可选 `{ "reset": true }` 重建 Profile；
  - `POST /api/<id>/playwright/login/cancel`：取消等待中的登录并关闭浏览器；
  - `GET /api/<id>/playwright/login/screenshot`：当前登录二维码 / 登录页 PNG，无截图时返回 404；
  - `POST /api/<id>/playwright/sync`：立即采集一次，返回统一额度封装；Qoder CN、Loomy、豆包工作优先使用保存的 Cookie 直连，无 Cookie 时使用 Playwright。

### 统一额度封装

所有额度接口返回 `QuotaEnvelope`：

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
      "source": "playwright",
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

`status` 取值：

- `ok`：有可用快照（Playwright、Cookie 查询或 DeepSeek 官方 API 查询成功）；
- `not_configured`：尚未配置凭据或尚未登录；
- `auth_required`：凭据过期或无权访问，对应缓存与旧快照按要求清除；
- `error`：网络、超时、上游格式或业务错误；若之前有成功结果，会带 `snapshot` 并令 `stale: true`。

Playwright 优先快照超过有效期未更新时也会返回 `stale: true`，看板显示过期提示。各平台快照在通用字段上扩展：Trae 包含 `planName`、`planExpiresAt`、`windowUsage` 与 `packs[]`；Qoder CN 包含 `planName`、`nextRefreshAt`、`planQuota`、`resourceQuota`、`dedicatedQuota` 与 `packs[]`；Loomy 包含 `account`、`permanentPoints`、`dailyPoints`、`dailyResetAt`、`dailyCheckIn`、`usage`、`consumption` 与 `credits`；DeepSeek 包含 `isAvailable`、`balances[]` 与 `primaryCurrency`；豆包工作、蚂蚁数科、七牛云、火山方舟分别在各自快照中包含额度批次 / 套餐包 / 资源包 / 模型额度明细。

## 目录结构

```text
.env.example                     环境变量示例与配置说明
.gitignore                       忽略依赖、构建产物、.env、.secrets 与 data
.markdownlint.json               markdownlint 配置（仅放宽行宽限制）
LICENSE                          MIT 许可证
README.md                        项目说明
package.json / package-lock.json 依赖与 npm 脚本（Node >= 24）
tsconfig.json                    TypeScript 编译配置
.github/
  workflows/ci.yml               GitHub Actions：typecheck、build、test、markdownlint
src/
  index.ts                       启动入口：加载环境、创建运行时与平台开关存储、启动 Fastify 与自动同步
  app.ts                         通用 Fastify 应用、平台路由注册、安全响应头、静态资源白名单与错误处理
  config.ts                      环境变量解析（.env.local → .env）与按平台清单生成配置
  core/
    types.ts                     通用额度桶、快照基类与 QuotaEnvelope 类型
    errors.ts                    ProviderError 与错误码
    credential-source.ts         通用凭据源（运行时 > 环境变量 > 文件）
    credential-file.ts           凭据文件权限落盘、清理与 Cookie 对计数
    quota-service.ts             通用 ProviderQuotaService（缓存、优先快照、并发去重、降级）
    http.ts                      通用 HTTP 请求体解析与响应辅助
    platform-settings.ts         平台启用开关持久化（data/platform-settings.json）
    logging.ts                   生产日志控制器（仅启动就绪、关闭与 500 错误）
  browser/
    types.ts                     Playwright 控制器、适配器窄契约与钩子上下文类型
    collector.ts                 通用 ProviderPlaywrightCollector 生命周期引擎
    cookie-jar.ts                浏览器 Cookie Jar 持久化
  providers/
    contracts.ts                 平台清单 ProviderManifest 与运行时契约
    registry.ts                  9 个平台清单汇总与按 ID 查找
    types.ts                     平台快照联合类型
    workbuddy/                   WorkBuddy：adapter / playwright / service / client / ingest / in-page / normalize / cookie / parse / types
    deepseek/                    DeepSeek：adapter / api-key / client / normalize / service / types
    trae/                        Trae：adapter / playwright / service / in-page / normalize / types
    qoder/                       Qoder CN：adapter / playwright / service / client / cookie / in-page / normalize / types
    loomy/                       Loomy：adapter / playwright / service / client / cookie / in-page / normalize / types
    doubao-work/                 豆包工作：adapter / playwright / service / client / cookie / in-page / normalize / types
    antdigital/                  蚂蚁数科 MaaS：adapter / playwright / service / client / cookie / normalize / types
    qiniu/                       七牛云：adapter / playwright / service / client / cookie / normalize / types
    ark/                         火山方舟：adapter / playwright / service / client / cookie / normalize / types
web/
  index.html / styles.css / theme-init.js / favicon.svg
                                  本地看板骨架、主题预置与样式
  icons/                          9 个平台的官方原始图标
  app.js                          前端入口：装配平台扩展并启动通用壳
  js/
    core/
      app-shell.js                通用壳：侧栏双分区、行内开关与拖拽排序、首页概览入口、面板、主题切换与自动刷新
      overview.js                 首页概览：跨平台到期聚合、重置提醒、平台状态与余额卡片纯函数与渲染
      platform-order.js           平台双分区顺序的清理、迁移与拖拽重排纯函数
      runtime.js                  通用运行时：加载 / 刷新 / 扫码登录 / 保存与清除凭据 / 动作分发
      view.js                     通用状态机：接入 / 登录失效 / 已登录等待 / 卡片与二级面板
      browser-ui.js               通用扫码等待面板与浏览器采集状态面板
      ui.js                       通用卡片壳、指标、洞察、分区、告警与凭据表单组件
      utils.js                    格式化、图标与防重复渲染工具
    platforms/
      workbuddy.js / deepseek.js / trae.js / qoder.js / loomy.js /
      doubao-work.js / antdigital.js / qiniu.js / ark.js
                                  平台薄扩展：元数据、接口、凭据 / 扫码文案与卡片渲染
test/
  fixtures/                       合成测试数据（不含真实账户信息）
  *.test.ts                       Vitest 单元与集成测试（路由、策略、归一化、采集器与日志）
dist/                             npm run build 产物（被忽略）
.secrets/                         本地凭据与浏览器 Profile（被忽略）
data/                             本地平台开关等运行数据（被忽略）
```

## 开发与测试

```bash
npm run typecheck
npm run build
npm test
npx --yes markdownlint-cli2 README.md
```

- 测试使用 Vitest，覆盖配置解析、通用额度缓存与凭据策略、首页概览聚合与渲染、全部平台的路由 / Cookie 校验 / 归一化 / 客户端 / Playwright 采集器、平台开关、日志控制器等；真实扫码登录依赖个人账号，需要在浏览器中实际完成。
- 不需要安装 Playwright 浏览器二进制；测试中的浏览器相关逻辑使用 mock 与合成 fixture。
- GitHub Actions（`.github/workflows/ci.yml`）在 push 到 `main` 与 pull request 时运行 `npm ci`、`npm run typecheck`、`npm run build`、`npm test` 与 `markdownlint-cli2 README.md`。
- 新增平台或修改路由时：在 `src/providers/` 注册清单与窄适配器，补充对应归一化 / 客户端 / 路由 / 采集器测试，并同步更新本 README 的平台表、配置项与 API 说明。

## 已知限制

- 除 DeepSeek 使用官方公开余额 API 外，其余平台依赖网页私有接口；平台改版或调整字段时可能出现 `UPSTREAM_INVALID_RESPONSE` / `UPSTREAM_BUSINESS_ERROR` 或采集错误，需要更新对应平台的归一化或客户端。
- DeepSeek 官方 API 只提供余额（总余额 / 充值 / 赠金）与可用状态，不提供累计消费、Token 用量或分模型明细；多币种默认展示 CNY，其他币种附注显示。
- 每个平台只支持单账户 / 单 API Key；WorkBuddy、Trae、Qoder CN、豆包工作、Loomy、蚂蚁数科、七牛云与火山方舟各自使用独立 Playwright Profile，同一 Profile 同时只能被一个 Chrome 进程使用。
- Playwright 依赖运行后端的环境安装 Chrome / Edge；无头模式的登录页截图仅供展示，无法在截图中输入账号密码或验证码（Qoder CN、Loomy 建议 Cookie 直连，必要时开启有头模式）。
- 扫码登录等待期间浏览器保持打开；按需采集虽在结束后立即关闭上下文，Chrome 多进程基线仍会带来数百 MB 级峰值内存。
- 服务没有登录鉴权，只应监听 `127.0.0.1`；不要将端口暴露到公网或不可信网络。
- 成功快照只保存在进程内存，未持久化历史样本；重启后 Playwright 平台若有 Profile 与登录标记会自动重新采集，Cookie / Key 平台在下一次查询时重新获取。
- 页面到期时间按浏览器本地时区展示；WorkBuddy 无时区时间按北京时间（UTC+8）解析。WorkBuddy 批次按接口上限 `PageSize=100` 拉取，普通个人账户通常足够。
- 部分平台存在风控或页面改版风险：WorkBuddy 可能拒绝无头浏览器或自动化环境；火山方舟自动点击抖音登录依赖页面类名；豆包工作扫码确认可能遇到风控拦截，可改用有头模式或 Cookie 直连。

## 排错

| 现象 | 处理 |
| --- | --- |
| 页面提示 `NetworkError` 或「无法连接 QuotaRadar 本地服务」 | 后端未运行，或通过静态文件方式打开了看板。请在项目根目录保持 `npm run dev` 运行，并访问 `http://127.0.0.1:3000` |
| 提示无法启动浏览器 | 运行后端的环境未找到 Chrome / Edge。安装 Google Chrome，或设置 `PLAYWRIGHT_CHANNEL=msedge` / `PLAYWRIGHT_EXECUTABLE_PATH` 后重启服务 |
| 扫码登录一直显示「正在启动浏览器…」或无二维码截图 | 首次加载登录页可能需要十几秒；若 30 秒后仍无二维码，点击「刷新二维码 / 刷新登录页」。也可设置 `PLAYWRIGHT_HEADLESS=false` 在桌面窗口登录（需要显示环境） |
| 提示浏览器 Profile 被占用 / 启动失败 | 同一 Profile 只能被一个后端实例使用。关闭其他 QuotaRadar 进程，或为对应平台设置不同的 `*_PROFILE_DIR` |
| 看板提示「Playwright 采集数据已过期」 | 点击右上角「刷新额度」或浏览器采集面板的「立即采集」 |
| WorkBuddy 扫码后提示需要重新登录 / 401 | 先在浏览器确认该账号能打开「套餐与用量」；服务端手动 Cookie 返回 `401 invalid_token` 时改用 Playwright 采集，必要时开启 `PLAYWRIGHT_HEADLESS=false` |
| 手动 Cookie 提示「登录态无效或已失效」 | 确认 Cookie 来自返回 200 的 `get-user-resource-summary` 请求的 Request Headers，且包含 `session` / `session_2`；若浏览器页面正常但服务端仍返回 401，改用 Playwright 浏览器采集 |
| 手动 Cookie 提示「Cookie 中缺少登录会话」 | 复制到了统计或路由 Cookie，请重新复制完整请求 Cookie |
| DeepSeek 卡片提示接入官方余额 API | 尚未配置 API Key：在 DeepSeek 接入页粘贴 `sk-...` 并点击「保存并检测」（也可写入 `.secrets/deepseek.api_key` 或设置 `DEEPSEEK_API_KEY` 后重新检测） |
| DeepSeek 提示 API Key 无效或已失效 | 看板会回到接入页。在 `platform.deepseek.com` 确认 Key 有效且账户可用，重新粘贴新 Key 并保存；旧 Key 可先点「清除凭据」 |
| DeepSeek 看不到累计消费 / 用量 | 官方余额 API 不提供这些数据，点击卡片底部链接前往官方用量页查看 |
| Trae 登录二维码空白或无法显示 | 首次跳转豆包登录可能需要几秒，点击「刷新二维码」；仍空白时尝试 `PLAYWRIGHT_HEADLESS=false` 或检查 `api.trae.cn` / `accounts.doubao.com` 是否可访问 |
| Trae 扫码后提示登录成功但未获取到授权信息 | 页面尚未发出带 `Cloud-IDE-JWT` 的请求，刷新二维码重试；仍失败时用有头模式登录一次 |
| Trae 提示登录态失效 | 点击「清除凭据」后重新扫码；若手机确认后显示二维码获取失败，可查看 `.secrets/trae-login-debug.log` 中 `qrconnect_response` / `qrconnect_transient` 状态与错误码 |
| Qoder CN 登录页空白 | 首次跳转阿里云登录可能需要十几秒，点击「刷新登录页」；仍空白时尝试 `PLAYWRIGHT_HEADLESS=false` 或检查 `qoder.com.cn` / `g.alicdn.com` / `o.alicdn.com` 是否可访问 |
| Qoder CN 无头模式无法输入账号密码 | 登录页截图无法交互。改用 Cookie 直连，或设置 `PLAYWRIGHT_HEADLESS=false` 在后端机器的可见窗口登录 |
| 粘贴 Cookie 提示「复制的是 Set-Cookie 响应头」 | 复制到了 Response Headers。请在 Network 中选中返回 200 的请求，从 Request Headers 复制完整 `Cookie` 再粘贴 |
| Qoder CN 提示 Cookie 已失效 / `QODER_AUTH_REQUIRED` | Cookie 已过期，看板会清空快照并回到接入页。重新从已登录用量页请求复制完整 Cookie（含 `qoder_csrf_token`）粘贴保存；也可先点「清除凭据」 |
| Qoder CN 卡片提示「订阅接口暂不可用」 | `/api/v1/me/userplan` 暂时失败，Credits 与资源包仍正常显示；稍后点击「刷新额度」，方案名称以官方用量页为准 |
| Loomy 无头模式无法输入手机号 / 验证码 | 登录页截图无法交互。改用 Cookie 直连（需包含 `loomy_web_session`）或设置 `PLAYWRIGHT_HEADLESS=false` 用手机号验证码登录 |
| Loomy 提示缺少 `loomy_web_session` 或 `LOOMY_AUTH_REQUIRED` | Cookie 不完整或已过期。从已登录的 `loomy.xunfei.cn` 请求 Request Headers 复制完整 Cookie 重新粘贴，或先点「清除凭据」/ 改用 Playwright 登录 |
| Loomy 某区块提示接口暂不可用 | 个人资料、消耗记录或积分明细失败时只影响对应区块，积分余额与 7 天用量仍显示；稍后点击「刷新额度」重试 |
| 豆包工作二维码失效或扫码后未登录成功 | 二维码约 60 秒有效，扫码后需在手机确认；遇到 `2156` / `2157` 可改用已登录的抖音 App 扫同一张码，遇到 `2046` 按手机提示完成安全验证。可查看 `.secrets/doubao-work-login-debug.log`；本机 Trae 已登录同一豆包账号时会自动复用登录态 |
| 豆包工作登录态失效或接口异常 | 点击「重新扫码登录」重新扫码；若卡片提示接口异常或缺少批次明细，前往 `www.doubao.com/member/quota-management` 核对，仍异常请重新扫码或稍后重试 |
| 七牛云登录页显示账号密码而不是二维码 | 无头模式会自动点击「微信登录」并等待 `img.qr_code_img`；页面加载慢或改版时点「刷新登录页」，或设置 `PLAYWRIGHT_HEADLESS=false` 在可见窗口登录 |
| 七牛云提示 `QINIU_AUTH_REQUIRED` | Cookie 过期或扫码登录失效，看板会回到接入页。重新微信扫码，或重新复制完整 Cookie 粘贴；也可先点「清除凭据」 |
| 七牛云卡片提示「当月资源包用量暂不可用」 | `/respack/month-overview` 暂时失败，资源包余量与明细仍显示；稍后点击「刷新额度」并在控制台核对 |
| 火山方舟未显示抖音授权二维码 | 后端会自动点击「登录」并在「其他登录方式」中点击抖音图标；页面加载慢或改版时点「刷新登录页」，或设置 `PLAYWRIGHT_HEADLESS=false` 手动点击抖音授权登录 |
| 火山方舟提示缺少 `csrfToken` 或 `ARK_AUTH_REQUIRED` | 从已登录 `console.volcengine.com` 的 `ListModelActivations` 等请求 Request Headers 复制完整 Cookie（必须包含 `csrfToken`），不要复制 Response Headers；登录态过期时重新扫码或先清除凭据 |
| 点击「清除凭据」后没有回到接入页或仍显示旧数据 | 正常会清理凭据文件、快照与登录标记并立即回到接入页；若接口失败页面会保留原数据并提示错误，请查看运行日志后重试 |

> 说明：WorkBuddy 在会话无效时会返回 401 `invalid_token`，并通过 `Set-Cookie: session=; ...; Path=/billing` 清空浏览器里的计费会话 Cookie。响应 Cookie 里的空值、1970 年过期项是清除指令，不是可用凭据。

## 开源与贡献

- 仓库地址：<https://github.com/ewoowe/QuotaRadar>，问题反馈与功能建议请使用 GitHub Issues。
- 欢迎提交 Pull Request。提交前请确保本地通过 `npm run typecheck`、`npm run build`、`npm test` 与 README 的 markdownlint 检查，并补充相应测试与文档。
- 请勿在 Issue、PR、日志或截图中粘贴真实 Cookie、API Key、账号信息或含个人数据的截图；`data/`、`.secrets/`、`.env` 与 `.env.*` 已加入 `.gitignore`。
- 如发现安全问题，请优先通过 GitHub Security Advisory 私下报告，不要在公开 Issue 中披露可利用细节或真实凭据。

## 许可证

本项目基于 [MIT License](LICENSE) 开源。各平台名称、图标与接口归其各自所有者所有；本项目与各平台官方无关联。
