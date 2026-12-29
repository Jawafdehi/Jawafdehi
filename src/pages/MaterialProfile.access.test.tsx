// SPDX-License-Identifier: Hippocratic-3.0
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const getMaterial = vi.fn();
const getMaterialSignedIn = vi.fn();
vi.mock("@/services/datalake-api", () => ({
  getMaterial: (...a: unknown[]) => getMaterial(...a),
  getMaterialSignedIn: (...a: unknown[]) => getMaterialSignedIn(...a),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, fallback?: unknown) => (typeof fallback === "string" ? fallback : key), i18n: { language: "en" } }),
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

const NAME = "Made-up Person";
const BASE = { "@id": "https://jawafdehi.org/material/ag/1", "@type": "DigitalDocument", name: { en: "Private document" } };
const preview = { ...BASE, text: { en: "The start" }, "jawafdehi:access": "preview", "jawafdehi:accessReason": "sign_in" };
const closed = { ...BASE, "jawafdehi:access": "closed", "jawafdehi:accessReason": "sensitive" };
const full = { ...BASE, name: { en: `Charge sheet, ${NAME}` }, text: { en: "All of it" }, "jawafdehi:access": "full" };

/** As in the browser: the server's shared answer is already there. */
function open(shared: object) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["datalake-material", "ag/1"], shared);
  render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/material/ag/1?a=1"]}>
          <Routes>
            <Route path="/material/*" element={<MaterialProfile />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
  return client;
}
const notice = () => screen.queryByTestId("restricted-notice");

beforeEach(() => {
  getMaterialSignedIn.mockReset().mockResolvedValue(null);
  share.mockReset();
  document.head.innerHTML = "";
});

describe("a closed or shortened document", () => {
  it("changes nothing, and asks nothing, when the API does not say", async () => {
    open({ ...BASE, text: { en: "Text" }, "jawafdehi:content": undefined });
    expect(await screen.findByRole("tab", { name: "Document text" })).toBeTruthy();
    expect(notice()).toBeNull();
    expect(getMaterialSignedIn).not.toHaveBeenCalled();
  });

  it("says why, and offers to sign in and come back", async () => {
    open(preview);
    expect(notice()?.textContent).toContain("Sign in with a free account");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in?next=%2Fmaterial%2Fag%2F1%3Fa%3D1");
    // Never shown as details of the document.
    expect(screen.queryByText("sign_in")).toBeNull();
    await waitFor(() => expect(getMaterialSignedIn).toHaveBeenCalledWith("ag/1"));
  });

  it.each([
    [{ "jawafdehi:access": "closed", "jawafdehi:accessReason": "unpublished" }, "not published yet"],
    [{ "jawafdehi:access": "preview", "jawafdehi:accessReason": "role" }, "given access"],
    [{ "jawafdehi:access": "something new" }, "This document is closed."],
  ])("explains %o", (keys, text) => {
    open({ ...BASE, ...keys });
    expect(notice()?.textContent).toContain(text);
  });

  it("shows no text of a closed document, whatever came with it", () => {
    open({ ...closed, text: { en: "should not be here" }, "jawafdehi:content": { pages: 1, pages_read: 1 } });
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Read the transcript")).toBeNull();
  });

  it("shows a signed-in reader the document, and keeps its title out of the head, the share sheet and the shared copy", async () => {
    getMaterialSignedIn.mockResolvedValue(full);
    const client = open(closed);
    expect(await screen.findByRole("heading", { level: 1, name: `Charge sheet, ${NAME}` })).toBeTruthy();
    expect(notice()).toBeNull();
    await waitFor(() => expect(document.title).toContain("Private document"));
    expect(document.head.innerHTML).toContain("og:title");
    expect(document.head.innerHTML).not.toContain(NAME);
    expect(JSON.stringify(share.mock.calls)).not.toContain(NAME);
    expect(client.getQueryData(["datalake-material", "ag/1"])).toEqual(closed);
  });

  it("does not ask a signed-in reader without the role to sign in again", async () => {
    getMaterialSignedIn.mockResolvedValue({ ...preview, "jawafdehi:accessReason": "role" });
    open(preview);
    await waitFor(() => expect(notice()?.textContent).toContain("given access"));
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("keeps the shared answer when the second request fails", async () => {
    getMaterialSignedIn.mockRejectedValue(new Error("network"));
    open(preview);
    await waitFor(() => expect(getMaterialSignedIn).toHaveBeenCalled());
    expect(notice()).not.toBeNull();
  });
});
