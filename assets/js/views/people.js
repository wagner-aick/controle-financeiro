import {
  state,
  savePerson,
  deletePerson,
  personUsage,
  saveSettlement,
  deleteSettlement,
  personName,
} from '../store.js';
import { balancesByPerson, todayISO } from '../model.js';
import { brl, dateBR, moneyInput, parseMoney } from '../format.js';
import { esc, icon, toast, openModal, confirmDialog } from '../ui.js';
import { emptyState } from '../components.js';

export function openPersonForm({ id = null } = {}) {
  const editing = id ? state.people.find((p) => p.id === id) : null;
  const isMe = Boolean(editing?.isMe);

  openModal({
    title: editing ? 'Editar pessoa' : 'Nova pessoa',
    narrow: true,
    body: `
      <div class="field">
        <label for="p-name">Nome</label>
        <input id="p-name" name="name" class="input" maxlength="40" required
          placeholder="Ex.: Maria" value="${esc(editing?.name || '')}" />
      </div>
      <label class="check-row" for="p-me">
        <input type="checkbox" id="p-me" ${isMe ? 'checked' : ''} />
        <span>Sou eu (usado como pagador padrão)</span>
      </label>
      <div id="p-errors" class="form-errors" hidden></div>
    `,
    formId: 'person-form',
    footer: `
      <span class="spacer"></span>
      <button type="button" class="btn" data-cancel>Cancelar</button>
      <button type="submit" class="btn btn-primary">Salvar</button>`,
    onMount: ({ modal, form, close }) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const name = modal.querySelector('#p-name').value.trim();
        if (!name) {
          const errors = modal.querySelector('#p-errors');
          errors.hidden = false;
          errors.textContent = 'Informe um nome.';
          return;
        }
        await savePerson({
          ...(editing || {}),
          name,
          isMe: modal.querySelector('#p-me').checked,
        });
        close();
        toast(editing ? 'Pessoa atualizada.' : 'Pessoa adicionada.');
      });
    },
  });
}

export function openSettlementForm(personId) {
  const person = state.people.find((p) => p.id === personId);
  if (!person) return;
  const balance = balancesByPerson(state.transactions, state.settlements, state.settings.personId)
    .find((b) => b.personId === personId);
  const defaultDirection = (balance?.openToReceiveCents || 0) >= 0 ? 'in' : 'out';
  const suggested = Math.abs(balance?.openCents || 0);
  let direction = defaultDirection;

  openModal({
    title: `Acerto com ${person.name}`,
    narrow: true,
    body: `
      <div class="seg" role="group" aria-label="Direção" data-seg="dir">
        <button type="button" data-value="in" class="${direction === 'in' ? 'on' : ''}">Recebi</button>
        <button type="button" data-value="out" class="${direction === 'out' ? 'on' : ''}">Paguei</button>
      </div>
      <div class="grid-form">
        <div class="field">
          <label for="s-amount">Valor</label>
          <input id="s-amount" name="amount" class="input" inputmode="decimal" required
            value="${suggested ? moneyInput(suggested) : ''}" placeholder="0,00" />
        </div>
        <div class="field">
          <label for="s-date">Data</label>
          <input id="s-date" name="date" type="date" class="input" value="${todayISO()}" />
        </div>
        <div class="field span-2">
          <label for="s-note">Observação <span style="text-transform:none;letter-spacing:0;font-weight:400">(opcional)</span></label>
          <input id="s-note" name="note" class="input" maxlength="120" placeholder="Ex.: Pix recebido" />
        </div>
      </div>
      <div id="s-errors" class="form-errors" hidden></div>
    `,
    formId: 'settlement-form',
    footer: `
      <span class="spacer"></span>
      <button type="button" class="btn" data-cancel>Cancelar</button>
      <button type="submit" class="btn btn-primary">Registrar</button>`,
    onMount: ({ modal, form, close }) => {
      const seg = modal.querySelector('[data-seg="dir"]');
      seg.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          direction = btn.dataset.value;
          seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
        });
      });
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const amountCents = parseMoney(modal.querySelector('#s-amount').value);
        const errors = modal.querySelector('#s-errors');
        if (!amountCents || amountCents <= 0) {
          errors.hidden = false;
          errors.textContent = 'Informe um valor maior que zero.';
          return;
        }
        await saveSettlement({
          personId,
          amountCents,
          date: modal.querySelector('#s-date').value || todayISO(),
          note: modal.querySelector('#s-note').value.trim(),
          direction,
        });
        close();
        toast('Acerto registrado.');
      });
    },
  });
}

export function renderPeople(root) {
  const balances = balancesByPerson(state.transactions, state.settlements, state.settings.personId);
  const byId = new Map(balances.map((b) => [b.personId, b]));
  const others = state.people.filter((p) => !p.isMe);
  const settlements = [...state.settlements].sort((a, b) => b.date.localeCompare(a.date));

  const totalReceive = balances.reduce((sum, b) => sum + Math.max(0, b.openToReceiveCents), 0);
  const totalPay = balances.reduce((sum, b) => sum + Math.max(0, b.openToPayCents), 0);

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Pessoas</h1>
        <p class="page-sub">Quem pagou, quem deve, quem você deve.</p>
      </div>
      <button class="btn btn-primary" type="button" data-new-person>${icon('plus', 14)} Nova pessoa</button>
    </div>

    <div class="stack">
    <div class="kpis two">
      <div class="kpi">
        <div class="kpi-label">A receber</div>
        <div class="kpi-value ${totalReceive > 0 ? 'pos' : ''}">${brl(totalReceive)}</div>
        <div class="kpi-note">valores que outras pessoas devem a você</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">A pagar</div>
        <div class="kpi-value ${totalPay > 0 ? 'neg' : ''}">${brl(totalPay)}</div>
        <div class="kpi-note">valores que você deve a outras pessoas</div>
      </div>
    </div>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">Saldos</div>
        <span class="panel-sub">${others.length} ${others.length === 1 ? 'pessoa' : 'pessoas'}</span>
      </div>
      <div class="panel-body tight">
        ${others.length ? others.map((person) => {
          const b = byId.get(person.id);
          const receive = b?.openToReceiveCents || 0;
          const pay = b?.openToPayCents || 0;
          const net = receive - pay;
          return `
            <div class="row row-2">
              <div class="row-main">
                <div class="desc-title">${esc(person.name)}</div>
                ${receive > 0 && pay > 0 ? `<div class="desc-sub">a receber ${brl(receive)} · você deve ${brl(pay)}</div>` : ''}
              </div>
              <div class="row-side tight">
                ${net === 0
                  ? '<div class="c-amount muted">—<span class="inst">sem pendências</span></div>'
                  : `<div class="c-amount ${net > 0 ? 'pos' : 'neg'}">${brl(Math.abs(net))}<span class="inst">${net > 0 ? 'a receber' : 'você deve'}</span></div>`}
                <button class="btn btn-sm" type="button" data-settle="${esc(person.id)}">Acerto</button>
                <button class="btn btn-icon" type="button" data-edit-person="${esc(person.id)}" aria-label="Editar ${esc(person.name)}">${icon('pencil', 14)}</button>
                <button class="btn btn-icon btn-danger" type="button" data-del-person="${esc(person.id)}" aria-label="Excluir ${esc(person.name)}">${icon('trash', 14)}</button>
              </div>
            </div>`;
        }).join('') : emptyState({
          title: 'Só você por aqui',
          text: 'Cadastre alguém para registrar gastos emprestados e acompanhar o que tem a receber.',
          actions: '<button class="btn" type="button" data-new-person>Cadastrar pessoa</button>',
        })}
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">Acertos registrados</div>
        <span class="panel-sub">${settlements.length}</span>
      </div>
      <div class="panel-body tight">
        ${settlements.length ? settlements.map((s) => `
          <div class="row row-2">
            <div class="row-main">
              <div class="desc-title">${s.direction === 'out' ? 'Paguei' : 'Recebi'} de ${esc(personName(s.personId))}</div>
              <div class="desc-sub">${esc(dateBR(s.date))}${s.note ? ` · ${esc(s.note)}` : ''}</div>
            </div>
            <div class="row-side tight">
              <div class="c-amount ${s.direction === 'out' ? '' : 'pos'}">${brl(s.amountCents)}</div>
              <button class="btn btn-icon" type="button" data-del-settlement="${esc(s.id)}" aria-label="Excluir acerto">${icon('trash', 14)}</button>
            </div>
          </div>`).join('') : emptyState({
            title: 'Nenhum acerto',
            text: 'Quando alguém te pagar, registre o acerto para atualizar o saldo.',
          })}
      </div>
    </section>

    <section class="panel">
      <div class="panel-head"><div class="panel-title">Como usar</div></div>
      <div class="panel-body">
        <p class="field-hint prose">
          No lançamento, escolha <strong>Pago por</strong> e <strong>Responsável pelo gasto</strong>.
          Se você pagou algo que é de outra pessoa, o valor entra como a receber.
          Se outra pessoa pagou algo seu, entra como a pagar.
        </p>
      </div>
    </section>
    </div>
  `;

  root.querySelectorAll('[data-new-person]').forEach((el) => el.addEventListener('click', () => openPersonForm()));
  root.querySelectorAll('[data-edit-person]').forEach((el) => {
    el.addEventListener('click', () => openPersonForm({ id: el.dataset.editPerson }));
  });
  root.querySelectorAll('[data-settle]').forEach((el) => {
    el.addEventListener('click', () => openSettlementForm(el.dataset.settle));
  });
  root.querySelectorAll('[data-del-person]').forEach((el) => {
    el.addEventListener('click', async () => {
      const person = state.people.find((p) => p.id === el.dataset.delPerson);
      if (!person) return;
      const used = personUsage(person.id);
      if (used > 0) {
        toast(`Não é possível excluir: ${used} lançamentos citam ${person.name}.`, 'error');
        return;
      }
      const ok = await confirmDialog({
        title: 'Excluir pessoa',
        message: `Excluir <strong>${esc(person.name)}</strong>?`,
        confirmLabel: 'Excluir',
        danger: true,
      });
      if (ok) {
        await deletePerson(person.id);
        toast('Pessoa excluída.');
      }
    });
  });
  root.querySelectorAll('[data-del-settlement]').forEach((el) => {
    el.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Excluir acerto',
        message: 'Remover este acerto do histórico? O saldo da pessoa será recalculado.',
        confirmLabel: 'Excluir',
        danger: true,
      });
      if (ok) {
        await deleteSettlement(el.dataset.delSettlement);
        toast('Acerto removido.');
      }
    });
  });
}
