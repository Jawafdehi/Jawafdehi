import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const getMaterial = vi.fn();
vi.mock("@/services/datalake-api", () => ({ getMaterial: (...a: unknown[]) => getMaterial(...a) }));
const signedIn = vi.hoisted(() => ({ value: false }));
// Like the real hook: false on first paint, then true from an effect.
vi.mock("@/hooks/use-is-logged-in", async () => {
  const { useEffect, useState } = await import("react");
  return {
    useIsLoggedIn: () => {
      const [value, setValue] = useState(false);
      useEffect(() => setValue(signedIn.value), []);
      return value;
    },
  };
});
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

/** Rendered as the browser does it: the server's PUBLIC payload already cached. */
function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["datalake-material", "ag/1"], PUBLIC);
  render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/material/ag/1"]}>
          <Routes>
            <Route path="/material/*" element={<MaterialProfile />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
  return client;
}

describe("MaterialProfile, private document", () => {
  beforeEach(() => {
    getMaterial.mockReset();
    share.mockReset();
    document.head.innerHTML = "";
  });

  it("asks nothing more and shows the public view when signed out", async () => {
    signedIn.value = false;
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Private document" })).toBeTruthy();
    expect(screen.queryByTestId("staff-only-note")).toBeNull();
    expect(getMaterial).not.toHaveBeenCalled();
  });

  it("looks the same to a signed-in reader the API does not treat as staff", async () => {
    signedIn.value = true;
    getMaterial.mockResolvedValue(PUBLIC);
    renderPage();
    await waitFor(() => expect(getMaterial).toHaveBeenCalled());
    expect(screen.getByRole("heading", { level: 1, name: "Private document" })).toBeTruthy();
    expect(screen.queryByTestId("staff-only-note")).toBeNull();
  });

  it("keeps the public view when the signed-in request fails", async () => {
    signedIn.value = true;
    getMaterial.mockRejectedValue(new Error("network"));
    const client = renderPage();
    await waitFor(() =>
      expect(client.getQueryState(["datalake-material", "ag/1", "signed-in"])?.status).toBe("success"),
    );
    expect(screen.getByRole("heading", { level: 1, name: "Private document" })).toBeTruthy();
  });

  it("shows staff the real document with the note, and keeps it out of the head and share sheet", async () => {
    signedIn.value = true;
    getMaterial.mockResolvedValue(STAFF);
    const client = renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: `Charge sheet, ${SECRET}` })).toBeTruthy();
    expect(screen.getByTestId("staff-only-note").textContent).toContain("the public cannot see this full version");
    expect(screen.queryByText("Staff Only")).toBeNull();
    expect(screen.getByRole("tab", { name: "Document text" })).toBeTruthy();
    await waitFor(() => expect(document.title).toContain("Private document"));
    expect(document.head.innerHTML).toContain("og:title");
    expect(document.head.innerHTML).not.toContain(SECRET);
    expect(JSON.stringify(share.mock.calls.at(-1))).not.toContain(SECRET);
    // The public cache entry is never overwritten with what staff were sent.
    expect(client.getQueryData(["datalake-material", "ag/1"])).toEqual(PUBLIC);
  });
});
