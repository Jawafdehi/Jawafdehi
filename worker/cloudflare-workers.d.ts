// SPDX-License-Identifier: Hippocratic-3.0
// Types for the pieces of the Workers runtime module the Workers use. The
// project does not depend on @cloudflare/workers-types; this keeps editors and
// any type check of worker.ts honest without adding it.
declare module 'cloudflare:workers' {
  export class WorkerEntrypoint<Env = unknown> {
    protected ctx: unknown;
    protected env: Env;
    constructor(ctx: unknown, env: Env);
  }
  /** The slice of a SQLite-backed Durable Object worker/visitor-counter.ts uses. */
  export class DurableObject {
    protected ctx: {
      storage: {
        kv: { get<T>(key: string): T | undefined; put(key: string, value: unknown): void };
        setAlarm(time: number): Promise<void>;
        deleteAll(): Promise<void>;
      };
    };
    constructor(ctx: unknown, env: unknown);
  }
}
