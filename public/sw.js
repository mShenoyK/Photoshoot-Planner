// Only handle navigation failures. Account data and API calls are never cached.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET")
    return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Biscuddle offline</title><body style="color:#512c23;background:#fff9ee;text-align:center;padding:20vh 8vw;font:17px system-ui"><h1 style="font-family:Georgia">Biscuddle</h1><p>You’re offline. Reconnect to open your Studio.</p><button style="padding:16px 24px;border:0;border-radius:16px;background:#512c23;color:white;font:inherit" onclick="location.reload()">Try again</button>`,
          {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
