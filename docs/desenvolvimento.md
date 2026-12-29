# Desenvolvimento

Precisa de Node 22 ou mais novo, Postgres 16 ou 17 e, para a função, Deno 2.

## Rodar o app

```bash
cd frontend
cp .env.example .env.local   # preencha com os dados do seu projeto
npm install
npm run dev
```

Abre em `http://localhost:5173/my-finance/`. Use um projeto do Supabase separado do que está no ar.

## Testar

```bash
cd frontend && npm test && npm run build       # cálculos, fila e tipos
backend/tests/run.sh                           # banco (usa PGHOST, PGUSER...)
cd backend/supabase && deno test functions     # notificação
cd e2e && npm install && npx playwright install webkit && npm test
```

O teste de ponta a ponta usa o banco `nossas_contas_teste`, criado por `run.sh`. Rode o do banco antes. Ele abre o app como duas pessoas, nos tamanhos do iPhone 12 e do 15, e salva as telas em `e2e/telas/`. `run.sh` apaga e recria esse banco a cada vez.

O Supabase do teste é imitado por `e2e/supabase-local.mjs`. Ele não imita o Realtime nem o envio de push, que precisam ser conferidos num projeto de verdade.

## Mudar o banco

1. Crie um arquivo novo em `backend/supabase/migrations/`, com data e hora no nome. Nunca edite um que já foi publicado.
2. Funções novas nascem fechadas. Libere com `grant execute ... to authenticated`.
3. Toda função `security definer` precisa de `set search_path = ''` e de conferir quem chama.
4. Escreva o teste em `backend/tests/`, incluindo alguém de fora tentando.

## Convenções

- Código em inglês. Textos da tela, comentários e documentos em português.
- Dinheiro em centavos inteiros. Mês no formato `2027-01-01`.
- Um módulo do front-end não importa telas de outro. Quem junta é `src/app/`.
- Mensagens de erro para a pessoa são escritas no banco, com `raise exception`.
