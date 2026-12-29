import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { rpc, supabase } from "@/shared/supabase";
import { getPending, subscribePending } from "./queue";

export interface Message {
  id: string;
  kind: "item" | "note";
  body: string;
  created_at: string;
  author_id: string;
  author: string;
  checked: boolean;
  checked_by: string | null;
}

/** Lista do grupo, já com as marcas que ainda não foram enviadas. */
export function useShopping(groupId: string | null, live: boolean) {
  const pending = useSyncExternalStore(subscribePending, getPending);
  const query = useQuery({
    queryKey: ["shopping", groupId],
    queryFn: () => rpc<Message[]>("list_shopping", { p_group: groupId }),
    enabled: groupId !== null,
    // O Realtime avisa das mudanças. Se ele cair, a lista se atualiza sozinha.
    refetchInterval: live ? false : 8_000,
  });
  const messages = query.data?.map((m) => {
    const local = pending[m.id];
    return local === undefined || local === m.checked ? m : { ...m, checked: local, checked_by: local ? "você" : null };
  });
  return { ...query, messages };
}

export interface Outgoing { id: string; body: string }

export async function sendShopping(groupId: string, kind: Message["kind"], messages: Outgoing[]) {
  await rpc<void>("send_shopping", { p_group: groupId, p_kind: kind, p_messages: messages });
  // O aviso é um extra: se falhar, a mensagem já está salva.
  supabase.functions.invoke("notify", { body: { group_id: groupId } }).then(
    ({ error }) => error && console.warn("aviso não enviado", error),
    (error) => console.warn("aviso não enviado", error),
  );
}
export const sendCheck = (id: string, checked: boolean) => rpc<void>("set_item_checked", { p_id: id, p_checked: checked });
export const deleteShopping = (id: string) => rpc<void>("delete_shopping", { p_id: id });
