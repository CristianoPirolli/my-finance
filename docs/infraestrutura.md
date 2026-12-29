# Infraestrutura

Tudo cabe nos planos gratuitos do GitHub e do Supabase. São cerca de seis etapas, uma vez só.

## 1. Criar o projeto no Supabase

1. Em [supabase.com](https://supabase.com), crie um projeto. Região: **South America (São Paulo)**. Guarde a senha do banco.
2. Em **Authentication > Sign In / Providers > Email**, desligue **Confirm email**.

> O e-mail embutido do Supabase só envia para membros da sua equipe, então com a confirmação ligada ninguém mais consegue se cadastrar. Desligada, qualquer pessoa cria conta com um e-mail que não é dela. Isso não dá acesso a grupo nenhum, mas antes de abrir o app para muita gente configure um SMTP próprio e religue.

## 2. Gerar as chaves das notificações

```bash
npx web-push generate-vapid-keys
```

Guarde as duas. Trocar depois obriga todo mundo a ativar os avisos de novo.

Em **Edge Functions > Secrets**, cadastre:

| Nome | Valor |
|---|---|
| `VAPID_PUBLIC_KEY` | chave pública |
| `VAPID_PRIVATE_KEY` | chave privada |
| `VAPID_SUBJECT` | `mailto:` seguido do seu e-mail |

## 3. Configurar o GitHub

Em **Settings > Secrets and variables > Actions**.

Aba **Secrets**, que ninguém consegue ler depois:

| Nome | Onde pegar |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | Supabase, em Account > Access Tokens |
| `SUPABASE_DB_PASSWORD` | a senha do banco da etapa 1 |

Aba **Variables**, que não são segredo:

| Nome | Valor |
|---|---|
| `SUPABASE_PROJECT_REF` | o código do projeto, que aparece na URL do painel |
| `SUPABASE_URL` | `https://CODIGO.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase, em Settings > API Keys, começa com `sb_publishable_` |
| `VAPID_PUBLIC_KEY` | a chave pública da etapa 2 |

Nunca coloque a chave `sb_secret_`, a VAPID privada ou a senha do banco em Variables ou no código.

## 4. Ligar o GitHub Pages

Em **Settings > Pages**, escolha **GitHub Actions** em Source.

## 5. Publicar

Na aba **Actions**, rode nesta ordem, com **Run workflow**:

1. **Publicar back-end**
2. **Publicar front-end**

O app fica em `https://cristianopirolli.github.io/my-finance/`. Daí em diante, cada envio para a `main` publica só a parte que mudou.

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
