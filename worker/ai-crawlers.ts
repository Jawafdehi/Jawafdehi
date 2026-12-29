// SPDX-License-Identifier: Hippocratic-3.0
// AI crawlers may read published cases and nothing else. The name is enough to refuse
// one; a crawler that hides its name is limited like any visitor. Static files are
// answered before the Worker, so for those the rule is in public/robots.txt.
//
// Not in the list: meta-externalagent. Facebook and Instagram fetch the pictures and
// videos we publish there with it (see public/robots.txt), so it must not be refused.

const AI_CRAWLERS =
  /gptbot|chatgpt-user|oai-searchbot|claudebot|claude-searchbot|claude-user|claude-web|anthropic-ai|perplexitybot|perplexity-user|ccbot|bytespider|amazonbot|cohere-ai|mistralai-user|diffbot|duckassistbot|youbot/i;

export const isAiCrawler = (env: { VISITOR_AI_CRAWLERS?: string }, userAgent: string | null): boolean =>
  env.VISITOR_AI_CRAWLERS === 'on' && AI_CRAWLERS.test(userAgent ?? '');

/** A case, its share picture, and what a crawler needs to find cases. */
export const openToAiCrawlers = (path: string): boolean =>
  /^\/(case\/[^/]+\/?|assets\/og\/case\/[^/]+\.jpg|robots\.txt|sitemap[\w/-]*\.xml)$/.test(path);

export const aiCrawlerRefusal = (): Response =>
  new Response('AI crawlers may read published cases only: https://jawafdehi.org/case/', {
    status: 403,
    headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
  });
