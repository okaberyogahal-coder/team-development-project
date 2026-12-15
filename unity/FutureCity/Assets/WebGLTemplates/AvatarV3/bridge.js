(function () {
  'use strict';
  var embedded = window.parent !== window;
  var ready = false, latest = null, catalog = null, lastSent = '', revision = 0;
  var pendingCameraFocus = null;
  var pendingSky = null;
  try {
    var parentSky = embedded ? window.parent.document.documentElement.dataset.sky : null;
    var initSky = parentSky || localStorage.getItem('melife_sky_mode');
    if (initSky === 'morning' || initSky === 'day' || initSky === 'sunset' || initSky === 'night') {
      pendingSky = initSky;
      document.documentElement.dataset.sky = initSky;
    }
  } catch (_) {}

  function applySky(sky) {
    if (sky !== 'morning' && sky !== 'day' && sky !== 'sunset' && sky !== 'night') return;
    pendingSky = sky;
    document.documentElement.dataset.sky = sky;
    if (!ready || !window.unityInstance) return;
    try { window.unityInstance.SendMessage('MiraifuFaceSeedWeb', 'SetSkyMode', sky); } catch (_) {}
  }

  function applyCameraFocus(zone) {
    if (!ready || !window.unityInstance) { pendingCameraFocus = zone; return; }
    pendingCameraFocus = null;
    try { window.unityInstance.SendMessage('MiraifuFaceSeedWeb', 'SetCameraFocus', zone); } catch (_) {}
  }

  function send() {
    if (!ready || !window.unityInstance || !latest) return;
    var json = JSON.stringify(latest);
    if (json === lastSent) {
      if (window.miraifuAppliedAvatar && embedded) {
        window.parent.postMessage({ type: 'miraifu:avatar-state', revision: revision, state: window.miraifuAppliedAvatar }, window.location.origin);
      }
      if (typeof window.miraifuRevealPreview === 'function') window.miraifuRevealPreview();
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
    if (catalog && embedded) {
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
    if (pendingCameraFocus) applyCameraFocus(pendingCameraFocus);
    if (pendingSky) applySky(pendingSky);
    if (embedded) window.parent.postMessage({ type: 'miraifu:avatar-ready' }, window.location.origin);
  };

  window.faceSeedState = function (json) {
    var state = JSON.parse(json);
    window.miraifuFaceSeedState = state;
    window.miraifuAppliedAvatar = state;
    window.melifeAppliedAvatar = state;
    if (embedded) {
      window.parent.postMessage({ type: 'miraifu:avatar-state', revision: revision, state: state }, window.location.origin);
    }
    if (!embedded || latest) {
      if (typeof window.miraifuRevealPreview === 'function') window.miraifuRevealPreview();
    }
  };

  window.avatarInstanceReady = function () {
    if (ready) {
      send();
      if (pendingCameraFocus) applyCameraFocus(pendingCameraFocus);
      if (pendingSky) applySky(pendingSky);
      if (embedded) window.parent.postMessage({ type: 'miraifu:avatar-ready' }, window.location.origin);
    }
  };

  window.addEventListener('message', function (event) {
    if (!embedded || event.origin !== window.location.origin || event.source !== window.parent) return;
    if (event.data && event.data.type === 'miraifu:avatar' && Number.isSafeInteger(event.data.revision)) {
      if (revision !== event.data.revision) lastSent = '';
      revision = event.data.revision;
      accept(event.data.choice);
    }
    if (event.data && event.data.type === 'miraifu:catalog-request') {
      sendCatalog();
      if (ready) window.parent.postMessage({ type: 'miraifu:avatar-ready' }, window.location.origin);
    }
    if (event.data && event.data.type === 'miraifu:camera-focus' && (event.data.zone === 'full' || event.data.zone === 'head')) {
      applyCameraFocus(event.data.zone);
    }
    if (event.data && event.data.type === 'miraifu:reset-view' && ready && window.unityInstance) {
      try { window.unityInstance.SendMessage('MiraifuFaceSeedWeb', 'ResetRotation', ''); } catch (_) {}
    }
    if (event.data && (event.data.type === 'miraifu:sky' || event.data.type === 'melife:sky')) {
      applySky(event.data.sky);
    }
    if (event.data && event.data.type === 'miraifu:celebrate' && ready && window.unityInstance) {
      try { window.unityInstance.SendMessage('MiraifuFaceSeedWeb', 'PlayCelebrate', ''); } catch (_) {}
    }
  });

  // Never read unscoped localStorage when embedded; the host always supplies the verified account choice.
  try {
    var queryAvatar = new URLSearchParams(window.location.search).get('avatar');
    if (queryAvatar) accept(JSON.parse(queryAvatar));
    else if (!embedded) accept(JSON.parse(localStorage.getItem('miraifu_avatar') || 'null'));
  } catch (_) {}
}());
