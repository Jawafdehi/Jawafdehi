import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderToString } from "react-dom/server";

const stored = vi.hoisted(() => ({ value: false }));
vi.mock("@/services/oidc-session", () => ({ hasStoredOidcSession: () => stored.value }));
const um = vi.hoisted(() => ({ getUser: vi.fn(), signinRedirect: vi.fn(), signoutRedirect: vi.fn() }));
const getAccessToken = vi.hoisted(() => vi.fn());
vi.mock("@/services/oidc", () => ({ getUserManager: () => um, getAccessToken }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { StaffSession } from "./StaffSession";

const ui = (
  <MemoryRouter initialEntries={["/material/nja/x?table=2"]}>
    <StaffSession />
  </MemoryRouter>
);

describe("StaffSession", () => {
  beforeEach(() => vi.clearAllMocks());

  it("signs in and asks to come back to the same page", async () => {
    stored.value = false;
    render(ui);
    fireEvent.click(screen.getByRole("button", { name: "footer.staffSignIn" }));
    await waitFor(() => expect(um.signinRedirect).toHaveBeenCalledWith({ state: "/material/nja/x?table=2" }));
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  it("names the account and signs out", async () => {
    stored.value = true;
    getAccessToken.mockResolvedValue("token");
    um.getUser.mockResolvedValue({ profile: { sub: "1", name: "Sita Sharma" } });
    render(ui);
    expect((await screen.findByTestId("footer-account")).textContent).toBe("Sita Sharma");
    fireEvent.click(screen.getByRole("button", { name: "footer.signOut" }));
    await waitFor(() => expect(um.signoutRedirect).toHaveBeenCalled());
  });

  it("offers sign-in when the stored session is over, and on the server", async () => {
    stored.value = true;
    getAccessToken.mockResolvedValue(null);
    render(ui);
    await waitFor(() => expect(getAccessToken).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "footer.staffSignIn" })).toBeTruthy();
    expect(renderToString(ui)).toContain("footer.staffSignIn");
  });
});
