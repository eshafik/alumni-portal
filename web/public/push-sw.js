// Web push handlers, imported into the generated service worker (vite.config.ts → importScripts).
// The server sends data-only FCM messages: { title, body, link, icon, tag }.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    const payload = event.data ? event.data.json() : {}
    data = payload.data || payload
  } catch (e) {
    /* malformed payload — fall back to a generic notification */
  }
  const title = data.title || 'New update'
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body: data.body || '',
        icon: data.icon || '/icons/icon-192.png',
        badge: '/icons/badge-96.png', // white silhouette: Android tints status-bar icons
        tag: data.link || data.tag, // same item twice → replaces, never stacks duplicates
        data: { link: data.link || '/' },
      }),
      // Open tabs refresh the bell's unread badge immediately.
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((tabs) => tabs.forEach((t) => t.postMessage({ type: 'feed-refresh' }))),
    ]),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.link || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((tabs) => {
      const tab = tabs.find((t) => new URL(t.url).origin === self.location.origin)
      if (tab) return tab.focus().then((t) => t.navigate(url))
      return self.clients.openWindow(url)
    }),
  )
})
