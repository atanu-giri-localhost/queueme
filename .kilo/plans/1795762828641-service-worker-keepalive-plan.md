# Service Worker Keep-Alive Ping Plan

## Goal
Register a service worker that pings `/api/health` every 5 minutes to prevent Render free tier from sleeping.

## Important Limitation
**Service workers cannot reliably run indefinitely after tab close.** Browsers terminate idle service workers (typically within minutes). This approach is **not a replacement for external monitoring** (UptimeRobot, cron-job.org, Render's built-in health checks). It only works while:
- User has the app open in a tab, OR
- Browser keeps SW alive briefly after close (unreliable)

**Recommendation:** Use external monitor as primary; this as supplementary.

---

## Implementation Steps

### 1. Create Service Worker File
**Path:** `client/public/sw.js` (served at `/sw.js`)

```javascript
// sw.js - Service Worker for keep-alive ping
const PING_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const HEALTH_ENDPOINT = '/api/health';

let pingTimer = null;

function pingHealth() {
  fetch(HEALTH_ENDPOINT, { method: 'GET', cache: 'no-cache' })
    .then(res => {
      if (res.ok) console.log('[SW] Keep-alive ping OK');
      else console.warn('[SW] Keep-alive ping failed:', res.status);
    })
    .catch(err => console.warn('[SW] Keep-alive ping error:', err.message));
}

function startPingLoop() {
  if (pingTimer) return;
  pingHealth(); // immediate first ping
  pingTimer = setInterval(pingHealth, PING_INTERVAL_MS);
  console.log('[SW] Keep-alive ping loop started');
}

function stopPingLoop() {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
    console.log('[SW] Keep-alive ping loop stopped');
  }
}

// Start when SW activates (has clients)
self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim().then(startPingLoop));
});

// Stop when no clients controlled
self.addEventListener('message', (event) => {
  if (event.data === 'STOP_PING') stopPingLoop();
  if (event.data === 'START_PING') startPingLoop();
});

// Cleanup on termination
self.addEventListener('beforeunload', stopPingLoop);
```

### 2. Register Service Worker in `main.jsx`
**Path:** `client/src/main.jsx` (add after imports)

```javascript
// Service Worker Registration (production only)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('[SW] Registered:', reg.scope))
      .catch(err => console.warn('[SW] Registration failed:', err));
  });
}
```

### 3. Update Vite Config
**Path:** `client/vite.config.js` - Ensure `sw.js` is copied to dist (Vite copies `public/` automatically, no change needed)

### 4. Optional: Stop Ping on Logout
In `AuthContext.jsx` logout function, send message to SW:
```javascript
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  navigator.serviceWorker.controller.postMessage('STOP_PING');
}
```

---

## Validation
1. Build: `npm run build` → verify `dist/sw.js` exists
2. Preview: `npm run preview` → open DevTools → Application → Service Workers → verify registration
3. Console: See `[SW] Keep-alive ping OK` every 5 min
4. Network tab: See `/api/health` requests

---

## Risks & Mitigations
| Risk | Mitigation |
|------|------------|
| Browser kills SW after tab close | Document limitation; use external monitor as primary |
| Ping floods logs | Log only errors/warnings; success logs at debug level |
| Dev environment pings prod | Guard with `import.meta.env.PROD` |
| SW not updated on deploy | Add `self.skipWaiting()` in activate handler |

---

## Out of Scope
- Push API / Background Sync (overkill for simple ping)
- Workbox / PWA manifest (not needed)
- Fallback to `setInterval` in main thread (user explicitly wants SW)