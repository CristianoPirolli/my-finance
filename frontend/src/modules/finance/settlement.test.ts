import { describe, expect, it } from "vitest";
import { balanceText } from "./Settlement";

describe("acerto do mês", () => {
  it("diz quem deve para quem", () => {
    expect(balanceText({ name: "Ana", balance_cents: 100 })).toBe("Ana te deve");
    expect(balanceText({ name: "Ana", balance_cents: -100 })).toBe("Você deve a Ana");
    expect(balanceText({ name: "Ana", balance_cents: 0 })).toBe("Tudo certo com Ana");
  });
});
