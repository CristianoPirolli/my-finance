import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmButton, Field, Sheet, useAction, useToast } from "@/shared/ui";
import {
  answerInvite, cancelInvite, createGroup, createInvite, leaveGroup, redeemInvite, setSharing,
  type Group, type NewInvite, type RedeemStatus, type Sharing,
} from "./api";
import { SHARING_LABEL, SharingChoice } from "./SharingChoice";

export function NewGroupSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [sharing, setChoice] = useState<Sharing | null>(null);
  const create = useAction(async () => onCreated(await createGroup(name, sharing!)), ["home"], onClose);
  return (
    <Sheet title="Novo grupo" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); create.run(); }}>
        <Field label="Nome do grupo"><input value={name} maxLength={40} placeholder="Nós dois" onChange={(e) => setName(e.target.value)} required /></Field>
        <SharingChoice value={sharing} onChange={setChoice} />
        <button type="submit" className="btn block" disabled={!name.trim() || !sharing || create.busy}>Criar grupo</button>
      </form>
    </Sheet>
  );
}

const REDEEM_ERROR: Record<Exclude<RedeemStatus, "waiting">, string> = {
  invalid: "Esta chave não vale. Ela pode ter expirado ou já ter sido usada. Peça outra.",
  blocked: "Muitas chaves erradas. Espere uma hora e tente de novo.",
  already_member: "Você já faz parte deste grupo.",
};

export function JoinSheet({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [sharing, setChoice] = useState<Sharing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const redeem = useAction(async () => {
    const result = await redeemInvite(code, sharing!);
    if (result.status === "waiting") setGroup(result.group_name ?? "");
    else setError(REDEEM_ERROR[result.status]);
  }, ["home"]);

  if (group !== null) {
    return (
      <Sheet title="Pedido enviado" onClose={onClose}>
        <p>Agora alguém de <b>{group}</b> precisa confirmar a sua entrada. O grupo aparece aqui assim que isso acontecer.</p>
        <button type="button" className="btn block" onClick={onClose}>Entendi</button>
      </Sheet>
    );
  }
  return (
    <Sheet title="Entrar com uma chave" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); setError(null); redeem.run(); }}>
        <Field label="Chave de convite">
          <input className="num" value={code} placeholder="XXXXX-XXXXX" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
            onChange={(e) => setCode(e.target.value.toUpperCase())} required />
        </Field>
        <SharingChoice value={sharing} onChange={setChoice} />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="btn block" disabled={code.replace(/[^A-Z0-9]/g, "").length !== 10 || !sharing || redeem.busy}>Pedir para entrar</button>
      </form>
    </Sheet>
  );
}

export function GroupSheet({ group, meId, onClose }: { group: Group; meId: string; onClose: () => void }) {
  const [created, setCreated] = useState<NewInvite | null>(null);
  // Some da tela assim que alguém usa a chave.
  const invite = group.invites.some((i) => i.id === created?.id && i.status === "open") ? created : null;
  const toast = useToast();
  const client = useQueryClient();
  const me = group.members.find((m) => m.id === meId);
  const refresh = ["home", "finance"];
  const answer = useAction(answerInvite, refresh);
  const cancel = useAction(cancelInvite, ["home"]);
  const share = useAction((value: Sharing) => setSharing(group.id, value), refresh);
  const leave = useAction(() => leaveGroup(group.id), refresh, onClose);
  const generate = useAction(async () => setCreated(await createInvite(group.id)), ["home"]);
  const waiting = group.invites.filter((i) => i.status === "waiting");
  const open = group.invites.filter((i) => i.status === "open" && i.id !== invite?.id);

  async function send(code: string) {
    const text = `Entre no grupo "${group.name}" no Nossas Contas com a chave ${code}. Vale por 48 horas. ${location.origin}${import.meta.env.BASE_URL}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast("Convite copiado.");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast("Toque na chave para copiar.");
    }
  }

  return (
    <Sheet title={group.name} onClose={onClose}>
      {waiting.map((request) => (
        <div key={request.id} className="card">
          <p><b>{request.requester}</b> quer entrar neste grupo com a sua chave.</p>
          <div className="two">
            <button type="button" className="btn soft" disabled={answer.busy} onClick={() => answer.run(request.id, false)}>Recusar</button>
            <button type="button" className="btn" disabled={answer.busy} onClick={() => answer.run(request.id, true)}>Confirmar</button>
          </div>
        </div>
      ))}

      <div className="card">
        {group.members.map((member) => (
          <div key={member.id}>
            <b>{member.name}{member.id === meId && " (você)"}</b>
            <p className="small muted">{SHARING_LABEL[member.sharing]}</p>
          </div>
        ))}
      </div>

      {invite ? (
        <div className="stack">
          <p className="code">{invite.code}</p>
          <p className="small muted">Vale 48 horas e só uma vez. Quando a pessoa usar, você confirma a entrada aqui.</p>
          <button type="button" className="btn block" onClick={() => send(invite.code)}>Enviar convite</button>
        </div>
      ) : (
        <button type="button" className="btn block" disabled={generate.busy} onClick={() => generate.run()}>Gerar chave de convite</button>
      )}
      {open.map((item) => (
        <div key={item.id} className="row">
          <span className="small muted">Chave aberta até {new Date(item.expires_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
          <button type="button" className="btn plain danger" disabled={cancel.busy} onClick={() => cancel.run(item.id)}>Cancelar</button>
        </div>
      ))}

      <SharingChoice value={me?.sharing ?? null} onChange={(value) => share.run(value)} />
      <ConfirmButton label="Sair do grupo" disabled={leave.busy}
        confirm={group.members.length === 1
          ? "Só você está neste grupo. Ao sair, os gastos divididos e a lista de compras dele são apagados para sempre."
          : "Você deixa de ver os gastos divididos e a lista de compras. Para voltar, precisa de outra chave."}
        onConfirm={() => { leave.run(); client.removeQueries({ queryKey: ["shopping", group.id] }); }} />
    </Sheet>
  );
}
