import {
  state,
  saveTransaction,
  saveTransactions,
  deleteTransaction,
  deleteSeriesFrom,
  saveSettings,
  getTransaction,
  uid,
  seriesDates,
  me,
  personName,
} from './store.js';
import { openModal, confirmDialog, toast, esc, icon, METHODS, methodLabel } from './ui.js';
import { moneyInput, parseMoney, brl, monthLabelCap } from './format.js';
import {
  invoiceRefFor,
  entriesFor,
  splitAmount,
  validateTransaction,
  todayISO,
} from './model.js';

function defaultAccountId(tx) {
  if (tx?.accountId) return tx.accountId;
  const last = state.settings.lastAccountId;
  if (last && state.accounts.some((a) => a.id === last)) return last;
  return state.accounts.find((a) => a.kind === 'account')?.id || state.accounts[0]?.id || '';
}

function optionsFor(list, selected, labelFn = (x) => x.name) {
  return list
    .map((item) => `<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(labelFn(item))}</option>`)
    .join('');
}

function accountOptions(selected) {
  const accounts = state.accounts.filter((a) => !a.archived);
  const cards = accounts.filter((a) => a.kind === 'credit');
  const plain = accounts.filter((a) => a.kind !== 'credit');
  let html = '';
  if (plain.length) {
    html += `<optgroup label="Contas e dinheiro">${optionsFor(plain, selected)}</optgroup>`;
  }
  if (cards.length) {
    html += `<optgroup label="Cartões de crédito">${optionsFor(cards, selected)}</optgroup>`;
  }
  return html;
}

function categoriesFor(type) {
  return state.categories.filter((c) => !c.kind || c.kind === type || c.kind === 'both');
}

/** Modal de criação/edição de lançamento. */
export function openTransactionForm({ id = null, preset = {}, onSaved } = {}) {
  const editing = id ? getTransaction(id) : null;
  if (id && !editing) {
    toast('Lançamento não encontrado.', 'error');
    return;
  }

  const base = editing || {
    type: preset.type || 'expense',
    date: preset.date || todayISO(),
    amountCents: preset.amountCents || 0,
    description: preset.description || '',
    categoryId: preset.categoryId || '',
    accountId: defaultAccountId(preset),
    method: preset.method || 'pix',
    payerId: preset.payerId || state.settings.personId,
    beneficiaryId: preset.beneficiaryId || state.settings.personId,
    installments: null,
    notes: '',
  };

  const initialAccount = state.accounts.find((a) => a.id === base.accountId) || state.accounts[0];

  const body = `
    <div class="seg" role="group" aria-label="Tipo" data-seg="type">
      <button type="button" data-value="expense" class="${base.type === 'expense' ? 'on' : ''}">Despesa</button>
      <button type="button" data-value="income" class="${base.type === 'income' ? 'on' : ''}">Receita</button>
    </div>

    <div class="grid-form">
      <div class="field">
        <label for="f-amount">Valor</label>
        <input id="f-amount" name="amount" class="input" inputmode="decimal" autocomplete="off"
          placeholder="0,00" value="${base.amountCents ? moneyInput(base.amountCents) : ''}" required />
      </div>
      <div class="field">
        <label for="f-date">Data</label>
        <input id="f-date" name="date" type="date" class="input" value="${esc(base.date)}" required />
      </div>

      <div class="field span-2">
        <label for="f-desc">Descrição</label>
        <input id="f-desc" name="description" class="input" autocomplete="off" maxlength="120"
          placeholder="Ex.: Mercado do mês" value="${esc(base.description)}" required />
      </div>

      <div class="field">
        <label for="f-cat">Categoria</label>
        <select id="f-cat" name="categoryId" class="select">
          <option value="">Sem categoria</option>
          ${categoriesFor(base.type)
            .map((c) => `<option value="${esc(c.id)}" ${c.id === base.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`)
            .join('')}
        </select>
      </div>

      <div class="field">
        <label for="f-account">Conta ou cartão</label>
        <select id="f-account" name="accountId" class="select">${accountOptions(base.accountId)}</select>
      </div>

      <div class="field span-2" id="wrap-method">
        <label>Forma de pagamento</label>
        <div class="chips-select" id="f-method" role="group"></div>
        <span class="field-hint" id="f-method-hint" hidden>Nenhum cartão cadastrado. Crie um cartão em Contas para usar o crédito.</span>
      </div>

      <div class="field" id="wrap-installments">
        <label for="f-installments">Parcelas</label>
        <input id="f-installments" name="installments" type="number" min="1" max="120" step="1"
          class="input" value="${base.installments?.count || 1}" />
        <span class="field-hint">Acima de 1 divide a compra nas próximas faturas.</span>
      </div>

      <div class="field" id="wrap-firstref" hidden>
        <label for="f-firstref">Primeira fatura</label>
        <input id="f-firstref" name="firstRef" type="month" class="input" />
      </div>

      <div class="field">
        <label for="f-payer">Pago por</label>
        <select id="f-payer" name="payerId" class="select">
          ${state.people.map((p) => `<option value="${esc(p.id)}" ${p.id === base.payerId ? 'selected' : ''}>${esc(p.name)}${p.id === state.settings.personId ? ' (você)' : ''}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="f-beneficiary">Responsável pelo gasto</label>
        <select id="f-beneficiary" name="beneficiaryId" class="select">
          ${state.people.map((p) => `<option value="${esc(p.id)}" ${p.id === base.beneficiaryId ? 'selected' : ''}>${esc(p.name)}${p.id === state.settings.personId ? ' (você)' : ''}</option>`).join('')}
        </select>
      </div>

      <div class="field span-2">
        <label for="f-notes">Observações <span style="text-transform:none;letter-spacing:0;font-weight:400">(opcional)</span></label>
        <textarea id="f-notes" name="notes" class="input" rows="2" maxlength="300">${esc(base.notes || '')}</textarea>
      </div>
    </div>

    <div id="f-preview" class="inline-note accent" hidden></div>

    ${editing ? '' : `
    <div class="field" id="wrap-repeat">
      <label class="check-row" for="f-repeat">
        <input type="checkbox" id="f-repeat" name="repeat" />
        <span>Repetir todo mês</span>
        <input type="number" id="f-repeat-count" class="input input-inline" min="2" max="60" value="12" disabled />
        <span class="muted">meses</span>
      </label>
    </div>`}

    <div id="f-errors" class="form-errors" hidden></div>
  `;

  const footer = `
    ${editing ? `<button type="button" class="btn btn-danger" data-delete>${icon('trash', 14)} Excluir</button>` : ''}
    <span class="spacer"></span>
    <button type="button" class="btn" data-cancel>Cancelar</button>
    <button type="submit" class="btn btn-primary">${editing ? 'Salvar alterações' : 'Lançar'}</button>
  `;

  return openModal({
    title: editing ? 'Editar lançamento' : 'Novo lançamento',
    body,
    footer,
    formId: 'tx-form',
    onMount: ({ modal, form, close }) => {
      const $ = (sel) => modal.querySelector(sel);
      const amountEl = $('#f-amount');
      const dateEl = $('#f-date');
      const descEl = $('#f-desc');
      const catEl = $('#f-cat');
      const accEl = $('#f-account');
      const methodWrap = $('#wrap-method');
      const methodEl = $('#f-method');
      const instWrap = $('#wrap-installments');
      const firstWrap = $('#wrap-firstref');
      const firstEl = $('#f-firstref');
      const payerEl = $('#f-payer');
      const benEl = $('#f-beneficiary');
      const preview = $('#f-preview');
      const errorsEl = $('#f-errors');
      const repeatEl = $('#f-repeat');
      const repeatCountEl = $('#f-repeat-count');
      const seg = modal.querySelector('[data-seg="type"]');
      let type = base.type;
      let manualFirst = Boolean(editing?.installments?.firstRef);
      if (manualFirst) firstEl.value = editing.installments.firstRef;

      const selectedAccount = () => state.accounts.find((a) => a.id === accEl.value) || null;
      const isCredit = () => selectedAccount()?.kind === 'credit';
      const cardAccounts = () => state.accounts.filter((a) => a.kind === 'credit' && !a.archived);
      const plainAccounts = () => state.accounts.filter((a) => a.kind !== 'credit' && !a.archived);
      const methodHint = $('#f-method-hint');

      let method = base.method || 'pix';
      let plainId =
        (plainAccounts().find((a) => a.id === base.accountId) ||
          plainAccounts().find((a) => a.id === state.settings.lastAccountId) ||
          plainAccounts()[0] ||
          {}).id || '';

      function renderMethods() {
        const credit = isCredit();
        if (credit) method = 'credit';
        methodWrap.hidden = false;
        methodEl.innerHTML = METHODS.map((m) => {
          const disabled = m === 'credit' && !cardAccounts().length && !credit;
          return `<button type="button" class="chip-option ${method === m ? 'on' : ''}" data-method="${m}"${disabled ? ' disabled' : ''}>${methodLabel(m)}</button>`;
        }).join('');
        methodHint.hidden = Boolean(cardAccounts().length) || credit;
      }

      function autoFirstRef() {
        const account = selectedAccount();
        if (!account || account.kind !== 'credit') return '';
        if (manualFirst && firstEl.value) return firstEl.value;
        return invoiceRefFor(dateEl.value || todayISO(), account.closingDay || 1);
      }

      function renderConditional() {
        const credit = isCredit();
        instWrap.hidden = !credit;
        firstWrap.hidden = !credit;
        if (!credit) {
          firstEl.value = '';
          $('#f-installments').value = 1;
        } else {
          const auto = autoFirstRef();
          if (!manualFirst) firstEl.value = auto;
        }
        if (repeatEl) {
          const count = Math.max(1, Number($('#f-installments').value) || 1);
          const repeated = repeatEl.checked;
          repeatCountEl.disabled = !repeated;
          $('#wrap-repeat').hidden = count > 1;
          if (count > 1) {
            repeatEl.checked = false;
            repeatCountEl.disabled = true;
          }
        }
        renderPreview();
      }

      function renderPreview() {
        const account = selectedAccount();
        const cents = parseMoney(amountEl.value) || 0;
        const count = Math.max(1, Number($('#f-installments').value) || 1);
        const parts = [];
        if (account?.kind === 'credit' && count > 1 && cents > 0) {
          const tx = {
            type, date: dateEl.value, amountCents: cents, accountId: account.id,
            installments: { count, firstRef: manualFirst && firstEl.value ? firstEl.value : undefined },
          };
          const entries = entriesFor(tx, account);
          const first = entries[0];
          const last = entries[entries.length - 1];
          parts.push(
            `${count}x de ${brl(splitAmount(cents, count)[0])} · ${monthLabelCap(first.ref, { short: true })} a ${monthLabelCap(last.ref, { short: true })}`,
          );
        }
        const ben = benEl.value;
        const payer = payerEl.value;
        if (ben && payer && ben !== payer && cents > 0) {
          if (payer === state.settings.personId) {
            parts.push(`Fica a receber de ${personName(ben)}: ${brl(cents)}`);
          } else if (ben === state.settings.personId) {
            parts.push(`Você deve ${brl(cents)} a ${personName(payer)}`);
          }
        }
        if (repeatEl?.checked && cents > 0) {
          const n = Math.max(2, Number(repeatCountEl.value) || 2);
          parts.push(`Repete por ${n} meses · total ${brl(cents * n)}`);
        }
        preview.hidden = parts.length === 0;
        preview.textContent = parts.join(' · ');
      }

      seg.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          type = btn.dataset.value;
          seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
          const options = categoriesFor(type);
          catEl.innerHTML = `<option value="">Sem categoria</option>${options
            .map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
            .join('')}`;
          if (type === 'income' && isCredit()) {
            const target = state.accounts.find((a) => a.kind !== 'credit' && !a.archived);
            if (target) accEl.value = target.id;
            if (method === 'credit') method = 'pix';
          }
          renderMethods();
          renderConditional();
        });
      });

      amountEl.addEventListener('input', renderPreview);
      amountEl.addEventListener('blur', () => {
        const cents = parseMoney(amountEl.value);
        if (cents != null && cents > 0) amountEl.value = moneyInput(cents);
        renderPreview();
      });
      dateEl.addEventListener('change', () => {
        if (!manualFirst) renderConditional();
      });
      $('#f-installments').addEventListener('input', renderConditional);
      firstEl.addEventListener('change', () => {
        manualFirst = true;
        renderPreview();
      });
      accEl.addEventListener('change', () => {
        const account = selectedAccount();
        if (account?.kind === 'credit') {
          method = 'credit';
        } else {
          if (account?.id) plainId = account.id;
          if (method === 'credit') method = 'pix';
        }
        renderMethods();
        renderConditional();
      });
      payerEl.addEventListener('change', renderPreview);
      benEl.addEventListener('change', renderPreview);
      repeatEl?.addEventListener('change', () => {
        repeatCountEl.disabled = !repeatEl.checked;
        renderPreview();
      });
      repeatCountEl?.addEventListener('input', renderPreview);

      methodEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-method]');
        if (!btn || btn.disabled) return;
        const value = btn.dataset.method;
        if (value === 'credit') {
          const cards = cardAccounts();
          if (!cards.length) return;
          if (!isCredit()) {
            const target = cards.find((a) => a.id === state.settings.lastAccountId) || cards[0];
            accEl.value = target.id;
          }
        } else if (isCredit()) {
          accEl.value = plainId || plainAccounts()[0]?.id || accEl.value;
        }
        method = value;
        base.method = value;
        renderMethods();
        renderConditional();
      });

      renderMethods();
      renderConditional();

      modal.querySelector('[data-cancel]').addEventListener('click', close);

      modal.querySelector('[data-delete]')?.addEventListener('click', async () => {
        close();
        await deleteTransactionFlow(editing);
        if (onSaved) onSaved(null);
      });

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        errorsEl.hidden = true;

        const amountCents = parseMoney(amountEl.value);
        const count = Math.max(1, Math.min(120, Number($('#f-installments').value) || 1));
        const account = selectedAccount();
        const credit = account?.kind === 'credit';
        const firstValue = credit ? firstEl.value : '';
        const derived = credit ? invoiceRefFor(dateEl.value, account.closingDay || 1) : '';

        const payload = {
          ...(editing || {}),
          type,
          date: dateEl.value,
          amountCents,
          description: descEl.value.trim(),
          categoryId: catEl.value || null,
          accountId: accEl.value,
          method: credit ? 'credit' : method || 'pix',
          payerId: payerEl.value,
          beneficiaryId: benEl.value,
          notes: $('#f-notes').value.trim(),
          installments: credit && count > 1
            ? { count, ...(firstValue && firstValue !== derived ? { firstRef: firstValue } : {}) }
            : null,
        };

        const errors = validateTransaction(payload, state);
        if (count > 1 && !credit) errors.push('Parcelamento é permitido apenas no cartão de crédito.');

        if (errors.length) {
          errorsEl.hidden = false;
          errorsEl.innerHTML = errors.map((e) => `<div>${esc(e)}</div>`).join('');
          return;
        }

        try {
          if (editing) {
            await saveTransaction({ ...payload, id: editing.id });
          } else {
            const repeat = repeatEl?.checked ? Math.max(2, Math.min(60, Number(repeatCountEl.value) || 2)) : 0;
            if (repeat) {
              const seriesId = uid('ser_');
              const dates = seriesDates(payload.date, repeat);
              await saveTransactions(dates.map((date) => ({ ...payload, date, id: uid('tx_'), seriesId })));
            } else {
              await saveTransaction({ ...payload, id: uid('tx_') });
            }
          }
          await saveSettings({ lastAccountId: payload.accountId });
          close();
          toast(editing ? 'Lançamento atualizado.' : 'Lançamento salvo.');
          if (onSaved) onSaved(payload);
        } catch (err) {
          errorsEl.hidden = false;
          errorsEl.innerHTML = `<div>${esc(err.message || 'Não foi possível salvar.')}</div>`;
        }
      });
    },
  });
}

/** Exclusão com escolha de escopo para séries mensais. */
export async function deleteTransactionFlow(tx) {
  if (!tx) return;
  const isSeries = Boolean(tx.seriesId);

  if (!isSeries) {
    const ok = await confirmDialog({
      title: 'Excluir lançamento',
      message: `Excluir <strong>${esc(tx.description)}</strong> de ${brl(tx.amountCents)}? Esta ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    await deleteTransaction(tx.id);
    toast('Lançamento excluído.');
    return;
  }

  return new Promise((resolve) => {
    const { close } = openModal({
      title: 'Excluir lançamento repetido',
      narrow: true,
      body: `
        <p style="font-size:13.5px;line-height:1.55;color:var(--ink-2)">
          <strong>${esc(tx.description)}</strong> faz parte de uma série mensal. O que você quer excluir?
        </p>`,
      footer: `
        <button type="button" class="btn" data-one>Somente este</button>
        <button type="button" class="btn" data-future>Este e os seguintes</button>
        <button type="button" class="btn btn-primary" data-cancel>Cancelar</button>`,
      onMount: ({ modal, close: closeFn }) => {
        const finish = async (scope) => {
          resolve(scope);
          closeFn();
          if (scope === 'one') await deleteTransaction(tx.id);
          if (scope === 'future') await deleteSeriesFrom(tx.seriesId, tx.date);
          toast(scope === 'one' ? 'Lançamento excluído.' : 'Série excluída a partir deste mês.');
        };
        modal.querySelector('[data-one]').addEventListener('click', () => finish('one'));
        modal.querySelector('[data-future]').addEventListener('click', () => finish('future'));
        modal.querySelector('[data-cancel]').addEventListener('click', () => {
          closeFn();
          resolve(null);
        });
      },
      onClose: () => resolve(null),
    });
    void close;
  });
}
