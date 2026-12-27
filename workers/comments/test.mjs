import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';

// Faux D1 en mémoire, limité aux requêtes exactes du worker.
function fakeDb() {
  const rows = [];
  return {
    rows,
    prepare(sql) {
      let params = [];
      const stmt = {
        bind(...p) { params = p; return stmt; },
        async run() {
          if (sql.startsWith('INSERT INTO avis')) {
            const [recette, nom, email_hash, note, texte, avatar, statut, ip_hash, cree_le] = params;
            rows.push({ recette, nom, email_hash, note, texte, avatar, statut, ip_hash, cree_le });
            return { success: true };
          }
          throw new Error(`SQL inattendu (run) : ${sql}`);
        },
        async first() {
          if (sql.includes('FROM avis WHERE ip_hash = ?')) {
            const [ipHash, since] = params;
            return { n: rows.filter((r) => r.ip_hash === ipHash && r.cree_le > since).length };
          }
          if (sql.includes('AVG(note)')) {
            const ok = rows.filter((r) => r.recette === params[0] && r.statut === 'approuve');
            return { n: ok.length, moy: ok.length ? ok.reduce((s, r) => s + r.note, 0) / ok.length : null };
          }
          throw new Error(`SQL inattendu (first) : ${sql}`);
        },
        async all() {
          if (sql.includes("statut = 'approuve' ORDER BY")) {
            const ok = rows
              .filter((r) => r.recette === params[0] && r.statut === 'approuve')
              .sort((a, b) => b.cree_le - a.cree_le)
              .map(({ nom, note, texte, avatar, cree_le }) => ({ nom, note, texte, avatar, cree_le }));
            return { results: ok };
          }
          throw new Error(`SQL inattendu (all) : ${sql}`);
        },
      };
      return stmt;
    },
  };
}

const ORIGIN = 'https://airfryergourmand.fr';
const post = (body, headers = {}) => new Request(`${ORIGIN}/api/avis`, {
  method: 'POST',
  headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});
const valid = {
  recette: 'msemen-farci-air-fryer', nom: 'Sara B.', email: 'Sara@Example.fr',
  note: 5, texte: 'Testé ce week-end, doré et fondant.', avatar: 'avatar-02', site_web: '',
};

test('POST valide : 202, avis en attente, e-mail jamais stocké en clair', async () => {
  const DB = fakeDb();
  const res = await worker.fetch(post(valid), { DB });
  assert.equal(res.status, 202);
  assert.equal(DB.rows.length, 1);
  const row = DB.rows[0];
  assert.equal(row.statut, 'en_attente');
  assert.equal(row.avatar, 'avatar-02');
  assert.match(row.email_hash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(row).includes('Sara@Example.fr'));
  assert.ok(!JSON.stringify(row).toLowerCase().includes('sara@example.fr'));
});

test('avatar absent ou « aleatoire » : un avatar de la liste est attribué', async () => {
  const DB = fakeDb();
  const { avatar, ...sansAvatar } = valid;
  const res = await worker.fetch(post(sansAvatar), { DB });
  assert.equal(res.status, 202);
  assert.match(DB.rows[0].avatar, /^avatar-(0[1-9]|10)$/);
});

test('honeypot rempli : faux succès, rien en base', async () => {
  const DB = fakeDb();
  const res = await worker.fetch(post({ ...valid, site_web: 'http://spam.example' }), { DB });
  assert.equal(res.status, 202);
  assert.equal(DB.rows.length, 0);
});

test('validations : note hors plage, e-mail invalide, slug invalide -> 400', async () => {
  const DB = fakeDb();
  for (const bad of [
    { ...valid, note: 6 }, { ...valid, note: 0 }, { ...valid, note: 4.5 },
    { ...valid, email: 'pas-un-email' }, { ...valid, recette: '../etc' },
    { ...valid, nom: 'x' }, { ...valid, texte: 'ab' },
  ]) {
    const res = await worker.fetch(post(bad), { DB });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
  assert.equal(DB.rows.length, 0);
});

test('origine inconnue en POST -> 403', async () => {
  const DB = fakeDb();
  const res = await worker.fetch(post(valid, { Origin: 'https://evil.example' }), { DB });
  assert.equal(res.status, 403);
  assert.equal(DB.rows.length, 0);
});

test('limitation de débit : le 6e envoi de la même IP est refusé', async () => {
  const DB = fakeDb();
  const headers = { 'CF-Connecting-IP': '203.0.113.7' };
  for (let i = 0; i < 5; i++) {
    assert.equal((await worker.fetch(post(valid, headers), { DB })).status, 202);
  }
  assert.equal((await worker.fetch(post(valid, headers), { DB })).status, 429);
});

test('GET : seuls les approuvés, moyenne réelle, aucun champ e-mail', async () => {
  const DB = fakeDb();
  await worker.fetch(post(valid), { DB });
  await worker.fetch(post({ ...valid, nom: 'Yanis', note: 4, texte: 'Très bon, un peu sec.' }), { DB });
  await worker.fetch(post({ ...valid, nom: 'Spam', note: 1, texte: 'Jamais approuvé.' }), { DB });
  DB.rows[0].statut = 'approuve';
  DB.rows[1].statut = 'approuve';
  const res = await worker.fetch(new Request(`${ORIGIN}/api/avis?recette=${valid.recette}`), { DB });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.summary, { count: 2, average: 4.5 });
  assert.equal(data.comments.length, 2);
  assert.ok(!JSON.stringify(data).includes('email'));
  assert.ok(!JSON.stringify(data).includes('Spam'));
});

test('GET sans avis approuvé : count 0, average null (pas de note inventée)', async () => {
  const DB = fakeDb();
  const res = await worker.fetch(new Request(`${ORIGIN}/api/avis?recette=${valid.recette}`), { DB });
  const data = await res.json();
  assert.deepEqual(data.summary, { count: 0, average: null });
  assert.deepEqual(data.comments, []);
});

test('sans binding DB : 503 explicite', async () => {
  const res = await worker.fetch(new Request(`${ORIGIN}/api/avis?recette=${valid.recette}`), {});
  assert.equal(res.status, 503);
});
