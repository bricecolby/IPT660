'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const projectRoot = path.resolve(__dirname, '..');
const previewRoot = path.join(projectRoot, 'lms-preview');
const dataRoot = path.join(__dirname, 'data');
fs.mkdirSync(dataRoot, { recursive: true });
const db = new DatabaseSync(path.join(dataRoot, 'interview-ready.sqlite'));
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
const rubric = JSON.parse(fs.readFileSync(path.join(projectRoot, 'feedback_rubric.json'), 'utf8')).feedback_rubric;
const scenarios = new Set(JSON.parse(fs.readFileSync(path.join(projectRoot, 'mock_interview_activity.json'), 'utf8')).activity.scenarios.map(item => item.id));
const criteria = new Set(rubric.checklist_items.map(item => item.id));
const validRatings = new Set(rubric.rating_scale.map(item => item.value));
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/content.js', ['content.js', 'text/javascript; charset=utf-8']],
  ['/account.js', ['account.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']]
]);
const maxVideoBytes = 25 * 1024 * 1024;
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const passwordResetLifetime = 15 * 60 * 1000;

function respond(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

function streamVideo(req, res, video) {
  const bytes = Buffer.from(video.bytes);
  const headers = {
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'Content-Type': video.mime_type,
    'X-Content-Type-Options': 'nosniff'
  };
  const range = req.headers.range;

  if (!range) {
    res.writeHead(200, { ...headers, 'Content-Length': bytes.length });
    if (req.method === 'HEAD') return res.end();
    return res.end(bytes);
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${bytes.length}` });
    return res.end();
  }

  let start;
  let end;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${bytes.length}` });
      return res.end();
    }
    start = Math.max(0, bytes.length - suffixLength);
    end = bytes.length - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : bytes.length - 1;
  }

  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= bytes.length || end < start) {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${bytes.length}` });
    return res.end();
  }
  end = Math.min(end, bytes.length - 1);
  const chunk = bytes.subarray(start, end + 1);
  res.writeHead(206, {
    ...headers,
    'Content-Length': chunk.length,
    'Content-Range': `bytes ${start}-${end}/${bytes.length}`
  });
  if (req.method === 'HEAD') return res.end();
  return res.end(chunk);
}

function fail(res, status, message) {
  respond(res, status, { error: message });
}

async function readBody(req, limit) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > limit) {
      const error = new Error('Request is too large');
      error.status = 413;
      throw error;
    }
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function readJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) {
    const error = new Error('JSON content type required');
    error.status = 415;
    throw error;
  }
  try {
    return JSON.parse((await readBody(req, 16 * 1024)).toString('utf8'));
  } catch (error) {
    if (error.status) throw error;
    const invalid = new Error('Invalid JSON');
    invalid.status = 400;
    throw invalid;
  }
}

function currentUser(req) {
  const cookie = (req.headers.cookie || '').split(';').map(item => item.trim()).find(item => item.startsWith('ir_session='));
  if (!cookie) return null;
  const token = cookie.slice('ir_session='.length);
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return db.prepare('SELECT users.id, users.name, users.email FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?').get(hash, Date.now()) || null;
}

function setSession(res, userId, req) {
  const token = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash, userId, Date.now() + sessionLifetime);
  const secure = req.socket.encrypted ? '; Secure' : '';
  res.setHeader('Set-Cookie', `ir_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`);
}

function clearSession(res, req) {
  const cookie = (req.headers.cookie || '').split(';').map(item => item.trim()).find(item => item.startsWith('ir_session='));
  if (cookie) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(crypto.createHash('sha256').update(cookie.slice('ir_session='.length)).digest('hex'));
  res.setHeader('Set-Cookie', 'ir_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
}

function passwordHash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return salt + ':' + crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(passwordHash(password, salt).split(':')[1], 'hex'));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    const host = req.headers.host;
    if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return fail(res, 403, 'Localhost only');
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin && new URL(req.headers.origin).host !== host) return fail(res, 403, 'Origin mismatch');

    if (req.method === 'GET' && url.pathname === '/api/health') return respond(res, 200, { ready: true });

    if (req.method === 'POST' && url.pathname === '/api/register') {
      const { name, email, password } = await readJson(req);
      const cleanName = String(name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanName || cleanName.length > 120 || !/^\S+@\S+\.\S+$/.test(cleanEmail) || typeof password !== 'string' || password.length < 12 || password.length > 200) return fail(res, 400, 'Enter a name, valid email, and password of at least 12 characters');
      if (db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail)) return fail(res, 409, 'Account already exists');
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)').run(id, cleanName, cleanEmail, passwordHash(password));
      setSession(res, id, req);
      return respond(res, 201, { id, name: cleanName, email: cleanEmail });
    }

    if (req.method === 'POST' && url.pathname === '/api/login') {
      const { email, password } = await readJson(req);
      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase());
      if (!user || typeof password !== 'string' || !verifyPassword(password, user.password_hash)) return fail(res, 401, 'Invalid email or password');
      setSession(res, user.id, req);
      return respond(res, 200, { id: user.id, name: user.name, email: user.email });
    }

    if (req.method === 'POST' && url.pathname === '/api/password-reset/request') {
      const { email } = await readJson(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return fail(res, 400, 'Enter a valid email address');
      db.prepare('DELETE FROM password_reset_tokens WHERE expires_at <= ?').run(Date.now());
      const account = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
      if (!account) return respond(res, 200, { message: 'If that account exists, a reset code is available.' });

      const resetCode = crypto.randomBytes(8).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');
      db.prepare(`
        INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          token_hash = excluded.token_hash,
          expires_at = excluded.expires_at,
          created_at = CURRENT_TIMESTAMP
      `).run(tokenHash, account.id, Date.now() + passwordResetLifetime);
      return respond(res, 200, {
        message: 'Use this one-time local reset code within 15 minutes.',
        resetCode,
        expiresInMinutes: 15
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/password-reset/confirm') {
      const { email, resetCode, password } = await readJson(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanCode = String(resetCode || '').trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(cleanEmail) || !cleanCode || typeof password !== 'string' || password.length < 12 || password.length > 200) {
        return fail(res, 400, 'Enter your email, reset code, and a new password of at least 12 characters');
      }
      const tokenHash = crypto.createHash('sha256').update(cleanCode).digest('hex');
      const reset = db.prepare(`
        SELECT password_reset_tokens.user_id
        FROM password_reset_tokens
        JOIN users ON users.id = password_reset_tokens.user_id
        WHERE users.email = ? AND password_reset_tokens.token_hash = ? AND password_reset_tokens.expires_at > ?
      `).get(cleanEmail, tokenHash, Date.now());
      if (!reset) return fail(res, 400, 'Reset code is invalid or expired');

      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash(password), reset.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(reset.user_id);
      db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(reset.user_id);
      return respond(res, 200, { ok: true });
    }

    if (req.method === 'POST' && url.pathname === '/api/logout') {
      clearSession(res, req);
      return respond(res, 200, { ok: true });
    }

    const user = currentUser(req);
    if (url.pathname.startsWith('/api/') && !user) return fail(res, 401, 'Sign in to save your work');
    if (req.method === 'GET' && url.pathname === '/api/me') return respond(res, 200, user);
    if (req.method === 'PUT' && url.pathname === '/api/profile') {
      const { name } = await readJson(req);
      const cleanName = String(name || '').trim();
      if (!cleanName || cleanName.length > 120) return fail(res, 400, 'Name must be between 1 and 120 characters');
      db.prepare('UPDATE users SET name = ? WHERE id = ?').run(cleanName, user.id);
      return respond(res, 200, { ...user, name: cleanName });
    }
    if (req.method === 'GET' && url.pathname === '/api/state') {
      const ratings = db.prepare('SELECT scenario_id, criteria_json FROM ratings WHERE user_id = ?').all(user.id);
      const videos = db.prepare('SELECT scenario_id FROM videos WHERE user_id = ?').all(user.id).map(row => row.scenario_id);
      return respond(res, 200, { ratings: Object.fromEntries(ratings.map(row => [row.scenario_id, JSON.parse(row.criteria_json)])), videos });
    }

    const ratingMatch = url.pathname.match(/^\/api\/ratings\/([\w-]+)$/);
    if (ratingMatch && req.method === 'PUT') {
      const scenarioId = ratingMatch[1];
      if (!scenarios.has(scenarioId)) return fail(res, 404, 'Question not found');
      const input = await readJson(req);
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.entries(input).some(([id, value]) => !criteria.has(id) || !validRatings.has(Number(value)))) return fail(res, 400, 'Invalid rubric ratings');
      db.prepare('INSERT INTO ratings (user_id, scenario_id, criteria_json) VALUES (?, ?, ?) ON CONFLICT(user_id, scenario_id) DO UPDATE SET criteria_json = excluded.criteria_json, updated_at = CURRENT_TIMESTAMP').run(user.id, scenarioId, JSON.stringify(input));
      return respond(res, 200, { ok: true });
    }

    const videoMatch = url.pathname.match(/^\/api\/videos\/([\w-]+)$/);
    if (videoMatch) {
      const scenarioId = videoMatch[1];
      if (!scenarios.has(scenarioId)) return fail(res, 404, 'Question not found');
      if (req.method === 'GET' || req.method === 'HEAD') {
        const video = db.prepare('SELECT mime_type, bytes FROM videos WHERE user_id = ? AND scenario_id = ?').get(user.id, scenarioId);
        if (!video) return fail(res, 404, 'Recording not found');
        return streamVideo(req, res, video);
      }
      if (req.method === 'PUT') {
        const mime = String(req.headers['content-type'] || '').split(';')[0];
        if (!['video/webm', 'video/mp4'].includes(mime)) return fail(res, 415, 'Use WebM or MP4 video');
        if (Number(req.headers['content-length']) > maxVideoBytes) return fail(res, 413, 'Recording exceeds 25 MB');
        const bytes = await readBody(req, maxVideoBytes);
        if (!bytes.length) return fail(res, 400, 'Recording is empty');
        db.prepare('INSERT INTO videos (user_id, scenario_id, mime_type, bytes) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, scenario_id) DO UPDATE SET mime_type = excluded.mime_type, bytes = excluded.bytes, updated_at = CURRENT_TIMESTAMP').run(user.id, scenarioId, mime, bytes);
        return respond(res, 200, { ok: true });
      }
    }

    if (req.method === 'GET' && staticFiles.has(url.pathname)) {
      const [file, type] = staticFiles.get(url.pathname);
      let bytes = fs.readFileSync(path.join(previewRoot, file));
      if (file === 'index.html') bytes = Buffer.from(bytes.toString('utf8')
        .replace('<script src="app.js', '<script>window.INTERVIEW_READY_BACKEND = true</script>\n  <script src="app.js')
        .replace('</head>', '  <script src="/account.js" defer></script>\n</head>'));
      return respond(res, 200, bytes, type);
    }
    fail(res, 404, 'Not found');
  } catch (error) {
    fail(res, error.status || 500, error.status ? error.message : 'Server error');
    if (!error.status) console.error(error);
  }
});

const port = Number(process.env.PORT || 3000);
server.listen(port, '127.0.0.1', () => console.log(`Interview Ready backend running at http://localhost:${port}`));
