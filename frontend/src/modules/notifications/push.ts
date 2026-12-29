import { rpc } from "@/shared/supabase";

const VAPID_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

/**
 * install: iPhone fora da Tela de Início, onde a Apple não libera avisos.
 * denied: a pessoa negou, e só os Ajustes do iPhone desfazem.
 */
export type PushState = "unsupported" | "install" | "denied" | "off" | "on";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches;

export async function getPushState(): Promise<PushState> {
  if (!VAPID_KEY) return "unsupported";
  if (isIos() && !isInstalled()) return "install";
  if (!("PushManager" in window && "Notification" in window && "serviceWorker" in navigator)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  return subscription && Notification.permission === "granted" ? "on" : "off";
}

function decodeKey(key: string): Uint8Array<ArrayBuffer> {
  const base64 = key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "=");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function register(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON();
  await rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth });
}

/** Precisa ser chamada direto de um toque: o iPhone recusa o pedido fora dele. */
export async function enablePush() {
  if ((await Notification.requestPermission()) !== "granted") return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeKey(VAPID_KEY!),
  });
  await register(subscription);
}

/** Reenvia a inscrição ao abrir o app, porque o aparelho pode trocá-la. */
export async function refreshPush() {
  if ((await getPushState()) !== "on") return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) await register(subscription);
}

export async function disablePush() {
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  await rpc("remove_push_subscription", { p_endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}
