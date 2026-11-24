const root = document.querySelector("#admin-root");
const allowedStatuses = [
  ["new", "New"],
  ["read-not-addressed", "Read but not yet addressed"],
  ["completed", "Completed"],
];

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "The request could not be completed.");
  return data;
}

function pageHeading(eyebrow, title, description) {
  return `<header class="page-heading"><p class="eyebrow">${escapeHtml(eyebrow)}</p><h1>${escapeHtml(title)}</h1><p class="lead">${escapeHtml(description)}</p></header>`;
}

function showMessage(text, kind = "error") {
  const message = root.querySelector("[data-admin-message]");
  if (!message) return;
  message.textContent = text;
  message.className = `form-message ${kind}`;
  message.hidden = false;
}

function renderAuthForm(setupRequired) {
  const heading = setupRequired ? "Create your private account" : "Sign in to review feedback";
  const description = setupRequired
    ? "Create the one account that can open the private feedback page. Choose a password with at least 12 characters."
    : "Sign in with the separate course-owner account to view submissions.";
  root.innerHTML = `${pageHeading("Course owner", heading, description)}
    <section class="admin-auth-card">
      <form id="admin-auth-form" class="feedback-form" novalidate>
        <label for="admin-email">Email</label><input id="admin-email" name="email" type="email" autocomplete="username" required>
        <label for="admin-password">Password</label><input id="admin-password" name="password" type="password" autocomplete="${setupRequired ? "new-password" : "current-password"}" minlength="12" required>
        <p class="form-hint">${setupRequired ? "This account is separate from learner feedback. Passwords are stored as a secure hash." : "Only the course owner account can sign in here."}</p>
        <p class="form-message" data-admin-message role="alert" hidden></p>
        <button class="button" type="submit">${setupRequired ? "Create account" : "Sign in"}</button>
      </form>
    </section>`;

  root.querySelector("#admin-auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const payload = Object.fromEntries(new FormData(form).entries());
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    button.textContent = setupRequired ? "Creating…" : "Signing in…";
    try {
      await api(setupRequired ? "/api/admin/setup" : "/api/admin/login", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      await renderInbox();
    } catch (error) {
      showMessage(error.message);
      button.disabled = false;
      button.textContent = setupRequired ? "Create account" : "Sign in";
    }
  });
}

function statusOptions(selected) {
  return allowedStatuses.map(([value, label]) => `<option value="${value}"${selected === value ? " selected" : ""}>${label}</option>`).join("");
}

function submissionCard(item) {
  const date = new Date(item.submitted_at);
  const displayDate = Number.isNaN(date.getTime()) ? item.submitted_at : date.toLocaleString();
  const contact = item.contact_email
    ? `<p><strong>Optional contact email:</strong> <a href="mailto:${encodeURIComponent(item.contact_email)}">${escapeHtml(item.contact_email)}</a></p>`
    : `<p><strong>Contact:</strong> Submitted anonymously</p>`;
  const customType = item.other_feedback_type ? `<span class="submission-detail">Specified type: ${escapeHtml(item.other_feedback_type)}</span>` : "";
  const customArea = item.other_course_area ? `<span class="submission-detail">Specified course area: ${escapeHtml(item.other_course_area)}</span>` : "";
  return `<article class="submission-card" data-submission-id="${item.feedback_id}">
    <div class="submission-card__top"><div><p class="eyebrow">${escapeHtml(displayDate)}</p><h2>Feedback #${item.feedback_id}</h2></div>
      <label class="status-control"><span>Status</span><select data-status-select="${item.feedback_id}" aria-label="Status for feedback ${item.feedback_id}">${statusOptions(item.status)}</select></label></div>
    <div class="submission-tags"><span class="submission-tag">${escapeHtml(item.feedback_type_label)}</span><span class="submission-tag area">${escapeHtml(item.course_area_label)}</span></div>
    ${customType ? `<p>${customType}</p>` : ""}${customArea ? `<p>${customArea}</p>` : ""}
    <div class="submission-message">${escapeHtml(item.message)}</div>${contact}
  </article>`;
}

function renderInboxShell(email, emailAlertsConfigured) {
  root.innerHTML = `${pageHeading("Private course-owner page", "Feedback inbox", "Filter by feedback type, course area, or status. Update a submission as you work on it.")}
    <section class="inbox-toolbar"><div><strong>Signed in as</strong><span>${escapeHtml(email)}</span></div><button class="button secondary" type="button" id="admin-logout">Sign out</button></section>
    ${emailAlertsConfigured ? "" : `<aside class="notice-card admin-email-note">Feedback is saved here, but email alerts are not configured yet. See <code>BACKEND-SETUP.md</code> to turn them on.</aside>`}
    <section class="admin-filters" aria-label="Filter feedback">
      <label>Feedback type<select id="filter-type"><option value="">All types</option><option value="design-usability">Design or usability</option><option value="content-question">Course content or learning question</option><option value="missing-resources">Missing literature or resources</option><option value="technical-issue">Technical issue</option><option value="other">Other</option></select></label>
      <label>Course area<select id="filter-area"><option value="">All areas</option><option value="chapter-introduction">Chapter 8: Introduction</option><option value="chapter-role-functions">Chapter 8: Role Functions</option><option value="chapter-neglected-tester">Chapter 8: When the Tester Role Is Neglected</option><option value="chapter-problems-alleviated">Chapter 8: Problems the Tester Role Alleviates</option><option value="chapter-summary">Chapter 8: Summary</option><option value="quiz">Quiz</option><option value="other">Other</option></select></label>
      <label>Status<select id="filter-status"><option value="">All statuses</option><option value="new">New</option><option value="read-not-addressed">Read but not yet addressed</option><option value="completed">Completed</option></select></label>
    </section>
    <p id="inbox-message" class="form-message" role="status" hidden></p>
    <p id="inbox-count" class="inbox-count" aria-live="polite"></p>
    <section id="submission-list" class="submission-list" aria-live="polite"><p class="loading-state">Loading submissions…</p></section>`;

  root.querySelector("#admin-logout").addEventListener("click", async () => {
    try { await api("/api/admin/logout", { method: "POST", body: "{}" }); } catch { /* The local session can expire on its own. */ }
    await renderAuth();
  });
  ["filter-type", "filter-area", "filter-status"].forEach((id) => root.querySelector(`#${id}`).addEventListener("change", loadSubmissions));
  root.querySelector("#submission-list").addEventListener("change", async (event) => {
    const select = event.target.closest("[data-status-select]");
    if (!select) return;
    select.disabled = true;
    try {
      await api(`/api/admin/feedback/${select.dataset.statusSelect}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: select.value }),
      });
      showInboxMessage("Status updated.", "success");
    } catch (error) {
      showInboxMessage(error.message);
      await loadSubmissions();
    } finally {
      select.disabled = false;
    }
  });
}

function showInboxMessage(text, kind = "error") {
  const message = root.querySelector("#inbox-message");
  if (!message) return;
  message.textContent = text;
  message.className = `form-message ${kind}`;
  message.hidden = false;
  if (kind === "success") window.setTimeout(() => { message.hidden = true; }, 2200);
}

async function loadSubmissions() {
  const list = root.querySelector("#submission-list");
  if (!list) return;
  const params = new URLSearchParams();
  const type = root.querySelector("#filter-type").value;
  const area = root.querySelector("#filter-area").value;
  const status = root.querySelector("#filter-status").value;
  if (type) params.set("feedbackType", type);
  if (area) params.set("courseArea", area);
  if (status) params.set("status", status);
  list.innerHTML = `<p class="loading-state">Loading submissions…</p>`;
  try {
    const result = await api(`/api/admin/feedback?${params.toString()}`);
    root.querySelector("#inbox-count").textContent = `${result.total} submission${result.total === 1 ? "" : "s"}`;
    list.innerHTML = result.submissions.length
      ? result.submissions.map(submissionCard).join("")
      : `<p class="empty-state">No feedback matches these filters yet.</p>`;
  } catch (error) {
    list.innerHTML = `<p class="error-state">${escapeHtml(error.message)}</p>`;
  }
}

async function renderInbox() {
  const account = await api("/api/admin/me");
  const emailStatus = await api("/api/admin/notification-status");
  renderInboxShell(account.email, emailStatus.configured);
  await loadSubmissions();
}

async function renderAuth() {
  const setup = await api("/api/admin/setup-status");
  renderAuthForm(setup.setupRequired);
}

async function start() {
  try {
    await renderInbox();
  } catch {
    try { await renderAuth(); }
    catch (error) { root.innerHTML = `<section class="error-state">${escapeHtml(error.message)}</section>`; }
  }
}

start();
