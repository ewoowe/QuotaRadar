export const ARK_PROVIDER_ID = "ark";
export const ARK_PROVIDER_LABEL = "火山方舟";
export const ARK_BASE_URL = "https://console.volcengine.com";
export const ARK_USAGE_URL =
  "https://console.volcengine.com/ark/region:cn-beijing/openManagement?LLM=%7B%7D&advancedActiveKey=model";
export const ARK_API_BASE_URL =
  "https://console.volcengine.com/api/top/ark/cn-beijing/2024-01-01";
export const ARK_REFERER = ARK_USAGE_URL;
export const ARK_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 QuotaRadar/0.1";
export const ARK_SOURCE_NOTE =
  "数据来自火山方舟控制台模型开通管理页面私有接口（ListModelActivations）；展示模型免费推理额度、资源包与开通状态，仅在已登录网页会话下采集。";

export function arkApiUrl(action: string): string {
  return `${ARK_API_BASE_URL}/${action}`;
}
