# Finanças

Controle financeiro pessoal: lançamentos, cartões, compras parceladas, faturas, dívidas com outras pessoas e balanço do mês. Interface limpa, sem build e sem bibliotecas de terceiros no cliente.

Acesso protegido por login (Supabase Auth). Cada usuário só enxerga os próprios dados.

## O que faz

- **Lançamentos** de despesas e receitas com data, categoria, valor, observação.
- **Conta ou cartão de origem** em cada lançamento, mais a **forma de pagamento** (crédito, Pix, débito, dinheiro, boleto, transferência).
- **Parcelamento**: uma compra em N vezes é distribuída automaticamente nas faturas certas, respeitando o dia de fechamento do cartão. O app mostra a primeira e a última fatura e quanto falta.
- **Faturas** por cartão, com projeção dos próximos 12 meses, status de vencimento, detalhe item a item e exportação em CSV.
- **Responsável pelo gasto**: se você pagou algo de outra pessoa, o valor entra em "a receber". Acertos ficam registrados.
- **Balanço do mês** por data da compra, com limite de gastos, reserva e percentual da renda comprometida.
- **Busca e filtros** por período, tipo, conta, categoria, pessoa e texto. Exportação CSV e extrato em PNG.
- **Edição e exclusão** de qualquer lançamento; séries mensais podem ser excluídas só neste mês ou deste mês em diante.
- **Backup** em JSON, backup criptografado (AES-256) e sincronização automática na nuvem.

## Arquitetura

**Sem build, sem dependências.** HTML, CSS e JavaScript nativos (ES modules). Nada de `npm install` para rodar, nada de bundler. Reduz risco de supply chain e mantém o app leve.

**Dados locais + nuvem.**
- Cópia local no IndexedDB (fallback para localStorage): o app abre e funciona mesmo offline.
- Cópia remota no **Supabase**: tabela `finance_data` com uma linha por usuário (`user_id` → `payload` JSONB com toda a base).
- Row Level Security ativa: cada usuário só lê e escreve a própria linha. A chave `anon` no cliente é pública por design.
- Toda alteração local agenda um envio (debounce) e grava o snapshot na nuvem. Ao abrir o app, o mais recente vence pelo `settings.updatedAt`.

**Acesso.** Supabase Auth por e-mail e senha. Sem sessão, o app mostra apenas a tela de entrada.

**Criptografia.** O backup manual criptografado usa AES-256-GCM com PBKDF2-SHA256 (210 mil iterações). A sincronização em nuvem confia no TLS + RLS do Supabase, não em arquivo cifrado.

## Rodar localmente

```bash
python3 -m http.server 4173
# abra http://localhost:4173
```

Ou `npm run dev`. Crie uma conta na tela de entrada (o e-mail de confirmação é enviado pelo Supabase).

## Testes

```bash
npm test
```

Cobrem o domínio financeiro: fechamento de fatura, meses curtos, vencimento no mês seguinte, divisão de parcelas sem perder centavos, resumo por compra, dívidas por pessoa, saldo de conta, parsing de valores em pt-BR e criptografia.

## Publicar no GitHub Pages

1. Repositório no GitHub com o código.
2. **Settings → Pages → Source: Deploy from a branch → `main` → `/ (root)`**.
3. URL: `https://SEU-USUARIO.github.io/controle-financeiro/`.

O app é estático, então funciona em qualquer host (Cloudflare Pages, Netlify, Vercel). Em hosts que leem `_headers` (Cloudflare Pages) a CSP restritiva é aplicada; no GitHub Pages ela é ignorada, mas o app não depende dela para funcionar.

### Configurar o Supabase

1. Crie um projeto em <https://supabase.com>.
2. SQL Editor → execute:

```sql
create table public.finance_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.finance_data enable row level security;
revoke all on table public.finance_data from anon;
grant select, insert, update, delete on table public.finance_data to authenticated;

create policy finance_data_select_own on public.finance_data
  for select to authenticated using (auth.uid() = user_id);
create policy finance_data_insert_own on public.finance_data
  for insert to authenticated with check (auth.uid() = user_id);
create policy finance_data_update_own on public.finance_data
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy finance_data_delete_own on public.finance_data
  for delete to authenticated using (auth.uid() = user_id);

create or replace function public.finance_data_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger finance_data_touch
  before update on public.finance_data
  for each row execute function public.finance_data_touch();
```

3. Copie **Project URL** e **anon public key** para `assets/js/config.js`.
4. Authentication → Providers → Email: mantenha "Confirm email" ligado se quiser validar o e-mail.

## Segurança

- `_headers` (Cloudflare) aplica CSP restritiva, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` e `noindex`.
- Service worker guarda apenas o app shell; nenhum dado financeiro entra no cache HTTP.
- RLS no Postgres garante isolamento por usuário, mesmo com a chave `anon` exposta.
- Sessão em `localStorage` com refresh token; sair pelo app revoga a sessão.
- Limitações honestas: os dados no IndexedDB local não são cifrados em repouso. Quem tiver acesso físico ao aparelho desbloqueado consegue lê-los. Use o backup criptografado e limpe os dados em máquinas compartilhadas.

## Estrutura

```
index.html
assets/css/app.css
assets/js/
  model.js        domínio: faturas, parcelas, resumos, dívidas (puro, testado)
  format.js       moeda, datas e CSV em pt-BR
  config.js       URL e chave anon do Supabase
  db.js           IndexedDB com fallback para localStorage
  store.js        estado, persistência, séries mensais
  cloud.js        login e sincronização via Supabase
  crypto.js       AES-GCM + PBKDF2 (backup criptografado)
  brands.js       ícones de bancos e carteiras
  image-export.js extrato em PNG via canvas
  ui.js           helpers de interface, ícones, modais
  components.js   linhas e estados vazios compartilhados
  forms.js        formulário de lançamento
  views/          uma view por seção (inclui login)
tests/            testes do domínio e da criptografia
```
