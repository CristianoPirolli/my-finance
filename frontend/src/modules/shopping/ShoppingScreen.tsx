import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { today } from "@/shared/month";
import { Checkbox, LoadState, Segments, Sheet, useAction } from "@/shared/ui";
import { SendIcon } from "@/shared/ui/icons";
import { deleteShopping, type Message, type Outgoing, sendCheck, sendShopping, useShopping } from "./api";
import { splitItems } from "./parse";
import { flushChecks, queueCheck } from "./queue";

const time = (date: string) => new Date(date).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dayTitle = (date: string) => {
  const day = today(new Date(date));
  return day === today() ? "Hoje" : `${day.slice(8, 10)}/${day.slice(5, 7)}`;
};

export function ShoppingScreen({ groupId, meId, live }: { groupId: string; meId: string; live: boolean }) {
  const { messages, error, refetch } = useShopping(groupId, live);
  const client = useQueryClient();
  const [view, setView] = useState<"chat" | "missing">("chat");
  const [opened, setOpened] = useState<Message | null>(null);
  const screen = useRef<HTMLDivElement>(null);
  const remove = useAction((id: string) => deleteShopping(id), ["shopping"], () => setOpened(null));

  const last = messages?.at(-1)?.id;
  useLayoutEffect(() => {
    if (view === "chat") screen.current?.scrollTo({ top: screen.current.scrollHeight });
  }, [last, view]);

  function check(id: string, checked: boolean) {
    queueCheck(id, checked);
    void flushChecks(sendCheck, () => client.invalidateQueries({ queryKey: ["shopping"] }));
  }

  const missing = messages?.filter((m) => m.kind === "item" && !m.checked) ?? [];
  return (
    <>
      <div className="page" style={{ width: "100%", padding: "0 12px 8px" }}>
        <Segments label="Mostrar" value={view} onChange={setView}
          options={[{ value: "chat", label: "Conversa" }, { value: "missing", label: `Só o que falta (${missing.length})` }]} />
      </div>
      <div className="screen" ref={screen}>
        {!messages ? <LoadState error={error} retry={refetch} />
          : view === "missing" ? <MissingList items={missing} onCheck={check} />
          : <Chat messages={messages} meId={meId} onCheck={check} onOpen={setOpened} />}
      </div>
      <Composer groupId={groupId} screen={screen} />
      {opened && (
        <Sheet title={opened.kind === "item" ? "Item" : "Recado"} onClose={() => setOpened(null)}>
          <p style={{ overflowWrap: "anywhere" }}>{opened.body}</p>
          <button type="button" className="btn block" style={{ background: "var(--danger)", color: "var(--bg)" }} disabled={remove.busy} onClick={() => remove.run(opened.id)}>Apagar para todos</button>
        </Sheet>
      )}
    </>
  );
}

function MissingList({ items, onCheck }: { items: Message[]; onCheck: (id: string, checked: boolean) => void }) {
  if (items.length === 0) return <div className="empty"><h2>Tudo pego</h2><p>Os próximos itens aparecem aqui.</p></div>;
  return (
    <div className="page" style={{ paddingBottom: 16 }}>
      <ul className="list">
        {items.map((m) => (
          <li key={m.id}><Checkbox label={`Peguei ${m.body}`} checked={false} onChange={(c) => onCheck(m.id, c)} /><span>{m.body}</span></li>
        ))}
      </ul>
    </div>
  );
}

function Chat({ messages, meId, onCheck, onOpen }: {
  messages: Message[]; meId: string; onCheck: (id: string, checked: boolean) => void; onOpen: (m: Message) => void;
}) {
  if (messages.length === 0) return <div className="empty"><h2>O que falta em casa?</h2><p>Escreva "leite, café, pão" e cada um vira um item para marcar.</p></div>;
  return (
    <div className="chat">
      {messages.map((m, i) => {
        const before = messages[i - 1];
        const mine = m.author_id === meId;
        const newDay = !before || dayTitle(before.created_at) !== dayTitle(m.created_at);
        const newTurn = newDay || before.author_id !== m.author_id || time(before.created_at) !== time(m.created_at);
        const side = mine ? " mine" : "";
        return (
          <div key={m.id} style={{ display: "contents" }}>
            {newDay && <p className="day">{dayTitle(m.created_at)}</p>}
            {newTurn && <p className={`who${side}`}><b>{mine ? "Você" : m.author}</b> {time(m.created_at)}</p>}
            <div className={`bubble ${m.kind}${side}${m.checked ? " done" : ""}`}>
              {m.kind === "item" && <Checkbox label={`Peguei ${m.body}`} checked={m.checked} onChange={(c) => onCheck(m.id, c)} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                {mine
                  ? <button type="button" style={{ textAlign: "left", minHeight: 32, width: "100%" }} aria-label={`Opções de ${m.body}`} onClick={() => onOpen(m)}><p>{m.body}</p></button>
                  : <p>{m.body}</p>}
                {m.checked && m.checked_by && <small>{m.checked_by === "você" ? "Você pegou" : `${m.checked_by} pegou`}</small>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Composer({ groupId, screen }: { groupId: string; screen: RefObject<HTMLDivElement | null> }) {
  const [kind, setKind] = useState<Message["kind"]>("item");
  const [text, setText] = useState("");
  // Mantém os ids se o envio falhar, para a nova tentativa não duplicar.
  const attempt = useRef<{ key: string; messages: Outgoing[] } | null>(null);
  const send = useAction(async () => {
    const key = `${groupId}|${kind}|${text}`;
    if (attempt.current?.key !== key) {
      const parts = kind === "item" ? splitItems(text) : [text.trim().slice(0, 300)];
      attempt.current = { key, messages: parts.map((body) => ({ id: crypto.randomUUID(), body })) };
    }
    await sendShopping(groupId, kind, attempt.current.messages);
    attempt.current = null;
  }, ["shopping"], () => { setText(""); screen.current?.scrollTo({ top: screen.current.scrollHeight }); });
  const empty = kind === "item" ? splitItems(text).length === 0 : text.trim() === "";

  return (
    <div className="composer">
      <form onSubmit={(e) => { e.preventDefault(); if (!empty && !send.busy) send.run(); }}>
        <Segments label="Tipo de mensagem" value={kind} onChange={setKind} options={[{ value: "item", label: "Item" }, { value: "note", label: "Recado" }]} />
        <input className="input" value={text} maxLength={1000} enterKeyHint="send" autoComplete="off" aria-label={kind === "item" ? "Itens para comprar" : "Recado"}
          placeholder={kind === "item" ? "leite, café" : "Passo lá às 19h"} onChange={(e) => setText(e.target.value)} />
        {/* Não tira o foco do campo, para o teclado continuar aberto. */}
        <button type="submit" className="send" aria-label="Enviar" disabled={empty || send.busy} onPointerDown={(e) => e.preventDefault()}><SendIcon /></button>
      </form>
    </div>
  );
}
