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
  const view = render(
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
  return { client, ...view };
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
    // `false`: only staff are asked for (datalake-api.signed-in.test.ts).
    expect(getMaterialSignedIn.mock.calls.every(([, restricted]) => restricted === false)).toBe(true);
  });

  it("says why, and offers to sign in and come back", async () => {
    open(preview);
    expect(notice()?.textContent).toContain("Sign in with a free account");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in?next=%2Fmaterial%2Fag%2F1%3Fa%3D1");
    // Never shown as details of the document.
    expect(screen.queryByText("sign_in")).toBeNull();
    await waitFor(() => expect(getMaterialSignedIn).toHaveBeenCalledWith("ag/1", true));
  });

  it.each([
    // Says nothing of a case: that one exists is not public yet.
    [{ "jawafdehi:access": "closed", "jawafdehi:accessReason": "unpublished" }, "This document is closed."],
    [{ "jawafdehi:access": "preview", "jawafdehi:accessReason": "role" }, "given access"],
    [{ "jawafdehi:access": "something new" }, "This document is closed."],
  ])("explains %o", (keys, text) => {
    open({ ...BASE, ...keys });
    expect(notice()?.textContent).toContain(text);
    expect(notice()?.textContent).not.toMatch(/\bcase\b/);
  });

  it("looks the same for an unpublished case as for no reason at all", () => {
    const html = [{ "jawafdehi:accessReason": "unpublished" }, {}, { "jawafdehi:accessReason": "new reason" }].map((keys) => {
      const { unmount } = open({ ...BASE, "jawafdehi:access": "closed", ...keys });
      const shown = notice()?.outerHTML;
      unmount();
      return shown;
    });
    expect(html[0]).toContain("This document is closed.");
    expect(new Set(html).size).toBe(1);
  });

  it.each([closed, preview])("offers none of our files, but keeps the publisher's link: %o", (restricted) => {
    open({
      ...restricted,
      url: "https://ngm-store.jawafdehi.org/a/original.html",
      associatedMedia: [
        { contentUrl: "https://s3.jawafdehi.org/a/original.pdf", "jawafdehi:linkRole": "RAW" },
        { contentUrl: "https://s3.jawafdehi.org/a/original.jpg", "jawafdehi:linkRole": "RAW" },
        { contentUrl: "https://ciaa.gov.np/a/report.pdf", "jawafdehi:linkRole": "RAW" },
      ],
    });
    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs.join()).not.toContain("original");
    expect(hrefs).toContain("https://ciaa.gov.np/a/report.pdf");
    // One of ours would be a button that opens the viewer.
    expect(screen.queryByRole("button", { name: "PDF" })).toBeNull();
  });

  it("shows no text of a closed document, whatever came with it", () => {
    open({ ...closed, text: { en: "should not be here" }, "jawafdehi:content": { pages: 1, pages_read: 1 } });
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Read the transcript")).toBeNull();
  });

  it("shows a signed-in reader the document, and keeps its title out of the head, the share sheet and the shared copy", async () => {
    getMaterialSignedIn.mockResolvedValue(full);
    const { client } = open(closed);
    expect(await screen.findByRole("heading", { level: 1, name: `Charge sheet, ${NAME}` })).toBeTruthy();
    expect(notice()).toBeNull();
    await waitFor(() => expect(document.title).toContain("Private document"));
    expect(document.head.innerHTML).toContain("og:title");
    expect(document.head.innerHTML).not.toContain(NAME);
    expect(JSON.stringify(share.mock.calls)).not.toContain(NAME);
    expect(client.getQueryData(["datalake-material", "ag/1"])).toEqual(closed);
  });

  it("keeps a staff member's version out of the head when the API marks nothing", async () => {
    getMaterialSignedIn.mockResolvedValue({ ...full, description: { en: `About ${NAME}` } });
    const { client } = open(BASE);
    expect(await screen.findByRole("heading", { level: 1, name: `Charge sheet, ${NAME}` })).toBeTruthy();
    await waitFor(() => expect(document.title).toContain("Private document"));
    expect(document.head.innerHTML).not.toContain(NAME);
    expect(JSON.stringify(share.mock.calls)).not.toContain(NAME);
    expect(client.getQueryData(["datalake-material", "ag/1"])).toEqual(BASE);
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
