import { readLocal, writeLocal } from "@/shared/storage";
import { ApiError } from "@/shared/supabase";

// Marcações feitas na lista. No mercado o sinal é ruim: a marca aparece na hora,
// fica guardada no aparelho e vai para o banco quando der.

export type Pending = Record<string, boolean>;
const KEY = "compras-pendentes";

let pending: Pending = readLocal(KEY, {});
let flushing: Promise<void> | null = null;
const listeners = new Set<() => void>();

function update(next: Pending) {
  pending = next;
  writeLocal(KEY, next);
  listeners.forEach((listener) => listener());
}

export const getPending = () => pending;
export function subscribePending(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const queueCheck = (id: string, checked: boolean) => update({ ...pending, [id]: checked });
export const clearPending = () => update({});

/** Tira da fila só se a pessoa não mudou de ideia durante o envio. */
function settle(id: string, sent: boolean) {
  if (pending[id] !== sent) return;
  const { [id]: _done, ...rest } = pending;
  update(rest);
}

/** Envia a fila. Para na primeira falha de conexão e tenta de novo depois. */
export function flushChecks(send: Send, afterSend: () => Promise<unknown>): Promise<void> {
  // O finally fica fora de sendAll: com a fila vazia ela termina na hora, e a
  // trava seria solta antes de ser gravada, bloqueando os próximos envios.
  flushing ??= Promise.resolve()
    .then(() => sendAll(send, afterSend))
    .finally(() => { flushing = null; });
  return flushing;
}

type Send = (id: string, checked: boolean) => Promise<void>;

async function sendAll(send: Send, afterSend: () => Promise<unknown>) {
  const sent = new Map<string, boolean>();
  const unsent = () => Object.entries(pending).find(([id, value]) => sent.get(id) !== value);
  for (let next = unsent(); next; next = unsent()) {
    const [id, checked] = next;
    try {
      await send(id, checked);
      sent.set(id, checked);
    } catch (error) {
      // Item apagado por outra pessoa: não há mais o que marcar.
      if (error instanceof ApiError && !error.offline && error.code === "P0002") settle(id, checked);
      else break;
    }
  }
  if (sent.size === 0) return;
  // Busca a lista antes de soltar as marcas, para nenhuma piscar.
  await afterSend();
  sent.forEach((value, id) => settle(id, value));
}
