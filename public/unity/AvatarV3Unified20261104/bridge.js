(function () {
  'use strict';
  var ready = false, latest = null, catalog = null, lastSent = '', revision = 0;
  function send() {
    if (!ready || !window.unityInstance || !latest) return;
    var json = JSON.stringify(latest);
    if (json === lastSent) {
      if (window.miraifuAppliedAvatar && window.parent !== window) {
        window.parent.postMessage({ type: 'miraifu:avatar-state', revision: revision, state: window.miraifuAppliedAvatar }, window.location.origin);
      }
      return;
    }
    window.unityInstance.SendMessage('MiraifuFaceSeedWeb', 'ApplyJson', json);
    lastSent = json;
  }
  function accept(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    latest = value;
    send();
  }
  function sendCatalog() {
    if (catalog && window.parent !== window) {
      window.parent.postMessage({ type: 'miraifu:avatar-catalog', catalog: catalog }, window.location.origin);
    }
  }
  window.faceSeedCatalog = function (json) {
    catalog = JSON.parse(json);
    window.miraifuFaceSeedCatalog = catalog;
    sendCatalog();
  };
  window.faceSeedReady = function () {
    ready = true;
    send();
    if (window.parent !== window) window.parent.postMessage({ type: 'miraifu:avatar-ready' }, window.location.origin);
  };
  window.faceSeedState = function (json) {
    var state = JSON.parse(json);
    window.miraifuFaceSeedState = state;
    window.miraifuAppliedAvatar = state;
    window.melifeAppliedAvatar = state;
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'miraifu:avatar-state', revision: revision, state: state }, window.location.origin);
    }
  };
  window.avatarInstanceReady = function () {
    if (ready) {
      send();
      if (window.parent !== window) window.parent.postMessage({ type: 'miraifu:avatar-ready' }, window.location.origin);
    }
  };
  window.addEventListener('message', function (event) {
    if (window.parent === window || event.origin !== window.location.origin || event.source !== window.parent) return;
    if (event.data && event.data.type === 'miraifu:avatar' && Number.isSafeInteger(event.data.revision)) {
      if (revision !== event.data.revision) lastSent = '';
      revision = event.data.revision;
      accept(event.data.choice);
    }
    if (event.data && event.data.type === 'miraifu:catalog-request') {
      sendCatalog();
      if (ready) window.parent.postMessage({ type: 'miraifu:avatar-ready' }, window.location.origin);
    }
  });
  try { accept(JSON.parse(new URLSearchParams(window.location.search).get('avatar') || localStorage.getItem('miraifu_avatar') || 'null')); } catch (_) {}
}());
