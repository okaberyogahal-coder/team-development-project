mergeInto(LibraryManager.library, {
  MelifeAvatarEvent: function(json) {
    window.dispatchEvent(new CustomEvent('melife-unity-avatar', {detail: JSON.parse(UTF8ToString(json))}));
  },
  MelifePlazaPose: function(json) {
    window.parent.postMessage({type: 'melife:plaza-pose', pose: JSON.parse(UTF8ToString(json))}, window.location.origin);
  },
  MelifePlazaSelect: function(id) {
    window.parent.postMessage({type: 'melife:plaza-select', id: UTF8ToString(id)}, window.location.origin);
  }
});
