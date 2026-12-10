'use strict';
/* Eye-keeper as a phone app: offline support and the home-screen icon. Loaded last. */

// Offline support (only works when the app is online at an https address, not as a local file).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

// iPhone needs a PNG for the home-screen icon: draw icon.svg onto a canvas and hand it over.
(function touchIcon() {
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 180;
      c.getContext('2d').drawImage(img, 0, 0, 180, 180);
      const link = document.createElement('link'); link.rel = 'apple-touch-icon'; link.href = c.toDataURL('image/png');
      document.head.append(link);
    } catch (e) {}
  };
  img.src = 'icon.svg';
})();

// True when opened from the home-screen icon.
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
