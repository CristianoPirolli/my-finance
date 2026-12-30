import { describe, expect, it } from "vitest";
import { evenSplit, parsePercent, summarize, TOGETHER } from "./summary";
import { daysLeft, runningInstallments, usage } from "./panel";
import type { Entry, Item, Overview, Person } from "./types";

const person = (id: string, extra: Partial<Person> = {}): Person => ({
  id, name: id, me: id === "cris", visible: true, editable: true, active: true,
  other_groups_cents: 0, ...extra,
});
const entry = (name: string, shares: Record<string, number>, extra: Partial<Entry> = {}): Entry => {
  const values = Object.values(shares);
  return {
    id: name, series_id: name, kind: "expense", name, category: "Moradia", owner_id: "cris",
    group_id: values.length > 1 ? "casal" : null, recurring: true, due_day: 5, due_date: "2027-01-05",
    amount_cents: values.reduce((a, b) => a + b, 0),
    paid_at: null, paid_by: null, editable: true, typed_cents: null, items: [], closing_day: null, expires_on: null,
    shares: Object.entries(shares).map(([user_id, cents]) => ({ user_id, cents, basis_points: 0 })), ...extra,
  };
};
const item = (extra: Partial<Item> = {}): Item => ({
  id: "i", name: "Compra", category: "Outros", cents: 100, number: 1, installments: 1, total_cents: 100,
  remaining_cents: 100, last_month: "2027-01-01", started_before: false, first_month: "2027-01-01", bought_on: null, group_id: null, shares: [], paid: false, ...extra,
});
const overview = (people: Person[], entries: Entry[]): Overview => ({ month: "2027-01-01", people, entries });

const couple = overview([person("cris"), person("ana")], [
  entry("Salário C", { cris: 300000 }, { kind: "income" }),
  entry("Salário A", { ana: 250000 }, { kind: "income" }),
  entry("Aluguel", { cris: 65000, ana: 65000 }),
  entry("Cartão C", { cris: 75000 }, { kind: "card", category: null }),
  entry("Curso", { ana: 80000 }, { category: "Outros" }),
]);

describe("resumo do mês", () => {
  it("bate com o exemplo do desenho", () => {
    expect(summarize(couple, "cris").left).toBe(160000);
    expect(summarize(couple, "ana").left).toBe(105000);
    expect(summarize(couple, TOGETHER)).toMatchObject({ income: 550000, shared: 130000, own: 155000, left: 265000 });
  });
  it("junta as faturas em Cartões e ordena por valor", () => {
    expect(summarize(couple, TOGETHER).categories).toEqual([
      { name: "Moradia", cents: 130000 }, { name: "Outros", cents: 80000 }, { name: "Cartões", cents: 75000 },
    ]);
  });
  it("separa as compras divididas num cartão que é de uma pessoa", () => {
    const share = (user_id: string, cents: number, basis_points = 5000) => ({ user_id, cents, basis_points });
    const items = [
      item({ category: "Lazer", cents: 3000, shares: [share("cris", 3000, 10000)] }),
      item({ category: "Mercado", cents: 2001, group_id: "casal", shares: [share("cris", 1001), share("ana", 1000)] }),
    ];
    const card = entry("Visa", { cris: 4001, ana: 1000 }, { kind: "card", category: null, group_id: null, items });
    const data = overview([person("cris"), person("ana")], [card]);
    expect(summarize(data, "cris")).toMatchObject({ cards: 4001, own: 3000, shared: 1001 });
    expect(summarize(data, "ana")).toMatchObject({ cards: 1000, own: 0, shared: 1000, categories: [{ name: "Mercado", cents: 1000 }] });
  });
  it("deixa fora da conta quem não mostra, e avisa", () => {
    const data = overview([person("cris"), person("ana", { visible: false })], [entry("Aluguel", { cris: 500, ana: 500 })]);
    expect(summarize(data, TOGETHER)).toMatchObject({ shared: 500, left: -500, hidden: ["ana"] });
  });
  it("desconta a parte em outros grupos", () => {
    const data = overview([person("cris", { other_groups_cents: 3334 })], []);
    expect(summarize(data, "cris").left).toBe(-3334);
  });
});

describe("divisão", () => {
  it("sempre soma 100%", () => {
    for (const n of [1, 2, 3, 6, 7]) {
      const parts = evenSplit(Array.from({ length: n }, (_, i) => String(i)));
      expect(parts.reduce((sum, p) => sum + p.basis_points, 0)).toBe(10000);
    }
  });
  it("lê porcentagem com vírgula", () => {
    expect(parsePercent("33,34")).toBe(3334);
    expect(parsePercent("")).toBe(0);
    expect(parsePercent("101")).toBeNull();
    expect(parsePercent("abc")).toBeNull();
  });
});

describe("painel", () => {
  it("mostra quanto do salário já está comprometido", () => {
    expect(usage(summarize(couple, "cris"))).toEqual({ committed: 140000, percent: 47 });
    expect(usage(summarize(overview([person("cris")], []), "cris")).percent).toBeNull();
  });
  it("lista só o que ainda tem parcela depois, com a parte da pessoa", () => {
    const items = [
      item({ id: "tv", installments: 10, number: 3, remaining_cents: 80000, last_month: "2027-08-01" }),
      item({ id: "fim", installments: 2, number: 2, remaining_cents: 100, last_month: "2027-01-01" }),
      item({ id: "avista" }),
      item({ id: "assinatura", installments: null, number: null, remaining_cents: null, last_month: null }),
    ];
    const half = items.map((i) => ({ ...i, shares: ["cris", "ana"].map((user_id) => ({ user_id, cents: 0, basis_points: 5000 })) }));
    const card = entry("Visa", { cris: 50, ana: 50 }, { kind: "card", items: half });
    const list = runningInstallments(overview([person("cris"), person("ana")], [card]), "cris");
    expect(list.map((i) => [i.id, i.remaining])).toEqual([["fim", 50], ["tv", 40000]]);
  });
  it("conta os dias que faltam, incluindo hoje", () => {
    expect(daysLeft("2027-02-01", "2027-01-15")).toBe(28);
    expect(daysLeft("2027-01-01", "2027-01-31")).toBe(1);
    expect(daysLeft("2027-01-01", "2027-02-01")).toBe(0);
  });
});
