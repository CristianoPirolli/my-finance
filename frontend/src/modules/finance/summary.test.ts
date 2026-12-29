import { describe, expect, it } from "vitest";
import { evenSplit, parsePercent, summarize, TOGETHER } from "./summary";
import type { Entry, Overview, Person } from "./types";

const person = (id: string, extra: Partial<Person> = {}): Person => ({
  id, name: id, me: id === "cris", visible: true, editable: true, active: true,
  other_groups_cents: 0, other_groups_missing: false, ...extra,
});
const entry = (name: string, shares: Record<string, number | null>, extra: Partial<Entry> = {}): Entry => {
  const values = Object.values(shares);
  return {
    id: name, series_id: name, kind: "expense", name, category: "Moradia", owner_id: "cris",
    group_id: values.length > 1 ? "casal" : null, recurring: true, due_day: 5, due_date: "2027-01-05",
    amount_cents: values.includes(null) ? null : values.reduce<number>((a, b) => a + (b ?? 0), 0),
    paid_at: null, paid_by: null, editable: true,
    shares: Object.entries(shares).map(([user_id, cents]) => ({ user_id, cents, basis_points: 0 })), ...extra,
  };
};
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
  it("avisa da fatura que falta sem somar nada", () => {
    const data = overview([person("cris")], [entry("Cartão", { cris: null }, { kind: "card" })]);
    expect(summarize(data, "cris")).toMatchObject({ left: 0, missing: ["Cartão"] });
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
