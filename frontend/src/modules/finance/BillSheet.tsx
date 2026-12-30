import { money } from "@/shared/money";
import { type Month, monthName, shortDate } from "@/shared/month";
import { Checkbox, Sheet, useAction } from "@/shared/ui";
import { setCardBill, setItemPaid, setPaid } from "./api";
import type { Entry, Item, Person } from "./types";

interface Props {
  entry: Entry;
  month: Month;
  people: Person[];
  onClose: () => void;
  onAdd: () => void;
  onPurchase: (id: string) => void;
  onEditCard: () => void;
}

/** Só diz de quem é quando a compra foge da regra do cartão. */
function whose(item: Item, people: Person[]) {
  if (!item.group_id) return null;
  if (item.shares.length > 1) return "dividida";
  const person = people.find((p) => p.id === item.shares[0]?.user_id);
  return person?.me ? "só sua" : `de ${person?.name ?? "outra pessoa"}`;
}

const describe = (item: Item, people: Person[]) => [
  item.installments === null ? "Todo mês" : item.installments === 1 ? "À vista" : `${item.number} de ${item.installments}`,
  whose(item, people),
  item.bought_on && shortDate(item.bought_on),
].filter(Boolean).join(", ");

/** Fatura de um mês: o que caiu nela e o que já foi pago. */
export function BillSheet({ entry, month, people, onClose, onAdd, onPurchase, onEditCard }: Props) {
  const payItem = useAction((id: string, paid: boolean) => setItemPaid(id, month, paid), ["finance"]);
  const payAll = useAction((paid: boolean) => setPaid(entry.series_id, month, paid), ["finance"]);
  const resetTotal = useAction(() => setCardBill(entry.series_id, month, null), ["finance"]);
  const busy = payItem.busy || payAll.busy;
  const paid = entry.paid_at !== null;

  return (
    <Sheet title={`${entry.name}, fatura de ${monthName(month)}`} onClose={onClose}>
      <div className="left">
        <span className="muted">{paid ? "Fatura paga" : `Vence ${shortDate(entry.due_date)}`}</span>
        <strong>{money(entry.amount_cents ?? 0)}</strong>
      </div>
      {entry.typed_cents !== null && (
        <div className="notice stack">
          <p>Este total foi digitado e vale no lugar da soma das compras.</p>
          {entry.editable && <button type="button" className="btn soft" disabled={resetTotal.busy} onClick={() => resetTotal.run()}>Usar a soma das compras</button>}
        </div>
      )}

      {!entry.editable && entry.items.some((i) => i.group_id) && <p className="small muted">Você vê as compras divididas com você. Só quem edita este cartão pode mudá-las.</p>}
      {entry.items.length === 0 ? <p className="muted">Nenhuma compra cai nesta fatura.</p> : (
        <ul className="card bills" style={{ gap: 0 }}>
          {entry.items.map((item) => {
            const done = payItem.pending?.[0] === item.id ? payItem.pending[1] : payAll.pending?.[0] ?? item.paid;
            return (
              <li key={item.id}>
                <Checkbox label={`${item.name}: pago`} checked={done} disabled={busy || !entry.editable} onChange={(value) => payItem.run(item.id, value)} />
                <button type="button" className={`bill${done ? " paid" : ""}`} style={{ opacity: 1 }} disabled={!entry.editable} onClick={() => onPurchase(item.id)}>
                  <span>
                    <span className="cut" style={{ display: "block" }}>{item.name}</span>
                    <span className="small muted cut" style={{ display: "block" }}>{describe(item, people)}</span>
                  </span>
                  <span className="num">{money(item.cents)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {entry.editable && (
        <>
          <button type="button" className="btn block" onClick={onAdd}>Adicionar compra</button>
          {entry.items.length > 0 && (
            <button type="button" className="btn soft block" disabled={busy} onClick={() => payAll.run(!paid)}>{paid ? "Desfazer pagamento da fatura" : "Marcar fatura como paga"}</button>
          )}
          <button type="button" className="btn plain" onClick={onEditCard}>Editar cartão</button>
        </>
      )}
    </Sheet>
  );
}
