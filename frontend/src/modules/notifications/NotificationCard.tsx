import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/shared/ui";
import { disablePush, enablePush, getPushState, type PushState } from "./push";

const TEXT: Record<PushState, string> = {
  unsupported: "Este navegador não recebe avisos do app.",
  install: "Para receber avisos no iPhone, abra este site no Safari, toque em Compartilhar e depois em Adicionar à Tela de Início. Abra o app por lá e volte aqui.",
  denied: "Os avisos estão bloqueados. Libere em Ajustes do iPhone, Notificações, Contas.",
  off: "Receba um aviso quando chegar item ou recado novo na lista de compras.",
  on: "Você recebe um aviso quando chega item ou recado novo.",
};

export function NotificationCard() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const check = useCallback(() => void getPushState().then(setState), []);
  useEffect(() => {
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [check]);

  async function change(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      console.error(error);
      toast("Não deu para mudar os avisos. Tente de novo.");
    } finally {
      setBusy(false);
      check();
    }
  }

  if (!state) return null;
  return (
    <section className="card">
      <h2>Avisos</h2>
      <p className="muted">{TEXT[state]}</p>
      {state === "off" && <button type="button" className="btn block" disabled={busy} onClick={() => change(enablePush)}>Ativar avisos</button>}
      {state === "on" && <button type="button" className="btn plain" disabled={busy} onClick={() => change(disablePush)}>Desativar avisos</button>}
    </section>
  );
}
