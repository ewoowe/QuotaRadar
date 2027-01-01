export const QODER_BASE_URL = "https://qoder.com.cn";
export const QODER_DASHBOARD_URL = `${QODER_BASE_URL}/account/usage`;

/** 用量页实际调用的同源接口（网页私有接口，需阿里云登录态与 CSRF Token）。 */
export const QODER_USAGE_PATH = "/api/v2/me/usages/big_model_credits";
/** 订阅信息接口，用于展示套餐名称与下次刷新日期；失败时仍可用额度接口。 */
export const QODER_USERPLAN_PATH = "/api/v1/me/userplan";

export const QODER_SOURCE_NOTE =
  "数据来自 Qoder CN 官网「账号用量」页网页接口（阿里云登录态，非公开 API）";

export const QODER_PACK_SOURCE_LABELS: Readonly<Record<string, string>> = {
  RESOURCE_PACKAGE_SOURCE_PURCHASED: "购买资源包",
  RESOURCE_PACKAGE_SOURCE_BONUS: "赠送积分",
  RESOURCE_PACKAGE_SOURCE_TRIAL: "试用积分",
  RESOURCE_PACKAGE_SOURCE_CARRY_OVER: "加量包",
  RESOURCE_PACKAGE_SOURCE_REFUND: "退款加量包",
};
