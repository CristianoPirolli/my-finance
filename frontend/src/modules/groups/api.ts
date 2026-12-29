import { useQuery } from "@tanstack/react-query";
import { rpc } from "@/shared/supabase";

export type Sharing = "none" | "view" | "edit";
export interface Member { id: string; name: string; sharing: Sharing }
export interface Invite { id: string; status: "open" | "waiting"; expires_at: string; requester: string | null }
export interface Group { id: string; name: string; members: Member[]; invites: Invite[] }
export interface Home {
  me: { id: string; name: string };
  groups: Group[];
  requests: { id: string; group_name: string }[];
}
export interface NewInvite { id: string; code: string; expires_at: string }
export type RedeemStatus = "waiting" | "invalid" | "blocked" | "already_member";

export const useHome = () =>
  useQuery({
    queryKey: ["home"],
    queryFn: () => rpc<Home>("my_home"),
    // Enquanto há um pedido parado, confere de tempos em tempos.
    refetchInterval: (query) => {
      const home = query.state.data;
      return home && (home.requests.length > 0 || home.groups.some((g) => g.invites.length > 0)) ? 10_000 : false;
    },
  });

export const createGroup = (name: string, sharing: Sharing) => rpc<string>("create_group", { p_name: name, p_sharing: sharing });
export const setSharing = (group: string, sharing: Sharing) => rpc<void>("set_sharing", { p_group: group, p_sharing: sharing });
export const leaveGroup = (group: string) => rpc<void>("leave_group", { p_group: group });
export const createInvite = (group: string) => rpc<NewInvite>("create_invite", { p_group: group });
export const redeemInvite = (code: string, sharing: Sharing) =>
  rpc<{ status: RedeemStatus; group_name?: string }>("redeem_invite", { p_code: code, p_sharing: sharing });
export const answerInvite = (id: string, accept: boolean) => rpc<void>("answer_invite", { p_id: id, p_accept: accept });
export const cancelInvite = (id: string) => rpc<void>("cancel_invite", { p_id: id });
