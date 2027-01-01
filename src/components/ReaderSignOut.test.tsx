// SPDX-License-Identifier: Hippocratic-3.0
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";

const language = vi.hoisted(() => ({ value: "en" }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: language.value } }) }));

import { ReaderSignOut } from "@/components/ReaderSignOut";
import { isSignedIn } from "@/lib/signed-in";

const reload = vi.fn();
const fetchMock = vi.fn();
beforeEach(() => {
  language.value = "en";
  document.cookie = "signed-in=1";
  reload.mockReset();
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("location", { ...window.location, reload });
});
afterEach(() => {
  document.cookie = "signed-in=; Max-Age=0";
  vi.unstubAllGlobals();
});

it("shows nothing to a reader who is not signed in, nor in the shared page", () => {
  expect(renderToString(<ReaderSignOut />)).toBe("");
  document.cookie = "signed-in=; Max-Age=0";
  expect(render(<ReaderSignOut />).container.innerHTML).toBe("");
  for (const other of ["", "signed-in=", "signed-in=0", "not-signed-in=1"]) expect(isSignedIn(other), other).toBe(false);
});

it("signs out, and loads the page again without what only this reader could see", async () => {
  render(<ReaderSignOut />);
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(fetchMock.mock.calls).toEqual([["/sign-out", { method: "POST" }]]);
});

it.each([
  ["refused", () => Promise.resolve(new Response(null, { status: 403 }))],
  ["not sent", () => Promise.reject(new Error("offline"))],
])("says so when signing out is %s", async (_, answer) => {
  fetchMock.mockImplementation(answer);
  render(<ReaderSignOut />);
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("button", { name: "Sign-out failed. Try again" })).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("Sign-out failed. Try again");
  expect(reload).not.toHaveBeenCalled();
});

it("speaks Nepali", () => {
  language.value = "ne";
  render(<ReaderSignOut />);
  expect(screen.getByRole("button", { name: "साइन आउट" })).toBeTruthy();
});

// Browsers leave a status out of the button's name; the name lookup in these tests does not, so check the structure.
it("keeps the status outside the button, so the button has a name", () => {
  render(<ReaderSignOut />);
  const button = screen.getByRole("button");
  expect(button.textContent).toBe("Sign out");
  expect(button.querySelector("[role]")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("");
});
