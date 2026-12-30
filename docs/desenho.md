# Nossas Contas: desenho do app

Data: 29/12/2026. Status: aprovado, com convites e grupos acrescentados no mesmo dia.

## Para que serve

Cristiano e a namorada querem ver, juntos, quanto sobra no mês depois das contas, e combinar as compras de mercado num lugar só, com aviso para o outro. Outras pessoas também poderão usar, em grupos próprios.

## O que o app faz

### Pessoas, grupos e convites

- Cada pessoa cria a própria conta. Nada se conecta sozinho.
- Um **grupo** liga pessoas: casal, família, república. Tem qualquer número de pessoas, e uma pessoa pode estar em vários.
- A ligação é uma troca em duas etapas:
  1. Quem está no grupo gera uma **chave de convite**, que vale 48 horas e só uma vez.
  2. A outra pessoa digita a chave. O pedido aparece com o nome dela para quem está no grupo, que confirma ou recusa.
- Sem a confirmação ninguém entra, mesmo que a chave vaze.
- Em cada grupo, cada pessoa escolhe o que mostra dos próprios salários e gastos: **nada**, **só ver** ou **ver e editar**. Gastos divididos e a lista de compras são sempre de todos do grupo.
- Quem sai do grupo deixa de ver e de mostrar tudo na hora.

### Mês

- Uma visão para cada pessoa do grupo e outra de **Juntos**. Fora de grupo, a visão "Só eu".
- Sobra individual = salário - parte nos gastos divididos - gastos e faturas próprios. Gastos avulsos entram na conta.
- Sobra juntos = soma das sobras individuais de quem mostra as próprias finanças. O app avisa quando falta alguém.
- Se a pessoa também divide gastos em outro grupo, a parte dela entra numa linha só, "Outros grupos", sem detalhes.
- Navegação entre meses.
- Gastos do mês em ordem de vencimento, com checkbox de pago. Os vencidos e não pagos ficam destacados. Marcar como pago não muda a sobra, porque o valor já foi descontado.
- Total por categoria no mês. As faturas aparecem numa linha própria, "Cartões", porque só o total delas é lançado.

### Contas

- Cadastro de salários, gastos e cartões.
- Cada gasto tem nome, preço, vencimento, categoria e dono, e é **todo mês** (conta fixa) ou **só uma vez** (gasto avulso, como mercado no Pix). No avulso, a data já vem preenchida com o dia de hoje.
- Categorias iniciais: Moradia, Mercado, Transporte, Saúde, Lazer e Outros. Dá para criar, renomear e apagar. Os gastos de uma categoria apagada vão para Outros, que é fixa.
- Cada gasto ou cartão é de uma pessoa ou dividido no grupo. A divisão começa em partes iguais e pode ser mudada em cada um.
- Salários e contas fixas se repetem todo mês. Mudar um valor vale do mês escolhido em diante, sem alterar os anteriores.
- O cartão é um cadastro: nome, dia em que vence, dia em que fecha e validade. O app sugere o fechamento 7 dias antes do vencimento. Número e código do cartão não são pedidos nem guardados.
- A compra no cartão é lançada como qualquer gasto, em Adicionar, escolhendo o cartão em "Pago com". Pede o valor total, a data da compra e as parcelas.
- A data e o fechamento decidem a fatura da 1ª parcela, e dá para corrigir. As outras entram sozinhas. Uma compra antiga já aparece na parcela certa.
- Assinatura é uma compra "Todo mês", que se repete até ser encerrada.
- A fatura é a soma das compras. Cada uma tem checkbox de pago no mês. Pagar todas paga a fatura, e pagar a fatura marca todas.
- O app avisa quando a validade está perto ou venceu.
- Num cartão de uma pessoa só, cada compra pode ser do dono, de outra pessoa do grupo ou dividida. Sem escolha, segue o cartão. Num cartão dividido, tudo segue a divisão dele.
- Quem não mostra as próprias finanças ao grupo mostra só as compras divididas, sem o nome do cartão nem o resto da fatura.

### Acerto do mês

- Mostra, na tela Mês, quanto cada pessoa do grupo me deve ou quanto eu devo a ela, com a conta aberta linha a linha. Ninguém vê acertos entre outras duas pessoas.
- Compra dividida num cartão pessoal conta desde que cai na fatura, porque quem paga é o dono do cartão.
- Conta do grupo conta depois de marcada como paga. Vale para quem marcou, e dá para corrigir quem pagou.
- "Já paguei" ou "Já recebi" registra o acerto para os dois, e dá para desfazer. Se uma conta mudar depois, aparece só a diferença.
- Cada mês tem o próprio acerto. O que ficou aberto num mês não passa para o outro.
- O app só registra. O dinheiro é enviado por fora, no Pix ou como preferirem.

### Painel

- Abre no mês seguinte e mostra quanto fica livre do salário depois do que já está comprometido, em valor, porcentagem e por dia.
- Previsão de seis meses, com contas, cartões e salário. O que fica no vermelho aparece destacado.
- Parcelas em andamento: quanto falta de cada uma e quando acaba.
- Conta só o que está cadastrado. A sobra ou a falta de um mês não passa para o outro.

### Compras

- Parece um chat: cada mensagem mostra quem escreveu e a hora.
- Ao enviar, escolhe-se **item** ou **recado**.
- "Leite, café, pão" vira três itens.
- **Cada item tem uma checkbox para marcar o que já foi pego.** Marcado, fica riscado e mostra quem pegou. Tocar de novo desfaz.
- A marcação aparece na hora no celular dos outros, para ninguém pegar repetido.
- O botão "Só o que falta" mostra apenas os itens não marcados.

### Notificações

- Os outros do grupo são avisados de item ou recado novo.
- Itens enviados em sequência viram um aviso só.
- Marcar ou desmarcar item não gera aviso.
- Exige iOS 16.4 ou mais novo, app na Tela de Início e permissão em cada iPhone.

## Fora da primeira versão

- Conexão com banco
- Aviso de conta perto do vencimento
- Limite de gasto por categoria
- Remover outra pessoa do grupo (cada um só pode sair por conta própria)
- Recuperar senha por e-mail, até configurar um serviço de envio

## Não pode acontecer

- Alguém de fora ver os dados de um grupo
- A sobra aparecer errada sem aviso, por exemplo com fatura faltando
- Uma compra marcada sumir ou voltar sozinha

## Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **PWA + Supabase (escolhido)** | Grátis para começar, sem Mac, banco SQL bom para somar e dividir | Notificação depende do app na Tela de Início |
| PWA + Firebase | Tempo real maduro | Somas e divisões mais trabalhosas |
| App nativo | Melhor integração com o iPhone | US$ 99 por ano para ter notificações, e o caminho normal exige Mac |

## Como será feito

- Hospedagem na Vercel, a partir do repositório no GitHub. Nenhum dado das pessoas nem chave secreta vai para o repositório.
- Supabase para login, banco, atualização em tempo real e envio das notificações.
- Cadastro aberto, com e-mail e senha. As regras ficam no banco: cada pessoa só alcança os próprios dados e os dos grupos dela.
- Front-end e back-end em diretórios separados, cada um dividido em módulos: contas de usuário, grupos, finanças, compras e notificações.
- Valores guardados em centavos. Em divisão com centavo sobrando, ele fica com quem cadastrou a conta, se participar da divisão.
- Sem internet, o app mostra os últimos dados carregados. Marcações na lista são enviadas quando a conexão volta.
- Botão para exportar os dados como backup, sem importação na primeira versão.

## Decisões minhas, para conferir

1. Cada um escolhe, por grupo, o que os outros veem dele. O casal pode deixar em "ver e editar".
2. Divisão padrão em partes iguais.
3. O pagamento marcado vale para a conta inteira, não para a parte de cada um.
4. Itens pegos continuam no histórico do chat.
5. Compra feita no cartão não deve ser lançada também como gasto avulso, porque já está na fatura. O app avisa isso na tela de cadastro.

## A confirmar antes de publicar

- iOS atualizado nos dois aparelhos, iPhone 12 e iPhone 15. Os dois modelos aceitam versões com notificação em PWA.
- O plano gratuito do Supabase pausa projetos com pouco uso por 7 dias.

## Fica para quem constrói

Ícone, cores e detalhes visuais.
