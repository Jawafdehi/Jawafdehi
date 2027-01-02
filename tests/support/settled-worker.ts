// SPDX-License-Identifier: Hippocratic-3.0
import worker from '../../worker';

/** The site, answering only when its background work is done: nothing of it reaches the next test. */
export async function fetchSettled(request: Request, env: unknown, ctx: object = {}): Promise<Response> {
  const waiting: Promise<unknown>[] = [];
  const res = await worker.fetch(request, env as never, { waitUntil: (work: Promise<unknown>) => void waiting.push(work), ...ctx } as never);
  await Promise.all(waiting);
  return res;
}
