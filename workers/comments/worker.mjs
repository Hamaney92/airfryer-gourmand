// API « avis » d'Airfryer Gourmand : notes et commentaires des recettes.
//
// Routes (même origine que le site, via la route Cloudflare /api/avis*) :
//   GET  /api/avis?recette=<slug>  -> avis approuvés + moyenne (aucun e-mail)
//   POST /api/avis                 -> nouvel avis, statut « en_attente »
//
// Principes :
// - L'e-mail n'est jamais stocké en clair ni renvoyé : seul son SHA-256 part
//   en base (déduplication / anti-abus), jamais côté public.
// - Tout avis arrive en « en_attente » et n'apparaît qu'après approbation
//   manuelle (voir README.md : 3 commandes SQL D1).
// - Anti-spam : champ honeypot « site_web » (invisible) + limitation par IP
//   (hachée) : 5 envois par fenêtre de 10 minutes, comptés en base.

export const AVATARS = [
  'avatar-01', 'avatar-02', 'avatar-03', 'avatar-04', 'avatar-05',
  'avatar-06', 'avatar-07', 'avatar-08', 'avatar-09', 'avatar-10',
];

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,120}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_S = 600;
const MAX_BODY_BYTES = 8192;

const ALLOWED_ORIGIN_RES = [
  /^https:\/\/airfryergourmand\.fr$/,
  /^https:\/\/www\.airfryergourmand\.fr$/,
  /^https:\/\/[a-z0-9-]+\.airfryer-gourmand\.pages\.dev$/,
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
];

function corsOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  return ALLOWED_ORIGIN_RES.some((re) => re.test(origin)) ? origin : null;
}

function json(data, status, request, extraHeaders = {}) {
  const headers = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  };
  const origin = request ? corsOrigin(request) : null;
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  return Response.json(data, { status, headers });
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length >= 1 && cleaned.length <= max ? cleaned : null;
}

async function readJsonBody(request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    return { error: 'JSON requis.', status: 415 };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: 'Demande vide.', status: 400 };
  let bytes = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > MAX_BODY_BYTES) {
      await reader.cancel();
      return { error: 'Demande trop longue.', status: 413 };
    }
    chunks.push(value);
  }
  try {
    const buf = new Uint8Array(bytes);
    let i = 0;
    for (const c of chunks) { buf.set(c, i); i += c.length; }
    const body = JSON.parse(new TextDecoder().decode(buf));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('bad');
    return { body };
  } catch {
    return { error: 'JSON invalide.', status: 400 };
  }
}

async function listApproved(request, env, url) {
  const recette = url.searchParams.get('recette') ?? '';
  if (!SLUG_RE.test(recette)) return json({ error: 'Recette invalide.' }, 400, request);
  const summary = await env.DB.prepare(
    "SELECT COUNT(*) AS n, AVG(note) AS moy FROM avis WHERE recette = ? AND statut = 'approuve'",
  ).bind(recette).first();
  const { results } = await env.DB.prepare(
    "SELECT nom, note, texte, avatar, cree_le FROM avis WHERE recette = ? AND statut = 'approuve' ORDER BY cree_le DESC LIMIT 100",
  ).bind(recette).all();
  const count = Number(summary?.n ?? 0);
  return json({
    recette,
    summary: {
      count,
      average: count > 0 ? Math.round(Number(summary.moy) * 10) / 10 : null,
    },
    comments: (results ?? []).map((row) => ({
      nom: row.nom,
      note: row.note,
      texte: row.texte,
      avatar: AVATARS.includes(row.avatar) ? row.avatar : 'avatar-fallback',
      date: new Date(Number(row.cree_le) * 1000).toISOString(),
    })),
  }, 200, request, { 'Cache-Control': 'public, max-age=60' });
}

async function createReview(request, env) {
  const parsed = await readJsonBody(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, request);
  const { body } = parsed;

  // Honeypot : un humain ne voit pas ce champ. S'il est rempli, on répond
  // comme un succès mais on n'enregistre rien.
  if (typeof body.site_web === 'string' && body.site_web.trim() !== '') {
    return json({ status: 'en_attente', message: 'Merci ! Votre avis apparaîtra après validation.' }, 202, request);
  }

  const recette = typeof body.recette === 'string' ? body.recette : '';
  if (!SLUG_RE.test(recette)) return json({ error: 'Recette invalide.' }, 400, request);

  const nom = cleanText(body.nom, 60);
  if (!nom || nom.length < 2) return json({ error: 'Indiquez un nom (2 à 60 caractères).' }, 400, request);

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return json({ error: 'Adresse e-mail invalide.' }, 400, request);
  }

  const note = body.note;
  if (!Number.isInteger(note) || note < 1 || note > 5) {
    return json({ error: 'Choisissez une note entre 1 et 5 étoiles.' }, 400, request);
  }

  const texte = cleanText(body.texte, 1000);
  if (!texte || texte.length < 3) {
    return json({ error: 'Écrivez un commentaire (3 à 1000 caractères).' }, 400, request);
  }

  const now = Math.floor(Date.now() / 1000);
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const ipHash = ip ? await sha256Hex(`ip:${ip}`) : null;

  if (ipHash) {
    const recent = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM avis WHERE ip_hash = ? AND cree_le > ?',
    ).bind(ipHash, now - RATE_LIMIT_WINDOW_S).first();
    if (Number(recent?.n ?? 0) >= RATE_LIMIT_MAX) {
      return json({ error: 'Trop d\u2019avis envoyés en peu de temps. Réessayez dans quelques minutes.' }, 429, request);
    }
  }

  const emailHash = await sha256Hex(`avis:${email}`);
  let avatar = typeof body.avatar === 'string' ? body.avatar : '';
  if (!AVATARS.includes(avatar)) {
    // « Aléatoire » (ou valeur absente) : tirage stable à partir de l'e-mail.
    const n = parseInt(emailHash.slice(0, 8), 16);
    avatar = AVATARS[n % AVATARS.length];
  }

  await env.DB.prepare(
    'INSERT INTO avis (recette, nom, email_hash, note, texte, avatar, statut, ip_hash, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(recette, nom, emailHash, note, texte, avatar, 'en_attente', ipHash, now).run();

  return json({ status: 'en_attente', message: 'Merci ! Votre avis apparaîtra après validation.' }, 202, request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/avis') {
      return json({ error: 'Not found' }, 404, request);
    }
    if (request.method === 'OPTIONS') {
      const origin = corsOrigin(request);
      if (!origin) return json({ error: 'Origine refusée.' }, 403, request);
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          'Vary': 'Origin',
        },
      });
    }
    // Les écritures exigent une origine connue ; les lectures sont publiques.
    if (request.method === 'POST' && !corsOrigin(request)) {
      return json({ error: 'Origine refusée.' }, 403, request);
    }
    if (!env.DB) return json({ error: 'Service avis non configuré.' }, 503, request);
    try {
      if (request.method === 'GET') return await listApproved(request, env, url);
      if (request.method === 'POST') return await createReview(request, env);
      return json({ error: 'Méthode non autorisée.' }, 405, request);
    } catch {
      return json({ error: 'Service temporairement indisponible.' }, 503, request);
    }
  },
};
