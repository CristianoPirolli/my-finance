# Arquitetura

```
iPhone (PWA) ──► Supabase Auth       login com e-mail e senha
             ──► Postgres, por RPC   toda leitura e escrita
             ◄── Realtime            avisa que algo mudou
             ──► função notify ──► serviço de push da Apple ──► outros aparelhos
Vercel       ──► entrega os arquivos do app
```

## Decisões

**As regras ficam no banco.** O repositório é público e qualquer pessoa pode chamar a API com a chave pública. Por isso o app nunca decide permissão: ele chama funções do Postgres, e cada uma confere quem está chamando. Nenhuma tabela aceita escrita direta. A leitura direta existe só para o Realtime e segue regras por linha (RLS).

**O mês é calculado no banco.** `month_overview` devolve os lançamentos com a parte de cada pessoa em centavos. A regra de arredondamento existe num lugar só, `app.split`. O app apenas soma, em `finance/summary.ts`.

**Mudar uma conta não muda o passado.** Editar uma conta mensal em março encerra a versão antiga em fevereiro e cria outra na mesma série (`series_id`). Fatura e pagamento são guardados por série e mês, em `series_months`.

**A parcela é calculada, não copiada.** `card_purchases` guarda a compra uma vez, com o total e o mês em que começa. `app.card_items` devolve a parcela de cada mês. Só o pagamento é gravado por mês, em `card_purchase_months`. A fatura da 1ª parcela sai da data da compra e do dia de fechamento, em `finance/cards.ts`, e o banco recebe o mês já decidido em `first_month`.

**`series_months.amount_cents` ficou de uma versão antiga.** Era o total da fatura digitado à mão. A tela não cria mais, mas ainda respeita e deixa trocar pela soma.

**A compra pode ter divisão própria.** `card_purchases.group_id` e `card_purchase_shares` valem só para aquela compra, e só em cartão pessoal. Em `month_overview`, um lançamento é *aberto* quando a pessoa pode vê-lo inteiro. Um cartão fechado ainda aparece, apenas com as compras divididas naquele grupo.

**A dívida é calculada, o pagamento é gravado.** `app.shared_costs` lista o que é dividido no mês, com quem adiantou o dinheiro. `settlements` guarda só os acertos feitos. `settle_up` recebe o saldo que estava na tela e recusa se ele mudou, então dois toques ou dois celulares não registram o mesmo acerto duas vezes.

**`month_overview` roda sem JIT.** A consulta leva cerca de 10 ms, mas o Postgres superestimava o custo e gastava 3 segundos compilando.

**O painel usa a mesma conta do mês.** `months_overview` chama `month_overview` para vários meses, então a previsão nunca diverge da tela Mês.

**O convite tem duas etapas.** A chave tem 10 símbolos sorteados, vale 48 horas e só uma vez. O banco guarda apenas o hash. Usar a chave cria um pedido, e alguém do grupo confirma vendo o nome. Dez chaves erradas em uma hora bloqueiam novas tentativas.

**A privacidade é por grupo.** `group_members.sharing` vale `none`, `view` ou `edit` e controla o que o grupo vê dos salários e gastos próprios. Quem mostra as finanças e divide gastos em outro grupo expõe só o total desse outro grupo.

**A lista funciona sem sinal.** Os últimos dados ficam no aparelho por até 7 dias. Marcações entram numa fila (`shopping/queue.ts`) e são enviadas quando a conexão volta. Elas mandam o estado final, não "inverter", então repetir não desfaz nada. Escrever itens novos exige conexão.

**Um aviso por leva.** Depois de cada envio, `notify` espera 15 segundos. Se chegou algo mais recente, desiste e deixa a chamada seguinte levar tudo.

## Tabelas

| Módulo | Tabelas |
|---|---|
| Grupos | `profiles`, `groups`, `group_members`, `categories` |
| Convites | `invites`, `invite_failures` |
| Finanças | `entries`, `entry_shares`, `series_months`, `card_purchases`, `card_purchase_months`, `card_purchase_shares`, `settlements` |
| Compras | `shopping_messages` |
| Notificações | `push_subscriptions` |

## Limites conhecidos

- Quem administra o projeto no Supabase consegue ler os dados do banco. Eles não têm criptografia de ponta a ponta.
- Uma pessoa não remove outra do grupo. Ela pode parar de mostrar as finanças ou sair.
- Quando alguém sai, a parte dela nos gastos divididos continua até alguém refazer a divisão. Ela deixa de entrar na soma do grupo.
- Se o app fechar no instante do envio, o aviso pode sair só junto com a próxima mensagem.
