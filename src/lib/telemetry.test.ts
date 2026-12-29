// SPDX-License-Identifier: LicenseRef-Hippocratic-3.0
import { afterEach, expect, it, vi } from "vitest";

const init = vi.fn();
vi.mock("@sentry/react", () => ({ init, browserTracingIntegration: () => ({}), addIntegration: () => {} }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  init.mockClear();
});

it("a closed-system build reports nowhere, even with a Sentry DSN set", async () => {
  vi.stubEnv("VITE_CLOSED_SITE", "true");
  vi.stubEnv("VITE_SENTRY_DSN", "https://key@sentry.example/1");
  const { telemetryAllowedHere } = await import("./telemetry");
  const { initSentry } = await import("./sentry");
  initSentry();
  expect(telemetryAllowedHere()).toBe(false);
  expect(init).not.toHaveBeenCalled();
});

it("a normal build with a DSN still reports", async () => {
  vi.stubEnv("VITE_SENTRY_DSN", "https://key@sentry.example/1");
  const { initSentry } = await import("./sentry");
  initSentry();
  expect(init).toHaveBeenCalledOnce();
});
