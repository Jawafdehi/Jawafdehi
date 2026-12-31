import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const getMaterial = vi.fn();
const getMaterialSignedIn = vi.fn();
vi.mock("@/services/datalake-api", () => ({
  getMaterial: (...a: unknown[]) => getMaterial(...a),
  getMaterialSignedIn: (...a: unknown[]) => getMaterialSignedIn(...a),
}));
vi.mock("@/components/ViewJsonButton", () => ({ ViewJsonButton: () => null }));
vi.mock("@/components/DocumentPreviewDialog", () => ({ DocumentPreviewDialog: () => null }));
const share = vi.fn();
vi.mock("@/components/ShareButton", () => ({
  ShareButton: (props: unknown) => {
    share(props);
    return null;
  },
}));

import MaterialProfile from "@/pages/MaterialProfile";

const SECRET = "Made-up Person";
const PUBLIC = {
  "@id": "https://jawafdehi.org/material/ag/1",
  "@type": "DigitalDocument",
  name: { en: "Private document", ne: "गोप्य कागजात" },
};
const STAFF = {
  ...PUBLIC,
  name: { en: `Charge sheet, ${SECRET}` },
  description: { en: `About ${SECRET}` },
  text: { en: `Text naming ${SECRET}` },
  "jawafdehi:staffOnly": true,
};

function page(shared?: object) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (shared) client.setQueryData(["datalake-material", "ag/1"], shared);
  const ui = (
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/material/ag/1"]}>
          <Routes>
            <Route path="/material/*" element={<MaterialProfile />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>
  );
  return { client, ui };
}
const everything = () => document.documentElement.outerHTML;

describe("MaterialProfile, private document", () => {
  beforeEach(() => {
    getMaterial.mockReset();
    getMaterialSignedIn.mockReset();
    share.mockReset();
    document.head.innerHTML = "";
  });

  it("asks for nobody's own version while the server renders the page", () => {
    getMaterialSignedIn.mockResolvedValue(STAFF);
    const html = renderToString(page(PUBLIC).ui);
    expect(html).toContain("Private document");
    expect(html).not.toContain(SECRET);
    expect(html).not.toContain("staff-only-note");
    expect(getMaterialSignedIn).not.toHaveBeenCalled();
  });

  it.each([
    ["signed out", null],
    ["signed in without the role", PUBLIC],
  ])("shows only the public view: %s", async (_who, own) => {
    getMaterialSignedIn.mockResolvedValue(own);
    render(page(PUBLIC).ui);
    await waitFor(() => expect(getMaterialSignedIn).toHaveBeenCalled());
    expect(await screen.findByRole("heading", { level: 1, name: "Private document" })).toBeTruthy();
    expect(screen.queryByTestId("staff-only-note")).toBeNull();
    expect(everything()).not.toContain(SECRET);
  });

  it("prints nothing of an error on the page", async () => {
    const refused = Object.assign(new Error(`No access to ${SECRET}`), { statusCode: 403 });
    getMaterial.mockRejectedValue(refused);
    getMaterialSignedIn.mockRejectedValue(refused);
    render(page().ui);
    expect(await screen.findByText("This document didn't load")).toBeTruthy();
    expect(everything()).not.toContain(SECRET);
  });

  it("shows staff the real document with the note, and keeps it out of the head and share sheet", async () => {
    getMaterialSignedIn.mockResolvedValue(STAFF);
    const { client, ui } = page(PUBLIC);
    render(ui);
    expect(await screen.findByRole("heading", { level: 1, name: `Charge sheet, ${SECRET}` })).toBeTruthy();
    expect(screen.getByTestId("staff-only-note").textContent).toContain("the public cannot see this full version");
    expect(screen.queryByText("Staff Only")).toBeNull();
    expect(screen.getByRole("tab", { name: "Document text" })).toBeTruthy();
    await waitFor(() => expect(document.title).toContain("Private document"));
    expect(document.head.innerHTML).toContain("og:title");
    expect(document.head.innerHTML).not.toContain(SECRET);
    expect(JSON.stringify(share.mock.calls)).not.toContain(SECRET);
    // The public cache entry is never overwritten with what staff were sent.
    expect(client.getQueryData(["datalake-material", "ag/1"])).toEqual(PUBLIC);
  });
});
