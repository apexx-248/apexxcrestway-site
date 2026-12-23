/* APEXXCRESTWAY — PWA, Web Push Notifications, System Chime, Last Seen & In-Chat File Viewer */
(function () {
  'use strict';

  const API_ORIGIN = (typeof window.API_BASE === 'string' && window.API_BASE)
    ? window.API_BASE
    : 'https://apexxcrestway-api.apexxcrestway.workers.dev';

  let swReg = null;
  let deferredInstallPrompt = window.__apexxDeferredInstallPrompt || null;
  let audioCtx = null;
  let pollTimer = null;
  let initializedCust = false;
  let initializedAdmin = false;
  let lastCustMaxNotifId = 0;
  let lastCustUnreadChat = 0;
  let lastAdminMaxNotifId = 0;
  let lastAdminUnreadChat = 0;

  const $id = (id) => document.getElementById(id);
  const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  /* ---------- 1. Web Audio System Notification Chime ---------- */
  let audioUnlocked = false;
  function unlockAudio(e) {
    if (audioUnlocked) return;
    if (e && e.isTrusted === false) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().then(() => { audioUnlocked = true; }).catch(() => { });
      } else {
        audioUnlocked = true;
      }
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    } catch (_) { }
  }
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  function isSoundMuted() {
    return localStorage.getItem('apexx_sound_muted') === '1';
  }

  function playApexxNotificationSound(force = false) {
    if (!force && isSoundMuted()) return;
    if (!force && !audioUnlocked) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        if (!force) return;
        audioCtx.resume().catch(() => { });
      }

      const now = audioCtx.currentTime;
      const playTone = (freq, startOffset, duration, peakGain) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };
      // Clean two-note institutional chime (D5 -> A5)
      playTone(587.33, 0.0, 0.16, 0.14);
      playTone(880.00, 0.11, 0.24, 0.16);
    } catch (_) { }
  }
  window.playApexxNotificationSound = playApexxNotificationSound;

  /* ---------- 2. Last Seen Presence Formatter ---------- */
  function parseUtcTimestamp(ts) {
    if (!ts) return null;
    const s = String(ts).trim();
    const iso = s.includes('T') ? (s.endsWith('Z') || /[+-]\d\d:\d\d$/.test(s) ? s : s + 'Z') : s.replace(' ', 'T') + 'Z';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function formatApexxLastSeen(ts, shortMode = false) {
    const d = parseUtcTimestamp(ts);
    if (!d) {
      return { online: false, text: shortMode ? 'Offline' : 'Last seen recently' };
    }
    const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (diffSec <= 120) {
      return { online: true, text: shortMode ? 'Online' : 'Online now' };
    }
    if (diffSec < 3600) {
      const mins = Math.max(1, Math.floor(diffSec / 60));
      return { online: false, text: shortMode ? `${mins}m ago` : `Last seen ${mins}m ago` };
    }
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const isYesterday = d.toDateString() === yest.toDateString();
    const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (sameDay) {
      return { online: false, text: shortMode ? hm : `Last seen today at ${hm}` };
    }
    if (isYesterday) {
      return { online: false, text: shortMode ? 'Yesterday' : `Last seen yesterday at ${hm}` };
    }
    const md = d.toLocaleDateString([], { day: 'numeric', month: 'short' });
    return { online: false, text: shortMode ? md : `Last seen ${md} at ${hm}` };
  }
  window.formatApexxLastSeen = formatApexxLastSeen;

  function updateDeskPresenceHeader(ts) {
    const el = $id('dashChatDeskStatus');
    if (!el) return;
    if (!ts) {
      el.innerHTML = '<span class="dot"></span>Desk active · push alerts enabled';
      return;
    }
    const info = formatApexxLastSeen(ts, false);
    const dotStyle = info.online ? 'background:#10b981;' : 'background:#94a3b8;';
    el.innerHTML = `<span class="dot" style="${dotStyle}"></span>${escH(info.text)}`;
  }
  window.updateDeskPresenceHeader = updateDeskPresenceHeader;

  function updateAdminClientPresenceHeader(ts) {
    const el = $id('adminChatPresenceBar');
    if (!el) return;
    if (!ts) {
      el.innerHTML = '<span class="pres-dot"></span>Client status: No recent activity recorded';
      return;
    }
    const info = formatApexxLastSeen(ts, false);
    el.innerHTML = `<span class="pres-dot ${info.online ? 'online' : ''}"></span>Client status: <strong>${escH(info.text)}</strong>`;
  }
  window.updateAdminClientPresenceHeader = updateAdminClientPresenceHeader;

  /* ---------- 3. PWA Service Worker & Web Push ---------- */
  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return null;
    try {
      swReg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      navigator.serviceWorker.addEventListener('message', (event) => {
        const msg = event.data || {};
        if (msg.type === 'APEXX_PUSH_RECEIVED') {
          playApexxNotificationSound();
          pollNotificationsNow();
        } else if (msg.type === 'APEXX_NOTIFICATION_CLICK') {
          const data = msg.data || {};
          const role = (data.url && String(data.url).startsWith('/admin')) ? 'admin' : 'customer';
          navigateFromNotification({
            kind: data.kind || 'general',
            url: data.url || '',
            title: data.title || '',
            body: data.body || ''
          }, role);
        }
      });
      refreshPushButtonsState();
      return swReg;
    } catch (_) {
      return null;
    }
  }

  const PWA_DISMISS_KEY = 'apexx_pwa_dismissed_at';
  const PWA_DISMISS_DAYS = 7;
  let pwaTimerElapsed = false;

  function isRunningStandalone() {
    try {
      return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    } catch (_) {
      return false;
    }
  }

  function isIosBrowser() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  }

  function isInstallBannerDismissed() {
    try {
      const ts = Number(localStorage.getItem(PWA_DISMISS_KEY) || '0');
      if (!ts) return false;
      return (Date.now() - ts) < (PWA_DISMISS_DAYS * 24 * 60 * 60 * 1000);
    } catch (_) {
      return false;
    }
  }

  function dismissInstallBanner(remember = true) {
    const banner = $id('pwaInstallBanner');
    if (banner) banner.classList.remove('show');
    if (remember) {
      try { localStorage.setItem(PWA_DISMISS_KEY, String(Date.now())); } catch (_) { }
    }
  }

  function showInstallBanner(force = false) {
    if (isRunningStandalone()) return;
    if (!force && isInstallBannerDismissed()) return;
    const banner = $id('pwaInstallBanner');
    if (!banner) return;
    const manual = $id('pwaBannerManualSteps');
    if (manual) {
      manual.classList.remove('show');
      manual.innerHTML = '';
    }
    banner.classList.add('show');
  }

  function showManualInstallSteps() {
    const manual = $id('pwaBannerManualSteps');
    if (!manual) return;
    if (isIosBrowser()) {
      manual.innerHTML = '<b>Install on iPhone / iPad:</b><br>1. Tap the <b>Share</b> button at the bottom of Safari.<br>2. Scroll down and tap <b>Add to Home Screen</b>, then tap <b>Add</b>.';
    } else {
      manual.innerHTML = '<b>Install from your browser menu:</b><br>Open your browser menu (⋮ or address bar install icon) and select <b>Install app</b> or <b>Add to Home screen</b>.';
    }
    manual.classList.add('show');
  }

  function setInstallButtonsVisible(visible) {
    ['userInstallPwaBtn', 'adminInstallPwaBtn'].forEach((id) => {
      const btn = $id(id);
      if (btn) btn.style.display = visible ? 'inline-flex' : 'none';
    });
    const footBtn = $id('footerInstallPwaBtn');
    if (footBtn) footBtn.style.display = isRunningStandalone() ? 'none' : '';
  }

  function syncDeferredPrompt() {
    if (!deferredInstallPrompt && window.__apexxDeferredInstallPrompt) {
      deferredInstallPrompt = window.__apexxDeferredInstallPrompt;
    }
    return deferredInstallPrompt;
  }

  function onInstallPromptReady() {
    syncDeferredPrompt();
    if (!deferredInstallPrompt || isRunningStandalone()) return;
    setInstallButtonsVisible(true);
    if (pwaTimerElapsed && !isInstallBannerDismissed()) {
      showInstallBanner(false);
    }
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    window.__apexxDeferredInstallPrompt = e;
    onInstallPromptReady();
  });

  window.addEventListener('apexx:install-ready', onInstallPromptReady);

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    window.__apexxDeferredInstallPrompt = null;
    dismissInstallBanner(false);
    setInstallButtonsVisible(false);
  });

  async function triggerInstallPwa() {
    if (isRunningStandalone()) return;
    const promptEvent = syncDeferredPrompt();
    if (promptEvent) {
      deferredInstallPrompt = null;
      window.__apexxDeferredInstallPrompt = null;
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice.catch(() => null);
        if (choice && choice.outcome === 'accepted') {
          dismissInstallBanner(false);
          setInstallButtonsVisible(false);
        } else {
          dismissInstallBanner(true);
        }
      } catch (_) {
        dismissInstallBanner(false);
      }
      return;
    }
    // Only iOS Safari requires the manual Add-to-Home-Screen sheet (Apple blocks one-tap web install)
    if (isIosBrowser()) {
      showInstallBanner(true);
      showManualInstallSteps();
    } else {
      dismissInstallBanner(false);
    }
  }
  window.openApexxInstallPrompt = () => {
    if (syncDeferredPrompt()) {
      triggerInstallPwa();
    } else if (isIosBrowser()) {
      showInstallBanner(true);
      showManualInstallSteps();
    }
  };

  function initTimedInstallPrompt() {
    if (isRunningStandalone()) {
      setInstallButtonsVisible(false);
      return;
    }
    syncDeferredPrompt();
    if (deferredInstallPrompt) {
      setInstallButtonsVisible(true);
    }

    $id('pwaBannerInstallBtn')?.addEventListener('click', triggerInstallPwa);
    $id('pwaBannerLaterBtn')?.addEventListener('click', () => dismissInstallBanner(true));
    $id('pwaBannerCloseBtn')?.addEventListener('click', () => dismissInstallBanner(true));
    $id('footerInstallPwaBtn')?.addEventListener('click', () => {
      if (syncDeferredPrompt()) {
        triggerInstallPwa();
      } else if (isIosBrowser()) {
        showInstallBanner(true);
        showManualInstallSteps();
      } else {
        // Hide if app is already installed or browser doesn't support native install
        const footBtn = $id('footerInstallPwaBtn');
        if (footBtn) footBtn.textContent = 'App already installed or use Chrome/Edge';
      }
    });

    // Show smart install prompt after 8 seconds ONLY when native one-click install is ready
    // (so clicking Install App immediately triggers the real browser install dialog — no manual guide)
    setTimeout(() => {
      pwaTimerElapsed = true;
      if (!isRunningStandalone() && !isInstallBannerDismissed() && syncDeferredPrompt()) {
        showInstallBanner(false);
      }
    }, 8000);
  }

  async function syncExistingPushSubscription(role) {
    try {
      if (!swReg || !('PushManager' in window)) return false;
      const sub = await swReg.pushManager.getSubscription();
      if (!sub) return false;
      await fetch(API_ORIGIN + '/api/push/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, subscription: sub.toJSON() })
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function refreshPushButtonsState() {
    let active = false;
    try {
      if (swReg && 'PushManager' in window && Notification.permission === 'granted') {
        const sub = await swReg.pushManager.getSubscription();
        active = !!sub;
      }
    } catch (_) { }
    const alertsReady = active || (('Notification' in window) && Notification.permission === 'granted');
    ['userPushToggleBtn', 'adminPushToggleBtn'].forEach((id) => {
      const btn = $id(id);
      if (!btn) return;
      const controlsWrap = btn.closest('.notif-dd-controls');
      if (controlsWrap) {
        controlsWrap.style.display = (alertsReady && !isSoundMuted()) ? 'none' : 'flex';
      }
      if (!('Notification' in window)) {
        btn.textContent = 'System Alerts Unsupported';
        btn.disabled = true;
      } else if (alertsReady) {
        btn.textContent = 'Background Alerts Active';
        btn.classList.add('active-push');
        btn.style.display = 'none';
      } else if (Notification.permission === 'denied') {
        btn.textContent = 'Alerts Blocked in Browser';
        btn.style.display = '';
      } else {
        btn.textContent = 'Enable Background Alerts';
        btn.classList.remove('active-push');
        btn.style.display = '';
      }
    });
  }

  async function enableBackgroundPush(role) {
    unlockAudio();
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      refreshPushButtonsState();
      return;
    }
    try {
      if (!swReg) await registerServiceWorker();
      if (swReg && 'PushManager' in window) {
        const kResp = await fetch(API_ORIGIN + '/api/push/vapid-public-key', { credentials: 'include' });
        const kData = await kResp.json();
        if (kData.publicKey) {
          let sub = await swReg.pushManager.getSubscription();
          if (!sub) {
            sub = await swReg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(kData.publicKey)
            });
          }
          await fetch(API_ORIGIN + '/api/push/subscribe', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role, subscription: sub.toJSON() })
          });
        }
      }
      playApexxNotificationSound(true);
      if (swReg && swReg.showNotification) {
        swReg.showNotification('APEXXCRESTWAY Alerts Enabled', {
          body: 'You will now receive system notifications and sound alerts even when off this tab.',
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: 'apexx-push-ready'
        });
      }
    } catch (err) {
      console.error('Push subscription error:', err);
    }
    refreshPushButtonsState();
  }

  async function fireLocalSystemNotification(title, body, url, tag) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    // If Web Push subscription is already active, sw.js push handler displays the OS notification
    try {
      if (swReg && 'PushManager' in window) {
        const sub = await swReg.pushManager.getSubscription();
        if (sub) return;
      }
      if (swReg && swReg.showNotification) {
        await swReg.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: tag || 'apexx-local-' + Date.now(),
          data: { url }
        });
      } else {
        new Notification(title, { body, icon: '/icon-192.png', tag });
      }
    } catch (_) { }
  }

  /* ---------- 4. Background Polling & Notification Dropdowns ---------- */
  function extractEmailOrNameFromNotification(n) {
    const combined = `${n.title || ''} ${n.body || ''}`;
    const emailMatch = combined.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch) return emailMatch[0].toLowerCase();
    const dashMatch = String(n.title || '').match(/[—–-]\s*(.+)$/);
    if (dashMatch && dashMatch[1]) return dashMatch[1].trim();
    return '';
  }

  async function navigateFromNotification(n, role) {
    const kind = String(n.kind || 'general').toLowerCase();
    const rawUrl = String(n.url || '');
    const hashIdx = rawUrl.indexOf('#');
    const hashPart = hashIdx >= 0 ? rawUrl.slice(hashIdx + 1) : '';

    if (role === 'admin') {
      if (typeof window.navigate === 'function' && !$id('adminShell')?.classList.contains('authed')) {
        window.navigate('admin');
      }

      // 1. Explicit hash routing: #ops:<tab> or #<clientTab>:<email>
      if (hashPart.startsWith('ops:')) {
        const opsTab = hashPart.slice(4);
        if (window.ApexxAdminDataTools && typeof window.ApexxAdminDataTools.openDataOpsWorkspace === 'function') {
          window.ApexxAdminDataTools.openDataOpsWorkspace(opsTab || 'fees');
          return;
        }
      }
      if (hashPart.includes(':')) {
        const [tabName, encodedTarget] = hashPart.split(':');
        const target = decodeURIComponent(encodedTarget || '');
        if (typeof window.openAdminClientFromNotification === 'function') {
          const opened = await window.openAdminClientFromNotification(target, tabName);
          if (opened) return;
        }
      }

      // 2. Smart fallback for existing notifications using kind + extracted email/name
      const inferredTarget = extractEmailOrNameFromNotification(n);
      if (kind === 'chat') {
        if (inferredTarget && typeof window.openAdminClientFromNotification === 'function') {
          await window.openAdminClientFromNotification(inferredTarget, 'chat');
        }
        return;
      }
      if (kind === 'interests') {
        if (inferredTarget && typeof window.openAdminClientFromNotification === 'function') {
          await window.openAdminClientFromNotification(inferredTarget, 'profile');
        }
        return;
      }
      if (kind === 'kyc') {
        if (window.ApexxAdminDataTools && typeof window.ApexxAdminDataTools.openDataOpsWorkspace === 'function') {
          window.ApexxAdminDataTools.openDataOpsWorkspace('kyc');
        } else if (inferredTarget && typeof window.openAdminClientFromNotification === 'function') {
          await window.openAdminClientFromNotification(inferredTarget, 'profile');
        }
        return;
      }
      if (kind === 'deed') {
        if (inferredTarget && typeof window.openAdminClientFromNotification === 'function') {
          const opened = await window.openAdminClientFromNotification(inferredTarget, 'projects');
          if (opened) return;
        }
        if (window.ApexxAdminDataTools && typeof window.ApexxAdminDataTools.openDataOpsWorkspace === 'function') {
          window.ApexxAdminDataTools.openDataOpsWorkspace('deeds');
        }
        return;
      }
      if (kind === 'listing') {
        if (window.ApexxAdminDataTools && typeof window.ApexxAdminDataTools.openDataOpsWorkspace === 'function') {
          window.ApexxAdminDataTools.openDataOpsWorkspace('listings');
        }
        return;
      }
      if (kind === 'escrow') {
        if (inferredTarget && typeof window.openAdminClientFromNotification === 'function') {
          await window.openAdminClientFromNotification(inferredTarget, 'escrow');
        }
        return;
      }
      if (kind === 'newsletter') {
        if (window.ApexxAdminDataTools && typeof window.ApexxAdminDataTools.openDataOpsWorkspace === 'function') {
          window.ApexxAdminDataTools.openDataOpsWorkspace('newsletter');
        }
        return;
      }
      return;
    }

    // Customer / Client smart routing
    if (typeof window.switchView === 'function') {
      const validViews = new Set(['overview', 'listings', 'interests', 'profile', 'deed', 'gis', 'risk', 'fee', 'escrow', 'build', 'materials', 'wallet', 'chat']);
      if (hashPart && validViews.has(hashPart)) {
        window.switchView(hashPart);
        return;
      }
      if (kind === 'chat') window.switchView('chat');
      else if (kind === 'deed') window.switchView('deed');
      else if (kind === 'escrow') window.switchView('escrow');
      else if (kind === 'kyc') window.switchView('profile');
      else if (kind === 'interests') window.switchView('interests');
      else if (kind === 'listing') window.switchView('listings');
      else window.switchView('overview');
    }
  }

  function renderNotificationList(listEl, items, role) {
    if (!listEl) return;
    if (!items || !items.length) {
      listEl.innerHTML = '<div class="notif-empty">No notifications yet. System and chat updates appear here.</div>';
      return;
    }
    listEl.innerHTML = items.map((n) => {
      const dt = parseUtcTimestamp(n.created_at);
      const when = dt ? dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · ' + dt.toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
      return `<div class="notif-item ${n.is_read ? '' : 'unread'}" role="button" tabindex="0" data-kind="${escH(n.kind)}" data-url="${escH(n.url || '')}" data-title="${escH(n.title || '')}" data-body="${escH(n.body || '')}" style="cursor:pointer;">
        <div class="notif-item-head">
          <strong>${escH(n.title)}</strong>
          <span>${escH(when)}</span>
        </div>
        <div class="notif-item-body">${escH(n.body)}</div>
        <div style="margin-top:5px; font-size:11px; font-weight:700; color:#1d4ed8;">Open &rarr;</div>
      </div>`;
    }).join('');

    listEl.querySelectorAll('.notif-item').forEach((row) => {
      row.addEventListener('click', async () => {
        row.classList.remove('unread');
        closeAllNotifDropdowns();
        await navigateFromNotification({
          kind: row.dataset.kind,
          url: row.dataset.url,
          title: row.dataset.title,
          body: row.dataset.body
        }, role);
      });
    });
  }

  function setBadge(el, count) {
    if (!el) return;
    if (count > 0) {
      el.textContent = count > 99 ? '99+' : String(count);
      el.style.display = 'inline-flex';
    } else {
      el.style.display = 'none';
    }
  }

  async function pollForRole(role) {
    try {
      const resp = await fetch(`${API_ORIGIN}/api/notifications/poll?role=${role}`, {
        credentials: 'include',
        cache: 'no-store'
      });
      if (!resp.ok) return;
      const d = await resp.json();
      if (d.status !== 'success') return;

      const items = d.notifications || [];
      const maxId = items.reduce((m, x) => Math.max(m, Number(x.id || 0)), 0);
      const totalUnread = Number(d.unreadCount || 0);
      const unreadChat = Number(d.unreadChatCount || 0);

      if (role === 'customer') {
        setBadge($id('userNotifBadge'), totalUnread);
        setBadge($id('userSideChatBadge'), unreadChat);
        renderNotificationList($id('userNotifList'), items, 'customer');
        if (d.peerLastSeen) updateDeskPresenceHeader(d.peerLastSeen);

        if (initializedCust && (maxId > lastCustMaxNotifId || unreadChat > lastCustUnreadChat)) {
          playApexxNotificationSound();
          const newest = items[0];
          if (newest && maxId > lastCustMaxNotifId && (document.hidden || newest.kind !== 'chat')) {
            fireLocalSystemNotification(newest.title, newest.body, '/dashboard', 'apexx-cust-' + maxId);
          }
        }
        lastCustMaxNotifId = Math.max(lastCustMaxNotifId, maxId);
        lastCustUnreadChat = unreadChat;
        initializedCust = true;
        syncExistingPushSubscription('customer');
      } else {
        setBadge($id('adminNotifBadge'), totalUnread);
        renderNotificationList($id('adminNotifList'), items, 'admin');

        if (initializedAdmin && (maxId > lastAdminMaxNotifId || unreadChat > lastAdminUnreadChat)) {
          playApexxNotificationSound();
          const newest = items[0];
          if (newest && maxId > lastAdminMaxNotifId && document.hidden) {
            fireLocalSystemNotification(newest.title, newest.body, '/admin', 'apexx-adm-' + maxId);
          }
        }
        lastAdminMaxNotifId = Math.max(lastAdminMaxNotifId, maxId);
        lastAdminUnreadChat = unreadChat;
        initializedAdmin = true;
        syncExistingPushSubscription('admin');
      }
    } catch (_) { }
  }

  async function pollNotificationsNow() {
    const userOpen = $id('userShell')?.classList.contains('open');
    const adminOpen = $id('adminShell')?.classList.contains('authed');
    if (userOpen) await pollForRole('customer');
    if (adminOpen) await pollForRole('admin');
  }
  window.pollApexxNotifications = pollNotificationsNow;

  async function markNotificationsRead(role) {
    try {
      await fetch(API_ORIGIN + '/api/notifications/read', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role })
      });
      if (role === 'customer') setBadge($id('userNotifBadge'), 0);
      else setBadge($id('adminNotifBadge'), 0);
      pollForRole(role);
    } catch (_) { }
  }

  function closeAllNotifDropdowns() {
    ['userNotifDropdown', 'adminNotifDropdown'].forEach((id) => {
      const el = $id(id);
      if (el) el.classList.remove('open');
    });
  }

  function updateSoundBtnLabels() {
    const muted = isSoundMuted();
    ['userSoundToggleBtn', 'adminSoundToggleBtn'].forEach((id) => {
      const b = $id(id);
      if (b) b.textContent = muted ? 'Sound: Off' : 'Sound: On';
    });
  }

  /* ---------- 5. In-Chat Universal File, Image & Document Viewer ---------- */
  function fmtFileSize(bytes) {
    const n = Number(bytes || 0);
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function renderCsvAsTable(csvText) {
    const rows = csvText.split(/\r?\n/).filter((r) => r.trim().length > 0).slice(0, 200);
    if (!rows.length) return '<pre class="chat-preview-pre">(Empty file)</pre>';
    const parseRow = (line) => {
      const out = [];
      let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQ = !inQ;
        else if (ch === ',' && !inQ) { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out;
    };
    const head = parseRow(rows[0]);
    const body = rows.slice(1).map(parseRow);
    return `<div class="chat-csv-wrap"><table class="admin-table"><thead><tr>${head.map((h) => `<th>${escH(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${escH(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  async function openChatAttachmentPreview(fullUrl, fileName, mimeType, sizeBytes) {
    const modal = $id('chatPreviewModal');
    const titleEl = $id('chatPreviewTitle');
    const bodyEl = $id('chatPreviewBody');
    const dlBtn = $id('chatPreviewDownloadBtn');
    if (!modal || !bodyEl) return;

    const name = fileName || 'Attachment';
    const sz = fmtFileSize(sizeBytes);
    if (titleEl) titleEl.textContent = sz ? `${name} (${sz})` : name;
    if (dlBtn) {
      dlBtn.onclick = async () => {
        try {
          const resp = await fetch(fullUrl, { credentials: 'include' });
          const blob = await resp.blob();
          const bUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = bUrl;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(bUrl), 4000);
        } catch (_) {
          window.open(fullUrl, '_blank', 'noopener');
        }
      };
    }

    const lower = name.toLowerCase();
    const mime = (mimeType || '').toLowerCase();
    const isImg = mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|svg|bmp)$/.test(lower);
    const isPdf = mime === 'application/pdf' || /\.pdf$/.test(lower);
    const isText = mime.startsWith('text/') || /\.(txt|csv|json|md|log)$/.test(lower);
    const isOffice = /\.(doc|docx|xls|xlsx|ppt|pptx)$/.test(lower) || mime.includes('officedocument') || mime.includes('msword') || mime.includes('ms-excel');
    const isVideo = mime.startsWith('video/') || /\.(mp4|webm|mov)$/.test(lower);
    const isAudio = mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a)$/.test(lower);

    modal.classList.add('open');

    if (isImg) {
      bodyEl.innerHTML = `<div class="chat-preview-img-stage"><img src="${escH(fullUrl)}" alt="${escH(name)}" id="chatPreviewZoomImg" title="Click to toggle zoom"></div>`;
      const img = $id('chatPreviewZoomImg');
      if (img) img.addEventListener('click', () => img.classList.toggle('zoomed'));
    } else if (isPdf) {
      bodyEl.innerHTML = `<iframe class="chat-preview-iframe" src="${escH(fullUrl)}" title="${escH(name)}"></iframe>`;
    } else if (isVideo) {
      bodyEl.innerHTML = `<div class="chat-preview-img-stage"><video controls autoplay style="max-width:100%; max-height:76vh; border-radius:8px;" src="${escH(fullUrl)}"></video></div>`;
    } else if (isAudio) {
      bodyEl.innerHTML = `<div class="chat-preview-img-stage"><audio controls autoplay src="${escH(fullUrl)}"></audio></div>`;
    } else if (isText) {
      bodyEl.innerHTML = '<div class="chat-preview-loading">Loading document content...</div>';
      try {
        const resp = await fetch(fullUrl, { credentials: 'include' });
        const txt = await resp.text();
        if (/\.csv$/.test(lower) || mime === 'text/csv') {
          bodyEl.innerHTML = renderCsvAsTable(txt);
        } else {
          bodyEl.innerHTML = `<pre class="chat-preview-pre">${escH(txt)}</pre>`;
        }
      } catch (_) {
        bodyEl.innerHTML = `<iframe class="chat-preview-iframe" src="${escH(fullUrl)}" title="${escH(name)}"></iframe>`;
      }
    } else if (isOffice) {
      const officeSrc = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fullUrl)}`;
      const gdocsSrc = `https://docs.google.com/gview?url=${encodeURIComponent(fullUrl)}&embedded=true`;
      bodyEl.innerHTML = `
        <div class="chat-office-bar">
          <span>In-App Document Reader</span>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn-sm ghost" id="officeEngineMs" style="height:28px; padding:0 10px; font-size:11px;">Office Reader</button>
            <button type="button" class="btn-sm ghost" id="officeEngineGd" style="height:28px; padding:0 10px; font-size:11px;">Docs Reader</button>
          </div>
        </div>
        <iframe class="chat-preview-iframe" id="chatOfficeIframe" src="${escH(officeSrc)}" title="${escH(name)}"></iframe>`;
      $id('officeEngineMs')?.addEventListener('click', () => { const f = $id('chatOfficeIframe'); if (f) f.src = officeSrc; });
      $id('officeEngineGd')?.addEventListener('click', () => { const f = $id('chatOfficeIframe'); if (f) f.src = gdocsSrc; });
    } else {
      bodyEl.innerHTML = `<iframe class="chat-preview-iframe" src="${escH(fullUrl)}" title="${escH(name)}"></iframe>`;
    }
  }
  window.openChatAttachmentPreview = openChatAttachmentPreview;

  function closeChatAttachmentPreview() {
    const modal = $id('chatPreviewModal');
    const bodyEl = $id('chatPreviewBody');
    if (modal) modal.classList.remove('open');
    if (bodyEl) bodyEl.innerHTML = '';
  }
  window.closeChatAttachmentPreview = closeChatAttachmentPreview;

  /* ---------- 6. Wire Controls on DOM Ready ---------- */
  function initPwaAndNotifications() {
    registerServiceWorker();
    updateSoundBtnLabels();

    ['userInstallPwaBtn', 'adminInstallPwaBtn'].forEach((id) => {
      $id(id)?.addEventListener('click', triggerInstallPwa);
    });

    $id('userNotifBellBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = $id('userNotifDropdown');
      if (!dd) return;
      const opening = !dd.classList.contains('open');
      closeAllNotifDropdowns();
      if (opening) {
        dd.classList.add('open');
        refreshPushButtonsState();
        markNotificationsRead('customer');
      }
    });

    $id('adminNotifBellBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = $id('adminNotifDropdown');
      if (!dd) return;
      const opening = !dd.classList.contains('open');
      closeAllNotifDropdowns();
      if (opening) {
        dd.classList.add('open');
        refreshPushButtonsState();
        markNotificationsRead('admin');
      }
    });

    $id('userPushToggleBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      enableBackgroundPush('customer');
    });
    $id('adminPushToggleBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      enableBackgroundPush('admin');
    });

    ['userSoundToggleBtn', 'adminSoundToggleBtn'].forEach((id) => {
      $id(id)?.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextMuted = !isSoundMuted();
        localStorage.setItem('apexx_sound_muted', nextMuted ? '1' : '0');
        updateSoundBtnLabels();
        if (!nextMuted) playApexxNotificationSound(true);
      });
    });

    ['userTestSoundBtn', 'adminTestSoundBtn'].forEach((id) => {
      $id(id)?.addEventListener('click', (e) => {
        e.stopPropagation();
        playApexxNotificationSound(true);
      });
    });

    window.addEventListener('click', (e) => {
      if (!e.target.closest('.notif-bell-wrap')) closeAllNotifDropdowns();
    });

    $id('chatPreviewCloseBtn')?.addEventListener('click', closeChatAttachmentPreview);
    $id('chatPreviewModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'chatPreviewModal') closeChatAttachmentPreview();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeChatAttachmentPreview();
    });

    initTimedInstallPrompt();

    pollNotificationsNow();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(pollNotificationsNow, 6000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) pollNotificationsNow();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPwaAndNotifications);
  } else {
    initPwaAndNotifications();
  }
})();
