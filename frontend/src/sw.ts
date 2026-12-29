/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope;

// Abre sem internet: a casca do app fica no aparelho.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));

// Uma versão nova espera a pessoa tocar em "Atualizar".
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});

self.addEventListener("push", (event) => {
  let data: { title?: string; body?: string; groupId?: string } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // O iPhone cancela a inscrição se um push não mostrar nada.
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? "Nossas Contas", {
      body: data.body ?? "Há novidades na lista de compras.",
      icon: "icon-192.png",
      data: { groupId: data.groupId },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const groupId: string | undefined = event.notification.data?.groupId;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open) {
      open.postMessage({ type: "open-shopping", groupId });
      await open.focus();
      return;
    }
    const url = new URL(self.registration.scope);
    if (groupId) url.searchParams.set("compras", groupId);
    await self.clients.openWindow(url.href);
  })());
});
