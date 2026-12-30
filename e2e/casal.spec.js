import { expect, test } from "@playwright/test";

const screenshot = async (page, info, name) => {
  await page.waitForTimeout(300); // fim da animação das folhas
  await page.screenshot({ path: `telas/${info.project.name}-${name}.png` });
};
const tab = (page, name) => page.getByRole("navigation").getByRole("button", { name }).click();
const button = (page, name) => page.getByRole("button", { name, exact: true });

async function signUp(page, name, email) {
  await page.goto("");
  await button(page, "Criar uma conta").click();
  await page.getByLabel("Seu nome").fill(name);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel(/^Senha/).fill("senha-de-teste");
  await button(page, "Criar conta").click();
  await expect(page.getByRole("heading", { name: "Mês", exact: true })).toBeVisible();
}

async function add(page, { type, name, amount, monthly, owner }) {
  await button(page, "Adicionar").click();
  const sheet = page.getByRole("dialog");
  if (type) await sheet.getByRole("button", { name: type, exact: true }).click();
  await sheet.getByLabel(/^(Nome|O que foi)$/).fill(name);
  await sheet.getByLabel("Valor", { exact: true }).fill(amount);
  if (monthly) await sheet.getByRole("button", { name: "Todo mês" }).click();
  if (owner) await sheet.getByRole("button", { name: owner, exact: true }).click();
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(sheet).toBeHidden();
}

/** Dia 20 de alguns meses atrás, para o teste valer em qualquer data. */
function day20(monthsAgo) {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 20);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-20`;
}

async function buy(page, { name, amount, date, times }) {
  await page.getByLabel("O que foi").fill(name);
  await page.getByLabel("Valor total da compra").fill(amount);
  await page.getByLabel("Data da compra").fill(date);
  if (times) await page.getByLabel(/^Parcelas/).selectOption(times);
}

async function fitsScreen(page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra, "nada passa da largura da tela").toBeLessThanOrEqual(0);
}

test("casal se conecta, divide as contas e faz a lista", async ({ browser }, info) => {
  const stamp = `${info.project.name}-${Date.now()}`;
  const crisContext = await browser.newContext();
  const anaContext = await browser.newContext();
  const cris = await crisContext.newPage();
  const ana = await anaContext.newPage();
  const problems = [];
  for (const page of [cris, ana]) page.on("pageerror", (error) => problems.push(error.message));

  await cris.goto("");
  await screenshot(cris, info, "01-entrada");
  await signUp(cris, "Cris", `cris-${stamp}@teste.local`);
  await signUp(ana, "Ana", `ana-${stamp}@teste.local`);

  // Convite em duas etapas
  await tab(cris, "Grupos");
  await button(cris, "Criar grupo").click();
  await cris.getByLabel("Nome do grupo").fill("Casal");
  await cris.getByLabel(/Ver e editar/).check();
  await cris.getByRole("dialog").getByRole("button", { name: "Criar grupo" }).click();
  await cris.getByRole("button", { name: /Casal/ }).click();
  await button(cris, "Gerar chave de convite").click();
  const code = await cris.locator(".code").innerText();
  await screenshot(cris, info, "02-chave");

  await tab(ana, "Grupos");
  await button(ana, "Usar chave").click();
  await ana.getByLabel("Chave de convite").fill(code.toLowerCase());
  await ana.getByLabel(/Ver e editar/).check();
  await button(ana, "Pedir para entrar").click();
  await expect(ana.getByText("precisa confirmar")).toBeVisible();
  await button(ana, "Entendi").click();
  await expect(ana.getByText("Esperando Casal confirmar")).toBeVisible();

  await expect(cris.getByText("quer entrar neste grupo")).toBeVisible({ timeout: 15_000 });
  await screenshot(cris, info, "03-pedido");
  await button(cris, "Confirmar").click();
  await expect(cris.getByRole("dialog").getByText("Ana", { exact: true })).toBeVisible();
  await button(cris, "Fechar").click();
  await expect(ana.getByRole("button", { name: /Casal/ })).toBeVisible({ timeout: 15_000 });

  // Contas: o exemplo do desenho
  await tab(cris, "Mês");
  await add(cris, { type: "Salário", name: "Salário", amount: "300000" });
  await add(cris, { type: "Salário", name: "Salário da Ana", amount: "250000", owner: "Só de Ana" });
  await add(cris, { name: "Aluguel", amount: "130000", monthly: true, owner: "Dividido" });
  await add(cris, { name: "Mercado no Pix", amount: "5000" });

  // Cartão é cadastro. A compra escolhe o cartão e gera as parcelas pela data.
  await tab(cris, "Contas");
  await button(cris, "Adicionar cartão").click();
  await cris.getByLabel("Nome do cartão").fill("Visa");
  await cris.getByLabel("Validade, mês").selectOption("08");
  await cris.getByLabel("Validade, ano").selectOption(String(new Date().getFullYear() + 4));
  await expect(cris.getByLabel("Fecha todo dia")).toHaveValue("3");
  await screenshot(cris, info, "09-cartao");
  await button(cris, "Salvar cartão").click();
  await expect(cris.getByText("Fecha dia 3, vence dia 10")).toBeVisible();
  await tab(cris, "Mês");
  await button(cris, "Adicionar").click();
  await button(cris, "Visa").click();
  await buy(cris, { name: "TV", amount: "500000", date: day20(3), times: "10" });
  await expect(cris.getByText(/10x de R\$ 500,00/)).toBeVisible();
  await screenshot(cris, info, "10-compra");
  await button(cris, "Salvar").click();
  await expect(cris.getByText(/Compra lançada/)).toBeVisible();
  await cris.getByRole("button", { name: /^Visa/ }).click();
  await expect(cris.getByText(/^3 de 10, 20\//)).toBeVisible();
  await button(cris, "Adicionar compra").click();
  await buy(cris, { name: "Tênis", amount: "20000", date: day20(1) });
  await button(cris, "Salvar").click();
  await expect(cris.getByRole("dialog").locator(".left strong")).toHaveText("R$ 700,00");
  // Só esta compra é dividida, num cartão que é dele
  await button(cris, "Adicionar compra").click();
  await buy(cris, { name: "Mercado", amount: "10000", date: day20(1) });
  await button(cris, "Dividido").click();
  await button(cris, "Partes iguais").scrollIntoViewIfNeeded();
  await screenshot(cris, info, "14-dividir-compra");
  await button(cris, "Salvar").click();
  await expect(cris.getByRole("dialog").locator(".left strong")).toHaveText("R$ 800,00");
  await expect(cris.getByText(/À vista, dividida/)).toBeVisible();
  await cris.getByRole("checkbox", { name: "TV: pago" }).click();
  await expect(cris.getByRole("checkbox", { name: "TV: pago" })).toBeChecked();
  await expect(cris.getByRole("checkbox", { name: "TV: pago" })).toBeEnabled();
  await screenshot(cris, info, "11-fatura");
  await cris.getByRole("checkbox", { name: "Tênis: pago" }).click();
  await expect(cris.getByRole("checkbox", { name: "Tênis: pago" })).toBeEnabled();
  await cris.getByRole("checkbox", { name: "Mercado: pago" }).click();
  await expect(button(cris, "Desfazer pagamento da fatura")).toBeVisible();
  await button(cris, "Fechar").click();
  await expect(cris.getByRole("checkbox", { name: "Visa: pago" })).toBeChecked();
  await expect(cris.locator(".left strong")).toHaveText("R$ 1.550,00");
  await cris.getByRole("checkbox", { name: "Aluguel: pago" }).click();
  await expect(cris.getByText("Pago por Cris")).toBeVisible();
  await screenshot(cris, info, "04-mes");
  await cris.getByRole("button", { name: "Juntos" }).click();
  await expect(cris.locator(".left strong")).toHaveText("R$ 3.350,00");
  await fitsScreen(cris);
  await cris.emulateMedia({ colorScheme: "dark" });
  await screenshot(cris, info, "04-mes-escuro");
  await cris.emulateMedia({ colorScheme: "light" });

  await tab(ana, "Mês");
  await expect(ana.locator(".left strong")).toHaveText("R$ 1.800,00");
  await expect(ana.getByRole("button", { name: /^Visa.*R\$ 50,00.*de R\$ 800,00/ })).toBeVisible();
  await screenshot(ana, info, "15-mes-da-ana");

  // Acerto: metade do aluguel (650) e do mercado no cartão dele (50)
  await expect(cris.getByRole("button", { name: /^Ana te deve.*R\$ 700,00/ })).toBeVisible();
  await ana.getByRole("button", { name: /^Você deve a Cris.*R\$ 700,00/ }).click();
  await screenshot(ana, info, "16-acerto");
  // Quem marcou não foi quem pagou: com a Ana no aluguel, o Cris é que deve
  await ana.getByLabel("Quem pagou Aluguel").selectOption({ label: "você" });
  await expect(ana.getByRole("dialog").locator(".left strong")).toHaveText("R$ 600,00");
  await expect(ana.getByRole("dialog").locator(".left span")).toHaveText("Cris te deve");
  await fitsScreen(ana);
  await button(ana, "Já recebi").click();
  await expect(ana.getByText("Cris pagou em")).toBeVisible();
  await expect(ana.getByRole("dialog").locator(".left span")).toHaveText("Tudo certo com Cris");
  await screenshot(ana, info, "17-acertado");
  await button(ana, "Fechar").click();
  await expect(ana.locator(".left strong")).toHaveText("R$ 1.800,00");
  await ana.locator("#acerto").scrollIntoViewIfNeeded();
  await screenshot(ana, info, "18-mes-acertado");

  // Mudança de valor não mexe no mês anterior
  await button(cris, "Próximo mês").click();
  await cris.getByRole("button", { name: /^Aluguel/ }).click();
  await screenshot(cris, info, "05-editar");
  await cris.getByLabel("Valor", { exact: true }).fill("150000");
  await button(cris, "Salvar").click();
  await expect(cris.getByRole("dialog")).toBeHidden();
  await expect(cris.getByRole("button", { name: /^Aluguel/ })).toContainText("R$ 1.500,00");
  await button(cris, "Mês anterior").click();
  await expect(cris.getByRole("button", { name: /^Aluguel/ })).toContainText("R$ 1.300,00");

  // Painel: 3.000 - 750 do aluguel novo - 500 da TV
  await tab(cris, "Painel");
  await expect(cris.locator(".left strong")).toHaveText("R$ 1.750,00");
  await expect(cris.getByText("42% do salário já comprometido")).toBeVisible();
  await expect(cris.getByText(/^4 de 10 no Visa/)).toBeVisible();
  await expect(cris.locator(".forecast")).toHaveCount(6);
  await fitsScreen(cris);
  await screenshot(cris, info, "12-painel");
  await cris.locator(".forecast").nth(5).click();
  await cris.locator("#parcelas").scrollIntoViewIfNeeded();
  await cris.emulateMedia({ colorScheme: "dark" });
  await screenshot(cris, info, "13-painel-escuro");
  await cris.emulateMedia({ colorScheme: "light" });
  await tab(cris, "Contas");
  await expect(cris.getByRole("heading", { name: "Todo mês" })).toBeVisible();
  await screenshot(cris, info, "06-contas");
  await fitsScreen(cris);

  // Lista de compras
  await tab(ana, "Compras");
  await ana.getByLabel("Itens para comprar").fill("leite, 1,5 kg de carne, café");
  await button(ana, "Enviar").click();
  await expect(ana.getByRole("checkbox")).toHaveCount(3);
  await button(ana, "Recado").click();
  await ana.getByLabel("Recado", { exact: true }).last().fill("Passo no mercado às 19h");
  await button(ana, "Enviar").click();

  await tab(cris, "Compras");
  await expect(cris.getByText("Passo no mercado às 19h")).toBeVisible({ timeout: 15_000 });
  await cris.getByRole("checkbox", { name: "Peguei leite" }).click();
  await expect(ana.getByText("Cris pegou")).toBeVisible({ timeout: 15_000 });
  await screenshot(cris, info, "07-compras");
  await fitsScreen(cris);

  // Sem internet: marca, fecha, abre de novo e envia quando a conexão volta
  await cris.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await crisContext.setOffline(true);
  await button(cris, "Só o que falta (2)").click();
  await cris.getByRole("checkbox", { name: "Peguei café" }).click();
  await expect(button(cris, "Só o que falta (1)")).toBeVisible();
  await screenshot(cris, info, "08-so-o-que-falta");
  await cris.reload();
  await tab(cris, "Compras");
  await expect(button(cris, "Só o que falta (1)")).toBeVisible();
  await expect(ana.getByRole("checkbox", { name: "Peguei café" })).not.toBeChecked();
  await crisContext.setOffline(false);
  await expect(ana.getByRole("checkbox", { name: "Peguei café" })).toBeChecked({ timeout: 40_000 });

  // Sair limpa o aparelho
  await tab(cris, "Grupos");
  await screenshot(cris, info, "09-grupos");
  await button(cris, "Sair da conta").click();
  await expect(button(cris, "Entrar")).toBeVisible();
  await expect.poll(() => cris.evaluate(() => Object.keys(localStorage).filter((k) => localStorage.getItem(k)?.includes("Aluguel")))).toEqual([]);
  expect(problems).toEqual([]);
});
