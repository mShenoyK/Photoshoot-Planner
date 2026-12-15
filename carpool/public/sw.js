self.addEventListener("push", (event) => {
  const { id, title, body, day } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon.png",
      tag: "tandem-" + id,
      data: { day },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow(
      "/?day=" + encodeURIComponent(event.notification.data.day),
    ),
  );
});
