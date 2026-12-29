// Where to go after signing in. Used by the Worker and by /admin, so no `@/` imports.

/** The page to go back to: always a path on this site. */
export function safeNext(value: unknown, origin: string): string {
  try {
    const target = new URL(String(value ?? '/'), origin);
    // One leading slash, or `//host` would leave the site as a Location.
    if (target.origin === origin) return `/${target.pathname.replace(/^\/+/, '')}${target.search}${target.hash}`;
  } catch {
    // Not a URL.
  }
  return '/';
}

/** Is this path in /admin? The router ignores case and decodes %61, so this does too, or a reader could loop. */
export function isAdminPath(path: string): boolean {
  let plain = path.split(/[?#]/)[0];
  try {
    plain = decodeURIComponent(plain);
  } catch {
    // A stray %: compare it as it is.
  }
  return /^\/admin(\/|$)/i.test(plain);
}

/** The same for staff: the dashboard when no page was asked for, never a step of the sign-in itself. */
export function staffNext(value: unknown, origin: string): string {
  const next = value ? safeNext(value, origin) : '/admin';
  return /^\/admin\/(login|callback)(?![^/?#])/i.test(next) ? '/admin' : next;
}
