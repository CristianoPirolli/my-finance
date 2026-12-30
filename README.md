# Nossas Contas

App para o iPhone que mostra quanto sobra no mês e divide a lista de compras com quem mora ou planeja junto. É um PWA: abre no Safari, vai para a Tela de Início e funciona sem App Store.

- **Mês:** sobra de cada pessoa e do grupo, vencimentos e total por categoria.
- **Painel:** quanto do próximo salário já está comprometido, previsão de seis meses e parcelas em andamento.
- **Compras:** conversa em que cada item tem uma checkbox. Funciona com sinal ruim.
- **Contas:** salários, gastos, cartões com itens e parcelas, e divisão em qualquer proporção.
- **Grupos:** quantos quiser, ligados por chave de convite com confirmação.

## Organização

```
frontend/              PWA em React e TypeScript
  src/app/             casca: abas, atualização ao vivo, sessão
  src/modules/         account, groups, finance, shopping, notifications
  src/shared/          dinheiro, datas, cliente do Supabase, peças de tela
backend/
  supabase/migrations/ banco: um arquivo por módulo
  supabase/functions/  notify, que envia as notificações
  tests/               testes do banco
e2e/                   duas pessoas usando o app de ponta a ponta
docs/                  documentação
```

## Documentação

| Documento | Para quê |
|---|---|
| [Infraestrutura](docs/infraestrutura.md) | Colocar no ar, passo a passo, e manter |
| [Desenvolvimento](docs/desenvolvimento.md) | Rodar, testar e mudar o código |
| [Arquitetura](docs/arquitetura.md) | Como as partes se encaixam e por quê |
| [Desenho](docs/desenho.md) | O que o app faz e o que ficou de fora |
