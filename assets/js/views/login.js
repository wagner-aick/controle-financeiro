import { signIn, signUp } from '../cloud.js';
import { esc } from '../ui.js';

let mode = 'in'; // in | up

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
        <h1 class="gate-title">${mode === 'in' ? 'Entrar na sua conta' : 'Criar conta'}</h1>
        <p class="gate-sub">Seus lançamentos ficam na sua conta do Supabase. Só você consegue abrir.</p>

        <div class="field">
          <label for="g-email">E-mail</label>
          <input id="g-email" class="input" type="email" autocomplete="email" required />
        </div>
        <div class="field">
          <label for="g-pass">Senha</label>
          <input id="g-pass" class="input" type="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="8" required />
          ${mode === 'up' ? '<span class="field-hint">Mínimo de 8 caracteres.</span>' : ''}
        </div>

        <div class="form-errors" id="g-error" hidden></div>

        <button class="btn btn-primary gate-submit" type="submit">${mode === 'in' ? 'Entrar' : 'Criar conta'}</button>

        <p class="gate-alt">
          ${mode === 'in'
            ? 'Ainda não tem conta? <button type="button" class="link-btn" data-mode="up">Criar agora</button>'
            : 'Já tem conta? <button type="button" class="link-btn" data-mode="in">Entrar</button>'}
        </p>
      </form>
    </div>
  `;

  const form = root.querySelector('#gate-form');
  const errorBox = root.querySelector('#g-error');
  const submit = root.querySelector('.gate-submit');

  root.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode;
      renderGate(onDone);
    });
  });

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
    if (password.length < 8) return fail('A senha precisa ter pelo menos 8 caracteres.');

    submit.disabled = true;
    submit.textContent = mode === 'in' ? 'Entrando…' : 'Criando…';
    try {
      if (mode === 'in') {
        await signIn(email, password);
        root.hidden = true;
        root.innerHTML = '';
        document.body.classList.remove('gated');
        await onDone();
      } else {
        const { needsConfirmation } = await signUp(email, password);
        if (needsConfirmation) {
          mode = 'in';
          renderGate(onDone);
          const box = document.querySelector('#g-error');
          if (box) {
            box.hidden = false;
            box.innerHTML = '<div>Conta criada. Confirme seu e-mail e depois entre.</div>';
          }
          return;
        }
        root.hidden = true;
        root.innerHTML = '';
        document.body.classList.remove('gated');
        await onDone();
      }
    } catch (err) {
      fail(err.message || 'Não foi possível entrar.');
    } finally {
      submit.disabled = false;
      submit.textContent = mode === 'in' ? 'Entrar' : 'Criar conta';
    }
  });
}
