'use strict';

// Přihlášení a registrace jsou zatím pouze vizuální náhled – bez serveru a bez ukládání.
export function setupAuth() {
  const modal = document.getElementById('auth-modal');
  if (!modal) return;

  const loginOpen = document.getElementById('auth-open-login');
  const registerOpen = document.getElementById('auth-open-register');
  const closeBtn = document.getElementById('auth-close');
  const tabLogin = document.getElementById('auth-tab-login');
  const tabRegister = document.getElementById('auth-tab-register');
  const loginForm = document.getElementById('auth-login-form');
  const registerForm = document.getElementById('auth-register-form');
  const messageEl = document.getElementById('auth-message');

  function setMessage(text) {
    if (messageEl) messageEl.textContent = text;
  }

  function setMode(mode) {
    const register = mode === 'register';
    tabLogin.classList.toggle('is-active', !register);
    tabRegister.classList.toggle('is-active', register);
    tabLogin.setAttribute('aria-selected', String(!register));
    tabRegister.setAttribute('aria-selected', String(register));
    loginForm.classList.toggle('hidden', register);
    registerForm.classList.toggle('hidden', !register);
    setMessage('');
  }

  function open(mode) {
    modal.classList.remove('hidden');
    document.body.classList.add('auth-open');
    setMode(mode);
    const form = mode === 'register' ? registerForm : loginForm;
    const firstField = form.querySelector('input');
    if (firstField) firstField.focus();
  }

  function close() {
    modal.classList.add('hidden');
    document.body.classList.remove('auth-open');
    setMessage('');
  }

  loginOpen.addEventListener('click', () => open('login'));
  registerOpen.addEventListener('click', () => open('register'));
  closeBtn.addEventListener('click', close);
  tabLogin.addEventListener('click', () => setMode('login'));
  tabRegister.addEventListener('click', () => setMode('register'));

  modal.addEventListener('click', (event) => {
    if (event.target === modal) close();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.classList.contains('hidden')) close();
  });

  loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    setMessage('Náhled profilu – přihlášení zatím není aktivní. Hraj dál bez účtu.');
  });

  registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    setMessage('Náhled profilu – registrace zatím není aktivní. Hraj dál bez účtu.');
  });
}
