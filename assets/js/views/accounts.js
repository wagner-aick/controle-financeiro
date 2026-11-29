import {
  state,
  saveAccount,
  deleteAccount,
  accountUsage,
} from '../store.js';
import { accountBalance, nextOpenInvoice, todayISO, monthOf } from '../model.js';
import { brl, moneyInput, parseMoney, monthLabelCap } from '../format.js';
import { ui, esc, icon, toast, openModal, confirmDialog } from '../ui.js';
import { emptyState, creditAccounts, cardMeta } from '../components.js';
import { accountMark, pickerHTML, guessIcon } from '../brands.js';

export function openAccountForm({ id = null } = {}) {
  const editing = id ? state.accounts.find((a) => a.id === id) : null;
  let kind = editing?.kind || 'credit';

  const body = `
    <div class="seg" role="group" aria-label="Tipo" data-seg="kind">
      <button type="button" data-value="credit" class="${kind === 'credit' ? 'on' : ''}">Cartão de crédito</button>
      <button type="button" data-value="account" class="${kind === 'account' ? 'on' : ''}">Conta ou dinheiro</button>
    </div>
    <div class="grid-form">
      <div class="field span-2">
        <label for="a-name">Nome</label>
        <input id="a-name" name="name" class="input" maxlength="40" required
          placeholder="${kind === 'credit' ? 'Ex.: Cartão principal' : 'Ex.: Conta corrente'}"
          value="${esc(editing?.name || '')}" />
      </div>
      <div class="field span-2">
        <label>Ícone</label>
        <div id="a-mark">${pickerHTML(editing?.icon || '', kind)}</div>
      </div>
      <div class="field" data-credit>
        <label for="a-closing">Dia de fechamento</label>
        <input id="a-closing" name="closingDay" type="number" min="1" max="31" class="input" value="${editing?.closingDay || 25}" />
      </div>
      <div class="field" data-credit>
        <label for="a-due">Dia de vencimento</label>
        <input id="a-due" name="dueDay" type="number" min="1" max="31" class="input" value="${editing?.dueDay || 5}" />
      </div>
      <div class="field span-2" data-credit>
        <label for="a-limit">Limite do cartão <span style="text-transform:none;letter-spacing:0;font-weight:400">(opcional)</span></label>
        <input id="a-limit" name="limit" class="input" inputmode="decimal" placeholder="0,00"
          value="${editing?.limitCents ? moneyInput(editing.limitCents) : ''}" />
      </div>
      <div class="field span-2" data-account>
        <label for="a-opening">Saldo inicial <span style="text-transform:none;letter-spacing:0;font-weight:400">(quanto tem hoje nessa conta)</span></label>
        <input id="a-opening" name="opening" class="input" inputmode="decimal" placeholder="0,00"
          value="${editing?.openingBalanceCents ? moneyInput(editing.openingBalanceCents) : ''}" />
      </div>
    </div>
    <p class="field-hint" data-credit>Compras até o dia do fechamento entram na fatura do próprio mês. Depois disso, vão para a fatura seguinte.</p>
    <p class="field-hint" data-account>O saldo é calculado a partir do saldo inicial mais as receitas e menos as despesas desta conta.</p>
    <div id="a-errors" class="form-errors" hidden></div>
  `;

  openModal({
    title: editing ? 'Editar conta' : 'Nova conta ou cartão',
    body,
    formId: 'account-form',
    footer: `
      <span class="spacer"></span>
      <button type="button" class="btn" data-cancel>Cancelar</button>
      <button type="submit" class="btn btn-primary">Salvar</button>`,
    onMount: ({ modal, form, close }) => {
      const seg = modal.querySelector('[data-seg="kind"]');
      const errors = modal.querySelector('#a-errors');
      const nameEl = modal.querySelector('#a-name');
      const markWrap = modal.querySelector('#a-mark');
      let icon = editing?.icon || '';
      let iconManual = Boolean(editing?.icon);

      const renderMarks = () => {
        markWrap.innerHTML = pickerHTML(icon, kind);
        markWrap.querySelectorAll('[data-mark]').forEach((btn) => {
          btn.addEventListener('click', () => {
            icon = btn.dataset.mark;
            iconManual = true;
            renderMarks();
          });
        });
      };
      renderMarks();

      nameEl.addEventListener('input', () => {
        if (iconManual) return;
        const guess = guessIcon(nameEl.value);
        if (guess !== icon) {
          icon = guess;
          renderMarks();
        }
      });

      const syncKind = () => {
        modal.querySelectorAll('[data-credit]').forEach((el) => { el.hidden = kind !== 'credit'; });
        modal.querySelectorAll('[data-account]').forEach((el) => { el.hidden = kind === 'credit'; });
      };
      seg.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          kind = btn.dataset.value;
          seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
          syncKind();
          renderMarks();
        });
      });
      syncKind();

      modal.querySelector('[data-cancel]').addEventListener('click', close);

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const name = modal.querySelector('#a-name').value.trim();
        if (!name) {
          errors.hidden = false;
          errors.textContent = 'Informe um nome.';
          return;
        }
        const closingDay = Number(modal.querySelector('#a-closing').value) || 1;
        const dueDay = Number(modal.querySelector('#a-due').value) || 10;
        const limitCents = parseMoney(modal.querySelector('#a-limit').value) || 0;
        const openingBalanceCents = parseMoney(modal.querySelector('#a-opening').value) || 0;

        if (kind === 'credit' && (closingDay < 1 || closingDay > 31 || dueDay < 1 || dueDay > 31)) {
          errors.hidden = false;
          errors.textContent = 'Dias de fechamento e vencimento devem ficar entre 1 e 31.';
          return;
        }

        await saveAccount({
          ...(editing || {}),
          name,
          kind,
          icon,
          closingDay: kind === 'credit' ? closingDay : null,
          dueDay: kind === 'credit' ? dueDay : null,
          limitCents: kind === 'credit' ? limitCents : 0,
          openingBalanceCents: kind === 'account' ? openingBalanceCents : 0,
          archived: false,
        });
        close();
        toast(editing ? 'Conta atualizada.' : 'Conta criada.');
      });
    },
  });
}

export async function deleteAccountFlow(account) {
  const used = accountUsage(account.id);
  if (used > 0) {
    toast(`Não é possível excluir: ${used} lançamentos usam "${account.name}".`, 'error');
    return;
  }
  const ok = await confirmDialog({
    title: 'Excluir conta',
    message: `Excluir <strong>${esc(account.name)}</strong>?`,
    confirmLabel: 'Excluir',
    danger: true,
  });
  if (!ok) return;
  await deleteAccount(account.id);
  toast('Conta excluída.');
}

export function renderAccounts(root) {
  const today = todayISO();
  const cards = creditAccounts();
  const accounts = state.accounts.filter((a) => a.kind !== 'credit');
  const month = monthOf(today);

  const cardRow = (card) => {
    const next = nextOpenInvoice(state.transactions, card, today);
    return `
      <div class="row row-2">
        <div class="row-main">
          <div class="row-lead">
            ${accountMark(card, 30)}
            <div class="row-lead-text">
              <div class="desc-title">${esc(card.name)}</div>
              <div class="desc-sub">${esc(cardMeta(card))}</div>
            </div>
          </div>
        </div>
        <div class="row-side">
          <div class="c-amount">
            ${next ? brl(next.totalCents) : '—'}
            <span class="inst">${next ? `fatura ${esc(monthLabelCap(next.ref, { short: true }))}` : 'sem fatura aberta'}</span>
          </div>
          <div class="c-actions always">
            <button class="btn btn-icon" type="button" data-edit-account="${esc(card.id)}" aria-label="Editar">${icon('pencil', 14)}</button>
            <button class="btn btn-icon btn-danger" type="button" data-del-account="${esc(card.id)}" aria-label="Excluir">${icon('trash', 14)}</button>
          </div>
        </div>
      </div>`;
  };

  const accountRow = (account) => {
    const balance = accountBalance(state.transactions, account, { asOf: todayISO() });
    const spent = state.transactions
      .filter((t) => t.type === 'expense' && t.accountId === account.id && monthOf(t.date) === ui.month)
      .reduce((sum, t) => sum + t.amountCents, 0);
    return `
      <div class="row row-2">
        <div class="row-main">
          <div class="row-lead">
            ${accountMark(account, 30)}
            <div class="row-lead-text">
              <div class="desc-title">${esc(account.name)}</div>
              <div class="desc-sub">${brl(spent)} em gastos · ${esc(monthLabelCap(ui.month, { short: true }))}</div>
            </div>
          </div>
        </div>
        <div class="row-side">
          <div class="c-amount ${balance < 0 ? 'neg' : ''}">
            ${brl(balance)}
            <span class="inst">saldo hoje</span>
          </div>
          <div class="c-actions always">
            <button class="btn btn-icon" type="button" data-edit-account="${esc(account.id)}" aria-label="Editar">${icon('pencil', 14)}</button>
            <button class="btn btn-icon btn-danger" type="button" data-del-account="${esc(account.id)}" aria-label="Excluir">${icon('trash', 14)}</button>
          </div>
        </div>
      </div>`;
  };

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Contas e cartões</h1>
        <p class="page-sub">De onde o dinheiro sai e para onde as parcelas vão.</p>
      </div>
      <div class="btn-group">
        <button class="btn" type="button" data-new-account="account">Nova conta</button>
        <button class="btn btn-primary" type="button" data-new-account="credit">Novo cartão</button>
      </div>
    </div>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <div class="panel-title">Cartões de crédito</div>
          <span class="panel-sub">${cards.length}</span>
        </div>
        <div class="panel-body tight">
          ${cards.length ? cards.map(cardRow).join('') : emptyState({
            title: 'Nenhum cartão',
            text: 'Cadastre um cartão para lançar compras parceladas e projetar faturas.',
            actions: '<button class="btn" type="button" data-new-account="credit">Cadastrar cartão</button>',
          })}
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div class="panel-title">Contas e dinheiro</div>
          <span class="panel-sub">${accounts.length}</span>
        </div>
        <div class="panel-body tight">
          ${accounts.length ? accounts.map(accountRow).join('') : emptyState({
            title: 'Nenhuma conta',
            text: 'Cadastre a conta onde o salário cai e a carteira que você usa no dia a dia.',
            actions: '<button class="btn" type="button" data-new-account="account">Cadastrar conta</button>',
          })}
        </div>
      </section>
    </div>

    <section class="panel">
      <div class="panel-head"><div class="panel-title">Como o cálculo funciona</div></div>
      <div class="panel-body">
        <p class="field-hint prose">Cartão: compras até o fechamento entram na fatura do mês; depois, na seguinte. Cada parcela cai em uma fatura consecutiva, até a última.</p>
        <p class="field-hint prose">Conta ou dinheiro: o gasto pesa no mês da data do lançamento, sem parcelamento. O saldo considera o saldo inicial informado.</p>
      </div>
    </section>
  `;

  root.querySelectorAll('[data-new-account]').forEach((btn) => {
    btn.addEventListener('click', () => openAccountForm());
  });
  root.querySelectorAll('[data-edit-account]').forEach((btn) => {
    btn.addEventListener('click', () => openAccountForm({ id: btn.dataset.editAccount }));
  });
  root.querySelectorAll('[data-del-account]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const account = state.accounts.find((a) => a.id === btn.dataset.delAccount);
      if (account) deleteAccountFlow(account);
    });
  });
}
