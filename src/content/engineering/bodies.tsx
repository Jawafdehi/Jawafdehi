import { lazy, type ComponentType } from "react";

/**
 * The Engineering articles, kept off the critical path (the same arrangement as
 * src/pages/legal/bodies.ts).
 *
 * The pages are pre-rendered, so they must be eager (src/routes.tsx), but the
 * article text would then sit in every visitor's initial JS
 * (scripts/bundle-budget.mjs) to serve pages few of them open. So the client
 * loads each article lazily, and the server build is handed eager copies:
 * src/entry-server.tsx calls registerEagerEngineeringBodies() with
 * ./eager-bodies, a module the client never imports. EngineeringPage shows the
 * pre-rendered HTML while the chunk loads, so a first visit does not flash empty.
 *
 * Articles are found by file name: <slug>.md is English, <slug>.ne.md Nepali.
 */
export type EngineeringLang = "en" | "ne";

const sources = import.meta.glob<string>("./*.md", { query: "?raw", import: "default" });

export const engineeringBodyKey = (slug: string, lang: EngineeringLang) =>
  `./${slug}${lang === "ne" ? ".ne" : ""}.md`;

export const hasEngineeringBody = (slug: string, lang: EngineeringLang) =>
  engineeringBodyKey(slug, lang) in sources;

let eagerBodies: Record<string, ComponentType> = {};

export function registerEagerEngineeringBodies(bodies: Record<string, ComponentType>) {
  eagerBodies = bodies;
}

// One lazy component per article, made once: lazy() must be stable across renders.
const lazyBodies = new Map<string, ComponentType>();

export function engineeringBody(slug: string, lang: EngineeringLang): ComponentType {
  const key = engineeringBodyKey(slug, lang);
  const eager = eagerBodies[key];
  if (eager) return eager;

  let body = lazyBodies.get(key);
  if (!body) {
    const load = sources[key];
    if (!load) throw new Error(`no engineering article ${key}`);
    body = lazy(async () => {
      const [source, { EngineeringMarkdown }] = await Promise.all([load(), import("./EngineeringMarkdown")]);
      return { default: () => <EngineeringMarkdown source={source} /> };
    });
    lazyBodies.set(key, body);
  }
  return body;
}
