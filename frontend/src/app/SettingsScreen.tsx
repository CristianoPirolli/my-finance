import { useState } from "react";
import { downloadBackup, signOut, updateMyName } from "@/modules/account/session";
import { cancelInvite, type Home } from "@/modules/groups/api";
import { GroupSheet, JoinSheet, NewGroupSheet } from "@/modules/groups/sheets";
import { disablePush } from "@/modules/notifications/push";
import { NotificationCard } from "@/modules/notifications/NotificationCard";
import { Field, Sheet, useAction } from "@/shared/ui";

type Open = "new" | "join" | "name" | { group: string } | null;

export function SettingsScreen({ home, onGroupCreated }: { home: Home; onGroupCreated: (id: string) => void }) {
  const [open, setOpen] = useState<Open>(null);
  const [name, setName] = useState(home.me.name);
  const giveUp = useAction(cancelInvite, ["home"]);
  const rename = useAction(() => updateMyName(name), ["home", "finance", "shopping"], () => setOpen(null));
  const backup = useAction(downloadBackup, []);
  const leave = useAction(async () => {
    // Sem isto, este aparelho seguiria recebendo os avisos da conta.
    await disablePush().catch(console.error);
    await signOut();
  }, []);
  const group = open !== null && typeof open === "object" ? home.groups.find((g) => g.id === open.group) : undefined;

  return (
    <div className="page">
      <section className="card">
        <h2>Grupos</h2>
        {home.groups.length === 0 && <p className="muted">Crie um grupo e convide quem divide as contas com você, ou entre com a chave que recebeu.</p>}
        <ul className="bills">
          {home.groups.map((g) => {
            const waiting = g.invites.filter((i) => i.status === "waiting").length;
            return (
              <li key={g.id}>
                <button type="button" className="bill" onClick={() => setOpen({ group: g.id })}>
                  <span>
                    <span className="cut" style={{ display: "block" }}>{g.name}</span>
                    <span className="small muted cut" style={{ display: "block" }}>{g.members.map((m) => (m.id === home.me.id ? "Você" : m.name)).join(", ")}</span>
                  </span>
                  {waiting > 0 && <span style={{ color: "var(--brand)", fontWeight: 650 }}>{waiting === 1 ? "1 pedido" : `${waiting} pedidos`}</span>}
                </button>
              </li>
            );
          })}
          {home.requests.map((r) => (
            <li key={r.id} className="row">
              <span className="muted">Esperando {r.group_name} confirmar</span>
              <button type="button" className="btn plain danger" disabled={giveUp.busy} onClick={() => giveUp.run(r.id)}>Desistir</button>
            </li>
          ))}
        </ul>
        <div className="two">
          <button type="button" className="btn soft" onClick={() => setOpen("new")}>Criar grupo</button>
          <button type="button" className="btn soft" onClick={() => setOpen("join")}>Usar chave</button>
        </div>
      </section>

      <NotificationCard />

      <section className="card">
        <h2>Sua conta</h2>
        <div className="row"><span className="cut">{home.me.name}</span><button type="button" className="btn plain" onClick={() => { setName(home.me.name); setOpen("name"); }}>Mudar nome</button></div>
        <button type="button" className="btn soft" disabled={backup.busy} onClick={() => backup.run()}>Baixar backup</button>
        <button type="button" className="btn plain danger" disabled={leave.busy} onClick={() => leave.run()}>Sair da conta</button>
      </section>

      {open === "new" && <NewGroupSheet onClose={() => setOpen(null)} onCreated={onGroupCreated} />}
      {open === "join" && <JoinSheet onClose={() => setOpen(null)} />}
      {open === "name" && (
        <Sheet title="Seu nome" onClose={() => setOpen(null)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); rename.run(); }}>
            <Field label="Como os outros veem você"><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} required /></Field>
            <button type="submit" className="btn block" disabled={!name.trim() || rename.busy}>Salvar</button>
          </form>
        </Sheet>
      )}
      {group && <GroupSheet group={group} meId={home.me.id} onClose={() => setOpen(null)} />}
    </div>
  );
}
