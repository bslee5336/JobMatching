import { describe, expect, it } from "vitest";
import { partnerMetrics } from "./metrics";

describe("partnerMetrics", () => {
  it("ignores unconfirmed proxy drafts and computes admit rate over decided applications", () => {
    const m = partnerMetrics([
      { status: "PENDING_STUDENT" },
      { status: "SUBMITTED" },
      { status: "OFFERED", hadOffer: true },
      { status: "ACCEPTED" },
      { status: "COMPLETED" },
      { status: "REJECTED" },
      { status: "VISA_DENIED" },
      { status: "WITHDRAWN" },
    ]);
    expect(m).toEqual({ submitted: 7, offered: 3, admitted: 2, completed: 1, visaDenied: 1, withdrawn: 1, admitRate: 50 });
  });
  it("has no rate before any decision", () => {
    expect(partnerMetrics([{ status: "SUBMITTED" }]).admitRate).toBeNull();
  });
});
