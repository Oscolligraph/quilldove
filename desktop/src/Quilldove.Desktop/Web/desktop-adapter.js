(function () {
  'use strict';
  // Web-only layout hooks: desktop builds keep the mobile visual language but
  // use a persistent sidebar once there is enough room, even at 150% DPI.
  function markDesktop() {
    if (document.documentElement) document.documentElement.setAttribute('data-desktop', 'true');
    else document.addEventListener('DOMContentLoaded', markDesktop, { once: true });
  }
  markDesktop();
  function loadDesktopStyles() {
    if (document.getElementById('desktop-style')) return;
    var link = document.createElement('link');
    link.id = 'desktop-style';
    link.rel = 'stylesheet';
    link.href = 'css/desktop.css';
    (document.head || document.documentElement).appendChild(link);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadDesktopStyles, { once: true });
  else loadDesktopStyles();
  var webview = window.chrome && window.chrome.webview;
  var hostObjects = webview && webview.hostObjects;
  if (!webview || !hostObjects || !hostObjects.sync) return;
  var sync = hostObjects.sync;
  function expose(name) {
    try {
      if (!sync[name]) return;
      Object.defineProperty(window, name, {
        value: sync[name],
        writable: false,
        configurable: true,
        enumerable: false
      });
    } catch (ignored) { /* a read-only page property wins; bridge will report unavailable */ }
  }
  expose('Android');
  expose('AndroidExport');
  expose('AndroidDocExport');
})();
