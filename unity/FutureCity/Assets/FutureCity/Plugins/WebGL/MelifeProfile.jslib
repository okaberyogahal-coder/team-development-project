mergeInto(LibraryManager.library, {
  MelifeAvatarEvent: function(json) {
    window.dispatchEvent(new CustomEvent('melife-unity-avatar', {detail: JSON.parse(UTF8ToString(json))}));
  },
  MelifePlazaPose: function(json) {
    window.parent.postMessage({type: 'melife:plaza-pose', pose: JSON.parse(UTF8ToString(json))}, window.location.origin);
  },
  MelifePlazaSelect: function(id) {
    window.parent.postMessage({type: 'melife:plaza-select', id: UTF8ToString(id)}, window.location.origin);
  },
  MelifePlazaRoomRequest: function(roomId, requestId) {
    window.parent.postMessage({type: 'melife:plaza-room', action: 'enter', roomId: UTF8ToString(roomId), requestId: UTF8ToString(requestId)}, window.location.origin);
  },
  MelifePlazaRoomLeave: function(requestId) {
    window.parent.postMessage({type: 'melife:plaza-room', action: 'leave', requestId: UTF8ToString(requestId)}, window.location.origin);
  },
  MelifeHudState: function(json) {
    window.parent.postMessage({type: 'melife:hud-state', state: JSON.parse(UTF8ToString(json))}, window.location.origin);
  },
  MelifePhotoCaptured: function(base64Png) {
    window.parent.postMessage({type: 'melife:photo-captured', dataUrl: 'data:image/png;base64,' + UTF8ToString(base64Png)}, window.location.origin);
  }
});
