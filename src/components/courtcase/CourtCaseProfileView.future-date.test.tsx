// SPDX-License-Identifier: Hippocratic-3.0
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import i18n from "@/i18n/config";
import { CourtCaseProfileView } from "@/components/courtcase/CourtCaseProfileView";
import type { CourtCase } from "@/types/jds";

// A register date after today (prod: BS 2981, 2680) is a typo in the court's
// register. The page keeps the court's value but flags it, never states it.
// Fictional record (099-*), per the fixture rule.
const BASE: CourtCase = {
  case_number: "099-RI-9001",
  court_identifier: "supreme",
  registration_date_bs: "2081-12-26",
  registration_date_ad: "2025-04-08",
  case_type: "रिट",
  division: null,
  category: null,
  section: null,
  plaintiff: null,
  defendant: null,
  original_case_number: "099-RI-9001",
  case_id: null,
  priority: null,
  registration_number: "",
  case_status: null,
  verdict_date_bs: null,
  verdict_date_ad: null,
  verdict_judge: null,
  status: "",
  hearings: [],
  entities: [],
};

const renderView = (courtCase: CourtCase) =>
  render(
    <MemoryRouter>
      <CourtCaseProfileView courtCase={courtCase} caseNumber="099-RI-9001" courtIdentifier="supreme" isLoading={false} />
    </MemoryRouter>,
  );

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("ne");
});

describe("CourtCaseProfileView future register dates", () => {
  it("shows an ordinary registration date as a date", async () => {
    await i18n.changeLanguage("en");
    renderView(BASE);
    expect(screen.queryByText(/likely a typo in the court register/)).toBeNull();
  });

  it("flags a future registration date instead of stating it", async () => {
    await i18n.changeLanguage("en");
    renderView({ ...BASE, registration_date_bs: "2981-12-26", registration_date_ad: null });
    const note = screen.getByText(/likely a typo in the court register/);
    expect(note.textContent).toContain("2981-12-26");
  });

  it("flags a verdict date the API marks as future", async () => {
    await i18n.changeLanguage("en");
    renderView({
      ...BASE,
      verdict_date_bs: "2507-08-25",
      verdict_date_ad: null,
      date_warnings: ["verdict_date_future"],
    });
    expect(screen.getByText(/likely a typo in the court register/).textContent).toContain("2507-08-25");
  });
});
