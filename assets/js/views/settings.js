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
import {
  getConfig,
  saveConfig,
  clearConfig,
  isConfigured,
  isUnlocked,
  lock,
  checkRepo,
  pushRemote,
  pullAndApply,
  unlockAndSync,
  DEFAULT_PATH,
} from '../sync.js';
import { syncStatus } from '../store.js';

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

function syncForm() {
  const cfg = getConfig() || {};
  openModal({
    title: 'Sincronizar com GitHub',
    body: `
      <div class="inline-note">
        ${icon('lock', 15)}
        <span>O arquivo enviado é criptografado com sua senha antes de sair do dispositivo. O repositório guarda apenas texto cifrado.</span>
      </div>
      <div class="grid-form">
        <div class="field">
          <label for="sy-owner">Usuário do GitHub</label>
          <input id="sy-owner" class="input" value="${esc(cfg.owner || '')}" placeholder="seu-usuario" autocomplete="off" />
        </div>
        <div class="field">
          <label for="sy-repo">Repositório privado</label>
          <input id="sy-repo" class="input" value="${esc(cfg.repo || '')}" placeholder="controle-financeiro" autocomplete="off" />
        </div>
        <div class="field">
          <label for="sy-branch">Branch</label>
          <input id="sy-branch" class="input" value="${esc(cfg.branch || 'main')}" placeholder="main" autocomplete="off" />
        </div>
        <div class="field">
          <label for="sy-path">Arquivo</label>
          <input id="sy-path" class="input" value="${esc(cfg.path || DEFAULT_PATH)}" autocomplete="off" />
        </div>
        <div class="field span-2">
          <label for="sy-token">Token de acesso (fine-grained)</label>
          <input id="sy-token" type="password" class="input" value="${esc(cfg.token || '')}" autocomplete="off" />
          <span class="field-hint">Crie em GitHub → Settings → Developer settings → Fine-grained tokens. Permissão: Contents (Read and write) apenas neste repositório. O token fica salvo somente neste navegador.</span>
        </div>
        <div class="field span-2">
          <label for="sy-pass">Senha do backup</label>
          <input id="sy-pass" type="password" class="input" placeholder="${isUnlocked() ? 'já desbloqueado nesta sessão' : 'mínimo 8 caracteres'}" autocomplete="new-password" />
          <span class="field-hint">Usada para cifrar e abrir o arquivo. Não é salva em lugar nenhum — você digita de novo ao abrir o app em outro dia.</span>
        </div>
      </div>
      <div id="sy-err" class="form-errors" hidden></div>
    `,
    formId: 'sync-form',
    footer: `
      ${isConfigured() ? '<button type="button" class="btn btn-danger" data-remove>Desconectar</button>' : ''}
      <span class="spacer"></span>
      <button type="button" class="btn" data-cancel>Cancelar</button>
      <button type="submit" class="btn btn-primary">Salvar e testar</button>`,
    onMount: ({ modal, form, close }) => {
      const err = modal.querySelector('#sy-err');
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-remove]')?.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Desconectar',
          message: 'Remover a configuração e o token deste navegador? O arquivo no GitHub continua lá.',
          confirmLabel: 'Desconectar',
          danger: true,
        });
        if (ok) {
          clearConfig();
          close();
          toast('Sincronização desconectada.');
          renderSettings(document.getElementById('view'));
        }
      });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const next = {
          owner: modal.querySelector('#sy-owner').value.trim(),
          repo: modal.querySelector('#sy-repo').value.trim(),
          branch: modal.querySelector('#sy-branch').value.trim() || 'main',
          path: modal.querySelector('#sy-path').value.trim() || DEFAULT_PATH,
          token: modal.querySelector('#sy-token').value.trim(),
        };
        const pass = modal.querySelector('#sy-pass').value;
        if (!next.owner || !next.repo || !next.token) {
          err.hidden = false;
          err.textContent = 'Preencha usuário, repositório e token.';
          return;
        }
        try {
          saveConfig({ ...next, ...(pass ? { passphrase: pass } : {}) });
          const info = await checkRepo(next);
          if (!info.isPrivate) {
            err.hidden = false;
            err.textContent = 'Atenção: este repositório é público. Use um repositório privado.';
            return;
          }
          close();
          toast('Sincronização configurada.');
          if (isUnlocked()) {
            await pushRemote().catch((e) => toast(e.message, 'error'));
          }
          renderSettings(document.getElementById('view'));
        } catch (e) {
          err.hidden = false;
          err.textContent = e.message;
        }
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
  const cfg = getConfig();
  const statusText = {
    off: 'Não configurada',
    locked: 'Bloqueada — informe a senha',
    ok: 'Sincronizado',
    pending: 'Alterações pendentes',
    syncing: 'Sincronizando…',
    error: 'Erro na sincronização',
  }[syncStatus.state] || 'Não configurada';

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
          <div class="panel-title">Sincronização</div>
          <span class="chip ${syncStatus.state === 'ok' ? 'chip-accent' : syncStatus.state === 'error' ? 'chip-neg' : ''}">${esc(statusText)}</span>
        </div>
        <div class="panel-body">
          ${cfg ? `
            <div class="desc-sub mb-sm">${esc(cfg.owner)}/${esc(cfg.repo)} · ${esc(cfg.branch || 'main')}</div>
            ${syncStatus.lastSyncAt ? `<div class="desc-sub mb-sm">último envio ${esc(new Date(syncStatus.lastSyncAt).toLocaleString('pt-BR'))}</div>` : ''}
          ` : `<p class="field-hint mb-sm">Opcional. Mantém os mesmos dados no computador e no celular usando um repositório privado no GitHub. O arquivo vai criptografado.</p>`}
          <div class="btn-group">
            <button class="btn" type="button" data-sync-config>${cfg ? 'Editar' : 'Configurar'}</button>
            ${cfg ? `
              <button class="btn" type="button" data-sync-push>${icon('upload', 14)} Enviar</button>
              <button class="btn" type="button" data-sync-pull>${icon('download', 14)} Baixar</button>
              ${isUnlocked() ? '<button class="btn btn-ghost" type="button" data-sync-lock>Bloquear</button>' : '<button class="btn btn-ghost" type="button" data-sync-unlock>Desbloquear</button>'}
            ` : ''}
          </div>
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
              Este app não tem servidor. Os dados ficam no armazenamento do seu navegador (IndexedDB) neste dispositivo.
              Nada é enviado para terceiros, exceto o backup criptografado que você optar por enviar ao seu próprio repositório privado.
              Se limpar os dados do navegador, restaure pelo backup.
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
    const headers = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Conta', 'Forma', 'Pago por', 'Responsável', 'Parcelas', 'Valor', 'Observações'];
    const rows = [...state.transactions]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((tx) => [
        dateBR(tx.date),
        tx.type === 'income' ? 'Receita' : 'Despesa',
        tx.description,
        state.categories.find((c) => c.id === tx.categoryId)?.name || '',
        state.accounts.find((a) => a.id === tx.accountId)?.name || '',
        tx.method || '',
        state.people.find((p) => p.id === tx.payerId)?.name || '',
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

  root.querySelector('[data-sync-config]')?.addEventListener('click', syncForm);

  root.querySelector('[data-sync-lock]')?.addEventListener('click', () => {
    lock();
    renderSettings(root);
    toast('Sincronização bloqueada.');
  });

  root.querySelector('[data-sync-unlock]')?.addEventListener('click', async () => {
    const pass = await askPassphrase({ title: 'Desbloquear sincronização' });
    if (!pass) return;
    try {
      const result = await unlockAndSync(pass);
      toast(result.mode === 'pulled' ? 'Dados recebidos do GitHub.' : 'Sincronizado.');
      renderSettings(root);
    } catch (e) {
      toast(e.message, 'error');
      renderSettings(root);
    }
  });

  root.querySelector('[data-sync-push]')?.addEventListener('click', async () => {
    try {
      if (!isUnlocked()) {
        const pass = await askPassphrase({ title: 'Senha do backup' });
        if (!pass) return;
        await unlockAndSync(pass);
      } else {
        await pushRemote();
      }
      toast('Enviado para o GitHub.');
      renderSettings(root);
    } catch (e) {
      toast(e.message, 'error');
      renderSettings(root);
    }
  });

  root.querySelector('[data-sync-pull]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Baixar do GitHub',
      message: 'Os dados deste dispositivo serão substituídos pelo backup mais recente do repositório. Continuar?',
      confirmLabel: 'Baixar e substituir',
      danger: true,
    });
    if (!ok) return;
    try {
      if (!isUnlocked()) {
        const pass = await askPassphrase({ title: 'Senha do backup' });
        if (!pass) return;
        const { unlock } = await import('../sync.js');
        unlock(pass);
      }
      const result = await pullAndApply({ force: true });
      toast(result.applied ? 'Dados atualizados.' : 'Nada para baixar.');
      renderSettings(root);
    } catch (e) {
      toast(e.message, 'error');
      renderSettings(root);
    }
  });
}
