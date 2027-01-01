export const PLATFORM_ORDER_STORAGE_KEY = "quota-radar:platform-order";

const GROUP_KEYS = ["enabled", "disabled"];

function normalizeGroupKey(group) {
  return group === "disabled" ? "disabled" : "enabled";
}

export function clonePlatformOrder(order) {
  return {
    enabled: Array.isArray(order?.enabled) ? [...order.enabled] : [],
    disabled: Array.isArray(order?.disabled) ? [...order.disabled] : [],
  };
}

/**
 * Rebuilds both sidebar groups from persisted preferences while keeping every
 * known platform in exactly one group determined by its current enabled state.
 */
export function reconcilePlatformOrder(stored, platformIds, isEnabled) {
  const known = new Set(platformIds);
  const enabledIds = new Set(platformIds.filter((id) => isEnabled(id)));
  const storedOrder = stored && typeof stored === "object" ? stored : {};
  const result = { enabled: [], disabled: [] };

  for (const group of GROUP_KEYS) {
    const allowed = new Set(
      platformIds.filter((id) =>
        group === "enabled" ? enabledIds.has(id) : !enabledIds.has(id),
      ),
    );
    const seen = new Set();
    const preferred = Array.isArray(storedOrder[group]) ? storedOrder[group] : [];

    for (const id of preferred) {
      if (
        typeof id === "string" &&
        known.has(id) &&
        allowed.has(id) &&
        !seen.has(id)
      ) {
        result[group].push(id);
        seen.add(id);
      }
    }

    for (const id of platformIds) {
      if (allowed.has(id) && !seen.has(id)) {
        result[group].push(id);
        seen.add(id);
      }
    }
  }

  return result;
}

/**
 * Moves a platform into the requested group, appending it by default or
 * inserting it right before `beforeId` when that platform exists in the group.
 */
export function movePlatformToGroup(order, id, targetGroup, beforeId = null) {
  const next = clonePlatformOrder(order);
  const group = normalizeGroupKey(targetGroup);
  next.enabled = next.enabled.filter((item) => item !== id);
  next.disabled = next.disabled.filter((item) => item !== id);

  const target = next[group];
  if (beforeId && beforeId !== id) {
    const targetIndex = target.indexOf(beforeId);
    if (targetIndex >= 0) {
      target.splice(targetIndex, 0, id);
      return next;
    }
  }
  target.push(id);
  return next;
}

/**
 * Reorders a platform inside its current group only; moving across groups must
 * go through the platform switch handler so enabled state stays in sync.
 */
export function reorderPlatformInGroup(order, id, group, beforeId = null) {
  const key = normalizeGroupKey(group);
  const current = Array.isArray(order?.[key]) ? order[key] : [];
  if (!current.includes(id)) {
    return clonePlatformOrder(order);
  }
  return movePlatformToGroup(order, id, key, beforeId);
}
