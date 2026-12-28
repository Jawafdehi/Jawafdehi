// SPDX-License-Identifier: Hippocratic-3.0
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { DocumentPreviewViewer } from "./DocumentPreviewDialog";

afterEach(() => vi.unstubAllGlobals());

it("offers the check, and the way back, when a file is refused at the page limit", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("limit page", { status: 429 })));
  window.history.replaceState({}, "", "/case/ram-case/?a=1#evidence");
  render(<DocumentPreviewViewer document={{ title: "x", type: "markdown", url: "https://s3.jawafdehi.org/a.md" }} />);
  const link = await screen.findByRole("link", { name: /अगाडि बढ्ने|how to continue|limitContinue/ });
  expect(link.getAttribute("href")).toBe(`/human-check?next=${encodeURIComponent("/case/ram-case/?a=1#evidence")}`);
  expect(screen.queryByText("limit page")).toBeNull();
});
