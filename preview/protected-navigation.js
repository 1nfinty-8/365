// This acceptance deployment is online-only. The browser must perform the
// original navigation (including cookies and manual redirects) for Vercel SSO.
self.addEventListener('install', event => {
  event.stopImmediatePropagation();
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate' || event.request.cache !== 'no-store') {
    // No respondWith: use normal browser loading, including auth subresources.
    // Never serve a cached login page or mask a deployment protection challenge.
    event.stopImmediatePropagation();
  }
});
// The pinned B1 listener still handles its normal no-store bypass. A/B updates
// and clients.claim remain real; this preview does not offer offline launch.
