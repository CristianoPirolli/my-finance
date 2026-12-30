import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useEffect } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { AuthScreen } from "@/modules/account/AuthScreen";
import { useUserId } from "@/modules/account/session";
import { clearPending } from "@/modules/shopping/queue";
import { ApiError, isConfigured } from "@/shared/supabase";
import { ToastProvider } from "@/shared/ui";
import { Main } from "./Main";
import { useViewport } from "./useViewport";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const STORE = "nossas-contas";
const client = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: WEEK,
      networkMode: "always",
      retry: (count, error) => count < 2 && error instanceof ApiError && error.offline,
    },
  },
});
// Mude o buster quando o formato dos dados mudar: descarta o que ficou guardado no aparelho.
// Guarda os últimos dados vistos para o app abrir sem internet.
const persister = createSyncStoragePersister({ storage: window.localStorage, key: STORE });

function UpdateNotice() {
  const { needRefresh: [ready], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // O app fica dias aberto em segundo plano: procura versão nova ao voltar.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") registration?.update().catch(() => {});
      });
    },
  });
  if (!ready) return null;
  return <div className="toast" role="status">Há uma versão nova do app.<button type="button" onClick={() => updateServiceWorker(true)}>Atualizar</button></div>;
}

function Gate() {
  const userId = useUserId();
  useViewport();
  useEffect(() => {
    if (userId !== null) return;
    // Ao sair, nada da conta fica no aparelho.
    client.clear();
    clearPending();
    persister.removeClient();
    localStorage.removeItem("contexto");
  }, [userId]);

  if (userId === undefined) return null;
  return userId ? <Main key={userId} userId={userId} /> : <AuthScreen />;
}

export function App() {
  if (!isConfigured) {
    return <main className="auth"><div><h1>Falta configurar</h1><p>Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY. O passo a passo está em docs/infraestrutura.md.</p></div></main>;
  }
  return (
    <PersistQueryClientProvider client={client} persistOptions={{ persister, maxAge: WEEK, buster: "3" }}>
      <ToastProvider><Gate /><UpdateNotice /></ToastProvider>
    </PersistQueryClientProvider>
  );
}
