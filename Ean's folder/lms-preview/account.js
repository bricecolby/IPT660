(function () {
  'use strict';
  if (!window.INTERVIEW_READY_BACKEND) return;

  let user = null;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-sm btn-outline-primary ms-2';
  button.textContent = 'Account';
  document.querySelector('.topbar').append(button);

  const dialog = document.createElement('dialog');
  dialog.className = 'account-dialog';
  dialog.innerHTML = `
    <div class="account-header"><h2 id="account-title">Your account</h2><button type="button" id="account-close" aria-label="Close account panel">×</button></div>
    <p id="account-message" role="status"></p>
    <form id="account-form">
      <label id="account-name-label">Name<input name="name" autocomplete="name" maxlength="120"></label>
      <label id="account-email-label">Email<input name="email" type="email" autocomplete="email" required></label>
      <label id="account-password-label">Password<input name="password" type="password" autocomplete="current-password" minlength="12" required></label>
      <button class="primary-btn" type="submit" id="account-submit">Sign in</button>
    </form>
    <div class="account-actions">
      <button type="button" id="account-mode">Create account</button>
      <button type="button" id="account-logout" hidden>Sign out</button>
    </div>
    <p class="field-hint">Signed-in profiles, ratings, and recordings are saved in the local database. Guest practice stays in this browser session.</p>`;
  document.body.append(dialog);

  const form = dialog.querySelector('#account-form');
  const message = dialog.querySelector('#account-message');
  const modeButton = dialog.querySelector('#account-mode');
  const logoutButton = dialog.querySelector('#account-logout');
  let mode = 'login';

  async function request(path, options = {}) {
    const response = await fetch(path, { credentials: 'same-origin', ...options });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Request failed');
    }
    return response.json();
  }

  function showMode() {
    const editing = Boolean(user);
    const registering = mode === 'register' && !editing;
    dialog.querySelector('#account-title').textContent = editing ? 'Your profile' : registering ? 'Create account' : 'Sign in';
    dialog.querySelector('#account-name-label').hidden = !editing && !registering;
    dialog.querySelector('#account-email-label').hidden = editing;
    dialog.querySelector('#account-password-label').hidden = editing;
    form.elements.email.required = !editing;
    form.elements.password.required = !editing;
    form.elements.password.autocomplete = registering ? 'new-password' : 'current-password';
    dialog.querySelector('#account-submit').textContent = editing ? 'Save profile' : registering ? 'Create account' : 'Sign in';
    modeButton.hidden = editing;
    modeButton.textContent = registering ? 'Already have an account? Sign in' : 'Create account';
    logoutButton.hidden = !editing;
    if (editing) {
      form.elements.name.value = user.name;
      form.elements.email.value = user.email;
    }
    button.textContent = editing ? user.name : 'Account';
    window.INTERVIEW_READY_SIGNED_IN = editing;
    document.querySelector('.sidebar-note p').textContent = editing
      ? 'Practice at your own pace. Your profile, ratings, and finished recordings are saved to your account.'
      : 'Practice at your own pace. Guest reflections and recordings stay in this browser session and are not permanently saved.';
  }

  async function loadSavedData() {
    const state = await request('/api/state');
    const recordings = {};
    await Promise.all(state.videos.map(async id => {
      const response = await fetch('/api/videos/' + encodeURIComponent(id), { credentials: 'same-origin' });
      if (response.ok) recordings[id] = URL.createObjectURL(await response.blob());
    }));
    window.interviewReady.loadSavedData({ ratings: state.ratings, recordings });
  }

  button.addEventListener('click', () => { message.textContent = ''; showMode(); dialog.showModal(); });
  dialog.querySelector('#account-close').addEventListener('click', () => dialog.close());
  modeButton.addEventListener('click', () => { mode = mode === 'register' ? 'login' : 'register'; message.textContent = ''; form.reset(); showMode(); });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.textContent = 'Saving…';
    try {
      const path = user ? '/api/profile' : mode === 'register' ? '/api/register' : '/api/login';
      const body = user
        ? { name: form.elements.name.value }
        : { name: form.elements.name.value, email: form.elements.email.value, password: form.elements.password.value };
      user = await request(path, { method: user ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      await loadSavedData();
      form.elements.password.value = '';
      showMode();
      message.textContent = 'Account ready. Your assessment and recordings will be saved here.';
    } catch (error) {
      message.textContent = error.message;
    }
  });

  logoutButton.addEventListener('click', async () => {
    try {
      await request('/api/logout', { method: 'POST' });
      user = null;
      window.interviewReady.clearSavedData();
      form.reset();
      showMode();
      message.textContent = 'Signed out.';
    } catch (error) {
      message.textContent = error.message;
    }
  });

  window.addEventListener('interview-rating-change', async event => {
    if (!user) return;
    try {
      await request('/api/ratings/' + encodeURIComponent(event.detail.scenarioId), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event.detail.ratings)
      });
    } catch (error) { console.error('Could not save rating', error); }
  });

  window.addEventListener('interview-video-recorded', async event => {
    if (!user) return;
    try {
      const response = await fetch('/api/videos/' + encodeURIComponent(event.detail.scenarioId), {
        method: 'PUT', headers: { 'Content-Type': event.detail.recording.type || 'video/webm' },
        body: event.detail.recording, credentials: 'same-origin'
      });
      if (!response.ok) throw new Error((await response.json()).error);
      const status = document.getElementById('recording-status');
      if (status) status.textContent = 'Recording saved to your account. Select Play to review it.';
    } catch (error) {
      const status = document.getElementById('recording-status');
      if (status) status.textContent = 'Recording is available in this session but could not be saved. ' + error.message;
    }
  });

  request('/api/me').then(async profile => {
    user = profile;
    showMode();
    await loadSavedData();
  }).catch(() => showMode());
})();
