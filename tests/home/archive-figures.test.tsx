import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import i18n from "@/i18n/config";
import { ArchiveFigures } from "@/components/home/archive-figures";
import { formatCount } from "@/utils/number";

const base = { casesDocumented: "120", totalBigo: "Rs 2.72 Kharab", materials: "3.82 Lakh", courtCasesTracked: "1 Lakh" };

const renderFigures = (materialPages?: string) =>
  render(
    <MemoryRouter>
      <ArchiveFigures {...base} materialPages={materialPages} />
    </MemoryRouter>,
  );

describe("ArchiveFigures page total", () => {
  it("shows the page total in Nepali digits and lakh grouping", async () => {
    await i18n.changeLanguage("ne");
    const { container } = renderFigures(formatCount(576616, undefined, "ne"));
    expect(container.textContent).toContain("५,७६,६१६ पाना कागजात");
  });

  it("shows it in English with lakh grouping", async () => {
    await i18n.changeLanguage("en");
    const { container } = renderFigures(formatCount(576616, undefined, "en"));
    expect(container.textContent).toContain("5,76,616 pages of documents");
  });

  it("renders no page line when the API does not serve it yet", async () => {
    await i18n.changeLanguage("en");
    const { container } = renderFigures(undefined);
    expect(container.textContent).not.toContain("pages of documents");
  });
});
