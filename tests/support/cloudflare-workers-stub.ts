// SPDX-License-Identifier: Hippocratic-3.0
// Unit-test stand-in for the `cloudflare:workers` runtime module (aliased in
// vitest.config.ts). The Workers only need base classes that keep ctx.
export class WorkerEntrypoint<Env = unknown> {
  protected ctx: unknown;
  protected env: Env;
  constructor(ctx: unknown, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}

export class DurableObject {
  protected ctx: unknown;
  constructor(ctx: unknown) {
    this.ctx = ctx;
  }
}
