// SPDX-License-Identifier: Hippocratic-3.0
// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

// A record page asks the API for that record only, under a valid address.
const { httpGet } = vi.hoisted(() => ({ httpGet: vi.fn() }));
vi.mock("@/services/http", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/services/http")>();
  real.http.get = httpGet as unknown as typeof real.http.get;
  return real;
});

const { render } = await import("../../src/entry-server");
const { isKnownRoute } = await import("../../src/data/route-patterns");

const requested = (prefix: string) =>
  httpGet.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith(prefix));

beforeEach(() => {
  httpGet.mockReset();
  httpGet.mockResolvedValue({ data: { results: [], next: null, count: 0 } });
});

it("loads an entity by its address", async () => {
  await render("/entity/person/namuna-netaa/", undefined, { edge: true });
  expect(requested("/api/entities")).toEqual(["/api/entities/person/namuna-netaa"]);
});

it("does not load an entity whose address is not valid", async () => {
  expect(isKnownRoute("/entity/person/Namuna%20Netaa/")).toBe(false);
  await render("/entity/person/Namuna%20Netaa/", undefined, { edge: true });
  expect(requested("/api/entities")).toEqual([]);
});

it("encodes each part of a material address", async () => {
  await render("/material/ag/a%20b%3Fc", undefined, { edge: true });
  expect(requested("/api/materials/")).toEqual(["/api/materials/ag/a%20b%3Fc"]);
});
