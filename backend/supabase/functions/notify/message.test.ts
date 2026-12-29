import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { buildMessage, isPushService } from "./message.ts";

const push = { author: "Ana", group: "Casal", items: [] as string[], notes: [] as string[], subscriptions: [] };

Deno.test("junta recado e itens em um aviso", () => {
  const message = buildMessage({ ...push, items: ["leite", "café"], notes: ["passo às 19h"] }, "g");
  assertEquals(message, { title: "Ana · Casal", body: "passo às 19h\nComprar: leite, café", groupId: "g" });
});

Deno.test("resume lista comprida", () => {
  const items = ["a", "b", "c", "d", "e", "f", "g", "h"];
  assertEquals(buildMessage({ ...push, items }, "g").body, "Comprar: a, b, c, d, e, f e mais 2");
});

Deno.test("só aceita serviços de push conhecidos", () => {
  assertEquals(isPushService("https://web.push.apple.com/abc"), true);
  assertEquals(isPushService("http://web.push.apple.com/abc"), false);
  assertEquals(isPushService("https://web.push.apple.com.exemplo.com/abc"), false);
  assertEquals(isPushService("https://127.0.0.1/abc"), false);
});
