// Jungle Survival leaderboard API — Cloudflare Worker + KV.
// Score is computed server-side: round((days*1000 + seconds + (won?5000:0)) * difficultyMultiplier)
// Multipliers: easy 0.8, normal 1, hard 1.5. Validation mirrors the planned DB constraints.

const MULT = { easy: 0.8, normal: 1, hard: 1.5 };
const KEY = 'scores:v1';
const MAX_ENTRIES = 500;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS },
  });
}

async function loadScores(env) {
  const raw = await env.SCORES.get(KEY);
  if (!raw) return [];
  try { const a = JSON.parse(raw); return Array.isArray(a) ? a : []; } catch { return []; }
}

function cleanName(name) {
  if (typeof name !== 'string') return null;
  const n = name.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().replace(/\s+/g, ' ');
  if (n.length < 2 || n.length > 20) return null;
  return n;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.pathname !== '/scores') return json({ error: 'not found' }, 404);

    if (req.method === 'GET') {
      const range = url.searchParams.get('range') === 'today' ? 'today' : 'all';
      const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get('limit') || '50', 10) || 50));
      let scores = await loadScores(env);
      if (range === 'today') {
        const start = new Date(); start.setUTCHours(0, 0, 0, 0);
        scores = scores.filter(s => s.created_at >= start.getTime());
      }
      scores.sort((a, b) => b.score - a.score || a.created_at - b.created_at);
      return json({ scores: scores.slice(0, limit), total: scores.length });
    }

    if (req.method === 'POST') {
      let body;
      try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
      const name = cleanName(body.player_name);
      const days = Number(body.days_survived);
      const seconds = Number(body.survived_seconds);
      const won = body.won === true;
      const difficulty = MULT[body.difficulty] ? body.difficulty : 'normal';
      if (!name) return json({ error: 'name must be 2-20 characters' }, 400);
      if (!Number.isInteger(days) || days < 0 || days > 3) return json({ error: 'days out of range' }, 400);
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 600) return json({ error: 'seconds out of range' }, 400);
      if (won && days !== 3) return json({ error: 'a win means 3 days survived' }, 400);
      // sanity: seconds should roughly match days elapsed (180s per day, generous bounds)
      if (seconds > (days + 1) * 200 + 60) return json({ error: 'time does not match days' }, 400);

      // per-IP cooldown (30s) against spam
      const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
      const cdKey = 'cd:' + ip;
      if (await env.SCORES.get(cdKey)) return json({ error: 'slow down — wait a few seconds between submissions' }, 429);
      await env.SCORES.put(cdKey, '1', { expirationTtl: 60 }); // KV minimum TTL

      const score = Math.round((days * 1000 + Math.floor(seconds) + (won ? 5000 : 0)) * MULT[difficulty]);
      const entry = {
        id: crypto.randomUUID(),
        player_name: name,
        days_survived: days,
        survived_seconds: Math.floor(seconds),
        won,
        difficulty,
        score,
        created_at: Date.now(),
      };
      const scores = await loadScores(env);
      scores.push(entry);
      scores.sort((a, b) => b.score - a.score || a.created_at - b.created_at);
      const trimmed = scores.slice(0, MAX_ENTRIES);
      await env.SCORES.put(KEY, JSON.stringify(trimmed));
      const rank = trimmed.findIndex(s => s.id === entry.id) + 1;
      return json({ entry, rank: rank || null, top: trimmed.slice(0, 10) }, 201);
    }

    return json({ error: 'method not allowed' }, 405);
  },
};
