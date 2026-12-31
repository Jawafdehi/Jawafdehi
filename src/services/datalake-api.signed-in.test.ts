// SPDX-License-Identifier: Hippocratic-3.0
import { beforeEach, expect, it, vi } from "vitest";

const token = vi.fn();
vi.mock("./oidc-session", () => ({ getAccessToken: () => token() }));

import { getMaterial, getMaterialSignedIn, listMaterialTables } from "./datalake-api";
import { http } from "./http";

let calls: Array<[path: string, authorization: string | undefined]>;
let readerStatus: number;
beforeEach(() => {
  calls = [];
  readerStatus = 200;
  token.mockReset().mockResolvedValue(null);
  http.defaults.adapter = async (config) => {
    const path = new URL(config.url!, "https://x.example").pathname;
    calls.push([path, config.headers.Authorization as string | undefined]);
    const status = path.startsWith("/reader-api/") ? readerStatus : 200;
    const response = { data: { items: [path] }, status, statusText: "", headers: {}, config };
    if (status !== 200) throw Object.assign(new Error("refused"), { response });
    return response;
  };
});

it("reads the shared version without a sign-in, also for staff", async () => {
  token.mockResolvedValue("staff-token");
  await getMaterial("ag/1");
  await getMaterialSignedIn("ag/1", false);
  expect(calls).toEqual([
    ["/api/materials/ag/1", undefined],
    ["/api/materials/ag/1", "Bearer staff-token"],
  ]);
});

it("asks for a reader's own version only when the document is restricted", async () => {
  expect(await getMaterialSignedIn("ag/1", false)).toBeNull();
  expect(calls).toEqual([]);
  expect(await getMaterialSignedIn("ag/1", true)).not.toBeNull();
  expect(await listMaterialTables("ag/1")).toEqual(["/reader-api/materials/ag/1/content"]);
});

it("goes on with the public contents when the sign-in has run out", async () => {
  await getMaterialSignedIn("ag/1", true);
  readerStatus = 401;
  expect(await listMaterialTables("ag/1")).toEqual(["/api/materials/ag/1/content"]);
  calls = [];
  await listMaterialTables("ag/1");
  expect(calls).toEqual([["/api/materials/ag/1/content", undefined]]);
  expect(await getMaterialSignedIn("ag/1", true)).toBeNull();
});
