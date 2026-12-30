import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BillsScreen } from "@/modules/finance/BillsScreen";
import { PanelScreen } from "@/modules/finance/PanelScreen";
import { MonthScreen } from "@/modules/finance/MonthScreen";
import { useHome } from "@/modules/groups/api";
import { refreshPush } from "@/modules/notifications/push";
import { sendCheck, useShopping } from "@/modules/shopping/api";
import { flushChecks } from "@/modules/shopping/queue";
import { ShoppingScreen } from "@/modules/shopping/ShoppingScreen";
import { addMonths, monthOf, today } from "@/shared/month";
import { readLocal, writeLocal } from "@/shared/storage";
import { LoadState } from "@/shared/ui";
import { BillsIcon, CartIcon, MonthIcon, PanelIcon, PeopleIcon } from "@/shared/ui/icons";
import { SettingsScreen } from "./SettingsScreen";
import { useRealtime } from "./useRealtime";

type Tab = "month" | "panel" | "shopping" | "bills" | "settings";
const TABS = [
  { id: "month", label: "Mês", Icon: MonthIcon },
  { id: "panel", label: "Painel", Icon: PanelIcon },
  { id: "shopping", label: "Compras", Icon: CartIcon },
  { id: "bills", label: "Contas", Icon: BillsIcon },
  { id: "settings", label: "Grupos", Icon: PeopleIcon },
] as const;
const ALONE = "alone";

/** Grupo aberto por um toque na notificação com o app fechado. */
function groupFromLink(): string | null {
  const group = new URLSearchParams(location.search).get("compras");
  if (group) history.replaceState(null, "", location.pathname);
  return group;
}

export function Main({ userId }: { userId: string }) {
  const client = useQueryClient();
  const home = useHome();
  const live = useRealtime(userId);
  const [linked] = useState(groupFromLink);
  const [tab, setTab] = useState<Tab>(linked ? "shopping" : "month");
  const [month, setMonth] = useState(() => monthOf(today()));
  // O painel abre no mês seguinte: é o que o próximo salário vai pagar.
  const [panelMonth, setPanelMonth] = useState(() => addMonths(monthOf(today()), 1));
  const [chosen, setChosen] = useState<string | null>(() => linked ?? readLocal<string | null>("contexto", null));

  const groups = home.data?.groups ?? [];
  const groupId = chosen === ALONE ? null : groups.find((g) => g.id === chosen)?.id ?? groups[0]?.id ?? null;
  const shopping = useShopping(groupId, live);
  const missing = shopping.messages?.filter((m) => m.kind === "item" && !m.checked).length ?? 0;
  const requests = groups.reduce((sum, g) => sum + g.invites.filter((i) => i.status === "waiting").length, 0);

  const choose = (id: string) => { setChosen(id); writeLocal("contexto", id); };

  useEffect(() => {
    const flush = () => void flushChecks(sendCheck, () => client.invalidateQueries({ queryKey: ["shopping"] }));
    const onVisible = () => { if (document.visibilityState === "visible") flush(); };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "open-shopping") return;
      if (event.data.groupId) choose(event.data.groupId);
      setTab("shopping");
    };
    flush();
    refreshPush().catch(console.warn);
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    // Sinal fraco nem sempre dispara "online".
    const timer = setInterval(flush, 20_000);
    return () => {
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      clearInterval(timer);
    };
  }, [client]);

  if (!home.data) return <div className="shell"><div className="screen"><LoadState error={home.error} retry={home.refetch} /></div></div>;

  const title = TABS.find((t) => t.id === tab)!.label;
  return (
    <div className="shell">
      <header className="topbar">
        <h1>{title}</h1>
        {groups.length > 0 && tab !== "settings" && (
          <select className="context" aria-label="Grupo" value={groupId ?? ALONE} onChange={(e) => choose(e.target.value)}>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            <option value={ALONE}>Só eu</option>
          </select>
        )}
      </header>
      {tab === "shopping" && groupId ? (
        <ShoppingScreen key={groupId} groupId={groupId} meId={userId} live={live} />
      ) : (
        <main className="screen" key={`${tab}-${groupId}`}>
          {tab === "month" && <MonthScreen groupId={groupId} month={month} onMonth={setMonth} />}
          {tab === "panel" && <PanelScreen groupId={groupId} month={panelMonth} onMonth={setPanelMonth} />}
          {tab === "bills" && <BillsScreen groupId={groupId} month={month} onMonth={setMonth} />}
          {tab === "settings" && <SettingsScreen home={home.data} onGroupCreated={choose} />}
          {tab === "shopping" && (
            <div className="empty">
              <h2>A lista é de um grupo</h2>
              <p>{groups.length > 0 ? "Escolha um grupo no topo da tela." : "Crie um grupo ou entre em um com a chave que recebeu."}</p>
              {groups.length === 0 && <button type="button" className="btn" onClick={() => setTab("settings")}>Ir para Grupos</button>}
            </div>
          )}
        </main>
      )}
      <nav className="tabs" aria-label="Principal">
        {TABS.map(({ id, label, Icon }) => {
          const count = id === "shopping" ? missing : id === "settings" ? requests : 0;
          return (
            <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
              <Icon />{label}{count > 0 && <span className="badge">{count}</span>}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
