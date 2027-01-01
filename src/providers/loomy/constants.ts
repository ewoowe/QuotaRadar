export const LOOMY_PROVIDER_LABEL = "Loomy";

export const LOOMY_BASE_URL = "https://loomy.xunfei.cn";
export const LOOMY_USAGE_URL = "https://loomy.xunfei.cn/profile/usage";
export const LOOMY_LOGIN_PATH = "/auth/";
export const LOOMY_API_PREFIX = "/api/workspace";

export const LOOMY_SESSION_COOKIE = "loomy_web_session";

export const LOOMY_PATHS = {
  me: "/auth/me",
  profile: "/auth/profile",
  pointsSummary: "/auth/points-summary",
  pointsUsage: "/points/usage",
  consumptionChat: "/points/consumption?pageNo=1&pageSize=10&view=chat",
  consumptionOther: "/points/consumption?pageNo=1&pageSize=10&view=other",
  creditRecords: "/points/records?pageNo=1&pageSize=10&direction=credit",
} as const;

export const LOOMY_EXPECTED_USER_HEADER = "x-loomy-expected-user-id";

export const LOOMY_SOURCE_NOTE =
  "数据来自 loomy.xunfei.cn 个人积分与用量接口（loomy_web_session 登录态）；展示个人积分，不含团队积分。";

/**
 * Purpose labels mirrored from the Loomy profile usage page.
 * Unknown purposes fall back to the raw purpose code.
 */
export const LOOMY_PURPOSE_LABELS: Record<string, string> = {
  "chat.message": "AI 对话",
  "agent.authoring": "搭子创作",
  "image.analyze": "图片分析",
  "chat.title": "生成会话标题",
  "image.generate": "图片生成",
  "image.edit": "图片编辑",
  "video.generate": "视频生成",
  "search.web": "联网搜索",
  "assistant.completion": "输入补全",
  "assistant.asr-correct": "语音识别纠错",
  "kb.vision": "知识库图片解析",
  "kb.audio": "知识库音频解析",
  "kb.summary": "知识库摘要生成",
  "kb.embed": "知识库索引构建",
  "memory.extract": "记忆提取",
  "memory.recall": "记忆检索",
  "memory.dream": "记忆整理",
  "skill.evolution": "技能优化",
  "skill.curator": "技能整理",
  "skills.learn": "技能学习",
  "feed.profile": "精选偏好分析",
  "feed.profile:unlinked": "Loomy Daily · 选题规划",
  "feed.generate": "精选内容生成",
  "feed.generate:unlinked": "Loomy Daily · 内容生成",
  "wow.digest": "Loomy Daily · 主动推送",
  "wow.prepare": "Loomy Daily · 推送准备",
  "wow.push": "Loomy Daily · 主动推送",
  "knowledge.ingest": "Loomy Wiki 整理",
  "pet.comment": "宠物互动",
  "pet.reward": "宠物奖励",
};

export const LOOMY_CONSUME_SOURCE_LABELS: Record<string, string> = {
  daily: "今日积分",
  permanent: "长期积分",
};

export const LOOMY_CREDIT_SOURCE_LABELS: Record<string, string> = {
  manual_adjust: "人工调整",
  onboarding_task: "新手任务",
  daily_checkin: "每日签到",
  invite: "邀请奖励",
  purchase: "积分购买",
  service_compensation: "服务补偿",
};

export function loomyPurposeLabel(purpose: unknown): string {
  if (typeof purpose !== "string" || !purpose.trim()) {
    return "其他消耗";
  }
  const code = purpose.trim();
  return LOOMY_PURPOSE_LABELS[code] ?? code;
}

export function loomyConsumeSourceLabel(source: unknown): string | null {
  if (typeof source !== "string" || !source.trim()) {
    return null;
  }
  return LOOMY_CONSUME_SOURCE_LABELS[source] ?? source;
}

export function loomyCreditSourceLabel(source: unknown): string | null {
  if (typeof source !== "string" || !source.trim()) {
    return null;
  }
  return LOOMY_CREDIT_SOURCE_LABELS[source] ?? source;
}

export function loomyChatLabel(chatId: unknown): string {
  if (typeof chatId !== "string" || !chatId.trim()) {
    return "未命名会话";
  }
  const id = chatId.trim();
  return `会话 ${id.length > 8 ? `${id.slice(0, 8)}…` : id}`;
}
