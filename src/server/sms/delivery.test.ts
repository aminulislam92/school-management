import { describe, expect, it } from "vitest";
import { deliveryState, readDeliveryReports } from "./delivery";

const q = (s: string) => new URLSearchParams(s);

describe("delivery status words", () => {
  it("delivered, failed, or not yet", () => {
    expect(["DELIVRD", "Delivered", "success", "1"].map(deliveryState)).toEqual(["DELIVERED", "DELIVERED", "DELIVERED", "DELIVERED"]);
    expect(["UNDELIV", "Undelivered", "FAILED", "REJECTD", "Expired", "2", "16", "delivery failed"].map(deliveryState)).toEqual(Array(8).fill("FAILED"));
    expect(["ACCEPTD", "submitted", "pending", "ENROUTE", ""].map(deliveryState)).toEqual(Array(5).fill("PENDING"));
  });
});

describe("reading a delivery report", () => {
  it("GET ?msgid=…&status=… (the token is not a field)", () => {
    expect(readDeliveryReports(q("token=abc&msgid=99881&status=DELIVRD"), "", null)).toEqual([{ externalId: "99881", state: "DELIVERED", detail: "DELIVRD" }]);
  });

  it("a form POST, keys in any case, the reason kept", () => {
    expect(readDeliveryReports(q("token=abc"), "Message_ID=A-1&Status=UNDELIV&error=Absent+subscriber", "application/x-www-form-urlencoded")).toEqual([
      { externalId: "A-1", state: "FAILED", detail: "UNDELIV (Absent subscriber)" },
    ]);
  });

  it("JSON: one, a list, or a list under data; duplicates once", () => {
    expect(readDeliveryReports(q(""), JSON.stringify({ message_id: 5, dlr_status: "delivered" }), "application/json")).toMatchObject([{ externalId: "5", state: "DELIVERED" }]);
    const list = [{ smsId: "a", status: "DELIVRD" }, { smsId: "b", status: "failed" }, { smsId: "a", status: "DELIVRD" }];
    expect(readDeliveryReports(q(""), JSON.stringify(list), "application/json").map((r) => [r.externalId, r.state])).toEqual([["a", "DELIVERED"], ["b", "FAILED"]]);
    expect(readDeliveryReports(q(""), JSON.stringify({ data: list }), "application/json")).toHaveLength(2);
  });

  it("nothing usable → no reports", () => {
    expect(readDeliveryReports(q("token=abc"), "", null)).toEqual([]);
    expect(readDeliveryReports(q("msgid=1"), "", null)).toEqual([]); // no status
    expect(readDeliveryReports(q(""), "{not json", "application/json")).toEqual([]);
  });
});
