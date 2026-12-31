import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderToString } from "react-dom/server";

const stored = vi.hoisted(() => ({ value: false }));
vi.mock("@/services/oidc-session", () => ({ hasStoredOidcSession: () => stored.value }));
const um = vi.hoisted(() => ({ getUser: vi.fn(), signoutRedirect: vi.fn() }));
const getAccessToken = vi.hoisted(() => vi.fn());
vi.mock("@/services/oidc", () => ({ getUserManager: () => um, getAccessToken }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "en" } }) }));

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { StaffSession } from "./StaffSession";

const ui = (
  <MemoryRouter initialEntries={["/material/nja/x?table=2"]}>
    <StaffSession />
  </MemoryRouter>
);

describe("StaffSession", () => {
  const fetched = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetched.mockResolvedValue(new Response(null, { status: 204 })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("signs in on the site's one sign-in page and comes back to the same page", () => {
    stored.value = false;
    render(ui);
    expect(screen.getByRole("link", { name: "Staff sign in" }).getAttribute("href")).toBe(
      "/sign-in?next=%2Fmaterial%2Fnja%2Fx%3Ftable%3D2",
    );
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  it("names the account and signs out", async () => {
    stored.value = true;
    getAccessToken.mockResolvedValue("token");
    um.getUser.mockResolvedValue({ profile: { sub: "1", name: "Sita Sharma" } });
    render(ui);
    expect((await screen.findByTestId("footer-account")).textContent).toBe("Sita Sharma");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(um.signoutRedirect).toHaveBeenCalled());
    // The reader pass ends too.
    expect(fetched).toHaveBeenCalledWith("/sign-out", { method: "POST", keepalive: true });
  });

  it("says so when signing out fails", async () => {
    stored.value = true;
    getAccessToken.mockResolvedValue("token");
    um.getUser.mockResolvedValue({ profile: { sub: "1", name: "Sita Sharma" } });
    um.signoutRedirect.mockRejectedValueOnce(new Error("offline"));
    render(ui);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringContaining("may still be signed in")));
  });

  it("offers sign-in when the stored session is over, and on the server", async () => {
    stored.value = true;
    getAccessToken.mockResolvedValue(null);
    render(ui);
    await waitFor(() => expect(getAccessToken).toHaveBeenCalled());
    expect(screen.getByRole("link", { name: "Staff sign in" })).toBeTruthy();
    expect(renderToString(ui)).toContain("Staff sign in");
  });
});
