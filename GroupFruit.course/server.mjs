import { createServer } from "node:http";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = fileURLToPath(new URL(".", import.meta.url));
if (existsSync(join(projectDir, ".env")) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(join(projectDir, ".env"));
}

const dataDir = process.env.GROUPFRUIT_DATA_DIR || join(projectDir, "data");
const databasePath = join(dataDir, "groupfruit-feedback.sqlite");
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const maxRequestBytes = 16_000;
const sessionMaxAgeMs = 8 * 60 * 60 * 1000;

mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(databasePath);
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS feedback_submissions (
    feedback_id INTEGER PRIMARY KEY AUTOINCREMENT,
    feedback_type TEXT NOT NULL,
    other_feedback_type TEXT,
    course_area TEXT NOT NULL,
    other_course_area TEXT,
    message TEXT NOT NULL,
    contact_email TEXT,
    submitted_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new'
      CHECK (status IN ('new', 'read-not-addressed', 'completed')),
    updated_at TEXT NOT NULL,
    completed_at TEXT
  );
  CREATE TABLE IF NOT EXISTS admin_account (
    admin_id INTEGER PRIMARY KEY CHECK (admin_id = 1),
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_feedback_submitted_at ON feedback_submissions(submitted_at DESC);
  CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback_submissions(status);
`);

const feedbackTypes = new Set([
  "design-usability",
  "content-question",
  "missing-resources",
  "technical-issue",
  "other",
]);
const courseAreas = new Set([
  "chapter-introduction",
  "chapter-role-functions",
  "chapter-neglected-tester",
  "chapter-problems-alleviated",
  "chapter-summary",
  "quiz",
  "other",
]);
const statuses = new Set(["new", "read-not-addressed", "completed"]);
const sessions = new Map();
const loginAttempts = new Map();

const typeLabels = {
  "design-usability": "Design or usability",
  "content-question": "Course content or learning question",
  "missing-resources": "Missing literature or resources",
  "technical-issue": "Technical issue",
  other: "Other",
};
const areaLabels = {
  "chapter-introduction": "Chapter 8: Introduction",
  "chapter-role-functions": "Chapter 8: Role Functions",
  "chapter-neglected-tester": "Chapter 8: When the Tester Role Is Neglected",
  "chapter-problems-alleviated": "Chapter 8: Problems the Tester Role Alleviates",
  "chapter-summary": "Chapter 8: Summary",
  quiz: "Quiz",
  other: "Other",
};
const statusLabels = {
  new: "New",
  "read-not-addressed": "Read but not yet addressed",
  completed: "Completed",
};

function sendJson(response, statusCode, data, extraHeaders = {}) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  response.end(JSON.stringify(data));
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function parseCookies(header = "") {
  return Object.fromEntries(header.split(";").map((part) => {
    const index = part.indexOf("=");
    if (index < 0) return ["", ""];
    return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }).filter(([key]) => key));
}

function adminSession(request) {
  const token = parseCookies(request.headers.cookie).gf_admin_session;
  const session = token ? sessions.get(token) : null;
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  session.expiresAt = Date.now() + sessionMaxAgeMs;
  return { token, ...session };
}

function requireAdmin(request, response) {
  const session = adminSession(request);
  if (!session) {
    sendJson(response, 401, { error: "Please sign in to view the private feedback page." });
    return null;
  }
  return session;
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maxRequestBytes) throw new Error("Request is too large.");
  }
  try {
    return JSON.parse(body || "{}");
  } catch {
    throw new Error("Please send valid form data.");
  }
}

function normalizeText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function validateFeedback(input) {
  const feedbackType = normalizeText(input.feedbackType, 50);
  const courseArea = normalizeText(input.courseArea, 50);
  const otherFeedbackType = normalizeText(input.otherFeedbackType, 80);
  const otherCourseArea = normalizeText(input.otherCourseArea, 100);
  const message = normalizeText(input.message, 4000);
  const contactEmail = normalizeText(input.contactEmail, 254);

  if (!feedbackTypes.has(feedbackType)) throw new Error("Choose a feedback type.");
  if (feedbackType === "other" && !otherFeedbackType) throw new Error("Please name the other feedback type.");
  if (!courseAreas.has(courseArea)) throw new Error("Choose a course area.");
  if (courseArea === "other" && !otherCourseArea) throw new Error("Please name the other course area.");
  if (!message) throw new Error("Please enter your feedback.");
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw new Error("Enter a valid email address or leave it blank.");

  return {
    feedbackType,
    otherFeedbackType: feedbackType === "other" ? otherFeedbackType : null,
    courseArea,
    otherCourseArea: courseArea === "other" ? otherCourseArea : null,
    message,
    contactEmail: contactEmail || null,
  };
}

async function sendEmailNotification(feedbackId, record) {
  const apiKey = process.env.RESEND_API_KEY;
  const ownerEmail = db.prepare("SELECT email FROM admin_account WHERE admin_id = 1").get()?.email;
  const recipient = process.env.NOTIFICATION_EMAIL || ownerEmail;
  const sender = process.env.EMAIL_FROM || "GroupFruit Feedback <onboarding@resend.dev>";
  if (!apiKey || !recipient) {
    console.warn("Email notification not sent: configure RESEND_API_KEY in .env. The notification address defaults to the owner account email.");
    return false;
  }

  const type = typeLabels[record.feedback_type] ?? record.other_feedback_type ?? "Other";
  const area = areaLabels[record.course_area] ?? record.other_course_area ?? "Other";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: sender,
      to: [recipient],
      subject: "New GroupFruit course feedback",
      text: `A learner left feedback (submission #${feedbackId}).\nType: ${type}\nCourse area: ${area}\n\nSign in to the private review page to read it.`,
      html: `<p>A learner left feedback (submission #${feedbackId}).</p><p><strong>Type:</strong> ${escapeHtml(type)}<br><strong>Course area:</strong> ${escapeHtml(area)}</p><p>Sign in to the private review page to read it.</p>`,
    }),
  });
  if (!response.ok) {
    const details = await response.text();
    console.error(`Email notification failed (${response.status}): ${details.slice(0, 500)}`);
    return false;
  }
  return true;
}

function safeEqualHash(password, salt, expectedHash) {
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function createSessionCookie(token) {
  return `gf_admin_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(sessionMaxAgeMs / 1000)}`;
}

function clearSessionCookie() {
  return "gf_admin_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0";
}

function serveStatic(request, response, pathname) {
  let decodedPathname;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    sendJson(response, 400, { error: "Invalid file path." });
    return;
  }
  const route = decodedPathname === "/" ? "/index.html" : decodedPathname === "/admin" ? "/admin.html" : decodedPathname;
  const filePath = resolve(projectDir, `.${normalize(route)}`);
  if (!filePath.startsWith(`${resolve(projectDir)}${sep}`) && filePath !== resolve(projectDir, "index.html")) {
    sendJson(response, 403, { error: "Forbidden." });
    return;
  }
  try {
    const content = readFileSync(filePath);
    const mimeTypes = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".svg": "image/svg+xml",
    };
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": filePath.endsWith(".json") ? "no-store" : "no-cache",
    });
    response.end(content);
  } catch {
    sendJson(response, 404, { error: "Page or file not found." });
  }
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const { pathname, searchParams } = url;

  if (request.method === "GET" && pathname === "/api/health") {
    return sendJson(response, 200, { ok: true, database: "connected" });
  }

  if (request.method === "POST" && pathname === "/api/feedback") {
    try {
      const input = await readJson(request);
      const data = validateFeedback(input);
      const timestamp = new Date().toISOString();
      const insert = db.prepare(`
        INSERT INTO feedback_submissions
          (feedback_type, other_feedback_type, course_area, other_course_area, message, contact_email, submitted_at, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)
      `);
      const result = insert.run(data.feedbackType, data.otherFeedbackType, data.courseArea, data.otherCourseArea, data.message, data.contactEmail, timestamp, timestamp);
      const feedbackId = Number(result.lastInsertRowid);
      const notificationSent = await sendEmailNotification(feedbackId, {
        feedback_type: data.feedbackType,
        other_feedback_type: data.otherFeedbackType,
        course_area: data.courseArea,
        other_course_area: data.otherCourseArea,
      }).catch((error) => {
        console.error("Email notification failed:", error.message);
        return false;
      });
      return sendJson(response, 201, { ok: true, feedbackId, notificationSent });
    } catch (error) {
      return sendJson(response, 400, { error: error.message || "Feedback could not be saved." });
    }
  }

  if (request.method === "GET" && pathname === "/api/admin/setup-status") {
    const account = db.prepare("SELECT 1 AS existsFlag FROM admin_account WHERE admin_id = 1").get();
    return sendJson(response, 200, { setupRequired: !account });
  }

  if (request.method === "POST" && pathname === "/api/admin/setup") {
    try {
      const input = await readJson(request);
      const email = normalizeText(input.email, 254).toLowerCase();
      const password = typeof input.password === "string" ? input.password : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
      if (password.length < 12) throw new Error("Use a password with at least 12 characters.");
      if (db.prepare("SELECT 1 FROM admin_account WHERE admin_id = 1").get()) {
        return sendJson(response, 409, { error: "The owner account has already been created. Please sign in." });
      }
      const salt = randomBytes(16).toString("hex");
      const passwordHash = scryptSync(password, salt, 64).toString("hex");
      db.prepare("INSERT INTO admin_account (admin_id, email, salt, password_hash, created_at) VALUES (1, ?, ?, ?, ?)")
        .run(email, salt, passwordHash, new Date().toISOString());
      const token = randomBytes(32).toString("base64url");
      sessions.set(token, { email, expiresAt: Date.now() + sessionMaxAgeMs });
      return sendJson(response, 201, { ok: true, email }, { "Set-Cookie": createSessionCookie(token) });
    } catch (error) {
      return sendJson(response, 400, { error: error.message || "The owner account could not be created." });
    }
  }

  if (request.method === "POST" && pathname === "/api/admin/login") {
    try {
      const input = await readJson(request);
      const email = normalizeText(input.email, 254).toLowerCase();
      const password = typeof input.password === "string" ? input.password : "";
      const ip = request.socket.remoteAddress || "local";
      const attempts = loginAttempts.get(ip) ?? { count: 0, resetAt: Date.now() + 15 * 60 * 1000 };
      if (attempts.resetAt < Date.now()) { attempts.count = 0; attempts.resetAt = Date.now() + 15 * 60 * 1000; }
      if (attempts.count >= 8) return sendJson(response, 429, { error: "Too many sign-in attempts. Wait 15 minutes and try again." });

      const account = db.prepare("SELECT email, salt, password_hash FROM admin_account WHERE admin_id = 1").get();
      if (!account || account.email.toLowerCase() !== email || !safeEqualHash(password, account.salt, account.password_hash)) {
        attempts.count += 1;
        loginAttempts.set(ip, attempts);
        return sendJson(response, 401, { error: "Email or password is incorrect." });
      }
      loginAttempts.delete(ip);
      const token = randomBytes(32).toString("base64url");
      sessions.set(token, { email: account.email, expiresAt: Date.now() + sessionMaxAgeMs });
      return sendJson(response, 200, { ok: true, email: account.email }, { "Set-Cookie": createSessionCookie(token) });
    } catch (error) {
      return sendJson(response, 400, { error: error.message || "You could not be signed in." });
    }
  }

  if (request.method === "GET" && pathname === "/api/admin/me") {
    const session = requireAdmin(request, response);
    if (session) return sendJson(response, 200, { email: session.email });
    return;
  }

  if (request.method === "GET" && pathname === "/api/admin/notification-status") {
    if (!requireAdmin(request, response)) return;
    const ownerEmail = db.prepare("SELECT email FROM admin_account WHERE admin_id = 1").get()?.email;
    return sendJson(response, 200, {
      configured: Boolean(process.env.RESEND_API_KEY && (process.env.NOTIFICATION_EMAIL || ownerEmail)),
    });
  }

  if (request.method === "POST" && pathname === "/api/admin/logout") {
    const session = adminSession(request);
    if (session) sessions.delete(session.token);
    return sendJson(response, 200, { ok: true }, { "Set-Cookie": clearSessionCookie() });
  }

  if (request.method === "GET" && pathname === "/api/admin/feedback") {
    if (!requireAdmin(request, response)) return;
    const conditions = [];
    const values = [];
    for (const [field, key, allowed] of [
      ["status", "status", statuses],
      ["feedback_type", "feedbackType", feedbackTypes],
      ["course_area", "courseArea", courseAreas],
    ]) {
      const value = searchParams.get(key);
      if (value && allowed.has(value)) { conditions.push(`${field} = ?`); values.push(value); }
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db.prepare(`SELECT * FROM feedback_submissions ${where} ORDER BY submitted_at DESC`).all(...values);
    return sendJson(response, 200, {
      submissions: rows.map((row) => ({
        ...row,
        feedback_type_label: row.feedback_type === "other" ? `Other: ${row.other_feedback_type}` : typeLabels[row.feedback_type],
        course_area_label: row.course_area === "other" ? `Other: ${row.other_course_area}` : areaLabels[row.course_area],
        status_label: statusLabels[row.status],
      })),
      total: rows.length,
    });
  }

  const statusMatch = pathname.match(/^\/api\/admin\/feedback\/(\d+)\/status$/);
  if (request.method === "PATCH" && statusMatch) {
    if (!requireAdmin(request, response)) return;
    try {
      const input = await readJson(request);
      const status = normalizeText(input.status, 40);
      if (!statuses.has(status)) throw new Error("Choose a valid status.");
      const now = new Date().toISOString();
      const completedAt = status === "completed" ? now : null;
      const result = db.prepare("UPDATE feedback_submissions SET status = ?, updated_at = ?, completed_at = ? WHERE feedback_id = ?")
        .run(status, now, completedAt, Number(statusMatch[1]));
      if (Number(result.changes) === 0) return sendJson(response, 404, { error: "Feedback submission not found." });
      return sendJson(response, 200, { ok: true, status, statusLabel: statusLabels[status] });
    } catch (error) {
      return sendJson(response, 400, { error: error.message || "Status could not be updated." });
    }
  }

  if (pathname.startsWith("/api/")) return sendJson(response, 404, { error: "API route not found." });
  return serveStatic(request, response, pathname);
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error("Request failed:", error);
    if (!response.headersSent) sendJson(response, 500, { error: "Something went wrong. Please try again." });
    else response.destroy();
  });
});

server.listen(port, host, () => {
  console.log(`GroupFruit feedback backend running at http://${host}:${port}`);
  console.log(`Private review page: http://${host}:${port}/admin`);
  console.log(`Database file: ${databasePath}`);
  const ownerEmail = db.prepare("SELECT email FROM admin_account WHERE admin_id = 1").get()?.email;
  if (!process.env.RESEND_API_KEY || !(process.env.NOTIFICATION_EMAIL || ownerEmail)) {
    console.log("Email alerts are not configured yet. See .env.example for setup.");
  }
});

for (const [token, session] of sessions) {
  if (session.expiresAt < Date.now()) sessions.delete(token);
}

export { server, db };
