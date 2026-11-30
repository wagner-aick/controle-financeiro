import {
  state,
  saveSettings,
  saveCategory,
  deleteCategory,
  categoryUsage,
  snapshot,
  importSnapshot,
  resetAll,
} from '../store.js';
import { moneyInput, parseMoney, toCSV, downloadFile, todayStamp, dateBR } from '../format.js';
import { esc, icon, toast, openModal, confirmDialog } from '../ui.js';
import { encryptJSON, decryptJSON, isEncryptedEnvelope } from '../crypto.js';
import { cloudStatus, currentUser, signOut, syncNow, pullNow, isCloudEnabled } from '../cloud.js';

function askPassphrase({ title = 'Senha do backup', confirm = false } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    openModal({
      title,
      narrow: true,
      body: `
        <div class="field">
          <label for="pp-pass">Senha</label>
          <input id="pp-pass" type="password" class="input" autocomplete="current-password" minlength="8" required />
          <span class="field-hint">Mínimo de 8 caracteres. Sem ela, o backup criptografado não pode ser aberto.</span>
        </div>
        ${confirm ? `
        <div class="field">
          <label for="pp-pass2">Repita a senha</label>
          <input id="pp-pass2" type="password" class="input" autocomplete="new-password" minlength="8" required />
        </div>` : ''}
        <div id="pp-err" class="form-errors" hidden></div>
      `,
      formId: 'pass-form',
      footer: `
        <span class="spacer"></span>
        <button type="button" class="btn" data-cancel>Cancelar</button>
        <button type="submit" class="btn btn-primary">Confirmar</button>`,
      onMount: ({ modal, form, close }) => {
        modal.querySelector('[data-cancel]').addEventListener('click', () => {
          settled = true;
          close();
          resolve(null);
        });
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          const pass = modal.querySelector('#pp-pass').value;
          const err = modal.querySelector('#pp-err');
          if (pass.length < 8) {
            err.hidden = false;
            err.textContent = 'Use pelo menos 8 caracteres.';
            return;
          }
          if (confirm && pass !== modal.querySelector('#pp-pass2').value) {
            err.hidden = false;
            err.textContent = 'As senhas não coincidem.';
            return;
          }
          settled = true;
          close();
          resolve(pass);
        });
      },
      onClose: () => {
        if (!settled) resolve(null);
      },
    });
  });
}

function categoryForm({ id = null, kind = 'expense' } = {}) {
  const editing = id ? state.categories.find((c) => c.id === id) : null;
  openModal({
    title: editing ? 'Editar categoria' : 'Nova categoria',
    narrow: true,
    body: `
      <div class="field">
        <label for="c-name">Nome</label>
        <input id="c-name" class="input" maxlength="30" required value="${esc(editing?.name || '')}" placeholder="Ex.: Pets" />
      </div>
      <div class="field">
        <label for="c-kind">Usar em</label>
        <select id="c-kind" class="select">
          <option value="expense" ${(editing?.kind || kind) !== 'income' ? 'selected' : ''}>Despesas</option>
          <option value="income" ${(editing?.kind || kind) === 'income' ? 'selected' : ''}>Receitas</option>
        </select>
      </div>
    `,
    formId: 'category-form',
    footer: `
      <span class="spacer"></span>
      <button type="button" class="btn" data-cancel>Cancelar</button>
      <button type="submit" class="btn btn-primary">Salvar</button>`,
    onMount: ({ modal, form, close }) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const name = modal.querySelector('#c-name').value.trim();
        if (!name) return;
        await saveCategory({ ...(editing || {}), name, kind: modal.querySelector('#c-kind').value });
        close();
        toast(editing ? 'Categoria atualizada.' : 'Categoria criada.');
        renderSettings(document.getElementById('view'));
      });
    },
  });
}

function categoryRows(kind) {
  const list = state.categories.filter((c) => (c.kind || 'expense') === kind);
  return list.map((c) => {
    const used = categoryUsage(c.id);
    return `
      <div class="cat-row">
        <div class="cat-row-main">
          <div class="desc-title">${esc(c.name)}</div>
          <div class="desc-sub">${used ? `${used} ${used === 1 ? 'lançamento' : 'lançamentos'}` : 'sem uso'}</div>
        </div>
        <div class="cat-row-actions">
          <button class="btn btn-icon" type="button" data-edit-cat="${esc(c.id)}" aria-label="Editar ${esc(c.name)}">${icon('pencil', 13)}</button>
          <button class="btn btn-icon btn-danger" type="button" data-del-cat="${esc(c.id)}" aria-label="Excluir ${esc(c.name)}">${icon('trash', 13)}</button>
        </div>
      </div>`;
  }).join('');
}

export function renderSettings(root) {
  if (!root) return;
  const user = currentUser();
  const statusText = {
    off: 'Offline',
    auth: 'Entre na sua conta',
    ok: 'Sincronizado',
    syncing: 'Sincronizando…',
    error: 'Sem conexão com a nuvem',
  }[cloudStatus.state] || 'Sincronizado';

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Ajustes</h1>
        <p class="page-sub">Orçamento, categorias, backup e sincronização.</p>
      </div>
    </div>

    <div class="grid-2 top">
      <section class="panel">
        <div class="panel-head"><div class="panel-title">Orçamento do mês</div></div>
        <form class="panel-body" id="budget-form">
          <div class="grid-form">
            <div class="field">
              <label for="b-budget">Limite mensal de gastos</label>
              <input id="b-budget" class="input" inputmode="decimal" placeholder="0,00" value="${state.settings.monthlyBudgetCents ? moneyInput(state.settings.monthlyBudgetCents) : ''}" />
              <span class="field-hint">Vazio usa a renda do mês.</span>
            </div>
            <div class="field">
              <label for="b-reserve">Reserva a preservar</label>
              <input id="b-reserve" class="input" inputmode="decimal" placeholder="0,00" value="${state.settings.reserveCents ? moneyInput(state.settings.reserveCents) : ''}" />
              <span class="field-hint">Fora do disponível para gastar.</span>
            </div>
          </div>
          <div class="form-actions"><button class="btn btn-primary" type="submit">Salvar</button></div>
        </form>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div class="panel-title">Conta e nuvem</div>
          <span class="chip ${cloudStatus.state === 'ok' ? 'chip-accent' : cloudStatus.state === 'error' ? 'chip-neg' : ''}">${esc(statusText)}</span>
        </div>
        <div class="panel-body">
          ${user ? `
            <div class="desc-sub mb-sm">${esc(user.email)}</div>
            <div class="desc-sub mb-sm">${cloudStatus.lastSyncAt ? `último envio ${esc(new Date(cloudStatus.lastSyncAt).toLocaleString('pt-BR'))}` : 'ainda sem envio nesta sessão'}</div>
            ${cloudStatus.message ? `<div class="field-hint mb-sm">${esc(cloudStatus.message)}</div>` : ''}
            <div class="btn-group">
              <button class="btn" type="button" data-cloud-push>${icon('upload', 14)} Enviar agora</button>
              <button class="btn" type="button" data-cloud-pull>${icon('download', 14)} Baixar do servidor</button>
              <button class="btn btn-ghost" type="button" data-cloud-out>${icon('lock', 14)} Sair</button>
            </div>
          ` : isCloudEnabled() ? `
            <p class="field-hint mb-sm">Entre na sua conta para carregar e salvar os lançamentos.</p>
            <div class="btn-group"><button class="btn" type="button" data-cloud-login>Entrar</button></div>
          ` : `
            <p class="field-hint">Sem conexão com o Supabase configurada. Os dados ficam só neste dispositivo.</p>
          `}
        </div>
      </section>
    </div>

    <div class="grid-2 top">
      <section class="panel">
        <div class="panel-head">
          <div class="panel-title">Categorias de despesa</div>
          <button class="btn btn-sm" type="button" data-new-cat="expense">Nova</button>
        </div>
        <div class="panel-body">
          ${categoryRows('expense') || '<p class="field-hint">Nenhuma categoria.</p>'}
        </div>
      </section>

      <div class="stack">
        <section class="panel">
          <div class="panel-head">
            <div class="panel-title">Categorias de receita</div>
            <button class="btn btn-sm" type="button" data-new-cat="income">Nova</button>
          </div>
          <div class="panel-body">
            ${categoryRows('income') || '<p class="field-hint">Nenhuma categoria.</p>'}
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><div class="panel-title">Dados</div></div>
          <div class="panel-body">
            <div class="btn-group">
              <button class="btn" type="button" data-export-csv>${icon('download', 14)} Lançamentos em CSV</button>
              <button class="btn" type="button" data-export-json>${icon('download', 14)} Backup JSON</button>
              <button class="btn" type="button" data-export-enc>${icon('lock', 14)} Backup criptografado</button>
              <button class="btn" type="button" data-import>${icon('upload', 14)} Restaurar backup</button>
              <button class="btn btn-danger" type="button" data-reset>Apagar tudo</button>
            </div>
            <p class="field-hint mt-sm">
              ${state.transactions.length} lançamentos · ${state.accounts.length} contas e cartões · ${state.people.length} pessoas.
              O backup JSON contém os dados em texto aberto: guarde com cuidado. O backup criptografado usa AES-256 com a sua senha.
            </p>
            <input type="file" id="import-file" accept=".json,application/json" hidden />
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><div class="panel-title">Privacidade</div></div>
          <div class="panel-body">
            <p class="field-hint prose">
              Seus lançamentos ficam numa tabela do Supabase protegida por RLS: cada conta só enxerga a própria linha,
              e a chave pública usada pelo app não consegue ler nada sem login.
              Uma cópia local fica no navegador para funcionar offline; se limpar os dados do navegador,
              entre na conta de novo para baixar tudo.
            </p>
          </div>
        </section>
      </div>
    </div>
  `;

  root.querySelector('#budget-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    await saveSettings({
      monthlyBudgetCents: parseMoney(root.querySelector('#b-budget').value) || 0,
      reserveCents: parseMoney(root.querySelector('#b-reserve').value) || 0,
    });
    toast('Orçamento salvo.');
    renderSettings(root);
  });

  root.querySelectorAll('[data-new-cat]').forEach((btn) => btn.addEventListener('click', () => categoryForm({ kind: btn.dataset.newCat })));
  root.querySelectorAll('[data-edit-cat]').forEach((btn) => {
    btn.addEventListener('click', () => categoryForm({ id: btn.dataset.editCat }));
  });
  root.querySelectorAll('[data-del-cat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const category = state.categories.find((c) => c.id === btn.dataset.delCat);
      const used = categoryUsage(category.id);
      if (used > 0) {
        toast(`Não é possível excluir: ${used} lançamentos usam esta categoria.`, 'error');
        return;
      }
      const ok = await confirmDialog({
        title: 'Excluir categoria',
        message: `Excluir <strong>${esc(category.name)}</strong>?`,
        confirmLabel: 'Excluir',
        danger: true,
      });
      if (ok) {
        await deleteCategory(category.id);
        toast('Categoria excluída.');
        renderSettings(root);
      }
    });
  });

  root.querySelector('[data-export-csv]').addEventListener('click', () => {
    if (!state.transactions.length) return toast('Nenhum lançamento para exportar.', 'error');
    const headers = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Conta', 'Forma', 'Responsável', 'Parcelas', 'Valor', 'Observações'];
    const rows = [...state.transactions]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((tx) => [
        dateBR(tx.date),
        tx.type === 'income' ? 'Receita' : 'Despesa',
        tx.description,
        state.categories.find((c) => c.id === tx.categoryId)?.name || '',
        state.accounts.find((a) => a.id === tx.accountId)?.name || '',
        tx.method || '',
        state.people.find((p) => p.id === tx.beneficiaryId)?.name || '',
        `${tx.installments?.count || 1}x`,
        (tx.amountCents / 100).toFixed(2).replace('.', ','),
        tx.notes || '',
      ]);
    downloadFile(`lancamentos-completo-${todayStamp()}.csv`, toCSV(headers, rows), 'text/csv;charset=utf-8');
    toast('CSV exportado.');
  });

  root.querySelector('[data-export-json]').addEventListener('click', () => {
    downloadFile(`financas-${todayStamp()}.json`, JSON.stringify(snapshot(), null, 2), 'application/json');
    toast('Backup exportado.');
  });

  root.querySelector('[data-export-enc]').addEventListener('click', async () => {
    const pass = await askPassphrase({ title: 'Criar backup criptografado', confirm: true });
    if (!pass) return;
    try {
      const envelope = await encryptJSON(snapshot(), pass);
      downloadFile(`financas-${todayStamp()}.enc.json`, JSON.stringify(envelope), 'application/json');
      toast('Backup criptografado gerado.');
    } catch (e) {
      toast(e.message, 'error');
    }
  });

  const fileInput = root.querySelector('#import-file');
  root.querySelector('[data-import]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    fileInput.value = '';
    try {
      const text = await file.text();
      let payload = JSON.parse(text);
      if (isEncryptedEnvelope(payload)) {
        const pass = await askPassphrase({ title: 'Abrir backup criptografado' });
        if (!pass) return;
        payload = await decryptJSON(payload, pass);
      }
      const ok = await confirmDialog({
        title: 'Restaurar backup',
        message: 'Isto substitui todos os dados atuais deste dispositivo. Deseja continuar?',
        confirmLabel: 'Restaurar',
        danger: true,
      });
      if (!ok) return;
      await importSnapshot(payload, { replace: true });
      toast('Backup restaurado.');
    } catch (e) {
      toast(e.message || 'Arquivo inválido.', 'error');
    }
  });

  root.querySelector('[data-reset]').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Apagar todos os dados',
      message: 'Todos os lançamentos, contas, pessoas e acertos deste dispositivo serão apagados. Exporte um backup antes. Esta ação não pode ser desfeita.',
      confirmLabel: 'Apagar tudo',
      danger: true,
    });
    if (!ok) return;
    await resetAll();
    toast('Dados apagados.');
  });

  root.querySelector('[data-cloud-push]')?.addEventListener('click', async () => {
    try {
      await syncNow();
      toast('Enviado para a nuvem.');
    } catch (e) {
      toast(e.message, 'error');
    }
    renderSettings(root);
  });

  root.querySelector('[data-cloud-pull]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Baixar do servidor',
      message: 'Os dados deste dispositivo serão substituídos pela versão salva na sua conta. Continuar?',
      confirmLabel: 'Baixar e substituir',
      danger: true,
    });
    if (!ok) return;
    try {
      const found = await pullNow();
      toast(found ? 'Dados atualizados.' : 'Nada salvo na nuvem ainda.');
    } catch (e) {
      toast(e.message, 'error');
    }
    renderSettings(root);
  });

  root.querySelector('[data-cloud-out]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Sair da conta',
      message: 'Você vai precisar entrar de novo para ver e salvar os lançamentos. Os dados continuam na sua conta.',
      confirmLabel: 'Sair',
      danger: true,
    });
    if (!ok) return;
    await signOut();
    location.reload();
  });

  root.querySelector('[data-cloud-login]')?.addEventListener('click', () => {
    location.reload();
  });
}
