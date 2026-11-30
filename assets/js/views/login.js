import { signIn } from '../cloud.js';
import { esc } from '../ui.js';

export function renderGate(onDone) {
  const root = document.getElementById('gate-root');
  if (!root) return;
  root.hidden = false;
  document.body.classList.add('gated');

  root.innerHTML = `
    <div class="gate">
      <form class="gate-card" id="gate-form" novalidate>
        <div class="gate-brand">
          <span class="brand-mark"></span>
          <span class="brand-name">Finanças</span>
        </div>
        <h1 class="gate-title">Entrar</h1>
        <p class="gate-sub">Acesso restrito ao proprietário. Seus lançamentos ficam só na sua conta.</p>

        <div class="field">
          <label for="g-email">E-mail</label>
          <input id="g-email" class="input" type="email" autocomplete="username" required />
        </div>
        <div class="field">
          <label for="g-pass">Senha</label>
          <input id="g-pass" class="input" type="password" autocomplete="current-password" required />
        </div>

        <div class="form-errors" id="g-error" hidden></div>

        <button class="btn btn-primary gate-submit" type="submit">Entrar</button>
      </form>
    </div>
  `;

  const form = root.querySelector('#gate-form');
  const errorBox = root.querySelector('#g-error');
  const submit = root.querySelector('.gate-submit');

  function fail(message) {
    errorBox.hidden = false;
    errorBox.innerHTML = `<div>${esc(message)}</div>`;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = root.querySelector('#g-email').value.trim();
    const password = root.querySelector('#g-pass').value;
    errorBox.hidden = true;

    if (!email || !email.includes('@')) return fail('Informe um e-mail válido.');
    if (!password) return fail('Informe a senha.');

    submit.disabled = true;
    submit.textContent = 'Entrando…';
    try {
      await signIn(email, password);
      root.hidden = true;
      root.innerHTML = '';
      document.body.classList.remove('gated');
      await onDone();
    } catch (err) {
      fail(err.message || 'Não foi possível entrar.');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Entrar';
    }
  });
}
