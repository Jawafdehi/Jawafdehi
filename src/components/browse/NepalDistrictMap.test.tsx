import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import NEPAL from "@/data/nepal-districts.json";
import { DISTRICTS } from "@/lib/browse-hubs";
import { pathsBBox } from "@/lib/district-map";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: { n?: string }) => (o?.n ? `${key}:${o.n}` : key),
    i18n: { language: "en" },
  }),
}));

import { NepalDistrictMap } from "@/components/browse/NepalDistrictMap";

const paths = NEPAL.districts as Record<string, string>;

describe("nepal-districts.json", () => {
  it("has exactly the API's 77 districts, by the API's spelling", () => {
    expect(Object.keys(paths).sort()).toEqual(Object.keys(DISTRICTS).sort());
    expect(Object.keys(paths)).toHaveLength(77);
  });

  it("carries finer outlines for the three Kathmandu-valley districts of the inset", () => {
    expect(Object.keys(NEPAL.valley).sort()).toEqual(["Bhaktapur", "Kathmandu", "Lalitpur"]);
  });

  it("draws the official 2020 outline: Darchula (Limpiyadhura) is the northernmost point", () => {
    // On the pre-2020 outline Darchula stops well south of Humla's top edge.
    const [, top] = pathsBBox(Object.values(paths));
    const [, darchulaTop, darchulaWidth] = pathsBBox([paths.Darchula]);
    expect(darchulaTop).toBe(top);
    expect(darchulaWidth).toBeGreaterThan(70);
  });
});

describe("NepalDistrictMap", () => {
  const facets = [
    { name: "Kathmandu", count: 702 },
    { name: "Lalitpur", count: 143 },
    { name: "Humla", count: 2 },
  ];

  it("links a district with enough cases to its hub, and labels the rest without a link", () => {
    render(
      <MemoryRouter>
        <NepalDistrictMap facets={facets} />
      </MemoryRouter>,
    );
    const ktm = screen.getByRole("link", { name: /Kathmandu/ });
    expect(ktm.getAttribute("href")).toBe("/browse/district/kathmandu/");
    expect(screen.queryByRole("link", { name: /Humla/ })).toBeNull();
    expect(screen.getByRole("img", { name: /Humla/ })).toBeTruthy();
    // Districts with no cases get the "no cases" legend entry.
    expect(screen.getByText("browse.map.none")).toBeTruthy();
  });

  it("selects a district on a plain click, and leaves a modified click to the link", () => {
    const onSelect = vi.fn();
    render(
      <MemoryRouter>
        <NepalDistrictMap facets={facets} selected="Lalitpur" onSelect={onSelect} />
      </MemoryRouter>,
    );
    const ktm = screen.getByRole("link", { name: /Kathmandu/ });
    expect(fireEvent.click(ktm)).toBe(false); // default prevented: no navigation
    expect(onSelect).toHaveBeenCalledWith("Kathmandu");
    onSelect.mockClear();
    expect(fireEvent.click(ktm, { ctrlKey: true })).toBe(true); // new tab: the link's own job
    expect(onSelect).not.toHaveBeenCalled();
    // A district too small for a list can still be selected.
    fireEvent.click(screen.getByRole("img", { name: /Humla/ }));
    expect(onSelect).toHaveBeenCalledWith("Humla");
    expect(screen.getByRole("link", { name: /Lalitpur/ }).getAttribute("aria-current")).toBe("true");
  });
});
