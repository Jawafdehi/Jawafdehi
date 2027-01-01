Jawafdehi (जवाफदेही) means *accountability*. We are building Nepal's permanent corruption case archive: every case structured into who, what and when, with a source behind each claim.

That sounds like a content project. In practice it is an engineering one. The evidence is spread across court registers, CIAA charge sheets, audit reports and government notices, much of it scanned Nepali PDFs dated in Bikram Sambat. Turning that into something a citizen can search in seconds, and trust, takes a real software stack. This article describes how we build it.

## What we build

Everything runs on one backend: a Django monolith at `api.jawafdehi.org`. Until July 2026 we ran three separate systems, for cases, for public entities and for court data. Merging them into one codebase with one deploy was the biggest engineering change we made this year.

| Component | What it does | Stack |
| --- | --- | --- |
| Jawafdehi API | Cases, people and organisations, court records, source documents, budgets. Public read endpoints; some documents need a sign-in | Django, DRF, PostgreSQL, uv |
| [jawafdehi.org](https://jawafdehi.org) | The public site citizens use to search and read cases | React, TypeScript, Vite, Bun |
| [Jawafdehi Chat](https://chat.jawafdehi.org) | An AI assistant that answers questions about cases, with a citation to the record behind each answer | Claude, read-only tools over the API |
| Jawafdehi MCP | The same archive exposed as tools that any AI assistant can call | Python, FastMCP |
| Corruption research | Reproducible analysis of CIAA prosecutions, from raw data to charts | Python, Jupyter |

Inside the monolith, each domain is its own Django app: `entities` for people and organisations, `courts` and `materials` for court records and source documents, `cases` and `review` for the archive itself. Each has its own database behind a router, so one domain's migrations can't break another.

## How we work

We are a small team, so we lean on process and on AI agents. The rules are short and we hold to them.

- **Open source.** The website and our document toolkit, likhit, are public on [GitHub](https://github.com/Jawafdehi). Anyone can read the code and suggest a change.
- **Specs before code.** Any non-trivial feature starts as a written spec: requirements, design, tasks. Recent ones cover a crawler for Nepal's 753 palika websites, public consultation on draft laws, and evals for the chat assistant.
- **Tests are not optional.** Python is tested with pytest and Hypothesis; TypeScript with Vitest. CI runs on every pull request.
- **Every pull request passes three gates.** CI is green, our self-hosted review agent's comments are answered, and a human has reviewed it.
- **Agents write code; humans merge it.** Much of our code is drafted by AI agents, Claude in particular. No agent is ever allowed to merge a pull request, even with approval. That click belongs to a person.
- **Data has an audit trail.** Every change to a case or an entity is versioned, so anyone can see what changed, when and why.

## The hard problems

The interesting engineering at Jawafdehi is rarely about scale. It is about getting messy, high-stakes data exactly right.

**Two calendars.** Nepali sources are dated in Bikram Sambat; most software assumes the Gregorian calendar. A date off by one year can put a verdict before its charge sheet. We convert dates with one shared tool, never by hand.

**Scanned Nepali documents.** Charge sheets, verdicts and audit reports often arrive as scanned PDFs. We run OCR on Nepali text, split documents into readable parts, and keep the original file next to every extract so a reader can check it.

**One person, many spellings.** The same official can appear in Devanagari, in three romanisations and with a title or without. Matching them to a single entity, without merging two different people, is a constant job for both code and caseworkers.

**Charged is not convicted.** The worst mistake we can make is to say someone was convicted when they were only charged, or were acquitted. Our AI chat cites the record for each claim, and we are building evals that test it on legal accuracy, citation integrity and prompt injection hidden inside documents.

**Open but careful.** Published cases are public, but they name real people. Some source documents open only to readers with permission, and write access sits behind single sign-on and roles. AI tools that face the public can read the archive but cannot edit it.

## Infrastructure on a nonprofit budget

We self-host almost everything on a small Kubernetes (k3s) cluster of rented virtual servers across two cloud providers. In 2026 we wound down our managed-cloud setup in favour of it, to keep costs low and keep control of our own data.

| Layer | What we use |
| --- | --- |
| Cluster | k3s on a WireGuard mesh, configured with Kustomize |
| Deploys | Keel watches the image registry and rolls out new builds automatically |
| Database | PostgreSQL, run by CloudNativePG inside the cluster |
| Files and edge | Cloudflare for DNS and CDN; R2 for documents and media |
| Identity and secrets | Zitadel for single sign-on; OpenBao for secrets |
| Infrastructure as code | OpenTofu, with state in R2 |
| Monitoring | Self-hosted VictoriaMetrics and Grafana, plus an uptime status page |

Running our own cluster means we handle our own incidents. We write a correction-of-error report after each one and keep them in our docs, so the next person learns from it.

## Get involved

You don't need to join the team to help. The website's code is public, and you can read published cases through the public API without a login.

1. **Browse the code** on [github.com/Jawafdehi](https://github.com/Jawafdehi). The [website](https://github.com/Jawafdehi/Jawafdehi) is the best place to start.
2. **Build on the data.** Use the public read endpoints at `api.jawafdehi.org`, or connect an AI assistant through the Jawafdehi MCP server.
3. **Open a pull request.** Start small: a bug, a test, a translation. Every contribution goes through the same review as ours.
4. **Talk to us** at [inquiry@jawafdehi.org](mailto:inquiry@jawafdehi.org), or report a case at [report@jawafdehi.org](mailto:report@jawafdehi.org).

If you want to work on hard problems that matter to Nepal, with modern tools and real users, we'd like to hear from you.
