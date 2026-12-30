/* Quilldove · local profile (nickname + avatar).
 *
 * Shared by the Android WebView and the Windows desktop WebView2 host. The
 * profile lives inside the existing settings JSON (`settings.profile`), so it
 * is read through the bootstrap payload and written through the regular
 * saveSettings bridge. Nothing here touches the network: the picked image is
 * decoded locally with FileReader + Image, centre-cropped to a square on a
 * canvas, exported as a small JPEG data URL and only stored after the user
 * presses Save. Raw SVG is never accepted or persisted.
 */
(function () {
  'use strict';

  var MAX_NICKNAME_CHARS = 24;
  var AVATAR_SIZE = 160;
  var AVATAR_QUALITY = 0.85;
  var AVATAR_FALLBACK_QUALITY = 0.78;
  var MAX_AVATAR_CHARS = 300 * 1024;
  var MAX_INPUT_BYTES = 25 * 1024 * 1024;
  var AVATAR_RE = /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

  var ctx = null;
  var dom = null;
  var isOpen = false;
  var busy = false;
  var lastFocus = null;
  var imageToken = 0;
  var draft = { nickname: '', avatarDataUrl: '' };
  var errorKey = '';

  function $(id) { return document.getElementById(id); }

  function T(source, vars) {
    var i18n = window.QI18n;
    if (i18n && typeof i18n.t === 'function') return i18n.t(source, vars);
    return String(source);
  }

  function normalizeNickname(raw) {
    if (typeof raw !== 'string') return '';
    var chars = Array.from(raw.trim());
    if (chars.length > MAX_NICKNAME_CHARS) chars = chars.slice(0, MAX_NICKNAME_CHARS);
    return chars.join('');
  }

  function normalizeAvatar(raw) {
    if (typeof raw !== 'string') return '';
    var value = raw.trim();
    if (!value || value.length > MAX_AVATAR_CHARS) return '';
    return AVATAR_RE.test(value) ? value : '';
  }

  /** Shared with app.js through window.QuilldoveProfile.normalizeProfile. */
  function normalizeProfile(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    return {
      nickname: normalizeNickname(src.nickname),
      avatarDataUrl: normalizeAvatar(src.avatarDataUrl)
    };
  }

  function defaultNickname() { return T('本地用户'); }

  function displayNameOf(profile) {
    var nick = profile && typeof profile.nickname === 'string' ? profile.nickname : '';
    return nick || defaultNickname();
  }

  function initialOf(name) {
    var chars = Array.from(String(name || '').trim());
    var first = chars.length ? chars[0] : '';
    if (!first) return '·';
    try { return first.toUpperCase(); } catch (err) { return first; }
  }

  function renderAvatar(target, profile) {
    if (!target) return;
    target.replaceChildren();
    var url = profile && profile.avatarDataUrl ? profile.avatarDataUrl : '';
    if (url) {
      var img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.src = url;
      target.appendChild(img);
      return;
    }
    var badge = document.createElement('span');
    badge.className = 'profile-avatar-char';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = initialOf(displayNameOf(profile || {}));
    target.appendChild(badge);
  }

  function renderCard() {
    if (!ctx || !dom) return;
    var profile = normalizeProfile(ctx.getProfile ? ctx.getProfile() : null);
    var name = displayNameOf(profile);
    if (dom.cardName) dom.cardName.textContent = name;
    if (dom.cardAvatar) renderAvatar(dom.cardAvatar, profile);
    if (dom.card) {
      dom.card.setAttribute('aria-label', T('编辑个人资料：{name}', { name: name }));
      dom.card.title = T('编辑个人资料');
    }
  }

  function renderError() {
    if (!dom || !dom.error) return;
    if (!errorKey || !isOpen) {
      dom.error.hidden = true;
      dom.error.textContent = '';
      return;
    }
    dom.error.textContent = T(errorKey);
    dom.error.hidden = false;
  }

  function setError(key) {
    errorKey = key || '';
    renderError();
  }

  function syncControls() {
    if (!dom) return;
    if (dom.pickLabel) dom.pickLabel.hidden = busy;
    if (dom.pickBusy) dom.pickBusy.hidden = !busy;
    if (dom.pickBtn) {
      dom.pickBtn.disabled = busy;
      if (busy) dom.pickBtn.setAttribute('aria-busy', 'true');
      else dom.pickBtn.removeAttribute('aria-busy');
    }
    if (dom.clearBtn) dom.clearBtn.disabled = busy || !draft.avatarDataUrl;
  }

  function renderDraft() {
    if (!dom) return;
    if (dom.preview) {
      renderAvatar(dom.preview, {
        nickname: normalizeNickname(draft.nickname),
        avatarDataUrl: normalizeAvatar(draft.avatarDataUrl)
      });
    }
    syncControls();
    renderError();
  }

  function refresh() {
    if (!ctx || !dom) return;
    renderCard();
    if (isOpen) renderDraft();
    else syncControls();
  }

  function focusableInDialog() {
    if (!dom || !dom.dialog) return [];
    var selector = 'button:not([disabled]), [href], input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    var list = dom.dialog.querySelectorAll(selector);
    return Array.prototype.filter.call(list, function (node) {
      if (node.hidden) return false;
      if (node.closest && node.closest('[hidden]')) return false;
      return node.getClientRects().length > 0;
    });
  }

  function onKeydown(event) {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeOverlay();
      return;
    }
    var mod = event.ctrlKey || event.metaKey;
    if (mod && !event.altKey && (event.key === 'f' || event.key === 'F' || event.key === 's' || event.key === 'S')) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === 'Tab') {
      var items = focusableInDialog();
      if (!items.length) { event.preventDefault(); return; }
      var first = items[0];
      var last = items[items.length - 1];
      var active = document.activeElement;
      if (!dom.dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  function openOverlay() {
    if (!ctx || !dom || isOpen) return;
    var active = document.activeElement;
    lastFocus = active && typeof active.focus === 'function' ? active : null;
    var saved = normalizeProfile(ctx.getProfile ? ctx.getProfile() : null);
    draft = { nickname: saved.nickname, avatarDataUrl: saved.avatarDataUrl };
    errorKey = '';
    busy = false;
    imageToken++;
    isOpen = true;
    if (dom.nickname) dom.nickname.value = saved.nickname;
    if (dom.input) dom.input.value = '';
    dom.overlay.hidden = false;
    if (typeof ctx.closeDrawer === 'function') {
      try { ctx.closeDrawer(); } catch (err) { /* the drawer is optional */ }
    }
    renderDraft();
    try {
      if (dom.nickname) {
        dom.nickname.focus();
        if (typeof dom.nickname.setSelectionRange === 'function') {
          dom.nickname.setSelectionRange(dom.nickname.value.length, dom.nickname.value.length);
        }
      } else if (dom.dialog) {
        dom.dialog.focus();
      }
    } catch (err) { /* focus is best effort */ }
  }

  function closeOverlay() {
    if (!isOpen || !dom) return;
    isOpen = false;
    busy = false;
    imageToken++;
    errorKey = '';
    draft = { nickname: '', avatarDataUrl: '' };
    if (dom.input) dom.input.value = '';
    if (dom.nickname) dom.nickname.value = '';
    dom.overlay.hidden = true;
    renderError();
    syncControls();
    var target = lastFocus;
    lastFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      var narrow = window.matchMedia && window.matchMedia('(max-width: 999px)').matches;
      var sidebar = document.getElementById('sidebar');
      if (!narrow || (sidebar && sidebar.classList.contains('open'))) {
        try { target.focus(); } catch (err) { /* ignore */ }
      }
    }
  }

  function handleBack() {
    if (!isOpen) return false;
    closeOverlay();
    return true;
  }

  function handleSave() {
    if (!ctx || !isOpen || busy) return;
    var next = {
      nickname: normalizeNickname(dom.nickname ? dom.nickname.value : ''),
      avatarDataUrl: normalizeAvatar(draft.avatarDataUrl)
    };
    try {
      if (typeof ctx.saveProfile === 'function') ctx.saveProfile(next);
    } catch (err) {
      console.error('profile save failed', err);
      return;
    }
    closeOverlay();
    refresh();
    if (typeof ctx.toast === 'function') {
      try { ctx.toast(T('已保存本地资料。')); } catch (err) { /* ignore */ }
    }
  }

  function handleClear() {
    if (busy || !draft.avatarDataUrl) return;
    draft.avatarDataUrl = '';
    setError('');
    renderDraft();
    if (dom.pickBtn) {
      try { dom.pickBtn.focus(); } catch (err) { /* ignore */ }
    }
  }

  function handleNicknameInput() {
    if (!isOpen || !dom) return;
    draft.nickname = dom.nickname ? dom.nickname.value : '';
    if (dom.preview) {
      renderAvatar(dom.preview, {
        nickname: normalizeNickname(draft.nickname),
        avatarDataUrl: normalizeAvatar(draft.avatarDataUrl)
      });
    }
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (!window.FileReader) { reject(new Error('FileReader unavailable')); return; }
      var reader = new FileReader();
      reader.onload = function () {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Unexpected read result'));
      };
      reader.onerror = function () { reject(reader.error || new Error('Read failed')); };
      reader.onabort = function () { reject(new Error('Read aborted')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(source) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('Image decode failed')); };
      img.src = source;
    });
  }

  function drawAvatar(img, width, height, quality) {
    try {
      var side = Math.min(width, height);
      if (!(side > 0)) return '';
      var sw = Math.max(1, Math.floor(side));
      var sx = Math.floor((width - sw) / 2);
      var sy = Math.floor((height - sw) / 2);
      var canvas = document.createElement('canvas');
      canvas.width = AVATAR_SIZE;
      canvas.height = AVATAR_SIZE;
      var g = canvas.getContext('2d');
      if (!g) return '';
      // Warm paper base so transparent PNG/GIF pixels never turn black in JPEG.
      g.fillStyle = '#FAF7F1';
      g.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
      g.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
      g.drawImage(img, sx, sy, sw, sw, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
      var url = canvas.toDataURL('image/jpeg', quality);
      return typeof url === 'string' && url.indexOf('data:image/jpeg;base64,') === 0 ? url : '';
    } catch (err) {
      return '';
    }
  }

  async function handleFile(file) {
    if (!isOpen || busy || !file) return;
    setError('');
    var type = typeof file.type === 'string' ? file.type.toLowerCase() : '';
    if (!type || type.indexOf('image/') !== 0 || type === 'image/svg+xml') {
      setError('请选择图片文件（JPEG、PNG、WebP、GIF 或 BMP）。');
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      setError('图片太大，请选择小于 25 MB 的图片。');
      return;
    }
    var token = ++imageToken;
    busy = true;
    renderDraft();
    var img;
    try {
      img = await loadImage(await readFileAsDataUrl(file));
    } catch (err) {
      if (isOpen && token === imageToken) {
        busy = false;
        renderDraft();
        setError('无法读取这张图片，请换一张重试。');
      }
      return;
    }
    if (!isOpen || token !== imageToken) return;
    var width = Number(img.naturalWidth || img.width) || 0;
    var height = Number(img.naturalHeight || img.height) || 0;
    if (!width || !height) {
      busy = false;
      renderDraft();
      setError('无法读取这张图片，请换一张重试。');
      return;
    }
    var dataUrl = drawAvatar(img, width, height, AVATAR_QUALITY);
    if (dataUrl && dataUrl.length > MAX_AVATAR_CHARS) {
      dataUrl = drawAvatar(img, width, height, AVATAR_FALLBACK_QUALITY);
    }
    if (!dataUrl || dataUrl.length > MAX_AVATAR_CHARS || !AVATAR_RE.test(dataUrl)) {
      var tooLarge = !!dataUrl && dataUrl.length > MAX_AVATAR_CHARS;
      busy = false;
      renderDraft();
      setError(tooLarge ? '头像图片超过 300 KB，请换一张更简单的图片。' : '无法读取这张图片，请换一张重试。');
      return;
    }
    busy = false;
    draft.avatarDataUrl = dataUrl;
    renderDraft();
  }

  function onFileChange() {
    if (!dom || !dom.input) return;
    var files = dom.input.files;
    var file = files && files[0] ? files[0] : null;
    dom.input.value = '';
    if (file) handleFile(file);
  }

  function init(api) {
    ctx = api || null;
    dom = {
      card: $('profileCard'),
      cardAvatar: $('profileCardAvatar'),
      cardName: $('profileCardName'),
      overlay: $('profileOverlay'),
      dialog: $('profileDialog'),
      preview: $('profileAvatarPreview'),
      pickBtn: $('profilePickAvatar'),
      pickLabel: $('profilePickLabel'),
      pickBusy: $('profilePickBusy'),
      clearBtn: $('profileClearAvatar'),
      input: $('profileAvatarInput'),
      error: $('profileAvatarError'),
      nickname: $('profileNicknameInput'),
      cancelBtn: $('profileCancelBtn'),
      saveBtn: $('profileSaveBtn')
    };
    if (!dom.overlay || !dom.dialog) return;
    if (dom.card) dom.card.addEventListener('click', function () { openOverlay(); });
    if (dom.pickBtn) dom.pickBtn.addEventListener('click', function () {
      if (busy || !dom.input) return;
      dom.input.value = '';
      try { dom.input.click(); } catch (err) { console.error('avatar picker failed', err); }
    });
    if (dom.input) dom.input.addEventListener('change', onFileChange);
    if (dom.clearBtn) dom.clearBtn.addEventListener('click', handleClear);
    if (dom.cancelBtn) dom.cancelBtn.addEventListener('click', function () { closeOverlay(); });
    if (dom.saveBtn) dom.saveBtn.addEventListener('click', handleSave);
    if (dom.nickname) {
      dom.nickname.addEventListener('input', handleNicknameInput);
      dom.nickname.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing) {
          event.preventDefault();
          handleSave();
        }
      });
    }
    dom.overlay.addEventListener('click', function (event) {
      var closer = event.target.closest ? event.target.closest('[data-profile-close]') : null;
      if (closer) closeOverlay();
    });
    document.addEventListener('keydown', onKeydown, true);
    refresh();
  }

  window.QuilldoveProfile = {
    init: init,
    refresh: refresh,
    handleBack: handleBack,
    isOpen: function () { return isOpen; },
    open: openOverlay,
    close: closeOverlay,
    normalizeProfile: normalizeProfile,
    MAX_NICKNAME_CHARS: MAX_NICKNAME_CHARS,
    MAX_AVATAR_CHARS: MAX_AVATAR_CHARS
  };
})();
