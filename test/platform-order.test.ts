import { describe, expect, it } from "vitest";
import {
  clonePlatformOrder,
  movePlatformToGroup,
  reconcilePlatformOrder,
  reorderPlatformInGroup,
} from "../web/js/core/platform-order.js";

const IDS = ["workbuddy", "deepseek", "trae", "qoder", "loomy", "doubao-work"];

function enabledExcept(...disabled: string[]) {
  const disabledSet = new Set(disabled);
  return (id: string) => !disabledSet.has(id);
}

describe("platform sidebar ordering", () => {
  it("builds registry order when no stored preferences exist", () => {
    const order = reconcilePlatformOrder(
      null,
      IDS,
      enabledExcept("loomy", "doubao-work"),
    );

    expect(order).toEqual({
      enabled: ["workbuddy", "deepseek", "trae", "qoder"],
      disabled: ["loomy", "doubao-work"],
    });
  });

  it("keeps custom order per group and repairs invalid stored values", () => {
    const order = reconcilePlatformOrder(
      {
        enabled: ["qoder", "unknown", "qoder", "deepseek", "trae", "workbuddy", 12],
        disabled: ["doubao-work", "missing", "doubao-work", "loomy"],
      },
      IDS,
      enabledExcept("loomy", "doubao-work"),
    );

    expect(order).toEqual({
      enabled: ["qoder", "deepseek", "trae", "workbuddy"],
      disabled: ["doubao-work", "loomy"],
    });
  });

  it("moves platforms whose enabled state changed into the correct group", () => {
    const order = reconcilePlatformOrder(
      {
        enabled: ["trae", "workbuddy", "loomy"],
        disabled: ["qoder", "deepseek"],
      },
      IDS,
      enabledExcept("qoder", "loomy"),
    );

    expect(order).toEqual({
      enabled: ["trae", "workbuddy", "deepseek", "doubao-work"],
      disabled: ["qoder", "loomy"],
    });
  });

  it("reorders inside a group without mutating the input order", () => {
    const original = {
      enabled: ["workbuddy", "deepseek", "trae", "qoder"],
      disabled: ["loomy", "doubao-work"],
    };

    const movedBefore = reorderPlatformInGroup(
      original,
      "qoder",
      "enabled",
      "deepseek",
    );
    expect(movedBefore).toEqual({
      enabled: ["workbuddy", "qoder", "deepseek", "trae"],
      disabled: ["loomy", "doubao-work"],
    });

    const movedToEnd = reorderPlatformInGroup(
      movedBefore,
      "workbuddy",
      "enabled",
      null,
    );
    expect(movedToEnd.enabled).toEqual([
      "qoder",
      "deepseek",
      "trae",
      "workbuddy",
    ]);
    expect(original.enabled).toEqual([
      "workbuddy",
      "deepseek",
      "trae",
      "qoder",
    ]);
  });

  it("does not move a platform across groups through drag reorder", () => {
    const original = {
      enabled: ["workbuddy", "deepseek"],
      disabled: ["trae", "qoder"],
    };

    const result = reorderPlatformInGroup(original, "trae", "enabled", null);

    expect(result).toEqual(original);
    expect(result).not.toBe(original);
  });

  it("moves a platform to another group at the end or before a target", () => {
    const original = {
      enabled: ["workbuddy", "deepseek", "trae"],
      disabled: ["qoder"],
    };

    const disabled = movePlatformToGroup(original, "deepseek", "disabled");
    expect(disabled).toEqual({
      enabled: ["workbuddy", "trae"],
      disabled: ["qoder", "deepseek"],
    });

    const reenabled = movePlatformToGroup(disabled, "deepseek", "enabled", "trae");
    expect(reenabled).toEqual({
      enabled: ["workbuddy", "deepseek", "trae"],
      disabled: ["qoder"],
    });
    expect(clonePlatformOrder(original)).toEqual(original);
  });
});
