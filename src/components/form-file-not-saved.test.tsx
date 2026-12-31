// SPDX-License-Identifier: Hippocratic-3.0
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
const post = vi.hoisted(() => vi.fn());
vi.mock("@/services/http", async (original) => ({ ...(await original<object>()), http: { post, get: vi.fn() } }));

import { CaseReportForm } from "@/components/CaseReportForm";
import { FeedbackForm } from "@/components/FeedbackForm";

// Radix's Checkbox measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  post.mockReset().mockResolvedValue({ data: { id: 7, message: "ok" } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const refuse = (status: number, more = {}) =>
  Object.assign(new Error(String(status)), { response: { status, data: { detail: `refused ${status}`, ...more } } });

const FORMS = [
  ["case report", () => <CaseReportForm />, "case_report"],
  ["feedback", () => <FeedbackForm allowAttachment showFeedbackTypeSelector={false} />, "general"],
] as const;

describe.each(FORMS)("the %s form, when the file could not be saved", (_, form, feedbackType) => {
  /** Fill in the form with a file, send it, and get a 503. */
  const sendWithFile = async (refusal: Error = refuse(503, { code: "attachment_not_stored" }), message = "feedback.error.fileNotSaved") => {
    post.mockRejectedValueOnce(refusal);
    const { container } = render(form());
    const file = new File(["x"], "a.pdf", { type: "application/pdf" });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    fireEvent.change(container.querySelector("#subject")!, { target: { value: "A subject" } });
    fireEvent.change(container.querySelector("#description")!, { target: { value: "What happened" } });
    fireEvent.submit(container.querySelector("form")!);
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect((post.mock.calls[0][1] as FormData).get("attachment")).toBeInstanceOf(File);
    return container;
  };
  const expectText = (container: HTMLElement) => {
    expect(container.querySelector<HTMLInputElement>("#subject")!.value).toBe("A subject");
    expect(container.querySelector<HTMLTextAreaElement>("#description")!.value).toBe("What happened");
  };
  const sendWithoutFile = (container: HTMLElement) => {
    fireEvent.click(screen.getByRole("button", { name: "feedback.removeAttachment" }));
    fireEvent.submit(container.querySelector("form")!);
  };

  it("keeps the text, and sends without the file", async () => {
    const container = await sendWithFile();
    expectText(container);

    sendWithoutFile(container);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    const body = post.mock.calls[1][1];
    expect(body).not.toBeInstanceOf(FormData);
    expect(body).toMatchObject({ feedbackType, subject: "A subject" });
    expect(body.description).toContain("What happened");
    await waitFor(() => expect(screen.queryByText(/fileNotSaved/)).toBeNull());
  });

  const HTML = "<html><body><h1>503 Service Temporarily Unavailable</h1></body></html>";
  it.each([
    ["no code", refuse(503)],
    ["another code", refuse(503, { code: "busy" })],
    ["a proxy's HTML", Object.assign(new Error("503"), { response: { status: 503, data: HTML } })],
    ["no body", Object.assign(new Error("503"), { response: { status: 503 } })],
  ])("does not blame the file for a 503 with %s, and keeps text and file", async (_what, refusal) => {
    const container = await sendWithFile(refusal, "feedback.error.tryAgain");
    expect(container.textContent).not.toMatch(/fileNotSaved|refused 503|Unavailable/);
    expectText(container);

    // The file is still attached: the next try sends it again.
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect((post.mock.calls[1][1] as FormData).get("attachment")).toBeInstanceOf(File);
  });

  // The refused try counts towards the hourly limit, so the next one can be a 429.
  it.each([{ retryAfter: 2 }, {}])("keeps the text when the next try meets the limit (%j)", async (wait) => {
    const container = await sendWithFile();
    post.mockRejectedValueOnce(refuse(429, wait));
    sendWithoutFile(container);
    await screen.findByText("retryAfter" in wait ? /rateLimitMessage/ : /refused 429/);
    expectText(container);

    // Once the wait is over, the same text goes out.
    const button = container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await waitFor(() => expect(button.disabled).toBe(false), { timeout: 4000 });
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(3));
    expect(post.mock.calls[2][1].description).toContain("What happened");
  });
});
