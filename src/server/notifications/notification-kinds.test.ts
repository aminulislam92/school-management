import { describe, expect, it } from "vitest";
import bn from "../../../messages/bn.json";
import en from "../../../messages/en.json";
import { NOTIFICATION_KINDS } from "./notification-kinds";

describe("notification kinds (T14.2)", () => {
  it("every kind has its words in Bangla and English, and no message is left without a kind", () => {
    const kinds = Object.keys(NOTIFICATION_KINDS).sort();
    expect(Object.keys(bn.notifications.kinds).sort()).toEqual(kinds);
    expect(Object.keys(en.notifications.kinds).sort()).toEqual(kinds);
  });
});
