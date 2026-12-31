import { afterEach, beforeEach, expect, it, vi } from "vitest";

const good = () => `checked.${"a".repeat(32)}.${Math.floor(Date.now() / 1000) + 1800}.${"b".repeat(64)}`;
const assign = vi.fn();
const at = (pathname: string) => vi.stubGlobal("location", { pathname, search: "?q=1", hash: "#x", assign });
const answer = (body: string | null, status = 200) => {
  const mock = vi.fn(async () => new Response(body, { status }));
  vi.stubGlobal("fetch", mock);
  return mock;
};

beforeEach(() => void vi.resetModules());
afterEach(() => {
  vi.unstubAllGlobals();
  assign.mockReset();
});

it("asks once for a pass and reuses it", async () => {
  const pass = good();
  const mock = answer(pass);
  const { readerPass } = await import("./reader-pass");
  expect(await Promise.all([readerPass(), readerPass()])).toEqual([pass, pass]);
  expect(mock).toHaveBeenCalledTimes(1);
});

it("renews by its own timer, whatever the device's clock says", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const mock = answer(`checked.${"a".repeat(32)}.1.${"b".repeat(64)}`);
    const { readerPass } = await import("./reader-pass");
    expect(await readerPass()).not.toBeNull();
    vi.setSystemTime(Date.now() + 27 * 60_000);
    await readerPass();
    expect(mock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2 * 60_000);
    await readerPass();
    expect(mock).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it("takes nothing but a pass, such as the dev server's index page", async () => {
  answer("<!doctype html>");
  expect(await (await import("./reader-pass")).readerPass()).toBeNull();
});

it("leads to the check only where it helps, and back to the same place", async () => {
  answer(null, 403);
  const { checkIfNeeded } = await import("./reader-pass");
  for (const open of ["/about", "/case/ram-case/"]) {
    at(open);
    await checkIfNeeded(429);
  }
  at("/courtcase/special/1");
  await checkIfNeeded(404);
  expect(assign).not.toHaveBeenCalled();
  await checkIfNeeded(429);
  expect(assign).toHaveBeenCalledWith("/human-check?next=%2Fcourtcase%2Fspecial%2F1%3Fq%3D1%23x");
});

it("does not lead to the check when the pass is used up or passes are off", async () => {
  at("/search/");
  for (const [body, status] of [[good(), 200], [null, 404], [null, 429]] as const) {
    vi.resetModules();
    answer(body, status);
    await (await import("./reader-pass")).checkIfNeeded(429);
  }
  expect(assign).not.toHaveBeenCalled();
});
