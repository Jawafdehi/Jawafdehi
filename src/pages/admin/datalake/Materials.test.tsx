import { beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
vi.mock("@/services/http", async (original) => ({
  ...(await original<typeof import("@/services/http")>()),
  http: { get, post },
}));

import Materials from "./Materials";

const LIST = "/api/materials/";
const row = (n: number, ne: string) => ({ "@id": `https://jawafdehi.org/material/ag/${n}`, name: { ne } });
const show = () => render(<MemoryRouter><Materials /></MemoryRouter>);
const search = (words: string) => {
  fireEvent.change(screen.getByLabelText("Search by real title"), { target: { value: words } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
};

beforeEach(() => {
  get.mockReset().mockResolvedValue({ data: { results: [row(1, "पहिलो")], next: `https://api.jawafdehi.org${LIST}?cursor=abc` } });
  post.mockReset();
});

it("pages the list by the API's cursor", async () => {
  show();
  await screen.findByText("पहिलो");
  expect(get).toHaveBeenLastCalledWith(LIST, { params: {} });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(() => expect(get).toHaveBeenLastCalledWith(LIST, { params: { cursor: "abc" } }));
});

it("sends the words of a title search in the body, never in an address", async () => {
  post.mockResolvedValue({ data: { results: [row(2, "राम थापा")] } });
  show();
  await screen.findByText("पहिलो");
  search(" राम थापा ");
  await screen.findByText("राम थापा");
  expect(post).toHaveBeenCalledWith("/api/materials/title-search/", { title: "राम थापा" });
  expect(JSON.stringify(get.mock.calls)).not.toContain("राम");
  expect(screen.getByRole("link", { name: "View" }).getAttribute("href")).toBe("/material/ag/2");
  // All matches come at once.
  expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
});

it("keeps a late answer of the list out of the search", async () => {
  let late: (v: unknown) => void = () => {};
  get.mockReturnValue(new Promise((resolve) => (late = resolve)));
  post.mockResolvedValue({ data: { results: [row(2, "राम थापा")] } });
  show();
  search("राम थापा");
  await screen.findByText("राम थापा");
  await act(async () => late({ data: { results: [row(1, "पहिलो")], next: null } }));
  expect(screen.queryByText("पहिलो")).toBeNull();
});

it("shows an account without the role a refusal and no document", async () => {
  post.mockRejectedValue({ response: { status: 403, data: { detail: "Forbidden." } } });
  show();
  await screen.findByText("पहिलो");
  search("राम थापा");
  expect(await screen.findByText("Forbidden.")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "View" })).toBeNull();
});
