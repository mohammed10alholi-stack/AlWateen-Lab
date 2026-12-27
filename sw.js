// ملف خدمة — فتح فوري من النسخة المحفوظة، والتحديث يتم في الخلفية
const CACHE = "alwateen-v5";
const ROOT = new URL("./", self.location).pathname;
const AUTH_LIB = "https://www.gstatic.com/firebasejs/";

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(ROOT, { cache: "no-cache" }))).catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const stamp = (r) => r.headers.get("etag") || r.headers.get("last-modified") || "";

async function appPage(e) {
  const cache = await caches.open(CACHE);
  const old = await cache.match(ROOT);
  const fresh = fetch(ROOT, { cache: "no-cache" }).then(async (res) => {
    if (!res.ok) return res;
    await cache.put(ROOT, res.clone());
    if (old && stamp(old) !== stamp(res)) {
      const c = await self.clients.get(e.resultingClientId || e.clientId);
      if (c) c.postMessage({ type: "app-updated" });
    }
    return res;
  });
  if (old) {
    e.waitUntil(fresh.catch(() => {}));
    return old;
  }
  return fresh;
}

async function authLib(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  try {
    const res = await fetch(req.url, { mode: "cors" });
    if (res.ok) {
      await cache.put(req.url, res.clone());
      return res;
    }
  } catch (err) {}
  return fetch(req);
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  if (e.request.url.startsWith(AUTH_LIB)) {
    e.respondWith(authLib(e.request));
    return;
  }
  const url = new URL(e.request.url);
  // قاعدة البيانات والإشعارات تمر مباشرة ولا تُخزَّن على الجهاز
  if (url.origin !== self.location.origin) return;
  if (e.request.mode === "navigate" && (url.pathname === ROOT || url.pathname === ROOT + "index.html")) {
    e.respondWith(appPage(e));
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || Response.error()))
  );
});
