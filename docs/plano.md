# Plano de construção

**Objetivo:** construir o que está em [desenho.md](desenho.md).

**Arquitetura:** o front-end é um PWA estático. As regras de negócio e de acesso ficam no Postgres, em funções chamadas pelo app. Uma Edge Function envia as notificações.

**Tecnologias:** React, TypeScript, Vite, Supabase (Postgres, Auth, Realtime, Edge Functions), GitHub Actions.

## Regras gerais

- Dinheiro sempre em centavos inteiros. Divisão em pontos-base (10000 = 100%).
- Meses representados pelo dia 1 (`2027-01-01`).
- Nenhuma escrita direta em tabela: só por função do banco, que confere a permissão.
- Tela pensada primeiro para 390 px (iPhone 12) e 393 px (iPhone 15).

## Etapas

1. **Banco: grupos e convites.** Prova: chave vale uma vez, expira, exige confirmação, trava após tentativas demais.
2. **Banco: finanças.** Prova: divisão fecha com o total, mudança de valor não altera meses anteriores, estranhos não veem nada.
3. **Banco: compras e avisos.** Prova: marcar guarda quem pegou, itens em sequência geram um aviso.
4. **Função `notify`.** Prova: só aceita serviços de push conhecidos, remove aparelhos expirados.
5. **Front-end.** Prova: cálculos testados, telas conferidas nos dois tamanhos com dois usuários.
6. **Infra e documentação.** Prova: testes rodam no GitHub Actions.

## Situações que merecem teste próprio

- Conta com vencimento dia 31 em mês curto
- Centavo que sobra na divisão por três
- Pessoa que sai do grupo com gastos divididos abertos
- Fatura ainda não lançada
- Dois celulares marcando o mesmo item, um deles sem internet
