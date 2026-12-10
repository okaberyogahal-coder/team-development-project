mergeInto(LibraryManager.library, {
  MiraifuAvatarCatalog: function (json) {
    if (typeof window.miraifuAvatarCatalog === 'function') window.miraifuAvatarCatalog(UTF8ToString(json));
  },
  MiraifuAvatarReady: function () {
    if (typeof window.miraifuAvatarReady === 'function') window.miraifuAvatarReady();
  },
  MelifeAvatarApplied: function(json){window.dispatchEvent(new CustomEvent("melife-unity-avatar-applied",{detail:JSON.parse(UTF8ToString(json))}));},
  MelifeWorldInteraction: function (json) {
    window.melifeWorldInteraction = Object.freeze(JSON.parse(UTF8ToString(json)));
  },
  MelifeBridgeReady: function () {
    if (typeof window.melifeBridgeReady === 'function') window.melifeBridgeReady();
  },
  MelifeSessionApplied: function (json) {
    if (typeof window.melifeSessionApplied === 'function') window.melifeSessionApplied(UTF8ToString(json));
  },
  MelifeOpenAccount: function (authenticated) {
    var path = authenticated ? '/account' : '/login';
    try { window.top.location.assign(path); }
    catch (error) { window.location.assign(path); }
  },
  MelifeOpenMaterials: function (manage) {
    var path = manage ? '/materials/manage' : '/materials';
    try { window.top.location.assign(path); }
    catch (error) { window.location.assign(path); }
  },
  MelifeOpenWebNavi: function () {
    window.dispatchEvent(new CustomEvent('melife-open-web-navi'));
  }
});
