import { describe, expect, it } from "vitest";
import { billDueDate, defaultClosing, expiry, firstBill } from "./cards";

describe("fatura da 1ª parcela", () => {
  it("fecha dia 3, vence dia 10", () => {
    expect(firstBill("2027-01-02", 10, 3)).toBe("2027-01-01");
    expect(firstBill("2027-01-03", 10, 3)).toBe("2027-02-01");
    expect(firstBill("2026-12-30", 10, 3)).toBe("2027-01-01");
  });
  it("fecha dia 28, vence dia 5 do mês seguinte", () => {
    expect(firstBill("2027-01-27", 5, 28)).toBe("2027-02-01");
    expect(firstBill("2027-01-28", 5, 28)).toBe("2027-03-01");
  });
  it("fechamento dia 31 em mês curto", () => {
    expect(firstBill("2027-02-27", 7, 31)).toBe("2027-03-01");
    expect(firstBill("2027-02-28", 7, 31)).toBe("2027-04-01");
  });
  it("sugere 7 dias antes, virando o mês", () => {
    expect(defaultClosing(10)).toBe(3);
    expect(defaultClosing(5)).toBe(28);
  });
  it("vencimento dia 31 cabe em fevereiro", () => expect(billDueDate("2027-02-01", 31)).toBe("2027-02-28"));
});

describe("validade", () => {
  it("vale até o fim do mês impresso", () => {
    expect(expiry("2027-01-01", "2027-01-31")).toBe("soon");
    expect(expiry("2027-01-01", "2027-02-01")).toBe("expired");
    expect(expiry("2027-06-01", "2027-01-31")).toBe("ok");
    expect(expiry(null, "2027-01-31")).toBe("ok");
  });
});
