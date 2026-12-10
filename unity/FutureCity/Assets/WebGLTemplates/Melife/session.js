(function () {
  'use strict';

  // The account page has already authenticated its server-rendered profile.
  // A read-only preview must not run world redirects or apply guest models.
  if (new URLSearchParams(window.location.search).get('experience') === 'profile') {
    window.melifeUnityReady = function () {};
    return;
  }

  var status = document.getElementById('session-status');
  var avatar = document.getElementById('session-avatar');
  var account = document.getElementById('session-account');
  var logout = document.getElementById('session-logout');
  var retry = document.getElementById('session-retry');
  var error = document.getElementById('session-error');
  var avatars = ['sprout', 'cat', 'bear', 'rabbit', 'penguin', 'fox'];
  var instance = null;
  var bridgeReady = false;
  var latest = null;
  var revision = 0;
  var sentRevision = -1;
  var requestGeneration = 0;
  var pending = null;
  var logoutBusy = false;
  var channel = null;
  var avatarChannel = null;
  var hostedHeader = false;
  var wsConnected = false;
  var wsKicked = false;
  var lastPayload = '';
  var lastVisibilityRefreshAt = 0;

  function publishHeader() {
    if (!hostedHeader || window.parent === window) return;
    var applied = window.melifeAppliedSession;
    var resolved = applied || (latest ? {
      authenticated: Boolean(latest.authenticated),
      userId: latest.authenticated && latest.profile ? latest.profile.userId : null,
      state: latest.status || (latest.authenticated ? 'authenticated' : 'guest'),
      avatarId: latest.authenticated && latest.profile ? latest.profile.avatarId : null,
      nickname: latest.authenticated && latest.profile ? latest.profile.nickname : ''
    } : null);
    var profile = resolved && resolved.authenticated && latest && latest.profile && latest.profile.userId === resolved.userId
      ? latest.profile : null;
    var statusText = applied
      ? status.textContent
      : (resolved
          ? (resolved.authenticated ? (resolved.nickname || '利用者') + 'さんで参加中' : 'ゲストで見学中')
          : status.textContent);
    window.parent.postMessage({
      type: 'melife:session-header',
      ownerId: resolved && resolved.authenticated ? resolved.userId : null,
      state: resolved ? resolved.state : 'loading',
      authenticated: Boolean(resolved && resolved.authenticated),
      status: statusText,
      avatarId: resolved && resolved.authenticated ? resolved.avatarId : null,
      nickname: profile ? profile.nickname : '',
      appearance: profile ? profile.appearance || null : null,
      avatarVersion: profile ? profile.avatarVersion : 0,
      busy: logoutBusy,
      canRetry: !retry.hidden || (resolved && resolved.state === 'unavailable'),
      error: error.hidden ? '' : error.textContent
    }, window.location.origin);
  }

  // The host may move presentation/controls outside the iframe, never supply identity.
  window.addEventListener('message', function (event) {
    if (window.parent === window || event.source !== window.parent || event.origin !== window.location.origin) return;
    if (event.data && event.data.type === 'melife:host-session-header') {
      hostedHeader = true;
      document.documentElement.classList.add('host-session-header');
      publishHeader();
    } else if (hostedHeader && event.data && event.data.type === 'melife:host-session-command') {
      if (event.data.action === 'logout') logout.click();
      else if (event.data.action === 'retry') retry.click();
      else if (event.data.action === 'refresh') refresh();
    } else if (event.data && event.data.type === 'melife:ws-connected') {
      wsConnected = Boolean(event.data.connected);
      wsKicked = Boolean(event.data.kicked);
    }
  });

  document.body.dataset.sessionState = 'loading';

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
    publishHeader();
  }

  function sendLatest() {
    if (!instance || !bridgeReady || !latest || sentRevision === latest.revision) return;
    instance.SendMessage('MelifeSessionBridge', 'ApplySession', JSON.stringify(latest));
    sentRevision = latest.revision;
  }

  function apply(session) {
    var payload = JSON.stringify(session);
    if (payload === lastPayload) return false;
    lastPayload = payload;
    latest = Object.assign({}, session, { revision: ++revision });
    sendLatest();
    if (!window.melifeAppliedSession) publishHeader();
    return true;
  }

  function validTags(value) {
    return Array.isArray(value) && value.length <= 10 && value.every(function (item) {
      return typeof item === 'string' && item.length <= 30;
    });
  }

  function validSession(value) {
    if (!value || typeof value.authenticated !== 'boolean') return false;
    if (!value.authenticated) return value.profile === null;
    var profile = value.profile;
    return profile && typeof profile.userId === 'string' && /^[0-9a-f-]{36}$/i.test(profile.userId)
      && typeof profile.nickname === 'string' && profile.nickname.length > 0 && profile.nickname.length <= 20
      && avatars.indexOf(profile.avatarId) !== -1 && validTags(profile.teaches) && validTags(profile.wantsToLearn);
  }

  async function refresh() {
    if (logoutBusy) return;
    var generation = ++requestGeneration;
    if (pending) pending.abort();
    var controller = new AbortController();
    pending = controller;
    var timeout = setTimeout(function () { controller.abort(); }, 5000);
    try {
      var response = await fetch('/api/unity/session', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('session unavailable');
      var data = await response.json();
      if (generation !== requestGeneration) return;
      if (!validSession(data)) throw new Error('invalid session response');
      if (data.requiresProfileCompletion === true) {
        apply({ authenticated: false, profile: null, status: 'guest' });
        window.top.location.assign('/account/edit');
        return;
      }
      var hadError = !error.hidden;
      error.hidden = true;
      var changed = apply({ authenticated: data.authenticated, profile: data.profile, status: data.authenticated ? 'authenticated' : 'guest' });
      if (!changed && hadError) publishHeader();
    } catch (failure) {
      if (generation !== requestGeneration) return;
      // Clear the previous person's data even when verification cannot complete.
      apply({ authenticated: false, profile: null, status: 'unavailable' });
      showError('ログイン状態を確認できません。ゲスト表示に切り替えました。');
    } finally {
      clearTimeout(timeout);
      if (pending === controller) pending = null;
    }
  }

  window.melifeBridgeReady = function () {
    bridgeReady = true;
    sendLatest();
  };

  window.melifeUnityReady = function (unity) {
    instance = unity;
    sendLatest();
  };

  window.melifeSessionApplied = function (json) {
    var applied = JSON.parse(json);
    if (!latest || applied.revision !== latest.revision) return;
    // This snapshot is a display receipt from C#, never authority for any server API.
    window.melifeAppliedSession = Object.freeze(applied);
    document.body.dataset.sessionState = applied.state;
    status.textContent = applied.authenticated ? applied.nickname + 'さんで参加中' : 'ゲストで見学中';
    avatar.hidden = !applied.authenticated;
    if (applied.authenticated && avatars.indexOf(applied.avatarId) !== -1) {
      avatar.src = '/images/icons/' + applied.avatarId + '.svg';
      avatar.alt = applied.avatarLabel;
    } else {
      avatar.removeAttribute('src');
      avatar.alt = '';
    }
    account.href = applied.authenticated ? '/account' : '/login';
    account.textContent = applied.authenticated ? 'マイページ' : 'ログインする';
    logout.hidden = !applied.authenticated;
    logout.disabled = logoutBusy;
    retry.hidden = applied.state !== 'unavailable';
    publishHeader();
  };

  logout.addEventListener('click', async function () {
    if (logoutBusy) return;
    logoutBusy = true;
    logout.disabled = true;
    publishHeader();
    error.hidden = true;
    ++requestGeneration;
    if (pending) pending.abort();
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 5000);
    try {
      var response = await fetch('/api/auth/sign-out', {
        method: 'POST', credentials: 'same-origin', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' }, body: '{}'
      });
      if (!response.ok) throw new Error('sign out unavailable');
      apply({ authenticated: false, profile: null, status: 'guest' });
      if (channel) channel.postMessage('changed');
      logoutBusy = false;
      await refresh(true);
    } catch (failure) {
      logoutBusy = false;
      await refresh(true);
      if (!latest || latest.status !== 'guest') showError('ログアウトできませんでした。もう一度お試しください。');
    } finally {
      clearTimeout(timeout);
      logoutBusy = false;
      logout.disabled = false;
      publishHeader();
    }
  });

  retry.addEventListener('click', refresh);
  window.addEventListener('focus', function () {
    var cooldown = wsConnected ? 5000 : 150;
    if (Date.now() - lastVisibilityRefreshAt < cooldown) return;
    lastVisibilityRefreshAt = Date.now();
    refresh();
  });
  window.addEventListener('pageshow', function (event) { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      var cooldown = wsConnected ? 5000 : 150;
      if (Date.now() - lastVisibilityRefreshAt < cooldown) return;
      lastVisibilityRefreshAt = Date.now();
      refresh();
    }
  });
  try {
    channel = new BroadcastChannel('melife-auth');
    channel.addEventListener('message', function (event) { if (event.data === 'changed') refresh(); });
  } catch (failure) { /* Focus and interval checks remain available. */ }
  try {
    avatarChannel = new BroadcastChannel('melife-avatar');
    avatarChannel.addEventListener('message', function (event) {
      if (latest && latest.authenticated && latest.profile && event.data && event.data.ownerId === latest.profile.userId) refresh();
    });
  } catch (failure) { /* Periodic session refresh remains available. */ }
  var interval = setInterval(function () { if (!document.hidden && !wsConnected && !wsKicked) refresh(); }, 15000);
  window.addEventListener('pagehide', function (event) {
    if (event.persisted) return;
    ++requestGeneration;
    if (pending) pending.abort();
    clearInterval(interval);
    if (channel) channel.close();
    if (avatarChannel) avatarChannel.close();
  });
  refresh();
}());
