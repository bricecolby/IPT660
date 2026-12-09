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
      <label id="account-name-label"><span>Name</span><input name="name" autocomplete="name" maxlength="120"></label>
      <label id="account-email-label"><span>Email</span><input name="email" type="email" autocomplete="email" required></label>
      <label id="account-reset-code-label" hidden><span>Reset code</span><input name="resetCode" autocomplete="one-time-code"></label>
      <label id="account-password-label"><span>Password</span><input name="password" type="password" autocomplete="current-password" minlength="12" required></label>
      <label id="account-confirm-password-label" hidden><span>Confirm new password</span><input name="confirmPassword" type="password" autocomplete="new-password" minlength="12"></label>
      <button class="primary-btn" type="submit" id="account-submit">Sign in</button>
    </form>
    <div class="account-actions">
      <button type="button" id="account-mode">Create account</button>
      <button type="button" id="account-reset">Forgot password?</button>
      <button type="button" id="account-logout" hidden>Sign out</button>
    </div>
    <p class="field-hint">Signed-in profiles, ratings, and recordings are saved in the local database. Guest practice stays in this browser session.</p>`;
  document.body.append(dialog);

  const form = dialog.querySelector('#account-form');
  const message = dialog.querySelector('#account-message');
  const modeButton = dialog.querySelector('#account-mode');
  const resetButton = dialog.querySelector('#account-reset');
  const logoutButton = dialog.querySelector('#account-logout');
  const sidebarLogoutButton = document.getElementById('sidebar-logout');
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
    const requestingReset = mode === 'reset-request' && !editing;
    const confirmingReset = mode === 'reset-confirm' && !editing;
    dialog.querySelector('#account-title').textContent = editing
      ? 'Your profile'
      : registering
        ? 'Create account'
        : requestingReset
          ? 'Reset password'
          : confirmingReset
            ? 'Choose a new password'
            : 'Sign in';
    dialog.querySelector('#account-name-label').hidden = !editing && !registering;
    dialog.querySelector('#account-email-label').hidden = editing;
    dialog.querySelector('#account-reset-code-label').hidden = !confirmingReset;
    dialog.querySelector('#account-password-label').hidden = editing || requestingReset;
    dialog.querySelector('#account-confirm-password-label').hidden = !confirmingReset;
    form.elements.email.required = !editing;
    form.elements.resetCode.required = confirmingReset;
    form.elements.password.required = !editing && !requestingReset;
    form.elements.confirmPassword.required = confirmingReset;
    form.elements.password.autocomplete = registering || confirmingReset ? 'new-password' : 'current-password';
    dialog.querySelector('#account-password-label span').textContent = confirmingReset ? 'New password' : 'Password';
    dialog.querySelector('#account-submit').textContent = editing
      ? 'Save profile'
      : registering
        ? 'Create account'
        : requestingReset
          ? 'Get reset code'
          : confirmingReset
            ? 'Reset password'
            : 'Sign in';
    modeButton.hidden = editing;
    modeButton.textContent = requestingReset || confirmingReset
      ? 'Back to sign in'
      : registering
        ? 'Already have an account? Sign in'
        : 'Create account';
    resetButton.hidden = editing || registering || requestingReset || confirmingReset;
    logoutButton.hidden = !editing;
    sidebarLogoutButton.hidden = !editing;
    if (editing) {
      form.elements.name.value = user.name;
      form.elements.email.value = user.email;
    }
    button.textContent = editing ? user.name : 'Account';
    window.INTERVIEW_READY_SIGNED_IN = editing;
    document.querySelector('.sidebar-note p').textContent = editing
      ? 'Practice at your own pace. Your profile, ratings, and finished recordings are saved to your account.'
      : 'Practice at your own pace.';
  }

  async function loadSavedData() {
    const state = await request('/api/state');
    const recordings = Object.fromEntries(state.videos.map(id => [
      id,
      '/api/videos/' + encodeURIComponent(id)
    ]));
    window.interviewReady.loadSavedData({ ratings: state.ratings, recordings });
  }

  button.addEventListener('click', () => { message.textContent = ''; showMode(); dialog.showModal(); });
  dialog.querySelector('#account-close').addEventListener('click', () => dialog.close());
  modeButton.addEventListener('click', () => {
    mode = mode === 'register' || mode === 'reset-request' || mode === 'reset-confirm' ? 'login' : 'register';
    message.textContent = '';
    form.reset();
    showMode();
  });
  resetButton.addEventListener('click', () => {
    mode = 'reset-request';
    message.textContent = 'Enter the email address for your local account.';
    form.elements.password.value = '';
    form.elements.confirmPassword.value = '';
    form.elements.resetCode.value = '';
    showMode();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.textContent = mode.startsWith('reset-') ? 'Working…' : 'Saving…';
    try {
      if (!user && mode === 'reset-request') {
        const result = await request('/api/password-reset/request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: form.elements.email.value })
        });
        if (!result.resetCode) {
          message.textContent = result.message;
          return;
        }
        form.elements.resetCode.value = result.resetCode;
        mode = 'reset-confirm';
        showMode();
        message.textContent = `${result.message} Local reset code: ${result.resetCode}`;
        return;
      }

      if (!user && mode === 'reset-confirm') {
        if (form.elements.password.value !== form.elements.confirmPassword.value) throw new Error('New passwords do not match');
        const resetEmail = form.elements.email.value.trim();
        await request('/api/password-reset/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: form.elements.email.value,
            resetCode: form.elements.resetCode.value,
            password: form.elements.password.value
          })
        });
        form.reset();
        mode = 'login';
        form.elements.email.value = resetEmail;
        showMode();
        message.textContent = 'Password reset. Sign in with your new password.';
        form.elements.password.focus();
        return;
      }

      const editingProfile = Boolean(user);
      const signingIn = !editingProfile && mode === 'login';
      const path = editingProfile ? '/api/profile' : mode === 'register' ? '/api/register' : '/api/login';
      const body = editingProfile
        ? { name: form.elements.name.value }
        : { name: form.elements.name.value, email: form.elements.email.value, password: form.elements.password.value };
      user = await request(path, { method: editingProfile ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      await loadSavedData();
      form.elements.password.value = '';
      showMode();
      if (editingProfile || signingIn) {
        dialog.close();
        window.location.hash = 'home';
        window.scrollTo(0, 0);
        return;
      }
      message.textContent = 'Account ready. Your assessment and recordings will be saved here.';
    } catch (error) {
      message.textContent = error.message;
    }
  });

  async function signOut(closeAccountPanel) {
    try {
      await request('/api/logout', { method: 'POST' });
      user = null;
      mode = 'login';
      window.interviewReady.clearSavedData();
      form.reset();
      showMode();
      message.textContent = 'Signed out.';
      if (closeAccountPanel) {
        if (dialog.open) dialog.close();
        window.location.hash = 'home';
        window.scrollTo(0, 0);
      }
    } catch (error) {
      message.textContent = error.message;
    }
  }

  logoutButton.addEventListener('click', () => signOut(false));
  sidebarLogoutButton.addEventListener('click', () => signOut(true));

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
