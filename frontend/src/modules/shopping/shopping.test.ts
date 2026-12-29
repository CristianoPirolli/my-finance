import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/supabase";
import { splitItems } from "./parse";
import { clearPending, flushChecks, getPending, queueCheck } from "./queue";

describe("separar itens", () => {
  it("separa por vírgula, ponto e vírgula e linha", () => {
    expect(splitItems("leite, café;pão\n ovos ,")).toEqual(["leite", "café", "pão", "ovos"]);
  });
  it("não quebra número com vírgula", () => {
    expect(splitItems("1,5 kg de carne, 2 leites")).toEqual(["1,5 kg de carne", "2 leites"]);
  });
});

describe("fila de marcações", () => {
  beforeEach(clearPending);
  const refresh = vi.fn(async () => {});

  it("envia e esvazia", async () => {
    queueCheck("a", true);
    queueCheck("b", false);
    const send = vi.fn(async () => {});
    await flushChecks(send, refresh);
    expect(send.mock.calls).toEqual([["a", true], ["b", false]]);
    expect(getPending()).toEqual({});
  });
  it("enviar com a fila vazia não trava os próximos envios", async () => {
    const send = vi.fn(async () => {});
    await flushChecks(send, refresh);
    queueCheck("a", true);
    await flushChecks(send, refresh);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("sem internet, guarda a marca", async () => {
    queueCheck("a", true);
    await flushChecks(async () => { throw new ApiError("sem conexão", undefined, true); }, refresh);
    expect(getPending()).toEqual({ a: true });
  });
  it("item apagado sai da fila", async () => {
    queueCheck("a", true);
    await flushChecks(async () => { throw new ApiError("não encontrado", "P0002"); }, refresh);
    expect(getPending()).toEqual({});
  });
  it("mudar de ideia durante o envio vale a última escolha", async () => {
    queueCheck("a", true);
    const sent: boolean[] = [];
    await flushChecks(async (id, checked) => {
      sent.push(checked);
      if (sent.length < 3) queueCheck(id, !checked);
    }, refresh);
    expect(sent).toEqual([true, false, true]);
    expect(getPending()).toEqual({});
  });
});
