import { describe, expect, it } from "vitest";
import { centsFromTyping, money } from "./money";
import { addMonths, monthOf, monthTitle, shortDate, today } from "./month";

describe("dinheiro", () => {
  it("mostra em reais", () => {
    expect(money(123456)).toBe("R$ 1.234,56");
    expect(money(-5)).toBe("-R$ 0,05");
    expect(money(-0)).toBe("R$ 0,00");
  });
  it("lê a digitação pela direita", () => {
    expect(centsFromTyping("R$ 12,345")).toBe(12345);
    expect(centsFromTyping("")).toBe(0);
  });
});

describe("mês", () => {
  it("vira o ano nos dois sentidos", () => {
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
    expect(addMonths("2027-01-01", -1)).toBe("2026-12-01");
  });
  it("usa o dia do aparelho, não o de Londres", () => {
    expect(today(new Date(2026, 11, 31, 23, 30))).toBe("2026-12-31");
    expect(monthOf("2026-12-31")).toBe("2026-12-01");
  });
  it("escreve para ler", () => {
    expect(monthTitle("2027-03-01")).toBe("Março de 2027");
    expect(shortDate("2027-03-05")).toBe("05/03");
  });
});
