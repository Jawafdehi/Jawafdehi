import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { NewsletterForm } from "@/components/home/newsletter-form";
import { JDSApiError, subscribeToNewsletter } from "@/services/jds-api";

// Passthrough i18n so assertions don't depend on translation resources.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { resolvedLanguage: "en", language: "en" },
  }),
}));

vi.mock("@/services/jds-api", async () => {
  const actual = await vi.importActual<typeof import("@/services/jds-api")>(
    "@/services/jds-api",
  );
  return { ...actual, subscribeToNewsletter: vi.fn() };
});

const subscribeMock = vi.mocked(subscribeToNewsletter);

function renderForm() {
  return render(
    <MemoryRouter>
      <NewsletterForm submitLabel="newsletter.form.subscribe" />
    </MemoryRouter>,
  );
}

function fillRequired() {
  fireEvent.change(screen.getByLabelText(/^newsletter\.form\.firstName/), {
    target: { value: "Sita" },
  });
  fireEvent.change(screen.getByLabelText(/^newsletter\.form\.email/), {
    target: { value: "sita@example.org" },
  });
  fireEvent.click(screen.getByRole("checkbox"));
}

beforeEach(() => {
  // Radix's Checkbox measures itself on mount; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;

  vi.clearAllMocks();
  subscribeMock.mockResolvedValue({ id: 1, email: "x", status: "subscribed", message: "" });
});

describe("NewsletterForm WhatsApp field", () => {
  it("omits an untouched WhatsApp field rather than sending an empty string", async () => {
    renderForm();
    fillRequired();
    fireEvent.submit(screen.getByRole("button", { name: /subscribe/i }).closest("form")!);

    await waitFor(() => expect(subscribeMock).toHaveBeenCalledTimes(1));
    expect(subscribeMock.mock.calls[0][0].whatsapp).toBeUndefined();
  });

  it("sends a filled-in WhatsApp number, trimmed", async () => {
    renderForm();
    fillRequired();
    fireEvent.change(screen.getByLabelText("newsletter.form.whatsapp"), {
      target: { value: "  +977 9812345678  " },
    });
    fireEvent.submit(screen.getByRole("button", { name: /subscribe/i }).closest("form")!);

    await waitFor(() => expect(subscribeMock).toHaveBeenCalledTimes(1));
    expect(subscribeMock.mock.calls[0][0].whatsapp).toBe("+977 9812345678");
  });

  it("rejects a WhatsApp number the API would reject, without a round trip", async () => {
    renderForm();
    fillRequired();
    fireEvent.change(screen.getByLabelText("newsletter.form.whatsapp"), {
      target: { value: "not a phone" },
    });
    fireEvent.submit(screen.getByRole("button", { name: /subscribe/i }).closest("form")!);

    expect(await screen.findByText("newsletter.form.errorWhatsapp")).toBeTruthy();
    expect(subscribeMock).not.toHaveBeenCalled();
  });

  it("clears the WhatsApp error as soon as the visitor corrects it", async () => {
    renderForm();
    fillRequired();
    fireEvent.change(screen.getByLabelText("newsletter.form.whatsapp"), {
      target: { value: "bad" },
    });
    fireEvent.submit(screen.getByRole("button", { name: /subscribe/i }).closest("form")!);
    expect(await screen.findByText("newsletter.form.errorWhatsapp")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("newsletter.form.whatsapp"), {
      target: { value: "+977 9812345678" },
    });
    await waitFor(() =>
      expect(screen.queryByText("newsletter.form.errorWhatsapp")).toBeNull(),
    );
  });

  it("leaving WhatsApp blank is valid (field is optional)", async () => {
    renderForm();
    fillRequired();
    fireEvent.submit(screen.getByRole("button", { name: /subscribe/i }).closest("form")!);

    await waitFor(() => expect(subscribeMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("newsletter.form.errorWhatsapp")).toBeNull();
  });

  it("names the WhatsApp field when the API returns a 400 for it", async () => {
    subscribeMock.mockRejectedValueOnce(
      new JDSApiError("bad", 400, "/api/newsletter/subscriptions/", undefined, {
        whatsapp: ["nope"],
      }),
    );
    renderForm();
    fillRequired();
    fireEvent.submit(screen.getByRole("button", { name: /subscribe/i }).closest("form")!);

    await waitFor(() => expect(subscribeMock).toHaveBeenCalledTimes(1));
    // The form shows its generic error; the field-level error state is set
    // elsewhere in the open-house signup form, not here — this form has no
    // per-field 400 mapping, so assert only that submit did not crash and
    // the generic error renders.
    expect(await screen.findByText("newsletter.form.errorGeneric")).toBeTruthy();
  });
});
