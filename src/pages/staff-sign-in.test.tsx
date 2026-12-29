import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The /admin half of the one sign-in page; the /sign-in half is tested in
// tests/ssr/worker.visitor-limits.test.ts.
const auth = {
  isLoading: false,
  isAuthenticated: false,
  user: null as null | { state?: unknown; profile: Record<string, unknown> },
  error: undefined as Error | undefined,
  signinRedirect: vi.fn(),
};
const signoutRedirect = vi.fn();
vi.mock("react-oidc-context", () => ({ useAuth: () => ({ ...auth }) }));
vi.mock("@/services/oidc", () => ({ getUserManager: () => ({ signoutRedirect }) }));
const devAuth = vi.hoisted(() => ({ on: false }));
vi.mock("@/services/dev-auth", () => ({
  get DEV_AUTH_ENABLED() {
    return devAuth.on;
  },
  getStoredDevUser: () => null,
  devLogin: vi.fn(),
  devLogout: vi.fn(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en", changeLanguage: vi.fn() } }),
}));

import AdminLayout from "@/components/admin/AdminLayout";
import { CaseworkAuthProvider } from "@/context/CaseworkAuthContext";
import CaseworkCallback from "./CaseworkCallback";
import CaseworkLogin from "./CaseworkLogin";

const leave = vi.fn();
const fetchMock = vi.fn();
const signedIn = (sub: string, state?: unknown, roles: string[] = ["caseworker"]) =>
  Object.assign(auth, { isAuthenticated: true, user: { state, profile: { sub, roles } } });

const Where = () => {
  const { pathname, search, hash } = useLocation();
  return <output>{pathname + search + hash}</output>;
};
const at = () => document.querySelector("output")!.textContent;
const tree = (path: string) => (
  <MemoryRouter initialEntries={[path]}>
    <CaseworkAuthProvider>
      <Where />
      <Routes>
        <Route path="/admin/login" element={<CaseworkLogin />} />
        <Route path="/admin/callback" element={<CaseworkCallback />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route path="*" element={<p>admin page</p>} />
        </Route>
      </Routes>
    </CaseworkAuthProvider>
  </MemoryRouter>
);
const open = (path: string) => render(tree(path));

beforeEach(() => {
  Object.assign(auth, { isLoading: false, isAuthenticated: false, user: null, error: undefined });
  auth.signinRedirect.mockReset();
  signoutRedirect.mockReset().mockResolvedValue(undefined);
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  leave.mockReset();
  devAuth.on = false;
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("location", { origin: "https://jawafdehi.org", pathname: "/admin", search: "", replace: leave });
});
afterEach(() => vi.unstubAllGlobals());

describe("opening /admin without a session", () => {
  it("goes to /sign-in and keeps the page asked for, query included", () => {
    open("/admin/reviews?state=open&page=2#row");
    expect(leave.mock.calls).toEqual([
      [`/sign-in?next=${encodeURIComponent("/admin/reviews?state=open&page=2#row")}`],
    ]);
  });

  it("keeps the form of dev login", () => {
    devAuth.on = true;
    open("/admin/reviews");
    expect(at()).toBe("/admin/login");
    expect(document.querySelector("#dev-username")).toBeTruthy();
    expect(leave).not.toHaveBeenCalled();
    expect(auth.signinRedirect).not.toHaveBeenCalled();
  });
});

describe("/admin/login", () => {
  it("starts the staff sign-in once, only when the Worker sent them", () => {
    const { rerender } = open("/admin/login#start=p1&next=%2Fadmin%2Freviews%3Fpage%3D2");
    rerender(tree("/admin/login"));
    expect(auth.signinRedirect.mock.calls).toEqual([
      [{ state: { next: "/admin/reviews?page=2", account: "p1" }, redirectMethod: "replace" }],
    ]);
  });

  it.each(["https://evil.example/", "//evil.example/", "/admin/login", "/admin/callback?code=x"])(
    "never keeps %s as the page to return to",
    (next) => {
      open(`/admin/login#start=p1&next=${encodeURIComponent(next)}`);
      const { state } = auth.signinRedirect.mock.calls[0][0];
      expect(["/", "/admin"]).toContain(state.next);
    },
  );

  it("asks which account when the Worker says so", () => {
    open("/admin/login#start=&next=%2Fadmin&choose=1");
    expect(auth.signinRedirect.mock.calls[0][0].prompt).toBe("select_account");
  });

  it("starts nothing after signing out, and then always asks which account", () => {
    open("/admin/login");
    expect(auth.signinRedirect).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
    expect(screen.getByRole("heading").textContent).toBe("admin.login.signedOut");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/sign-in?choose=1");
  });

  it("stops at an error and shows it", () => {
    auth.error = new Error("access_denied");
    open("/admin/login#start=p1&next=%2Fadmin");
    expect(auth.signinRedirect).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("admin.login.failed");
    expect(document.body.textContent).not.toContain("access_denied");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/sign-in?choose=1");
  });

  it("goes straight on with the same account, and signs in again with another one", () => {
    signedIn("p1");
    const first = open("/admin/login#start=p1&next=%2Fadmin%2Freviews");
    expect(at()).toBe("/admin/reviews");
    first.unmount();
    open("/admin/login#start=p2&next=%2Fadmin%2Freviews");
    expect(auth.signinRedirect).toHaveBeenCalledOnce();
  });
});

describe("/admin/callback", () => {
  it("returns to the page asked for, or the dashboard", () => {
    signedIn("p1", { next: "/admin/reviews?page=2", account: "p1" });
    const first = open("/admin/callback?code=c");
    expect(at()).toBe("/admin/reviews?page=2");
    first.unmount();
    signedIn("p1", undefined);
    open("/admin/callback?code=c");
    expect(at()).toBe("/admin");
  });

  it("loads a page outside /admin, but never another site", () => {
    signedIn("p1", { next: "/case/ram-case/", account: "p1" });
    open("/admin/callback?code=c").unmount();
    signedIn("p1", { next: "https://evil.example/", account: "p1" });
    open("/admin/callback?code=c");
    expect(leave.mock.calls).toEqual([["/case/ram-case/"], ["/"]]);
  });

  it("asks once when Zitadel took another account than the one just used", () => {
    signedIn("p2", { next: "/admin/reviews", account: "p1" });
    const { rerender } = open("/admin/callback?code=c");
    rerender(tree("/admin/callback?code=c"));
    expect(at()).toBe("/admin/callback?code=c");
    expect(auth.signinRedirect.mock.calls).toEqual([
      [{ state: { next: "/admin/reviews" }, prompt: "select_account", redirectMethod: "replace" }],
    ]);
  });

  it("does not get stuck, or go on with the wrong account, when asking fails", () => {
    signedIn("p2", { next: "/admin/reviews?page=2", account: "p1" });
    const { rerender } = open("/admin/callback?code=c");
    auth.error = new Error("network");
    rerender(tree("/admin/callback?code=c"));
    expect(auth.signinRedirect).toHaveBeenCalledOnce();
    expect(leave.mock.calls).toEqual([["/sign-in?choose=1&next=%2Fadmin%2Freviews%3Fpage%3D2"]]);
  });

  it("ends a cancelled or failed sign-in on the login page, without another try", async () => {
    auth.error = new Error("access_denied");
    open("/admin/callback?error=access_denied&state=s");
    await waitFor(() => expect(at()).toBe("/admin/login"));
    expect(auth.signinRedirect).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("admin.login.failed");
    expect(document.body.textContent).not.toContain("access_denied");
  });
});

describe("signing out", () => {
  it("clears both, and does not sign the person back in on the way", async () => {
    signedIn("p1");
    // The library forgets the user first and redirects later.
    signoutRedirect.mockImplementation(() => {
      Object.assign(auth, { isAuthenticated: false, user: null });
      return new Promise(() => {});
    });
    const { rerender } = open("/admin/reviews");
    await act(async () => screen.getAllByText("admin.common.signOut")[0].click());
    rerender(tree("/admin/reviews"));
    expect(fetchMock.mock.calls).toEqual([["/sign-out", { method: "POST", keepalive: true }]]);
    expect(signoutRedirect).toHaveBeenCalledOnce();
    expect(leave).not.toHaveBeenCalled();
  });

  it("goes on when clearing the reader pass fails, and ends signed out when Zitadel fails", async () => {
    signedIn("p1");
    fetchMock.mockRejectedValue(new Error("offline"));
    signoutRedirect.mockRejectedValue(new Error("offline"));
    open("/admin/reviews");
    await act(async () => screen.getAllByText("admin.common.signOut")[0].click());
    expect(signoutRedirect).toHaveBeenCalledOnce();
    expect(leave.mock.calls).toEqual([["/admin/login"]]);
  });
});
