import { initStore, subscribe, state, syncStatus } from './store.js';
import { renderDashboard } from './views/dashboard.js';
import { renderTransactions } from './views/transactions.js';
import { renderInvoices } from './views/invoices.js';
import { renderAccounts } from './views/accounts.js';
import { renderPeople } from './views/people.js';
import { renderSettings } from './views/settings.js';
import { openTransactionForm } from './forms.js';
import { ui, NAV, icon, esc, monthNavHTML, shiftMonth, resetFilters } from './ui.js';
import { getConfig, isConfigured, isUnlocked, schedulePush } from './sync.js';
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

function renderSyncBadge() {
  const badge = document.getElementById('sync-badge');
  if (!isConfigured()) {
    badge.hidden = true;
    return;
  }
  badge.hidden = false;
  const stateName = syncStatus.state === 'ok' && syncStatus.dirty ? 'pending' : syncStatus.state;
  badge.dataset.state = stateName;
  const label = {
    off: 'Sincronização desligada',
    locked: 'Sincronizar (bloqueado)',
    pending: 'Alterações não enviadas',
    syncing: 'Sincronizando…',
    ok: 'Sincronizado',
    error: 'Erro ao sincronizar',
  }[stateName] || 'Sincronizar';
  badge.innerHTML = `<span class="sync-dot"></span><span>${esc(label)}</span>`;
  badge.title = syncStatus.message || 'Abrir ajustes de sincronização';
}

let lastRoute = null;

function renderView() {
  if (!state.ready) return;
  const route = currentRoute();
  ui.route = route;
  renderNav();
  renderTopbar();
  renderSyncBadge();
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

function boot() {
  document.getElementById('btn-new').addEventListener('click', () => openTransactionForm());
  document.getElementById('sync-badge').addEventListener('click', () => {
    location.hash = '#/settings';
  });

  window.addEventListener('hashchange', () => {
    renderView();
    window.scrollTo({ top: 0 });
  });

  subscribe(() => {
    renderView();
    if (isConfigured() && isUnlocked() && syncStatus.dirty) schedulePush();
  });

  const cfg = getConfig();
  if (cfg) syncStatus.state = isUnlocked() ? 'ok' : 'locked';

  initStore()
    .then(() => {
      resetFilters(ui.month);
      renderView();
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
