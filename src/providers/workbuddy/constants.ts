export const WORKBUDDY_BASE_URL = "https://www.workbuddy.cn";
export const WORKBUDDY_PROFILE_URL = `${WORKBUDDY_BASE_URL}/profile/plans-usage`;

export const WORKBUDDY_ENDPOINTS = {
  summary: "/billing/meter/get-user-resource-summary",
  freePackages: "/billing/meter/get-user-resource-free-packages",
  paidPackages: "/billing/meter/get-user-resource-paid-packages",
} as const;

/**
 * Package codes currently used by the plans-usage page. Credit package codes
 * are discovered from `summary.Packages[].PackageCode`; do NOT add resource
 * point codes here (TCACA_code_050/051/052 are 资源点, not 积分) or they will
 * pollute credit batches and breakdown totals.
 */
export const WORKBUDDY_FALLBACK_PACKAGE_CODES: readonly string[] = [];

export const WORKBUDDY_SOURCE_NOTE =
  "数据来自 WorkBuddy 个人中心「套餐与用量」网页接口（网页登录态，非公开 API）";

export const WORKBUDDY_EXTENSION_SOURCE_NOTE =
  "数据由 QuotaRadar 浏览器扩展在已登录的 WorkBuddy 页面内读取，仅上传额度数据，不上传 Cookie";

export const WORKBUDDY_PLAYWRIGHT_SOURCE_NOTE =
  "数据由 QuotaRadar 后端 Playwright 浏览器在已登录的 WorkBuddy 页面内采集（登录态保存在本机浏览器配置目录）";

export const WORKBUDDY_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
