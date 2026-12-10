import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const GUIDES = path.join(ROOT, 'guides');
const GENERATED = path.join(GUIDES, 'generated');
const PUBLIC = path.join(ROOT, 'public');
fs.mkdirSync(GENERATED, { recursive: true });

// Minimal .env loader (no dependencies)
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const PORT = process.env.PORT || 3000;
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

const SYSTEM_PROMPT = `You are an OAuth-setup research agent. A developer building an AI agent wants their users to connect a third-party app. Before launch they may need to create an OAuth app with the provider and get it approved.

Use web search to investigate the app's OFFICIAL developer docs and policies. Then output ONE JSON object (no prose, no markdown fences) with exactly this shape:
{
 "app": string, "slug": string (kebab-case), "website": string,
 "difficulty": "easy" | "moderate" | "hard",
 "difficultyWhy": string,
 "summary": string (2-3 sentences),
 "time": { "handsOn": string, "waiting": string, "waitingConfidence": "documented" | "community-reported" | "unknown" },
 "approvalRequired": { "forDevelopment": string, "forProduction": string },
 "steps": [ { "title": string, "detail": string, "owner": "agent" | "developer", "link": string|null } ],
 "requirements": [ string ],
 "blockers": [ { "issue": string, "whatToDo": string } ],
 "agentCanDo": [ string ],
 "developerMustDo": [ string ],
 "sources": [ { "title": string, "url": string, "kind": "official-docs" | "official-policy" | "community" } ],
 "evidence": { "confirmedBySources": [ string ], "notTested": [ string ], "uncertain": [ string ] }
}
Rules: Only state facts you found in sources. Never invent review times; if no official number exists, say so and mark waitingConfidence "unknown". Mark yourself as NOT having tested anything hands-on unless you actually did. Prefer official docs. Be concise and practical. Steps must be ordered and actionable.`;

function slugify(s) {
  return String(s).toLowerCase().replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

function readGuide(slug) {
  for (const dir of [GUIDES, GENERATED]) {
    const f = path.join(dir, `${slug}.json`);
    if (fs.existsSync(f)) {
      const g = JSON.parse(fs.readFileSync(f, 'utf8'));
      g._origin = dir === GENERATED ? 'generated' : 'library';
      return g;
    }
  }
  return null;
}

function listGuides() {
  const out = [];
  for (const dir of [GUIDES, GENERATED]) {
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json'))) {
      const g = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      out.push({ slug: g.slug, app: g.app, difficulty: g.difficulty, summary: g.summary, waiting: g.time?.waiting, origin: dir === GENERATED ? 'generated' : 'library' });
    }
  }
  return out;
}

async function generateGuide(query) {
  if (!process.env.ANTHROPIC_API_KEY) {
    const e = new Error('ANTHROPIC_API_KEY is not set on the server, so live generation is disabled. Library guides still work.');
    e.status = 503; throw e;
  }
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8000,
      system: SYSTEM_PROMPT,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8 }],
      messages: [{ role: 'user', content: `Investigate OAuth app setup and approval for: ${query}\nToday is ${new Date().toISOString().slice(0, 10)}.` }]
    })
  });
  const data = await res.json();
  if (!res.ok) { const e = new Error(data?.error?.message || 'Anthropic API error'); e.status = 502; throw e; }
  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < 0) { const e = new Error('Agent did not return a guide. Try again.'); e.status = 502; throw e; }
  const guide = JSON.parse(text.slice(start, end + 1));
  guide.slug = slugify(guide.slug || guide.app || query);
  guide.generatedAt = new Date().toISOString();
  guide.generatedBy = MODEL;
  fs.writeFileSync(path.join(GENERATED, `${guide.slug}.json`), JSON.stringify(guide, null, 2));
  return guide;
}

// Each live generation costs API money, so cap it per visitor and per day.
const PER_IP_PER_HOUR = Number(process.env.GENERATE_PER_IP_PER_HOUR || 5);
const GLOBAL_PER_DAY = Number(process.env.GENERATE_GLOBAL_PER_DAY || 100);
const ipHits = new Map();   // ip -> timestamps (ms) within the last hour
let dayKey = '', dayCount = 0;

function checkGenerateLimit(req) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').toString().split(',')[0].trim();
  const now = Date.now();
  const recent = (ipHits.get(ip) || []).filter(t => now - t < 3600_000);
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dayKey) { dayKey = today; dayCount = 0; }
  if (recent.length >= PER_IP_PER_HOUR) return `Limit reached: ${PER_IP_PER_HOUR} new guides per hour. Try again later.`;
  if (dayCount >= GLOBAL_PER_DAY) return 'Daily generation limit reached. Library guides still work; try again tomorrow.';
  recent.push(now); ipHits.set(ip, recent); dayCount++;
  return null;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/guides') return send(res, 200, listGuides());
    if (url.pathname.startsWith('/api/guides/')) {
      const g = readGuide(slugify(url.pathname.split('/').pop()));
      return g ? send(res, 200, g) : send(res, 404, { error: 'Guide not found' });
    }
    if (url.pathname === '/api/generate' && req.method === 'POST') {
      let body = ''; for await (const c of req) body += c;
      const query = String(JSON.parse(body || '{}').query || '').trim();
      if (!query || query.length > 200) return send(res, 400, { error: 'Enter an app name or website (max 200 chars).' });
      const existing = readGuide(slugify(query));
      if (existing) return send(res, 200, existing);
      const limitError = checkGenerateLimit(req);
      if (limitError) return send(res, 429, { error: limitError });
      return send(res, 200, await generateGuide(query));
    }
    if (url.pathname.startsWith('/g/')) return send(res, 200, fs.readFileSync(path.join(PUBLIC, 'guide.html')), 'text/html');
    const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname).replace(/^(\.\.[\/\\])+/, ''));
    if (file.startsWith(PUBLIC) && fs.existsSync(file) && fs.statSync(file).isFile())
      return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'text/plain');
    send(res, 404, 'Not found', 'text/plain');
  } catch (e) { send(res, e.status || 500, { error: e.message }); }
}).listen(PORT, () => console.log(`OAuth guides running on http://localhost:${PORT}`));
