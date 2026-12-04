/*
 * The app's service worker. It does two things only: it shows a notification when a push message arrives (the app can be closed), and it opens the app at the
 * right page when the notification is tapped. It caches nothing and never touches the pages themselves, so it cannot serve anything stale.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = { title: "Stryke CoTrader", body: "", url: "/wallets", tag: undefined };
  try {
    data = { ...data, ...event.data.json() };
  } catch {
    /* a message that is not JSON: show it as the body */
    if (event.data) data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag,
      data: { url: data.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/wallets", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // An open window of the app is brought forward and sent there; otherwise a new one is opened.
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin && "focus" in w) return w.focus().then(() => ("navigate" in w ? w.navigate(target) : undefined));
      }
      return self.clients.openWindow(target);
    }),
  );
});
