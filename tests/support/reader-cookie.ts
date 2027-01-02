// SPDX-License-Identifier: Hippocratic-3.0
import { signPass, tokenCookie } from '../../worker/visitor-limits';

export const READER_TOKEN = 'bearer-of-the-reader';

/** The cookies of a signed-in reader: the pass, and the sign-in for the API. */
export async function readerCookie(secret: string, id = 'c', now = Date.now()): Promise<string> {
  const member = { level: 'member', id: id.repeat(32), account: `person-${id}` } as const;
  const token = await tokenCookie(secret, member.id, READER_TOKEN, 3600);
  return `${await signPass(secret, member, now)}; ${token!.split(';')[0]}`;
}
