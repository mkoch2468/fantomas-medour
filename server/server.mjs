// Fantomas a Medour – vzorový server REST API pro SQL databázi.
// Aplikace v prohlížeči nikdy nedostane heslo k databázi; zná jen adresu tohoto serveru a klíč API.
//
// Spuštění (Node.js 22+):
//   API_KEY=tajny-klic DB=sqlite:./fantomas.db node server.mjs
// Proměnné prostředí:
//   PORT          port serveru (výchozí 8787)
//   API_KEY       klíč, který aplikace posílá v hlavičce Authorization: Bearer … (povinné)
//   DB            sqlite:./soubor.db | postgres://uzivatel:heslo@server/db | mssql://uzivatel:heslo@server/db | mysql://uzivatel:heslo@server/db
//   CORS_ORIGIN   adresa aplikace, např. https://fantomas.firma.cz (výchozí * = kdokoli s klíčem)
//   STATIC        složka s aplikací (index.html); server ji pak sám zobrazí na stejné adrese
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PORT = +process.env.PORT || 8787;
const KEY = process.env.API_KEY || '';
const DB = process.env.DB || 'sqlite:./fantomas.db';
const ORIGIN = process.env.CORS_ORIGIN || '*';
const STATIC = process.env.STATIC ? path.resolve(process.env.STATIC) : null;
if (!KEY) { console.error('Chybí API_KEY.'); process.exit(1); }

/* ---------- databáze: jedno rozhraní pro SQLite, PostgreSQL, MS SQL a MySQL ---------- */
const kind = DB.split(':')[0];
const T = { // typy sloupců podle databáze
  sqlite:   { txt: 'TEXT', big: 'TEXT', bin: 'BLOB', s: n => `TEXT` },
  postgres: { txt: 'TEXT', big: 'TEXT', bin: 'BYTEA', s: n => `VARCHAR(${n})` },
  mssql:    { txt: 'NVARCHAR(400)', big: 'NVARCHAR(MAX)', bin: 'VARBINARY(MAX)', s: n => `NVARCHAR(${n})` },
  mysql:    { txt: 'TEXT', big: 'LONGTEXT', bin: 'LONGBLOB', s: n => `VARCHAR(${n})` },
}[kind === 'postgresql' ? 'postgres' : kind];
if (!T) { console.error('Neznámý typ databáze v DB: ' + kind); process.exit(1); }

let db; // { all(sql, params) → řádky, run(sql, params) → počet změněných řádků }
async function connect() {
  if (kind === 'sqlite') {
    const { DatabaseSync } = await import('node:sqlite');
    const d = new DatabaseSync(DB.slice(7));
    db = { all: async (q, p = []) => d.prepare(q).all(...p), run: async (q, p = []) => Number(d.prepare(q).run(...p).changes) };
  } else if (kind === 'postgres' || kind === 'postgresql') {
    const { default: pg } = await import('pg'); // npm install pg
    const pool = new pg.Pool({ connectionString: DB });
    const conv = q => { let i = 0; return q.replace(/\?/g, () => '$' + (++i)); };
    db = { all: async (q, p = []) => (await pool.query(conv(q), p)).rows, run: async (q, p = []) => (await pool.query(conv(q), p)).rowCount };
  } else if (kind === 'mssql') {
    const { default: sql } = await import('mssql'); // npm install mssql
    const u = new URL(DB);
    const pool = await sql.connect({ server: u.hostname, port: +u.port || 1433, user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
      database: u.pathname.slice(1), options: { encrypt: u.searchParams.get('encrypt') !== 'false', trustServerCertificate: u.searchParams.get('trust') === 'true' } });
    const exec = async (q, p = []) => { const r = pool.request(); let i = 0; p.forEach((v, k) => r.input('p' + k, v)); return r.query(q.replace(/\?/g, () => '@p' + (i++))); };
    db = { all: async (q, p) => (await exec(q, p)).recordset || [], run: async (q, p) => (await exec(q, p)).rowsAffected.reduce((a, b) => a + b, 0) };
  } else if (kind === 'mysql') {
    const mysql = await import('mysql2/promise'); // npm install mysql2
    const pool = mysql.createPool(DB);
    db = { all: async (q, p = []) => (await pool.query(q, p))[0], run: async (q, p = []) => (await pool.query(q, p))[0].affectedRows };
  }
}

const COLS = ['id', 'rec_time', 'rec_date', 'rec_hour', 'person_id', 'person_name', 'project_id', 'project_name', 'zone_id', 'zone_name',
  'output', 'code', 'x', 'y', 'status', 'device', 'version', 'grp'];
async function setup() {
  const s = T.s, tables = {
    fm_docs: `col ${s(40)} NOT NULL, id ${s(100)} NOT NULL, data ${T.big} NOT NULL, updated ${s(40)}, PRIMARY KEY (col, id)`,
    fm_records: `id ${s(40)} NOT NULL PRIMARY KEY, rec_time ${s(40)}, rec_date ${s(10)}, rec_hour INT, person_id ${s(100)}, person_name ${s(200)},
      project_id ${s(100)}, project_name ${s(200)}, zone_id ${s(100)}, zone_name ${s(200)}, output ${s(200)}, code ${s(60)},
      x FLOAT, y FLOAT, status ${s(10)}, device ${s(60)}, version INT, grp ${s(60)}`,
    fm_files: `name ${s(100)} NOT NULL PRIMARY KEY, type ${s(60)}, data ${T.bin}`,
  };
  for (const [t, c] of Object.entries(tables))
    await db.run(kind === 'mssql' ? `IF OBJECT_ID('${t}','U') IS NULL CREATE TABLE ${t} (${c})` : `CREATE TABLE IF NOT EXISTS ${t} (${c})`);
  for (const ix of ['rec_date', 'person_id'])
    try { await db.run(kind === 'mssql' ? `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='ix_fm_${ix}') CREATE INDEX ix_fm_${ix} ON fm_records(${ix})` : `CREATE INDEX ${kind === 'mysql' ? '' : 'IF NOT EXISTS '}ix_fm_${ix} ON fm_records(${ix})`); } catch (e) { /* index už existuje */ }
}
// vložit nebo přepsat řádek (upsert) podle databáze
async function upsert(table, keys, cols, vals) {
  const ph = cols.map(() => '?').join(','), upd = cols.filter(c => !keys.includes(c));
  if (kind === 'mssql') {
    const on = keys.map(k => `t.${k}=s.${k}`).join(' AND ');
    return db.run(`MERGE ${table} AS t USING (SELECT ${cols.map(c => `? AS ${c}`).join(',')}) AS s ON ${on}
      WHEN MATCHED THEN UPDATE SET ${upd.map(c => `${c}=s.${c}`).join(',')} WHEN NOT MATCHED THEN INSERT (${cols}) VALUES (${cols.map(c => 's.' + c)});`, vals);
  }
  if (kind === 'mysql') return db.run(`INSERT INTO ${table} (${cols}) VALUES (${ph}) ON DUPLICATE KEY UPDATE ${upd.map(c => `${c}=VALUES(${c})`).join(',')}`, vals);
  return db.run(`INSERT INTO ${table} (${cols}) VALUES (${ph}) ON CONFLICT (${keys}) DO UPDATE SET ${upd.map(c => `${c}=excluded.${c}`).join(',')}`, vals);
}
const toRow = i => [String(i.id), i.t, String(i.t).slice(0, 10), +String(i.t).slice(11, 13) || 0, i.p, i.pn, i.s, i.sn, i.z || '', i.zz || '', i.zn || '', i.zc || '',
  +i.x || 0, +i.y || 0, i.st || 'ok', i.device || '', +i.v || 1, i.g || ''];
const fromRow = r => ({ id: r.id, t: r.rec_time, date: r.rec_date, p: r.person_id, pn: r.person_name, s: r.project_id, sn: r.project_name, z: r.zone_id || null,
  zz: r.zone_name, zn: r.output, zc: r.code, c: '', x: +r.x, y: +r.y, st: r.status, device: r.device, v: +r.version, g: r.grp });

/* ---------- HTTP ---------- */
const COLL = new Set(['scenes', 'people', 'settings']);
const okKey = h => { const a = Buffer.from(String(h || '').replace(/^Bearer\s+/i, '')), b = Buffer.from(KEY); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const body = (req, max = 15e6) => new Promise((ok, ko) => { const ch = []; let n = 0;
  req.on('data', c => { n += c.length; if (n > max) { ko(Object.assign(new Error('Příliš velký požadavek'), { code: 413 })); req.destroy(); } else ch.push(c); });
  req.on('end', () => ok(Buffer.concat(ch))); req.on('error', ko); });
const json = async req => { const b = await body(req); return b.length ? JSON.parse(b) : {}; };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

const server = http.createServer(async (req, res) => {
  const send = (code, data, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': ORIGIN, 'Cache-Control': 'no-store' });
    res.end(type === 'application/json' ? JSON.stringify(data) : data); };
  try {
    const u = new URL(req.url, 'http://x'), p = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE',
      'Access-Control-Allow-Headers': 'Authorization,Content-Type', 'Access-Control-Max-Age': '86400' }); return res.end(); }
    // obrázky projektů (bez klíče, aby je zobrazil <img>; jména jsou náhodná)
    if (p[0] === 'files' && p[1] && req.method === 'GET') {
      const r = (await db.all('SELECT type, data FROM fm_files WHERE name=?', [p[1]]))[0];
      if (!r) return send(404, { error: 'nenalezeno' });
      res.writeHead(200, { 'Content-Type': r.type, 'Access-Control-Allow-Origin': ORIGIN, 'Cache-Control': 'public, max-age=31536000, immutable' }); return res.end(Buffer.from(r.data));
    }
    if (p[0] !== 'api') { // aplikace (volitelně)
      if (!STATIC || req.method !== 'GET') return send(404, { error: 'nenalezeno' });
      const f = path.join(STATIC, path.normalize(u.pathname === '/' ? '/index.html' : u.pathname));
      if (!f.startsWith(STATIC) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(404, 'Nenalezeno', 'text/plain');
      return send(200, fs.readFileSync(f), MIME[path.extname(f)] || 'application/octet-stream');
    }
    if (!okKey(req.headers.authorization)) return send(401, { error: 'neplatný klíč API' });
    const [, a, b, c] = p, m = req.method;
    if (a === 'health' && m === 'GET') return send(200, { ok: true, db: kind });
    if (a === 'setup' && m === 'POST') { await setup(); return send(200, { ok: true }); }
    if (a === 'docs' && COLL.has(b)) {
      if (m === 'GET' && !c) return send(200, (await db.all('SELECT id, data FROM fm_docs WHERE col=?', [b])).map(r => ({ ...JSON.parse(r.data), id: r.id })));
      if (m === 'PUT' && c) { const d = await json(req); delete d.id; await upsert('fm_docs', ['col', 'id'], ['col', 'id', 'data', 'updated'], [b, c, JSON.stringify(d), new Date().toISOString()]); return send(200, { ok: true }); }
      if (m === 'DELETE' && c) { await db.run('DELETE FROM fm_docs WHERE col=? AND id=?', [b, c]); return send(200, { ok: true }); }
    }
    if (a === 'records') {
      if (m === 'GET' && !b) { const from = u.searchParams.get('from') || '0000-01-01', to = u.searchParams.get('to') || '9999-12-31';
        return send(200, (await db.all('SELECT * FROM fm_records WHERE rec_date>=? AND rec_date<=? ORDER BY rec_time', [from, to])).map(fromRow)); }
      if (m === 'POST' && !b) { const list = await json(req); if (!Array.isArray(list)) return send(400, { error: 'očekávám pole záznamů' });
        for (const i of list) await upsert('fm_records', ['id'], COLS, toRow(i)); return send(200, { ok: true, n: list.length }); }
      if (m === 'POST' && b === 'delete') { const { ids = [] } = await json(req); let n = 0;
        for (let k = 0; k < ids.length; k += 200) { const part = ids.slice(k, k + 200); n += await db.run(`DELETE FROM fm_records WHERE id IN (${part.map(() => '?')})`, part); }
        return send(200, { ok: true, n }); }
      if (m === 'POST' && b === 'anonymize') { const { person, p: pid = 'anon', pn = 'Anonymní' } = await json(req);
        if (!person) return send(400, { error: 'chybí osoba' });
        const n = await db.run('UPDATE fm_records SET person_id=?, person_name=? WHERE person_id=?', [pid, pn, person]); return send(200, { ok: true, n }); }
    }
    if (a === 'files' && m === 'POST') { const type = String(req.headers['content-type'] || 'image/jpeg').split(';')[0];
      if (!/^image\/(jpeg|png|webp|svg\+xml|gif)$/.test(type)) return send(415, { error: 'jen obrázky' });
      const name = crypto.randomBytes(12).toString('hex') + ({ 'image/png': '.png', 'image/webp': '.webp', 'image/svg+xml': '.svg', 'image/gif': '.gif' }[type] || '.jpg');
      await upsert('fm_files', ['name'], ['name', 'type', 'data'], [name, type, await body(req)]); return send(200, { ok: true, url: '/files/' + name }); }
    return send(404, { error: 'neznámý požadavek' });
  } catch (e) { console.error(e); send(e.code === 413 ? 413 : e instanceof SyntaxError ? 400 : 500, { error: e.code === 413 ? e.message : 'chyba serveru' }); }
});

await connect(); await setup();
server.listen(PORT, () => console.log(`Fantomas a Medour API běží na http://localhost:${PORT} (databáze: ${kind})`));
