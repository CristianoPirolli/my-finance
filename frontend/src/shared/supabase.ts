import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isConfigured = Boolean(url && key);

export const SESSION_KEY = "nossas-contas-sessao";

export const supabase = createClient(url || "http://localhost", key || "sem-chave", {
  auth: { storageKey: SESSION_KEY },
});

export class ApiError extends Error {
  constructor(message: string, readonly code?: string, readonly offline = false) {
    super(message);
  }
}

/** Chama uma função do banco. Toda leitura e escrita do app passa por aqui. */
export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await supabase.rpc(name, args);
  if (!error) return data as T;
  if (status === 0) throw new ApiError("Sem conexão. Tente de novo quando a internet voltar.", undefined, true);
  // P0001 e 42501 trazem mensagens escritas no banco para a pessoa ler.
  const readable = ["P0001", "P0002", "42501"].includes(error.code) && !/permission denied/i.test(error.message);
  if (!readable) console.error(name, error);
  throw new ApiError(readable ? error.message : "Não deu certo. Tente de novo.", error.code);
}
