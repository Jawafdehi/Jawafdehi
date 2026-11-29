// SPDX-License-Identifier: Hippocratic-3.0
import { describe, expect, it } from "vitest";

import { futureCourtDate } from "@/lib/court-date-warnings";

// 2026-11-29 = BS 2083 Mangsir 13 in Nepal.
const now = new Date("2026-11-29T06:00:00Z");
const base = {
  registration_date_bs: "2081-12-26",
  registration_date_ad: "2025-04-08",
  verdict_date_bs: "2082-03-27",
  verdict_date_ad: "2025-07-11",
};

describe("futureCourtDate", () => {
  it("is null for ordinary past dates", () => {
    expect(futureCourtDate(base, "registration", now)).toBeNull();
    expect(futureCourtDate(base, "verdict", now)).toBeNull();
  });

  it("flags the prod typo rows by their BS year, which have no AD date", () => {
    // supreme 081-RI-3838 and janakpurhc 068-DP-0102 (month 22 doesn't even parse).
    expect(
      futureCourtDate({ ...base, registration_date_bs: "2981-12-26", registration_date_ad: null }, "registration", now),
    ).toBe("2981-12-26");
    expect(
      futureCourtDate({ ...base, registration_date_bs: "2680-22-07", registration_date_ad: null }, "registration", now),
    ).toBe("2680-22-07");
  });

  it("flags an AD date after today in Nepal, and trusts the API's warning", () => {
    expect(futureCourtDate({ ...base, verdict_date_ad: "2026-12-05", verdict_date_bs: "2083-08-20" }, "verdict", now)).toBe(
      "2083-08-20",
    );
    expect(futureCourtDate({ ...base, date_warnings: ["verdict_date_future"] }, "verdict", now)).toBe("2082-03-27");
    expect(futureCourtDate({ ...base, date_warnings: ["verdict_date_future"] }, "registration", now)).toBeNull();
  });

  it("does not flag today itself", () => {
    expect(futureCourtDate({ ...base, verdict_date_ad: "2026-11-29", verdict_date_bs: "2083-08-13" }, "verdict", now)).toBeNull();
  });
});
