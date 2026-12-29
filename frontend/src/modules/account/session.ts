import { useEffect, useState } from "react";
import { readLocal } from "@/shared/storage";
import { rpc, SESSION_KEY, supabase } from "@/shared/supabase";

/**
 * Id de quem está na conta: null sem ninguém, undefined enquanto carrega.
 *
 * Com o login vencido e sem internet, o Supabase responde "sem sessão" mesmo com
 * a sessão guardada no aparelho. Nesse caso seguimos com ela: o app abre com os
 * últimos dados e o login se renova quando a conexão volta.
 */
export function useUserId(): string | null | undefined {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const stored = event === "SIGNED_OUT" ? null : readLocal<{ user?: { id: string } } | null>(SESSION_KEY, null);
      setUserId(session?.user.id ?? stored?.user?.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return userId;
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: "E-mail ou senha não conferem.",
  user_already_exists: "Já existe uma conta com esse e-mail. Tente entrar.",
  email_exists: "Já existe uma conta com esse e-mail. Tente entrar.",
  weak_password: "Escolha uma senha mais forte, com pelo menos 8 caracteres.",
  email_address_invalid: "Confira o e-mail.",
  validation_failed: "Confira o e-mail e a senha.",
  email_not_confirmed: "Confirme seu e-mail pelo link que enviamos e tente de novo.",
  over_request_rate_limit: "Muitas tentativas. Espere alguns minutos.",
  signup_disabled: "O cadastro está fechado no momento.",
};
const explain = (error: { code?: string }) =>
  new Error(MESSAGES[error.code ?? ""] ?? "Não deu certo. Confira a internet e tente de novo.");

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw explain(error);
}

/** Devolve falso quando o servidor exige confirmar o e-mail antes. */
export async function signUp(name: string, email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name } } });
  if (error) throw explain(error);
  return data.session !== null;
}

export const signOut = () => supabase.auth.signOut({ scope: "local" });
export const updateMyName = (name: string) => rpc<void>("update_my_name", { p_name: name });

export async function downloadBackup() {
  const data = await rpc<unknown>("export_my_data");
  const name = `nossas-contas-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: "application/json" });
  // No iPhone, a folha de compartilhar é o caminho para "Salvar em Arquivos".
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if ((error as Error).name !== "AbortError") throw new Error("Não foi possível abrir o compartilhamento.");
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
