# Infraestrutura

Tudo cabe nos planos gratuitos do GitHub, da Vercel e do Supabase.

| Peça | Onde |
|---|---|
| Projeto no Supabase | `my-finance` (`ugamlvxgbngyrqrofbnq`), São Paulo |
| App | Vercel, que publica a pasta `frontend/` |
| Valores públicos do app | `frontend/.env.production` |
| Segredos | só no painel do Supabase e em Secrets do GitHub |

O banco e a função `notify` já foram criados em 29/12/2026. Para montar outro ambiente do zero, crie um projeto no Supabase, troque os valores de `frontend/.env.production` e siga também a etapa 5.

## 1. Liberar o cadastro no Supabase

Em **Authentication > Sign In / Providers > Email**, deixe **Enable Email provider** ligado e **Confirm email** desligado.

> O e-mail embutido do Supabase só envia para membros da sua equipe, então com a confirmação ligada ninguém mais consegue se cadastrar. Desligada, qualquer pessoa cria conta com um e-mail que não é dela. Isso não dá acesso a grupo nenhum, mas antes de abrir o app para muita gente configure um SMTP próprio e religue.

## 2. Criar o projeto na Vercel

1. Em [vercel.com/new](https://vercel.com/new), importe o repositório `my-finance`.
2. Em **Root Directory**, escolha `frontend`. É a única opção que precisa mudar.
3. Clique em **Deploy**.

Não é preciso cadastrar variáveis: elas estão em `frontend/.env.production`. O endereço final aparece no painel, em **Domains**.

## 3. Publicar mudanças

Cada mudança na `main` publica sozinha. Outros branches ganham um endereço de teste, que usa o **mesmo banco** do app no ar.

Escolha o domínio antes de instalar nos celulares. Trocar depois obriga a reinstalar o app e reativar os avisos. Os dados continuam no Supabase.

## 4. Ativar as notificações

1. No seu computador, gere o par de chaves:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. No Supabase, em **Edge Functions > Secrets**, cadastre:

   | Nome | Valor |
   |---|---|
   | `VAPID_PUBLIC_KEY` | chave pública |
   | `VAPID_PRIVATE_KEY` | chave privada, que não vai para nenhum outro lugar |
   | `VAPID_SUBJECT` | `mailto:` seguido do seu e-mail |

3. Coloque a chave **pública** em `VITE_VAPID_PUBLIC_KEY`, no arquivo `frontend/.env.production`, e publique.

Trocar as chaves depois obriga todo mundo a ativar os avisos de novo.

## 5. Publicar o back-end sozinho (opcional)

Sem isto, mudanças no banco e na função são aplicadas à mão. Em **Settings > Secrets and variables > Actions**, cadastre:

| Aba | Nome | Onde pegar |
|---|---|---|
| Secrets | `SUPABASE_ACCESS_TOKEN` | Supabase, em Account > Access Tokens |
| Secrets | `SUPABASE_DB_PASSWORD` | Supabase, em Database > Settings, redefinindo a senha |
| Variables | `SUPABASE_PROJECT_REF` | `ugamlvxgbngyrqrofbnq` |

> **O banco é compartilhado com o app do carro.** As tabelas e funções `car_*` têm migrações em outro repositório, e `db push` recusa quando o banco tem migrações que não estão aqui. Enquanto for assim, aplique as mudanças à mão. O app do carro chama `save_entry`, `stop_entry` e `set_paid`: não mude os parâmetros delas sem ajustar os dois.

Os nomes dos arquivos de migração são iguais aos registrados no banco. Não renomeie, ou eles seriam aplicados de novo.

## 6. Instalar em cada iPhone

1. Abra o endereço no **Safari**.
2. Toque em **Compartilhar** e em **Adicionar à Tela de Início**.
3. Abra pelo ícone, entre na conta e vá em **Grupos > Avisos > Ativar avisos**.

Precisa de iOS 16.4 ou mais novo. O login no Safari e no app da Tela de Início são separados: entre pelo ícone.

## Conferir depois de publicar

- [ ] Uma pessoa gera a chave, a outra usa e a primeira confirma
- [ ] Um item enviado por uma aparece na outra sem recarregar (Realtime)
- [ ] Com o app fechado, o aviso chega depois de uns 15 segundos

## Manutenção

**Projeto pausado.** No plano gratuito, o Supabase pausa projetos com pouco uso por 7 dias. O app para de carregar. Entre no painel e clique em restaurar.

**Senha esquecida.** Sem SMTP não há recuperação por e-mail, nem pelo botão do painel, que também envia e-mail. Quem administra troca a senha no **SQL Editor** e avisa a pessoa:

```sql
update auth.users
set encrypted_password = extensions.crypt('senha-provisoria', extensions.gen_salt('bf'))
where email = 'pessoa@exemplo.com';
```

**Backup.** Cada pessoa baixa os próprios dados em **Grupos > Baixar backup**. O arquivo é para guardar e consultar: o app ainda não importa de volta.

**Aviso não chega.** Veja **Edge Functions > notify > Logs**. O erro "push recusado" traz o motivo que a Apple devolveu.
