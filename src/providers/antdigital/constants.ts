export const ANTDIGITAL_PROVIDER_ID = "antdigital";
export const ANTDIGITAL_PROVIDER_LABEL = "蚂蚁数科 MaaS";
export const ANTDIGITAL_BASE_URL = "https://maas.antdigital.com";
export const ANTDIGITAL_USAGE_URL =
  "https://maas.antdigital.com/console/token-plan-agent";
export const ANTDIGITAL_USER_INFO_PATH = "/onexapi/common/spi/userInfo";
export const ANTDIGITAL_REFERER = ANTDIGITAL_USAGE_URL;
export const ANTDIGITAL_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 QuotaRadar/0.1";
export const ANTDIGITAL_SOURCE_NOTE =
  "数据来自蚂蚁数科 MaaS Token Plan for Agent 网页私有接口（登录 Cookie）；展示 Credits 余额、月度消耗与套餐包明细。";

export function antDigitalOverviewPath(tenantId: string): string {
  return `/api/v1/tenants/${encodeURIComponent(tenantId)}/credit/plan/overview`;
}

export function antDigitalPackagesPath(tenantId: string): string {
  return `/api/v1/tenants/${encodeURIComponent(tenantId)}/credit/plan/packages`;
}
