// Presentation launcher: starts every project's backend and routes them all
// through one port by subdomain, e.g. http://ean.localhost:8000
//
//   npm run demo        (or: node demo-router.js)
//
// Chrome, Edge, and Firefox resolve *.localhost to this machine automatically.
// No project code is changed; each app still sees itself at "/".

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROUTER_PORT = Number(process.env.DEMO_PORT || 8000);
const root = __dirname;

const projects = [
  {
    id: 'mentor',
    name: 'Mentor Launchpad',
    owner: 'Sarah Allred',
    port: 3000, // hard-coded in server.js
    cwd: root,
    command: ['server.js']
  },
  {
    id: 'ean',
    name: 'Interview Ready',
    owner: 'Ean',
    port: 3001,
    cwd: path.join(root, "Ean's folder", 'backend'),
    command: ['server.js']
  },
  {
    id: 'groupfruit',
    name: 'GroupFruit',
    owner: 'Mary',
    port: 3002,
    cwd: path.join(root, 'GroupFruit.course'),
    command: ['server.mjs']
  },
  {
    id: 'backpocket',
    name: 'Back Pocket',
    owner: 'Sarah Burnett',
    staticDir: path.join(root, 'Back Pocket'),
    note: 'Static page backed by Supabase (needs internet)'
  }
];

const byId = new Map(projects.map(p => [p.id, p]));
const children = [];

// ---------- start backends ----------

function prefixLines(stream, label) {
  let buffer = '';
  stream.on('data', chunk => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) console.log(`${label} ${line}`);
  });
}

function startBackend(project) {
  const label = `[${project.id}]`.padEnd(13);
  const child = spawn(process.execPath, project.command, {
    cwd: project.cwd,
    env: { ...process.env, PORT: String(project.port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  prefixLines(child.stdout, label);
  prefixLines(child.stderr, label);
  child.on('exit', (code, signal) => {
    if (!shuttingDown) console.error(`${label} exited (${signal || `code ${code}`}). ${project.name} will be unavailable.`);
  });
  children.push(child);
}

// ---------- request handling ----------

function projectFromHost(hostHeader) {
  const hostname = String(hostHeader || '').split(':')[0].toLowerCase();
  const match = hostname.match(/^([a-z0-9-]+)\.localhost$/);
  return match ? byId.get(match[1]) : null;
}

function proxy(req, res, project) {
  const target = `localhost:${project.port}`;
  const headers = { ...req.headers, host: target };
  // Ean's backend rejects writes whose Origin doesn't match Host.
  if (headers.origin) headers.origin = `http://${target}`;
  if (headers.referer) {
    try {
      const ref = new URL(headers.referer);
      headers.referer = `http://${target}${ref.pathname}${ref.search}`;
    } catch { delete headers.referer; }
  }

  const upstream = http.request(
    { host: '127.0.0.1', port: project.port, method: req.method, path: req.url, headers },
    upstreamRes => {
      const outHeaders = { ...upstreamRes.headers };
      // Keep redirects on the public hostname.
      if (outHeaders.location) {
        outHeaders.location = outHeaders.location.replace(
          new RegExp(`^https?://(localhost|127\\.0\\.0\\.1):${project.port}`),
          `http://${req.headers.host}`
        );
      }
      res.writeHead(upstreamRes.statusCode, upstreamRes.statusMessage, outHeaders);
      upstreamRes.pipe(res);
    }
  );
  upstream.on('error', error => {
    if (res.headersSent) return res.destroy();
    res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<h1>${project.name} isn't responding</h1><p>Its backend on port ${project.port} failed: ${escapeHtml(error.code || error.message)}. Check the terminal output tagged <code>[${project.id}]</code>.</p>`);
  });
  req.pipe(upstream);
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp'
};

function serveStatic(req, res, project) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { pathname = '/'; }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const filePath = path.resolve(project.staticDir, '.' + pathname);
  if (!filePath.startsWith(project.staticDir + path.sep)) {
    res.writeHead(403); return res.end('Forbidden');
  }
  fs.readFile(filePath, (error, data) => {
    if (error) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function landingPage(res) {
  const cards = projects.map(p => `
      <a class="card" href="http://${p.id}.localhost:${ROUTER_PORT}/">
        <span class="name">${escapeHtml(p.name)}</span>
        <span class="owner">${escapeHtml(p.owner)}</span>
        <span class="url">${p.id}.localhost:${ROUTER_PORT}</span>
        ${p.note ? `<span class="note">${escapeHtml(p.note)}</span>` : ''}
      </a>`).join('');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>IPT 660 Projects</title>
<style>
  :root { color-scheme: light dark; --bg:#f6f7f9; --card:#fff; --fg:#1d2330; --muted:#5d6675; --accent:#2f6fde; --border:#dde1e7; }
  @media (prefers-color-scheme: dark) { :root { --bg:#14171c; --card:#1d2128; --fg:#e8ebf0; --muted:#9aa3b2; --accent:#7aa7ff; --border:#2c323c; } }
  body { margin:0; font:16px/1.5 system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--fg); }
  main { max-width:880px; margin:0 auto; padding:48px 16px; }
  h1 { margin:0 0 4px; font-size:1.8rem; }
  p.sub { margin:0 0 32px; color:var(--muted); }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:16px; }
  .card { display:flex; flex-direction:column; gap:4px; padding:20px; background:var(--card); border:1px solid var(--border); border-radius:12px; text-decoration:none; color:inherit; transition:border-color .15s, transform .15s; }
  .card:hover, .card:focus-visible { border-color:var(--accent); transform:translateY(-2px); }
  .name { font-weight:600; font-size:1.15rem; }
  .owner { color:var(--muted); }
  .url { color:var(--accent); font-family:ui-monospace, monospace; font-size:.9rem; margin-top:8px; }
  .note { color:var(--muted); font-size:.85rem; }
</style></head>
<body><main>
  <h1>IPT 660 Projects</h1>
  <p class="sub">Every project runs from one launcher. Pick one to open it.</p>
  <div class="grid">${cards}</div>
</main></body></html>`);
}

const server = http.createServer((req, res) => {
  const project = projectFromHost(req.headers.host);
  if (!project) return landingPage(res);
  if (project.staticDir) return serveStatic(req, res, project);
  return proxy(req, res, project);
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${ROUTER_PORT} is already in use. Stop whatever is using it, or run with DEMO_PORT=8080.`
    : error);
  shutdown(1);
});

// ---------- lifecycle ----------

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) child.kill('SIGTERM');
  server.close();
  setTimeout(() => process.exit(code), 300).unref();
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const project of projects) if (project.port) startBackend(project);

server.listen(ROUTER_PORT, () => {
  console.log(`\nAll projects: http://localhost:${ROUTER_PORT}`);
  for (const p of projects) console.log(`  ${p.name.padEnd(18)} http://${p.id}.localhost:${ROUTER_PORT}`);
  console.log('Press Ctrl+C to stop everything.\n');
});
