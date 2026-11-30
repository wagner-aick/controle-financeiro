import { initStore, subscribe, state } from './store.js';
import { renderDashboard } from './views/dashboard.js';
import { renderTransactions } from './views/transactions.js';
import { renderInvoices } from './views/invoices.js';
import { renderAccounts } from './views/accounts.js';
import { renderPeople } from './views/people.js';
import { renderSettings } from './views/settings.js';
import { openTransactionForm } from './forms.js';
import { ui, NAV, icon, esc, monthNavHTML, shiftMonth, resetFilters } from './ui.js';
import {
  isCloudEnabled,
  restoreSession,
  initialSync,
  scheduleCloudPush,
  cloudStatus,
  currentUser,
} from './cloud.js';
import { renderGate } from './views/login.js';
import { monthOf, todayISO } from './model.js';

const ROUTES = {
  dashboard: { label: 'Visão geral', render: renderDashboard, month: true },
  transactions: { label: 'Lançamentos', render: renderTransactions, month: false },
  invoices: { label: 'Faturas', render: renderInvoices, month: true },
  accounts: { label: 'Contas e cartões', render: renderAccounts, month: false },
  people: { label: 'Pessoas', render: renderPeople, month: false },
  settings: { label: 'Ajustes', render: renderSettings, month: false },
};

function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0];
  return ROUTES[raw] ? raw : 'dashboard';
}

function renderNav() {
  const route = currentRoute();
  const items = NAV.map((item) => `
    <a class="nav-item ${item.id === route ? 'active' : ''}" href="#/${item.id}">
      ${icon(item.icon, 16)}<span>${esc(item.label)}</span>
    </a>`).join('');
  document.getElementById('nav').innerHTML = items;

  document.getElementById('mobile-nav').innerHTML = NAV.filter((item) => item.mobile).map((item) => `
    <a href="#/${item.id}" class="${item.id === route ? 'active' : ''}">
      ${icon(item.icon, 19)}<span>${esc(item.mobileLabel || item.label.split(' ')[0])}</span>
    </a>`).join('');
}

function renderTopbar() {
  const route = currentRoute();
  const left = document.getElementById('topbar-left');
  if (ROUTES[route].month) {
    left.innerHTML = monthNavHTML();
    left.querySelector('[data-action="month-prev"]').addEventListener('click', () => {
      shiftMonth(-1);
      renderView();
    });
    left.querySelector('[data-action="month-next"]').addEventListener('click', () => {
      shiftMonth(1);
      renderView();
    });
    left.querySelector('.month-label').style.cursor = 'pointer';
    left.querySelector('.month-label').addEventListener('click', () => {
      ui.month = monthOf(todayISO());
      renderView();
    });
  } else {
    left.innerHTML = `<span class="panel-title" style="font-size:13px">${esc(ROUTES[route].label)}</span>`;
  }
}

let lastRoute = null;

function renderView() {
  if (!state.ready) return;
  const route = currentRoute();
  ui.route = route;
  renderNav();
  renderTopbar();
  renderCloudNote();
  const view = document.getElementById('view');
  ROUTES[route].render(view);
  if (route !== lastRoute) {
    lastRoute = route;
    view.classList.remove('enter');
    void view.offsetWidth;
    view.classList.add('enter');
    view.addEventListener('animationend', function clearEnter(event) {
      if (event.target !== view || event.animationName !== 'viewIn') return;
      view.classList.remove('enter');
      view.removeEventListener('animationend', clearEnter);
    });
  }
}

function renderCloudNote() {
  const note = document.getElementById('privacy-note');
  if (!note) return;
  if (!isCloudEnabled()) {
    note.textContent = 'Dados salvos neste dispositivo';
    return;
  }
  const email = currentUser()?.email;
  note.textContent = email ? `Conta ${email}` : 'Dados na sua conta';
  note.title = 'Sincronizado com a sua conta no Supabase';
}

async function start() {
  resetFilters(ui.month);
  if (isCloudEnabled()) {
    const session = await restoreSession();
    if (!session) {
      renderView();
      renderGate(async () => {
        await initialSync().catch(() => {});
        renderView();
      });
      return;
    }
    cloudStatus.state = 'ok';
    await initialSync().catch(() => {});
  }
  renderView();
}

function boot() {
  document.getElementById('btn-new').addEventListener('click', () => openTransactionForm());

  window.addEventListener('hashchange', () => {
    renderView();
    window.scrollTo({ top: 0 });
  });

  subscribe(() => {
    renderView();
    scheduleCloudPush();
  });

  initStore()
    .then(() => start())
    .then(() => {
      if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      }
    })
    .catch((err) => {
      document.getElementById('view').innerHTML = `
        <section class="panel"><div class="empty">
          <div class="empty-title">Não foi possível abrir o armazenamento local</div>
          <p class="empty-text">${esc(err.message)} — verifique se o navegador está em modo privado e permite armazenamento neste site.</p>
        </div></section>`;
    });
}

boot();
