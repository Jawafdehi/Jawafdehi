import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const listMaterials = vi.hoisted(() => vi.fn());
vi.mock("@/services/admin-api", () => ({
  listMaterials,
  getMaterialByIri: vi.fn(),
  adminErrorMessage: (_e: unknown, f: string) => f,
}));

import Materials from "./Materials";

it("searches by real title and pages by cursor", async () => {
  listMaterials.mockResolvedValue({
    results: [{ "@id": "https://jawafdehi.org/material/ag/1", name: { ne: "राम" } }],
    next: "https://api.jawafdehi.org/api/materials/?cursor=abc",
  });
  render(<MemoryRouter><Materials /></MemoryRouter>);
  await waitFor(() => expect(listMaterials).toHaveBeenCalledWith({}));
  fireEvent.change(screen.getByLabelText("Search by real title"), { target: { value: " राम थापा " } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(listMaterials).toHaveBeenLastCalledWith({ title: "राम थापा" }));
  expect((await screen.findByRole("link", { name: "View" })).getAttribute("href")).toBe("/material/ag/1");
  await waitFor(() => expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(() => expect(listMaterials).toHaveBeenLastCalledWith({ title: "राम थापा", cursor: "abc" }));
});
