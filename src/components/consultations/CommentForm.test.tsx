import { beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: "en" } }) };
});

const api = vi.hoisted(() => ({ createComment: vi.fn() }));
vi.mock("@/services/consultations-api", () => ({ consultationsApi: api }));

const oidc = vi.hoisted(() => ({ enabled: true, signInPublic: vi.fn() }));
vi.mock("@/services/public-oidc", () => ({
  publicSignInEnabled: () => oidc.enabled,
  signInPublic: oidc.signInPublic,
}));

import { loadDraft, saveDraft } from "@/lib/consultations/comment-form";
import { CommentForm } from "./CommentForm";

// Radix Checkbox measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const user = { sub: "u1", name: "Sita Gurung", accessToken: "tok" };

function renderForm(props: Partial<Parameters<typeof CommentForm>[0]> = {}) {
  const onSubmitted = vi.fn();
  render(
    <CommentForm
      slug="mofa-nrn"
      section="3.9"
      user={user}
      getToken={async () => "tok"}
      onSubmitted={onSubmitted}
      {...props}
    />,
  );
  return { onSubmitted };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  oidc.enabled = true;
  api.createComment.mockResolvedValue({ id: 9 });
});

describe("CommentForm", () => {
  it("prefills the name from the signed-in profile", () => {
    renderForm();
    expect((screen.getByLabelText("consultations.form.name") as HTMLInputElement).value).toBe("Sita Gurung");
  });

  it("will not submit without consent", async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("consultations.form.suggestion"), {
      target: { value: "Remove the hadbandi exception" },
    });
    fireEvent.click(screen.getByRole("button", { name: "consultations.form.submit" }));
    expect(await screen.findByText("consultations.form.errors.consentRequired")).toBeTruthy();
    expect(api.createComment).not.toHaveBeenCalled();
  });

  it("submits a consented comment for its section with the token", async () => {
    const { onSubmitted } = renderForm();
    fireEvent.change(screen.getByLabelText("consultations.form.suggestion"), {
      target: { value: " Good change " },
    });
    fireEvent.click(screen.getByLabelText("consultations.form.consent"));
    fireEvent.click(screen.getByRole("button", { name: "consultations.form.submit" }));
    await waitFor(() =>
      expect(api.createComment).toHaveBeenCalledWith(
        "mofa-nrn",
        expect.objectContaining({ section: "3.9", suggestion: "Good change", consent_forward: true }),
        "tok",
        "",
      ),
    );
    expect(onSubmitted).toHaveBeenCalled();
  });

  describe("signed out, while the consultation allows it", () => {
    const fill = () => {
      fireEvent.change(screen.getByLabelText("consultations.form.suggestion"), { target: { value: "राम्रो" } });
      fireEvent.change(screen.getByLabelText("consultations.form.name"), { target: { value: "हरि शर्मा" } });
      fireEvent.click(screen.getByLabelText("consultations.form.consent"));
    };

    it("shows the form, not a sign-in wall, with sign-in still offered", () => {
      renderForm({ user: null, allowSignedOut: true });
      expect(screen.getByLabelText("consultations.form.suggestion")).toBeTruthy();
      expect(screen.getByText("consultations.form.signedOutNote", { exact: false })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "consultations.signInToComment" }));
      expect(oidc.signInPublic).toHaveBeenCalled();
    });

    it("submits with no token and says it can't be edited later", async () => {
      const getToken = vi.fn(async () => "tok");
      const { onSubmitted } = renderForm({ user: null, allowSignedOut: true, getToken });
      fill();
      fireEvent.click(screen.getByRole("button", { name: "consultations.form.submit" }));
      await waitFor(() =>
        expect(api.createComment).toHaveBeenCalledWith(
          "mofa-nrn",
          expect.objectContaining({ display_name: "हरि शर्मा", suggestion: "राम्रो" }),
          null,
          "",
        ),
      );
      expect(getToken).not.toHaveBeenCalled();
      expect(onSubmitted).toHaveBeenCalled();
      expect(await screen.findByText("consultations.form.submittedSignedOut", { exact: false })).toBeTruthy();
    });

    it("passes the hidden honeypot field through", async () => {
      renderForm({ user: null, allowSignedOut: true });
      fill();
      fireEvent.change(document.querySelector("input[name=website]")!, { target: { value: "spam" } });
      fireEvent.click(screen.getByRole("button", { name: "consultations.form.submit" }));
      await waitFor(() => expect(api.createComment).toHaveBeenCalledWith("mofa-nrn", expect.anything(), null, "spam"));
    });

    it("sends them to sign in if the switch was turned off meanwhile", async () => {
      api.createComment.mockRejectedValue(
        Object.assign(new Error("401"), { isAxiosError: true, response: { status: 401 } }),
      );
      renderForm({ user: null, allowSignedOut: true });
      fill();
      fireEvent.click(screen.getByRole("button", { name: "consultations.form.submit" }));
      await waitFor(() => expect(oidc.signInPublic).toHaveBeenCalled());
    });
  });

  it("asks a signed-out visitor to sign in, keeping nothing to submit", () => {
    renderForm({ user: null });
    fireEvent.click(screen.getByRole("button", { name: "consultations.signInToComment" }));
    expect(oidc.signInPublic).toHaveBeenCalledWith("/consultations/mofa-nrn/#s-3.9");
  });

  it("says sign-in is unavailable when no public client is configured", () => {
    oidc.enabled = false;
    renderForm({ user: null });
    expect(screen.getByText("consultations.signInUnavailable")).toBeTruthy();
  });

  // pr-agent on #576: a draft saved before the sign-in redirect must survive.
  describe("draft kept across sign-in", () => {
    const draft = {
      section: "3.9",
      display_name: "",
      anonymous: false,
      country: "JP",
      suggestion: "Allow a certified copy at the border",
      justification: "",
      consent_forward: true,
    };
    const suggestionBox = () => screen.getByLabelText("consultations.form.suggestion") as HTMLTextAreaElement;
    const nameBox = () => screen.getByLabelText("consultations.form.name") as HTMLInputElement;

    it("survives the profile arriving after the form opened", () => {
      saveDraft("mofa-nrn", draft);
      const props = { slug: "mofa-nrn", section: "3.9", getToken: async () => "tok", onSubmitted: vi.fn() };
      const { rerender } = render(<CommentForm {...props} user={{ ...user, name: "" }} />);
      expect(suggestionBox().value).toBe(draft.suggestion);
      rerender(<CommentForm {...props} user={user} />);
      expect(suggestionBox().value).toBe(draft.suggestion);
      expect(nameBox().value).toBe("Sita Gurung");
    });

    it("does not overwrite a name the person typed when the profile arrives", () => {
      saveDraft("mofa-nrn", { ...draft, display_name: "सीता" });
      const props = { slug: "mofa-nrn", section: "3.9", getToken: async () => "tok", onSubmitted: vi.fn() };
      const { rerender } = render(<CommentForm {...props} user={{ ...user, name: "" }} />);
      rerender(<CommentForm {...props} user={user} />);
      expect(nameBox().value).toBe("सीता");
    });

    it("survives StrictMode's double effect run and is kept until the comment is sent", async () => {
      saveDraft("mofa-nrn", draft);
      render(
        <StrictMode>
          <CommentForm slug="mofa-nrn" section="3.9" user={user} getToken={async () => "tok"} onSubmitted={vi.fn()} />
        </StrictMode>,
      );
      expect(suggestionBox().value).toBe(draft.suggestion);
      expect(loadDraft("mofa-nrn")).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "consultations.form.submit" }));
      await waitFor(() => expect(api.createComment).toHaveBeenCalled());
      await waitFor(() => expect(loadDraft("mofa-nrn")).toBeNull());
    });

    it("restores a whole-document draft (section null)", () => {
      saveDraft("mofa-nrn", { ...draft, section: null });
      renderForm({ section: null });
      expect(suggestionBox().value).toBe(draft.suggestion);
    });
  });
});

describe("CommentForm for an issue", () => {
  const issueProps = {
    section: null,
    kind: "issue" as const,
    categories: [{ code: "G-02", label: "Banks" }],
    returnPath: "/consultations/mofa-nrn/issues/#add-an-issue",
  };

  it("asks for a title and sends an issue with its topic and who it affects", async () => {
    const { onSubmitted } = renderForm(issueProps);
    fireEvent.change(screen.getByLabelText("consultations.issues.form.suggestion"), {
      target: { value: "The cooperative refused my NRN citizenship." },
    });
    fireEvent.click(screen.getByLabelText("consultations.issues.form.consent"));
    fireEvent.click(screen.getByRole("button", { name: "consultations.form.submit" }));
    expect(await screen.findByText("consultations.form.errors.titleRequired")).toBeTruthy();
    expect(api.createComment).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("consultations.issues.form.title"), {
      target: { value: " Can't open a cooperative account " },
    });
    fireEvent.change(screen.getByLabelText("consultations.issues.form.category"), { target: { value: "G-02" } });
    fireEvent.change(screen.getByLabelText("consultations.issues.form.affected"), { target: { value: "nrn_citizen" } });
    fireEvent.click(screen.getByRole("button", { name: "consultations.form.submit" }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
    const [slug, payload, token] = api.createComment.mock.calls[0];
    expect([slug, token]).toEqual(["mofa-nrn", "tok"]);
    expect(payload).toMatchObject({
      kind: "issue",
      section: null,
      title: "Can't open a cooperative account",
      category: "G-02",
      affected: "nrn_citizen",
    });
  });

  it("comes back to the issues page after signing in, with its own draft", () => {
    renderForm({ ...issueProps, user: null });
    fireEvent.click(screen.getByRole("button", { name: "consultations.issues.form.signIn" }));
    expect(oidc.signInPublic).toHaveBeenCalledWith("/consultations/mofa-nrn/issues/#add-an-issue");
    expect(loadDraft("mofa-nrn", "issue")?.kind).toBe("issue");
    expect(loadDraft("mofa-nrn")).toBeNull();
  });
});
