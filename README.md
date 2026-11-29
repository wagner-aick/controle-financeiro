# Finanças

Controle financeiro pessoal, local-first. Sem servidor, sem cadastro, sem telemetria.
Roda em qualquer navegador moderno e pode ser instalado como app no celular.

## O que faz

- **Lançamentos** de despesas e receitas com data, categoria, valor, observação.
- **Conta ou cartão de origem** em cada lançamento, mais a **forma de pagamento** (Pix, dinheiro, débito, boleto, transferência ou crédito).
- **Parcelamento**: uma compra em N vezes é distribuída automaticamente nas faturas certas, respeitando o dia de fechamento do cartão. O app mostra a primeira e a última fatura e quanto falta.
- **Faturas** por cartão, com projeção dos próximos 12 meses, status de vencimento, detalhe item a item e exportação em CSV.
- **Responsável pelo gasto**: se você pagou algo de outra pessoa, o valor entra em "a receber". Se outra pessoa pagou algo seu, entra em "a pagar". Acertos ficam registrados.
- **Balanço do mês** em duas bases: por vencimento (o que efetivamente sai do bolso) ou por data da compra. Inclui limite de gastos, reserva e percentual da renda comprometida.
- **Busca e filtros** por período, tipo, conta, categoria, pessoa e texto. Exportação CSV.
- **Edição e exclusão** de qualquer lançamento; séries mensais podem ser excluídas só neste mês ou deste mês em diante.
- **Backup** em JSON, backup criptografado (AES-256) e sincronização opcional entre dispositivos via repositório privado no GitHub.

## Decisões de arquitetura

**Sem build, sem dependências.** HTML, CSS e JavaScript nativos (ES modules). Nada de `npm install` para rodar, nada de bundler, nenhuma biblioteca de terceiros no cliente. Isso reduz risco de supply chain e mantém o app leve.

**Armazenamento no dispositivo.** Os dados ficam no IndexedDB do navegador (com fallback para localStorage). Nenhum dado sai do aparelho por padrão.

**Sincronização opcional.** Quem quiser usar no computador e no celular configura um repositório **privado** no GitHub. O app baixa e envia um único arquivo `dados/financas.enc.json`, sempre **cifrado com AES-256-GCM** e chave derivada da sua senha via PBKDF2-SHA256 (210 mil iterações). O repositório guarda apenas texto cifrado. O token do GitHub fica somente no navegador, com permissão mínima de Contents (Read and write) no repositório.

## Rodar localmente

```bash
python3 -m http.server 4173
# abra http://localhost:4173
```

Ou `npm run dev` se preferir.

## Testes

```bash
npm test
```

Cobrem o domínio financeiro: fechamento de fatura, meses curtos, vencimento no mês seguinte, divisão de parcelas sem perder centavos, resumo por caixa e por compra, dívidas por pessoa, saldo de conta e parsing de valores em pt-BR.

## Publicar no Cloudflare Pages (grátis e privado)

1. Crie um repositório **privado** no GitHub e envie este projeto:

   ```bash
   git init
   git add .
   git commit -m "controle financeiro"
   git branch -M main
   git remote add origin git@github.com:SEU-USUARIO/controle-financeiro.git
   git push -u origin main
   ```

2. Em <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**. Autorize o GitHub e escolha o repositório privado.
3. Configuração de build:
   - Framework preset: **None**
   - Build command: *(vazio)*
   - Build output directory: `/`
4. Deploy. Você recebe uma URL `https://alguma-coisa.pages.dev`.
5. **Feche o acesso só para você** em **Zero Trust** → **Access** → **Applications** → **Add an application** → **Self-hosted**:
   - Domínio: a URL do Pages (e um subdomínio próprio, se quiser)
   - Policy: `Allow` → `Emails` → o seu e-mail
   - Login: one-time PIN por e-mail (sem senha extra) ou Google/GitHub
6. Pronto. Qualquer acesso sem o seu e-mail é barrado antes de chegar ao app.

Alternativa mais simples e igualmente privada: usar o app apenas localmente (passo "Rodar localmente") e manter o repositório privado só como código e backup.

## Segurança

- `_headers` aplica CSP restritiva, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` e `noindex`.
- Service worker guarda apenas o app shell; os dados nunca entram no cache HTTP.
- O backup criptografado usa salt e IV aleatórios por arquivo. Sem a senha, o arquivo é inútil.
- Limitações honestas: dados no IndexedDB não são cifrados em repouso; quem tiver acesso físico desbloqueado ao aparelho ou ao perfil do navegador consegue lê-los. O controle de acesso real é o Cloudflare Access + a senha do dispositivo. Para proteger contra isso, use o backup criptografado e limpe os dados locais em máquinas compartilhadas.
- O token do GitHub fica em `localStorage`. Use um token fine-grained restrito a este repositório e revogue quando não precisar.

## Estrutura

```
index.html
assets/css/app.css
assets/js/
  model.js        domínio: faturas, parcelas, resumos, dívidas (puro, testado)
  format.js       moeda, datas e CSV em pt-BR
  db.js           IndexedDB com fallback para localStorage
  store.js        estado, persistência, séries mensais
  crypto.js       AES-GCM + PBKDF2
  sync.js         API de conteúdo do GitHub
  ui.js           helpers de interface, ícones, modais
  components.js   linhas e estados vazios compartilhados
  forms.js        formulário de lançamento
  views/          uma view por seção
tests/            testes do domínio e da criptografia
```
