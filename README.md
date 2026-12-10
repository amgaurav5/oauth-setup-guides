# OAuth app setup guides

A working slice of the "OAuth app setup and approval" problem: a developer looks up an app, gets a guide they can follow and share, and knows what to do next. If the app is not in the library, an agent researches it live and generates a shareable guide.

## Run it

```
node server.js            # Node 18+, zero npm dependencies
```
Open http://localhost:3000. Library guides (GitHub, Slack, Google, Notion) work with no setup.
Live generation needs `ANTHROPIC_API_KEY` (copy `.env.example` to `.env`). No credentials are committed.

## What I learned about the problem

- A provider OAuth app is the app registration a provider needs before your users can connect their accounts. Setup effort and approval vary a lot by provider.
- "Is it hard?" has no single answer. It depends on which scopes you need: Notion needs no review to use OAuth; Slack needs a Marketplace review for public listing; Google adds a yearly third-party security assessment for restricted scopes.
- The two things developers want most are the waiting time and what blocks approval. Official sources often do not state review durations, so the guide must say "unknown" rather than guess.

## Key decisions

1. **Guide is structured data, not prose.** Every guide has difficulty, hands-on vs waiting time, approval needed for dev vs production, ordered steps, blockers and sources. This makes guides comparable across 100 apps and renderable as a shareable page.
2. **Each step is tagged "agent can do" or "you do".** Developers see where an agent helps and where they must log in, pay or submit.
3. **Evidence is first-class.** Each guide separates "confirmed by sources", "not tested hands-on" and "uncertain", and waiting time carries a confidence label (documented / community-reported / unknown).
4. **Live generation = web-search agent with strict rules.** It must use official docs, never invent review times, and must not claim hands-on testing. Output is validated as JSON, then cached and given a shareable URL.
5. **Zero dependencies** so a reviewer can run it in seconds.

## Honest limitations

- The four library guides were researched from official docs found through web search. I did **not** register apps or submit for review, so every guide says "not tested" for that.
- Live generation is implemented but I could not run it without an API key during development; the no-key path was tested. Expect to tune the prompt after the first runs.
- Generated guides are not human-verified. They show sources so the reader can check.
- `/api/generate` has a simple in-memory rate limit (5 new guides per IP per hour, 100 per day; override with `GENERATE_PER_IP_PER_HOUR` and `GENERATE_GLOBAL_PER_DAY`). It resets on restart and there is no auth, so treat it as cost protection, not abuse protection.
- 4 guides, not 100. Scaling path: run the same agent over a list of apps in batch, then spot-check a sample against sources.
- Verified facts to re-check before relying on them: Google CASA timeline and fees come from a Google Health API page; Slack review duration is not published in the pages I read; GitHub's classic OAuth App menu labels were confirmed only from an old docs version.
