/**
 * APEXXCRESTWAY — Client Dashboard Hub (Overview, Listings, My Interests, Editable Profile, KYC Modal & Mobile Drawer)
 * Light high-definition institutional UI — Abuja FCT focus, 2-Level KYC, R2 Avatar Upload, Cross-Device Watchlist.
 */
(() => {
  'use strict';

  const API_ORIGIN = (typeof API_BASE !== 'undefined' && API_BASE)
    ? API_BASE
    : 'https://apexxcrestway-api.apexxcrestway.workers.dev';

  const $id = (id) => document.getElementById(id);

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function getInitials(name, email) {
    const src = String(name || email || 'U').trim();
    const parts = src.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return src.slice(0, 2).toUpperCase();
  }

  function formatDateSafe(raw) {
    if (!raw) return 'Active Member';
    const s = String(raw).trim();
    const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) ? s.replace(' ', 'T') + 'Z' : s;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 'Active Member';
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function formatPrice(ngn, currency = 'NGN', fxRate = 1620) {
    const val = Number(ngn || 0);
    if (currency === 'USD') {
      const usd = Math.round(val / (fxRate || 1620));
      return `$${usd.toLocaleString('en-US')} (approx.)`;
    }
    return `₦${Math.round(val).toLocaleString('en-NG')}`;
  }

  async function hubApi(path, opts = {}) {
    const isForm = opts.body instanceof FormData;
    const res = await fetch(API_ORIGIN + path, {
      method: opts.method || 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: (!isForm && opts.body) ? { 'Content-Type': 'application/json' } : {},
      body: isForm ? opts.body : (opts.body ? JSON.stringify(opts.body) : undefined)
    });
    return res.json();
  }

  let currentUser = null;
  let allListingsCache = [];
  let savedListingIds = new Set();
  let savedListingsObjects = [];
  let activeCorridorChip = 'all';
  let activeFxRate = 1620;
  let draftInterests = [];
  let savedInterestsSnapshot = [];
  let hasUnsavedInterests = false;

  const INTEREST_PILLARS = [
    {
      name: 'Guarded Land / Real Estate',
      desc: 'Screened Abuja FCT plots with AGIS title verification, SURCON survey checks, and escrow protection.'
    },
    {
      name: 'Milestone Construction Escrow',
      desc: 'Tranche-based construction funding released only after verified engineer and drone milestone sign-offs.'
    },
    {
      name: 'Title Verification & Perfection',
      desc: 'C of O, R of O, Deed of Assignment, and Governor\'s Consent screening before committing capital.'
    },
    {
      name: 'Diaspora Investment',
      desc: 'Cross-border NGN/USD funding workflows, remote site visibility, and compliance desk representation.'
    },
    {
      name: 'Commercial & Industrial Land',
      desc: 'High-yield commercial corridors, mixed-use allocations, and institutional due diligence.'
    },
    {
      name: 'Serviced Plots',
      desc: 'Gated residential estates with paved access, drainage, perimeter beacons, and ready infrastructure.'
    }
  ];

  const COUNTRY_CODES = [
    { code: '+234', label: 'Nigeria (+234)' },
    { code: '+44', label: 'United Kingdom (+44)' },
    { code: '+1', label: 'USA / Canada (+1)' },
    { code: '+971', label: 'UAE (+971)' },
    { code: '+49', label: 'Germany (+49)' },
    { code: '+33', label: 'France (+33)' },
    { code: '+27', label: 'South Africa (+27)' },
    { code: '+233', label: 'Ghana (+233)' }
  ];

  /* ==================== 1. HEADER AVATAR & MOBILE DRAWER ==================== */
  function resolveAvatarSrc(url) {
    if (!url) return '';
    return url.startsWith('http') ? url : (API_ORIGIN + url);
  }

  function syncUserHeaderAvatar(user) {
    if (!user) return;
    currentUser = user;
    const btn = $id('userTopAvatarBtn');
    if (btn) {
      const avUrl = resolveAvatarSrc(user.avatarUrl);
      if (avUrl) {
        btn.innerHTML = `<img src="${esc(avUrl)}" alt="" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`;
      } else {
        btn.textContent = getInitials(user.name, user.email || user.gmail);
      }
      btn.title = `${user.name || user.email} — Open Profile`;
    }
    const welcome = $id('overviewWelcome');
    if (welcome && user.name) {
      welcome.textContent = `Welcome back, ${user.name.split(' ')[0]}`;
    }
  }

  function closeMobileDrawer() {
    const sb = document.querySelector('#userShell .user-sidebar');
    const bd = $id('userMobBackdrop');
    if (sb) sb.classList.remove('mob-open');
    if (bd) bd.classList.remove('show');
  }

  function openMobileDrawer() {
    const sb = document.querySelector('#userShell .user-sidebar');
    const bd = $id('userMobBackdrop');
    if (sb) sb.classList.add('mob-open');
    if (bd) bd.classList.add('show');
  }

  function initMobileDrawer() {
    const btn = $id('userMobMenuBtn');
    const bd = $id('userMobBackdrop');
    const closeBtn = $id('userMobCloseBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        const sb = document.querySelector('#userShell .user-sidebar');
        if (sb && sb.classList.contains('mob-open')) closeMobileDrawer();
        else openMobileDrawer();
      });
    }
    if (bd) bd.addEventListener('click', closeMobileDrawer);
    if (closeBtn) closeBtn.addEventListener('click', closeMobileDrawer);
    document.querySelectorAll('#userShell .side-link').forEach((link) => {
      link.addEventListener('click', closeMobileDrawer);
    });
    const avBtn = $id('userTopAvatarBtn');
    if (avBtn) {
      avBtn.addEventListener('click', () => {
        closeMobileDrawer();
        if (typeof window.switchView === 'function') window.switchView('profile');
      });
    }
  }

  /* ==================== 2. DEDICATED 2-LEVEL KYC MODAL ==================== */
  function openKycModal() {
    const modal = $id('kycVerificationModal');
    if (!modal) return;
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }

  function closeKycModal() {
    const modal = $id('kycVerificationModal');
    if (!modal) return;
    modal.style.display = 'none';
    document.body.style.overflow = '';
  }

  window.openKycModal = openKycModal;
  window.closeKycModal = closeKycModal;

  /* ==================== 3. OVERVIEW COMMAND CENTER ==================== */
  async function loadOverviewCommandCenter() {
    try {
      const [sumRes, kycRes] = await Promise.all([
        hubApi('/api/overview/summary').catch(() => null),
        hubApi('/api/kyc/status').catch(() => null)
      ]);

      // Top KYC Banner
      const kycTitle = $id('ovKycBannerTitle');
      const kycDesc = $id('ovKycBannerDesc');
      const kycBtn = $id('ovKycBannerBtn');
      const kycPill = $id('ovKycBannerPill');
      if (kycRes && kycRes.status === 'success') {
        const tier = Math.min(2, Number(kycRes.kycTier || 1));
        const st = String(kycRes.kycStatus || 'unverified').toLowerCase();
        if (tier >= 2 && st === 'verified') {
          if (kycPill) { kycPill.className = 'verdict ok'; kycPill.textContent = 'Level 2 · National ID Verified'; }
          if (kycTitle) kycTitle.textContent = 'Identity Fully Verified (Level 2)';
          if (kycDesc) kycDesc.textContent = 'Your National ID is approved. Full Escrow Funding, Deed Scanning, and Live Build access are unlocked.';
          if (kycBtn) kycBtn.textContent = 'View KYC Record →';
        } else if (st === 'pending') {
          if (kycPill) { kycPill.className = 'verdict warn'; kycPill.textContent = 'Level 2 · Under Desk Review'; }
          if (kycTitle) kycTitle.textContent = 'Level 2 Verification In Review';
          if (kycDesc) kycDesc.textContent = 'Your National ID document is encrypted and under review by our compliance team (typically within 24 hours).';
          if (kycBtn) kycBtn.textContent = 'View / Update Submission →';
        } else {
          if (kycPill) { kycPill.className = 'verdict warn'; kycPill.textContent = 'Level 1 · Email OTP Verified'; }
          if (kycTitle) kycTitle.textContent = 'Complete Level 2 National ID Verification';
          if (kycDesc) kycDesc.textContent = 'Upload your NIN, International Passport, Driver\'s License, PVC, or CAC to unlock Escrow Funding and full deal allocation.';
          if (kycBtn) kycBtn.textContent = 'Complete Level 2 KYC →';
        }
      }

      if (sumRes && sumRes.status === 'success') {
        const k = sumRes.kpis || {};
        const w = sumRes.wallet || {};
        activeFxRate = Number(w.fxUsdToNgn || 1620);

        const ngnBal = Number(w.ngnKobo || 0) / 100;
        const usdBal = Number(w.usdCents || 0) / 100;
        if ($id('ovWalletNgn')) $id('ovWalletNgn').textContent = `₦${ngnBal.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        if ($id('ovWalletUsd')) $id('ovWalletUsd').textContent = `$${usdBal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        if ($id('ovWalletFx')) {
          const fxTag = w.fxIsLive ? 'Live FX' : 'Est. FX';
          $id('ovWalletFx').textContent = `${fxTag}: 1 USD ≈ ₦${Math.round(activeFxRate).toLocaleString('en-NG')}`;
        }

        const escrowNgn = Number(k.activeEscrowTotalKobo || 0) / 100;
        if ($id('ovKpiEscrowVal')) $id('ovKpiEscrowVal').textContent = `₦${Math.round(escrowNgn).toLocaleString('en-NG')}`;
        if ($id('ovKpiEscrowSub')) $id('ovKpiEscrowSub').textContent = `${k.activeEscrowCount || 0} active escrow deal${(k.activeEscrowCount || 0) === 1 ? '' : 's'}`;

        const savedCount = Number(k.savedListingsCount || 0);
        const checksCount = Number(k.deedsCount || 0) + Number(k.gisCount || 0);
        if ($id('ovKpiPropsVal')) $id('ovKpiPropsVal').textContent = `${savedCount} Saved · ${checksCount} Verified`;
        if ($id('ovKpiPropsSub')) $id('ovKpiPropsSub').textContent = `${k.deedsCount || 0} deed scan${(k.deedsCount || 0) === 1 ? '' : 's'}, ${k.gisCount || 0} GIS check${(k.gisCount || 0) === 1 ? '' : 's'}`;

        if ($id('ovKpiBuildVal')) $id('ovKpiBuildVal').textContent = `${k.activeProjectsCount || 0} Active`;
        if ($id('ovKpiBuildSub')) $id('ovKpiBuildSub').textContent = k.activeProjectsCount ? 'Tracked via Live Build Dashboard' : 'Start a build in Milestone Escrow';

        const actWrap = $id('ovRecentActivityList');
        if (actWrap) {
          const items = sumRes.recentActivity || [];
          if (!items.length) {
            actWrap.innerHTML = '<div style="font-size:12.5px; color:#64748b; padding:10px 0;">No scans or site checks yet. Use the Land or Construction Stack above to run your first verification.</div>';
          } else {
            actWrap.innerHTML = items.map((a) => `
              <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 0; border-bottom:1px solid #e2e8f0;">
                <div style="min-width:0;">
                  <div style="font-size:13px; font-weight:700; color:#0b1b30; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(a.title)}</div>
                  <div style="font-size:11.5px; color:#64748b; margin-top:2px;">${esc(a.meta)} · ${esc(formatDateSafe(a.createdAt))}</div>
                </div>
                <button type="button" class="btn-sm ghost" style="padding:4px 10px; height:auto; font-size:11.5px; white-space:nowrap;" onclick="switchView('${esc(a.view)}')">Open →</button>
              </div>
            `).join('');
          }
        }
      }
    } catch (_) { }
  }

  /* ==================== 4. SEARCH & SERVICE LISTINGS (ABUJA FCT) ==================== */
  async function fetchSavedListings() {
    try {
      const res = await hubApi('/api/listings/saved');
      if (res && res.status === 'success') {
        savedListingIds = new Set((res.savedIds || []).map(Number));
        savedListingsObjects = res.listings || [];
      }
    } catch (_) { }
  }

  async function toggleBookmarkListing(listingId, btnEl) {
    if (btnEl) btnEl.disabled = true;
    try {
      const res = await hubApi('/api/listings/saved/toggle', {
        method: 'POST',
        body: { listingId }
      });
      if (res && res.status === 'success') {
        savedListingIds = new Set((res.savedIds || []).map(Number));
        await fetchSavedListings();
        renderMarketplaceGrid();
        renderWatchlistSection();
        loadOverviewCommandCenter();
      }
    } catch (_) { } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }
  window.toggleBookmarkListing = toggleBookmarkListing;

  function openListingDetailModal(listingId) {
    const item = allListingsCache.find(x => Number(x.id) === Number(listingId))
      || savedListingsObjects.find(x => Number(x.id) === Number(listingId));
    if (!item) return;

    const modal = $id('listingDetailModal');
    const body = $id('listingDetailBody');
    if (!modal || !body) return;

    const cur = $id('dashSearchCurrency')?.value || currentUser?.preferredCurrency || 'NGN';
    const isSaved = savedListingIds.has(Number(item.id));
    const badgeLbl = item.verification_badge === 'apexx_verified' ? 'Apexx Verified' : 'Title Checked';
    const photoUrl = item.r2_media_key ? resolveAvatarSrc(`/api/documents/download?key=${encodeURIComponent(item.r2_media_key)}`) : '';

    body.innerHTML = `
      ${photoUrl ? `<div style="margin-bottom:14px; border-radius:10px; overflow:hidden; border:1px solid #e2e8f0; max-height:240px;"><img src="${esc(photoUrl)}" alt="${esc(item.title)}" style="width:100%; height:220px; object-fit:cover; display:block;"></div>` : ''}
      <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px;">
        <span class="verdict ok" style="font-size:11px;">${esc(badgeLbl)}</span>
        <span class="chip light" style="font-size:11px;">Title Screened</span>
        <span class="chip light" style="font-size:11px;">GIS Ready</span>
        <span class="chip light" style="font-size:11px;">Milestone Escrow Ready</span>
      </div>
      <h3 style="margin:0 0 6px; font-size:19px; color:#0b1b30;">${esc(item.title)}</h3>
      <div style="font-size:13px; color:#475569; margin-bottom:12px;">${esc(item.location)}${item.lga ? `, ${esc(item.lga)}` : ''}, FCT Abuja</div>
      <div style="font-size:22px; font-weight:800; color:#1d4ed8; margin-bottom:4px;">${esc(formatPrice(item.price_ngn, cur, activeFxRate))}</div>
      <div style="margin-bottom:14px;">
        <button type="button" onclick="window.closeListingDetailModal(); window.openFeeCalcForListing(${Number(item.price_ngn || 0)})" style="background:none; border:none; padding:0; color:#1d4ed8; font-size:12.5px; font-weight:700; cursor:pointer; text-decoration:underline;">+ Statutory Fees — Estimate Total Cost via Hidden Fee Calculator →</button>
      </div>
      <p style="font-size:13.5px; color:#334155; line-height:1.6; margin:0 0 14px;">${esc(item.description || 'Verified Abuja FCT opportunity screened by APEXXCRESTWAY compliance desk.')}</p>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; font-size:12.5px; margin-bottom:16px; display:grid; gap:6px;">
        <div><b>Title Reference:</b> ${esc(item.title_ref || 'Available on Desk Request')}</div>
        <div><b>SURCON Survey Plan:</b> ${esc(item.survey_plan_ref || 'Verified on File')}</div>
        <div><b>Category:</b> ${esc((item.category || 'land').replace(/_/g, ' ').toUpperCase())}</div>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:8px; margin-bottom:12px;">
        <button type="button" class="btn-sm" onclick="window.closeListingDetailModal(); window.startEscrowForListing('${esc(item.title).replace(/'/g, "\\'")}', ${Number(item.price_ngn || 0)}, '${esc(item.category || 'land')}')">Initiate Milestone Escrow →</button>
        <button type="button" class="btn-sm ghost" onclick="window.closeListingDetailModal(); window.askDeskAboutListing(${Number(item.id)}, '${esc(item.title).replace(/'/g, "\\'")}')">Ask Desk About Listing</button>
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:8px; padding-top:10px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn-sm ghost" style="font-size:11.5px; padding:5px 10px; height:auto;" onclick="window.toggleBookmarkListing(${Number(item.id)}, this)">${isSaved ? 'Saved in Watchlist' : 'Save to My Interests'}</button>
        <button type="button" class="btn-sm ghost" style="font-size:11.5px; padding:5px 10px; height:auto;" onclick="window.closeListingDetailModal(); switchView('deed')">Inspect Title in Deed Scanner →</button>
        <button type="button" class="btn-sm ghost" style="font-size:11.5px; padding:5px 10px; height:auto;" onclick="window.closeListingDetailModal(); switchView('gis')">Verify GIS Coordinates →</button>
        <button type="button" class="btn-sm ghost" style="font-size:11.5px; padding:5px 10px; height:auto;" onclick="window.closeListingDetailModal(); switchView('omonile')">Check Area Safety &amp; Risk →</button>
      </div>
    `;
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }
  window.openListingDetailModal = openListingDetailModal;

  function closeListingDetailModal() {
    const modal = $id('listingDetailModal');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = '';
  }
  window.closeListingDetailModal = closeListingDetailModal;

  window.openFeeCalcForListing = function (priceNgn) {
    if (typeof window.switchView === 'function') window.switchView('fees');
    const inp = $id('feeLandPrice') || $id('sectorAssetValue');
    if (inp && priceNgn) {
      inp.value = Math.round(Number(priceNgn)).toLocaleString('en-NG');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  window.askDeskAboutListing = function (listingId, title) {
    if (typeof window.switchView === 'function') window.switchView('chat');
    setTimeout(() => {
      const inp = $id('dashChatInput');
      if (inp) {
        inp.value = `Hello Desk, I would like due diligence and allocation details for Listing #${listingId}: "${title}".`;
        inp.focus();
      }
    }, 100);
  };

  window.requestCustomSourcing = function (queryText) {
    if (typeof window.switchView === 'function') window.switchView('chat');
    setTimeout(() => {
      const inp = $id('dashChatInput');
      if (inp) {
        inp.value = `Custom Sourcing Request (Abuja FCT): I am looking for a verified plot or construction package matching "${queryText || 'my criteria'}". Please advise available verified options.`;
        inp.focus();
      }
    }, 100);
  };

  function getFilteredListings() {
    const q = ($id('dashSearchQ')?.value || '').trim().toLowerCase();
    const cat = $id('dashSearchCat')?.value || 'all';
    const badge = $id('dashSearchBadge')?.value || 'all';
    const budget = $id('dashSearchBudget')?.value || 'all';
    const titleType = $id('dashSearchTitleType')?.value || 'all';
    const sortBy = $id('dashSearchSort')?.value || 'newest';

    let list = [...allListingsCache];

    if (activeCorridorChip !== 'all') {
      const cLow = activeCorridorChip.toLowerCase();
      list = list.filter(x => `${x.title || ''} ${x.location || ''} ${x.lga || ''}`.toLowerCase().includes(cLow));
    }
    if (q) {
      list = list.filter(x => `${x.title || ''} ${x.location || ''} ${x.lga || ''} ${x.title_ref || ''} ${x.description || ''}`.toLowerCase().includes(q));
    }
    if (cat !== 'all') {
      list = list.filter(x => {
        const c = String(x.category || 'land').toLowerCase();
        if (cat === 'real_estate_sale') return c === 'real_estate_sale' || c === 'real_estate';
        return c === cat;
      });
    }
    if (badge !== 'all') {
      list = list.filter(x => String(x.verification_badge || '').toLowerCase() === badge);
    }
    if (budget !== 'all') {
      list = list.filter(x => {
        const p = Number(x.price_ngn || 0);
        if (budget === 'under30') return p < 30000000;
        if (budget === '30to80') return p >= 30000000 && p <= 80000000;
        if (budget === 'over80') return p > 80000000;
        return true;
      });
    }
    if (titleType !== 'all') {
      const tLow = titleType.toLowerCase();
      list = list.filter(x => `${x.title_ref || ''} ${x.description || ''} ${x.title || ''}`.toLowerCase().includes(tLow));
    }

    if (sortBy === 'price_asc') list.sort((a, b) => Number(a.price_ngn || 0) - Number(b.price_ngn || 0));
    else if (sortBy === 'price_desc') list.sort((a, b) => Number(b.price_ngn || 0) - Number(a.price_ngn || 0));
    else if (sortBy === 'verification') {
      const rank = (v) => v === 'apexx_verified' ? 2 : 1;
      list.sort((a, b) => rank(b.verification_badge) - rank(a.verification_badge));
    } else {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }

  function buildListingCardHtml(item, cur) {
    const isSaved = savedListingIds.has(Number(item.id));
    const badgeLbl = item.verification_badge === 'apexx_verified' ? 'Apexx Verified' : 'Title Checked';
    const photoUrl = item.r2_media_key ? resolveAvatarSrc(`/api/documents/download?key=${encodeURIComponent(item.r2_media_key)}`) : '';
    const safeTitleJs = esc(item.title || '').replace(/'/g, "\\'");

    return `
      <div class="lst-trust-card">
        ${photoUrl
          ? `<div class="lst-card-media"><img src="${esc(photoUrl)}" alt="${esc(item.title)}" loading="lazy"></div>`
          : `<div class="lst-card-media lst-card-media-fallback">
              <div style="font-size:11px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; color:#1d4ed8;">ABUJA FCT · ${esc((item.lga || 'AMAC').toUpperCase())}</div>
              <div style="font-size:13px; font-weight:700; color:#0b1b30; margin-top:4px;">${esc(item.location || 'FCT Abuja')}</div>
            </div>`
        }
        <div class="lst-card-body">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px;">
            <div style="display:flex; flex-wrap:wrap; gap:5px;">
              <span class="verdict ok" style="font-size:10.5px; padding:2px 8px;">${esc(badgeLbl)}</span>
              <span style="font-size:10.5px; font-weight:700; background:#eff6ff; color:#1d4ed8; padding:2px 8px; border-radius:999px;">GIS &amp; Escrow Ready</span>
            </div>
            <button type="button" onclick="window.toggleBookmarkListing(${Number(item.id)}, this)" title="${isSaved ? 'Remove from Watchlist' : 'Save to My Interests Watchlist'}" style="background:${isSaved ? '#0b1b30' : '#f8fafc'}; color:${isSaved ? '#ffffff' : '#334155'}; border:1px solid ${isSaved ? '#0b1b30' : '#cbd5e1'}; border-radius:7px; padding:4px 9px; font-size:11px; font-weight:700; cursor:pointer; white-space:nowrap;">
              ${isSaved ? 'Saved' : 'Save'}
            </button>
          </div>
          <h4 style="margin:0 0 4px; font-size:15.5px; color:#0b1b30; line-height:1.35;">${esc(item.title)}</h4>
          <div style="font-size:12px; color:#64748b; margin-bottom:10px;">${esc(item.location)}${item.lga ? `, ${esc(item.lga)}` : ''}, FCT Abuja</div>
          <div style="font-size:19px; font-weight:800; color:#1d4ed8;">${esc(formatPrice(item.price_ngn, cur, activeFxRate))}</div>
          <button type="button" onclick="window.openFeeCalcForListing(${Number(item.price_ngn || 0)})" style="background:none; border:none; padding:0; margin:3px 0 10px; color:#475569; font-size:11.5px; font-weight:600; cursor:pointer; text-decoration:underline; text-align:left;">+ Statutory Fees — Estimate via Hidden Fee Calculator →</button>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:7px; padding:8px 10px; font-size:11.5px; color:#334155; margin-bottom:12px;">
            <div><b>Title Ref:</b> ${esc(item.title_ref || 'Screened on File')}</div>
            <div style="margin-top:2px;"><b>Survey Plan:</b> ${esc(item.survey_plan_ref || 'SURCON Verified')}</div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:auto;">
            <button type="button" class="btn-sm" style="flex:1; min-width:120px; padding:7px 10px; height:auto; font-size:12px;" onclick="window.startEscrowForListing('${safeTitleJs}', ${Number(item.price_ngn || 0)}, '${esc(item.category || 'land')}')">Start Escrow →</button>
            <button type="button" class="btn-sm ghost" style="padding:7px 10px; height:auto; font-size:12px;" onclick="window.openListingDetailModal(${Number(item.id)})">Details &amp; Checks</button>
            <button type="button" class="btn-sm ghost" style="padding:7px 10px; height:auto; font-size:12px;" onclick="window.askDeskAboutListing(${Number(item.id)}, '${safeTitleJs}')">Ask Desk</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderMarketplaceGrid() {
    const resEl = $id('dashSearchResult');
    const countEl = $id('dashSearchCount');
    if (!resEl) return;

    const cur = $id('dashSearchCurrency')?.value || currentUser?.preferredCurrency || 'NGN';
    const filtered = getFilteredListings();

    if (countEl) {
      countEl.textContent = `Showing ${filtered.length} Verified Abuja FCT Listing${filtered.length === 1 ? '' : 's'}`;
    }

    if (filtered.length) {
      resEl.innerHTML = `<div class="lst-card-grid">${filtered.map(item => buildListingCardHtml(item, cur)).join('')}</div>`;
      return;
    }

    const q = ($id('dashSearchQ')?.value || '').trim();
    const nearby = allListingsCache.slice(0, 2);
    resEl.innerHTML = `
      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:18px; margin-bottom:16px;">
        <div style="font-size:14.5px; font-weight:800; color:#0b1b30; margin-bottom:4px;">No exact match found${q ? ` for "${esc(q)}"` : ''}</div>
        <p style="font-size:12.5px; color:#475569; margin:0 0 12px;">Can't find the exact Abuja FCT plot or construction package you need? Submit a custom sourcing brief to our desk — we verify off-market allocations directly with AGIS before you pay.</p>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn-sm" onclick="window.requestCustomSourcing('${esc(q).replace(/'/g, "\\'")}')">Submit Custom Sourcing Brief →</button>
          <button type="button" class="btn-sm ghost" id="dashZeroResetBtn">Reset All Filters</button>
        </div>
      </div>
      ${nearby.length ? `
        <div style="font-size:12.5px; font-weight:800; color:#0b1b30; margin-bottom:10px;">Nearby Verified Abuja FCT Alternatives</div>
        <div class="lst-card-grid">${nearby.map(item => buildListingCardHtml(item, cur)).join('')}</div>
      ` : ''}
    `;
    const zBtn = $id('dashZeroResetBtn');
    if (zBtn) zBtn.addEventListener('click', resetMarketplaceFilters);
  }

  function resetMarketplaceFilters() {
    activeCorridorChip = 'all';
    if ($id('dashSearchQ')) $id('dashSearchQ').value = '';
    if ($id('dashSearchCat')) $id('dashSearchCat').value = 'all';
    if ($id('dashSearchBadge')) $id('dashSearchBadge').value = 'all';
    if ($id('dashSearchBudget')) $id('dashSearchBudget').value = 'all';
    if ($id('dashSearchTitleType')) $id('dashSearchTitleType').value = 'all';
    if ($id('dashSearchSort')) $id('dashSearchSort').value = 'newest';
    document.querySelectorAll('.lst-corridor-chip').forEach(c => c.classList.toggle('active', c.dataset.corridor === 'all'));
    renderMarketplaceGrid();
  }

  async function loadVerifiedMarketplace() {
    const resEl = $id('dashSearchResult');
    if (resEl && !allListingsCache.length) {
      resEl.innerHTML = '<div style="font-size:13px; color:#64748b; padding:12px 0;">Loading verified Abuja FCT listings...</div>';
    }
    try {
      const [lstRes] = await Promise.all([
        hubApi('/api/listings/search?category=all&badge=all'),
        fetchSavedListings()
      ]);
      if (lstRes && lstRes.status === 'success') {
        allListingsCache = lstRes.listings || [];
      }
      if ($id('dashSearchCurrency') && currentUser?.preferredCurrency) {
        $id('dashSearchCurrency').value = currentUser.preferredCurrency;
      }
      renderMarketplaceGrid();
      renderMatchedListingsForInterests();
      renderWatchlistSection();
    } catch (_) {
      if (resEl) resEl.innerHTML = '<div style="font-size:13px; color:#b91c1c;">Could not load verified listings.</div>';
    }
  }

  /* ==================== 5. MY INTERESTS HUB + MATCHED FEED + WATCHLIST ==================== */
  function normalizeInterest(s) {
    const t = String(s || '').trim();
    if (t.toLowerCase() === 'guarded land / real estate deals') return 'Guarded Land / Real Estate';
    return t;
  }

  function updateInterestsSaveState(savedMsg = '') {
    const statusEl = $id('interestLiveState');
    const saveBtn = $id('saveInterestsBtn');
    if (statusEl) {
      if (savedMsg) {
        statusEl.style.color = '#065f46';
        statusEl.textContent = savedMsg;
      } else if (hasUnsavedInterests) {
        statusEl.style.color = '#b45309';
        statusEl.textContent = 'Unsaved changes — click Save interests to apply';
      } else {
        statusEl.style.color = '#64748b';
        statusEl.textContent = 'All changes saved';
      }
    }
    if (saveBtn) {
      saveBtn.style.opacity = hasUnsavedInterests ? '1' : '0.9';
    }
  }

  function renderMyInterestsHub() {
    const grid = $id('myInterestsGrid');
    const picker = $id('interestPicker');
    if (!grid || !picker) return;

    if (!draftInterests.length) {
      grid.innerHTML = '<div style="font-size:12.5px; color:#b45309; background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 12px;">No interest areas selected. Choose at least one pillar below to personalize your Verified Marketplace and alerts.</div>';
    } else {
      grid.innerHTML = draftInterests.map((tag) => `
        <span class="chip" style="display:inline-flex; align-items:center; gap:6px; background:#0b1b30; color:#ffffff; padding:6px 12px; border-radius:999px; font-size:12px; font-weight:700;">
          ${esc(tag)}
          <button type="button" data-rm-int="${esc(tag)}" style="background:rgba(255,255,255,0.2); border:none; color:#ffffff; border-radius:50%; width:18px; height:18px; line-height:16px; cursor:pointer; font-weight:800; padding:0;">&times;</button>
        </span>
      `).join('');
    }

    picker.innerHTML = `<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px; margin-top:8px;">
      ${INTEREST_PILLARS.map((p) => {
        const isAdded = draftInterests.includes(p.name);
        return `
          <div style="border:1px solid ${isAdded ? '#cbd5e1' : '#dbe3ee'}; background:${isAdded ? '#f8fafc' : '#ffffff'}; border-radius:9px; padding:11px 13px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                <span style="font-size:13px; font-weight:800; color:#0b1b30;">${esc(p.name)}</span>
                ${isAdded
                  ? `<span style="font-size:11px; font-weight:700; color:#065f46; background:#ecfdf5; border:1px solid #a7f3d0; padding:2px 8px; border-radius:999px; white-space:nowrap;">Selected</span>`
                  : `<button type="button" data-add-int="${esc(p.name)}" class="btn-sm ghost" style="padding:3px 9px; height:auto; font-size:11px;">+ Add</button>`
                }
              </div>
              <div style="font-size:11.5px; color:#64748b; margin-top:5px; line-height:1.45;">${esc(p.desc)}</div>
            </div>
          </div>
        `;
      }).join('')}
    </div>`;

    grid.querySelectorAll('[data-rm-int]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-rm-int');
        draftInterests = draftInterests.filter(x => x !== tag);
        hasUnsavedInterests = JSON.stringify([...draftInterests].sort()) !== JSON.stringify([...savedInterestsSnapshot].sort());
        renderMyInterestsHub();
        renderMatchedListingsForInterests();
        updateInterestsSaveState();
      });
    });

    picker.querySelectorAll('[data-add-int]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-add-int');
        if (!draftInterests.includes(tag)) draftInterests.push(tag);
        hasUnsavedInterests = JSON.stringify([...draftInterests].sort()) !== JSON.stringify([...savedInterestsSnapshot].sort());
        renderMyInterestsHub();
        renderMatchedListingsForInterests();
        updateInterestsSaveState();
      });
    });

    const cadSel = $id('interestAlertCadence');
    if (cadSel && currentUser?.alertCadence) {
      cadSel.value = currentUser.alertCadence;
    }
  }

  function renderMatchedListingsForInterests() {
    const wrap = $id('interestsMatchedFeed');
    if (!wrap) return;
    if (!allListingsCache.length) {
      wrap.innerHTML = '<div style="font-size:12.5px; color:#64748b;">Loading matched verified Abuja listings...</div>';
      return;
    }
    const cur = currentUser?.preferredCurrency || 'NGN';
    const wantsConstruction = draftInterests.some(x => x.toLowerCase().includes('construction'));
    const wantsLand = draftInterests.some(x => x.toLowerCase().includes('land') || x.toLowerCase().includes('plot') || x.toLowerCase().includes('title'));

    let matched = allListingsCache.filter((item) => {
      if (wantsConstruction && !wantsLand) return item.category === 'construction';
      if (wantsLand && !wantsConstruction) return item.category !== 'construction';
      return true;
    });
    if (!matched.length) matched = allListingsCache;
    wrap.innerHTML = `<div class="lst-card-grid">${matched.slice(0, 2).map(item => buildListingCardHtml(item, cur)).join('')}</div>`;
  }

  function renderWatchlistSection() {
    const wrap = $id('interestsWatchlistWrap');
    if (!wrap) return;
    if (!savedListingsObjects.length) {
      wrap.innerHTML = '<div style="font-size:12.5px; color:#64748b; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px; padding:14px;">No bookmarked properties yet. Click <b>Save</b> on any verified listing in <button type="button" onclick="switchView(\'search\')" style="background:none; border:none; padding:0; color:#1d4ed8; font-weight:700; cursor:pointer; text-decoration:underline;">Search listings</button> to track it here.</div>';
      return;
    }
    const cur = currentUser?.preferredCurrency || 'NGN';
    wrap.innerHTML = `<div class="lst-card-grid">${savedListingsObjects.map(item => buildListingCardHtml(item, cur)).join('')}</div>`;
  }

  /* ==================== 6. EDITABLE BUYER PROFILE HUB ==================== */
  function splitPhoneCode(rawPhone) {
    const s = String(rawPhone || '').trim();
    for (const c of COUNTRY_CODES) {
      if (s.startsWith(c.code)) {
        return { code: c.code, local: s.slice(c.code.length).trim() };
      }
    }
    return { code: '+234', local: s.replace(/^\+234/, '').trim() };
  }

  function renderEditableProfileHub(user) {
    const u = user || currentUser;
    if (!u) return;
    currentUser = u;
    const container = $id('profileDetails');
    if (!container) return;

    const avUrl = resolveAvatarSrc(u.avatarUrl);
    const joined = formatDateSafe(u.createdAt || u.created_at || u.timestamp);
    const { code: phoneCode, local: phoneLocal } = splitPhoneCode(u.phone);
    const kycTier = Math.min(2, Number(u.kycTier || 1));
    const kycSt = String(u.kycStatus || 'unverified').toLowerCase();
    const kycBadgeText = kycTier >= 2 && kycSt === 'verified'
      ? 'Level 2 · National ID Verified'
      : kycSt === 'pending'
        ? 'Level 2 · Under Compliance Review'
        : 'Level 1 · Email OTP Verified';
    const kycBadgeCls = kycTier >= 2 && kycSt === 'verified' ? 'ok' : 'warn';

    const interests = Array.isArray(u.interests) ? u.interests : [];

    container.innerHTML = `
      <div class="prof-grid-2">
        <!-- LEFT COLUMN: IDENTITY, PHOTO UPLOAD & EDITABLE DETAILS -->
        <div class="prof-col-card">
          <div style="display:flex; align-items:center; gap:14px; padding-bottom:16px; border-bottom:1px solid #e2e8f0; margin-bottom:16px; flex-wrap:wrap;">
            <div id="profAvatarPreview" style="width:68px; height:68px; border-radius:50%; background:#0b1b30; color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:22px; font-weight:800; overflow:hidden; flex-shrink:0; border:2px solid #cbd5e1;">
              ${avUrl ? `<img src="${esc(avUrl)}" alt="" style="width:100%; height:100%; object-fit:cover;">` : esc(getInitials(u.name, u.email || u.gmail))}
            </div>
            <div style="flex:1; min-width:180px;">
              <div style="font-size:17px; font-weight:800; color:#0b1b30;">${esc(u.name || 'APEXXCRESTWAY Member')}</div>
              <div style="font-size:12.5px; color:#475569; margin-top:2px;">${esc(u.email || u.gmail || '')}</div>
              <div style="font-size:11.5px; color:#64748b; margin-top:3px;">Member since <b>${esc(joined)}</b></div>
            </div>
            <div>
              <label for="profAvatarInput" class="btn-sm ghost" style="display:inline-flex; align-items:center; padding:6px 12px; height:auto; font-size:12px; cursor:pointer;">Upload Photo</label>
              <input type="file" id="profAvatarInput" accept="image/png,image/jpeg,image/webp" style="display:none;">
              <div id="profAvatarFileName" style="font-size:11px; color:#1d4ed8; margin-top:4px; text-align:right;"></div>
            </div>
          </div>

          <form id="profEditForm" novalidate>
            <div style="display:grid; gap:12px;">
              <div>
                <label for="profEditName" style="display:block; font-size:12px; font-weight:700; color:#0b1b30; margin-bottom:4px;">Full Name *</label>
                <input type="text" id="profEditName" value="${esc(u.name || '')}" placeholder="Your full legal name" style="width:100%; padding:9px 11px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px;">
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:700; color:#0b1b30; margin-bottom:4px;">Phone Number (WhatsApp / Voice)</label>
                <div style="display:grid; grid-template-columns:145px 1fr; gap:8px;">
                  <select id="profEditPhoneCode" style="padding:9px 8px; border:1px solid #cbd5e1; border-radius:8px; font-size:12.5px; background:#fff;">
                    ${COUNTRY_CODES.map(c => `<option value="${esc(c.code)}" ${c.code === phoneCode ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
                  </select>
                  <input type="tel" id="profEditPhoneLocal" value="${esc(phoneLocal)}" placeholder="803 123 4567" style="width:100%; padding:9px 11px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px;">
                </div>
              </div>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px;">
                <div>
                  <label for="profEditInvestor" style="display:block; font-size:12px; font-weight:700; color:#0b1b30; margin-bottom:4px;">Investor Type</label>
                  <select id="profEditInvestor" style="width:100%; padding:9px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:12.5px; background:#fff;">
                    ${['Individual Buyer', 'Diaspora Investor', 'Developer / Builder', 'Power Players — $100k–$2M', 'Corporate / Institutional', 'Government / Bank Partner'].map(opt => `<option value="${esc(opt)}" ${opt === u.investorType ? 'selected' : ''}>${esc(opt)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label for="profEditResidence" style="display:block; font-size:12px; font-weight:700; color:#0b1b30; margin-bottom:4px;">Country / City of Residence</label>
                  <input type="text" id="profEditResidence" value="${esc(u.residence || '')}" placeholder="e.g. Abuja, Nigeria / London, UK" style="width:100%; padding:9px 11px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px;">
                </div>
              </div>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px;">
                <div>
                  <label for="profEditCurrency" style="display:block; font-size:12px; font-weight:700; color:#0b1b30; margin-bottom:4px;">Preferred Display Currency</label>
                  <select id="profEditCurrency" style="width:100%; padding:9px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:12.5px; background:#fff;">
                    <option value="NGN" ${(u.preferredCurrency || 'NGN') === 'NGN' ? 'selected' : ''}>Nigerian Naira (NGN ₦)</option>
                    <option value="USD" ${u.preferredCurrency === 'USD' ? 'selected' : ''}>US Dollar (USD $ approx.)</option>
                  </select>
                </div>
                <div>
                  <label for="profEditCorridor" style="display:block; font-size:12px; font-weight:700; color:#0b1b30; margin-bottom:4px;">Target Abuja FCT Corridor</label>
                  <select id="profEditCorridor" style="width:100%; padding:9px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:12.5px; background:#fff;">
                    ${['Abuja FCT (All Districts)', 'Guzape', 'Lugbe', 'Maitama II', 'Gwarinpa', 'Katampe Extension', 'Kuje'].map(c => `<option value="${esc(c)}" ${(u.preferredCorridor || 'Abuja FCT (All Districts)') === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding-top:6px;">
                <button type="submit" id="profSaveBtn" class="btn-sm" style="padding:9px 18px; height:auto;">Save Profile Changes</button>
                <span id="profSaveMsg" style="font-size:12px; font-weight:700;"></span>
              </div>
              <div style="font-size:11.5px; color:#64748b;">For security, any profile change sends an automatic confirmation email to you and the APEXXCRESTWAY admin desk.</div>
            </div>
          </form>
        </div>

        <!-- RIGHT COLUMN: KYC STATUS, INTERESTS BRIDGE, SHORTCUTS & SESSION -->
        <div style="display:flex; flex-direction:column; gap:14px;">
          <div class="prof-col-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
              <h4 style="margin:0; font-size:14.5px; color:#0b1b30;">Identity &amp; KYC Readiness</h4>
              <span class="verdict ${kycBadgeCls}" style="font-size:11px;">${esc(kycBadgeText)}</span>
            </div>
            <p style="font-size:12.5px; color:#475569; margin:0 0 12px; line-height:1.5;">Gmail OTP (Level 1) secures your login. Level 2 National ID verification unlocks Escrow Funding, Deed Scanning sign-off, and property allocation.</p>
            <button type="button" class="btn-sm" onclick="window.openKycModal()">${kycTier >= 2 && kycSt === 'verified' ? 'View KYC Record →' : 'Complete / Manage Level 2 KYC →'}</button>
          </div>

          <div class="prof-col-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
              <h4 style="margin:0; font-size:14.5px; color:#0b1b30;">Active Interest Areas</h4>
              <button type="button" onclick="switchView('interests')" style="background:none; border:none; padding:0; color:#1d4ed8; font-size:12px; font-weight:700; cursor:pointer; text-decoration:underline;">Edit Interests →</button>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              ${interests.length
                ? interests.map(i => `<span class="chip light" style="font-size:11.5px;">${esc(i)}</span>`).join('')
                : '<span style="font-size:12px; color:#64748b;">No interest areas selected yet.</span>'}
            </div>
          </div>

          <div class="prof-col-card">
            <h4 style="margin:0 0 10px; font-size:14.5px; color:#0b1b30;">Account Shortcuts &amp; Session</h4>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
              <button type="button" class="btn-sm ghost" style="padding:8px 10px; height:auto; font-size:12px;" onclick="switchView('wallet')">Wallet &amp; FX →</button>
              <button type="button" class="btn-sm ghost" style="padding:8px 10px; height:auto; font-size:12px;" onclick="switchView('chat')">Chat With Desk →</button>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding-top:10px; border-top:1px solid #e2e8f0; gap:8px; flex-wrap:wrap;">
              <div style="font-size:12px; color:#475569;">Sign-in Identity: <b style="color:#065f46;">Gmail OTP Active</b></div>
              <button type="button" class="btn-sm ghost" style="padding:5px 12px; height:auto; font-size:12px; color:#dc2626; border-color:#fecaca;" onclick="document.getElementById('userLogoutBtn')?.click()">Log out</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Bind live avatar file preview
    const fileInp = $id('profAvatarInput');
    if (fileInp) {
      fileInp.addEventListener('change', () => {
        const f = fileInp.files && fileInp.files[0];
        if (!f) return;
        if ($id('profAvatarFileName')) $id('profAvatarFileName').textContent = f.name.slice(0, 24);
        const reader = new FileReader();
        reader.onload = (ev) => {
          const prev = $id('profAvatarPreview');
          if (prev) prev.innerHTML = `<img src="${ev.target.result}" alt="" style="width:100%; height:100%; object-fit:cover;">`;
        };
        reader.readAsDataURL(f);
      });
    }

    // Bind profile save
    const form = $id('profEditForm');
    if (form) {
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const btn = $id('profSaveBtn');
        const msg = $id('profSaveMsg');
        const nameVal = ($id('profEditName')?.value || '').trim();
        const codeVal = $id('profEditPhoneCode')?.value || '+234';
        const localVal = ($id('profEditPhoneLocal')?.value || '').trim();
        const fullPhone = localVal ? `${codeVal} ${localVal}` : '';
        const investorVal = $id('profEditInvestor')?.value || '';
        const resVal = ($id('profEditResidence')?.value || '').trim();
        const curVal = $id('profEditCurrency')?.value || 'NGN';
        const corVal = $id('profEditCorridor')?.value || 'Abuja FCT (All Districts)';

        if (nameVal.length < 2) {
          if (msg) { msg.style.color = '#dc2626'; msg.textContent = 'Please enter your full name (at least 2 characters).'; }
          return;
        }

        const fd = new FormData();
        fd.append('name', nameVal);
        fd.append('phone', fullPhone);
        fd.append('investorType', investorVal);
        fd.append('residence', resVal);
        fd.append('preferredCurrency', curVal);
        fd.append('preferredCorridor', corVal);
        const avatarFile = $id('profAvatarInput')?.files?.[0];
        if (avatarFile) fd.append('avatar', avatarFile);

        if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
        if (msg) { msg.style.color = '#1d4ed8'; msg.textContent = 'Updating profile & sending confirmation emails...'; }

        try {
          const res = await hubApi('/api/profile/update', { method: 'POST', body: fd });
          if (res && res.status === 'success' && res.user) {
            currentUser = res.user;
            if (typeof window.__apexxSyncUserSession === 'function') {
              window.__apexxSyncUserSession(res.user);
            }
            syncUserHeaderAvatar(res.user);
            renderEditableProfileHub(res.user);
            if ($id('dashSearchCurrency')) $id('dashSearchCurrency').value = res.user.preferredCurrency || 'NGN';
            renderMarketplaceGrid();
            const newMsg = $id('profSaveMsg');
            if (newMsg) {
              newMsg.style.color = '#065f46';
              newMsg.textContent = res.changesCount > 0
                ? 'Profile updated — confirmation email sent to you and all admins.'
                : 'Profile is already up to date.';
            }
          } else {
            if (msg) { msg.style.color = '#dc2626'; msg.textContent = res?.message || 'Could not update profile.'; }
          }
        } catch (_) {
          if (msg) { msg.style.color = '#dc2626'; msg.textContent = 'Network error saving profile.'; }
        } finally {
          const b2 = $id('profSaveBtn');
          if (b2) { b2.disabled = false; b2.textContent = 'Save Profile Changes'; }
        }
      });
    }
  }

  /* ==================== 7. WIRE ALL LISTENERS & EXPOSE HOOKS ==================== */
  function bindMarketplaceControls() {
    document.querySelectorAll('.lst-corridor-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        activeCorridorChip = chip.dataset.corridor || 'all';
        document.querySelectorAll('.lst-corridor-chip').forEach(c => c.classList.toggle('active', c === chip));
        renderMarketplaceGrid();
      });
    });

    ['dashSearchQ', 'dashSearchCat', 'dashSearchBadge', 'dashSearchBudget', 'dashSearchTitleType', 'dashSearchCurrency', 'dashSearchSort'].forEach((id) => {
      const el = $id(id);
      if (!el) return;
      el.addEventListener(id === 'dashSearchQ' ? 'input' : 'change', renderMarketplaceGrid);
    });

    const sBtn = $id('dashSearchBtn');
    if (sBtn) sBtn.addEventListener('click', renderMarketplaceGrid);
    const rBtn = $id('dashSearchResetBtn');
    if (rBtn) rBtn.addEventListener('click', resetMarketplaceFilters);

    const cadSel = $id('interestAlertCadence');
    if (cadSel) {
      cadSel.addEventListener('change', async () => {
        const cadMsg = $id('interestCadenceMsg');
        if (cadMsg) { cadMsg.style.color = '#1d4ed8'; cadMsg.textContent = 'Saving...'; }
        try {
          const res = await hubApi('/api/profile/update', {
            method: 'POST',
            body: { alertCadence: cadSel.value }
          });
          if (res && res.status === 'success' && res.user) {
            currentUser = res.user;
            if (cadMsg) { cadMsg.style.color = '#065f46'; cadMsg.textContent = 'Alert preference saved.'; }
            setTimeout(() => { if (cadMsg) cadMsg.textContent = ''; }, 3000);
          }
        } catch (_) {
          if (cadMsg) { cadMsg.style.color = '#dc2626'; cadMsg.textContent = 'Could not save.'; }
        }
      });
    }
  }

  function initDashboardHub() {
    initMobileDrawer();
    bindMarketplaceControls();

    const kycBackdrop = $id('kycVerificationModal');
    if (kycBackdrop) {
      kycBackdrop.addEventListener('click', (e) => {
        if (e.target === kycBackdrop) closeKycModal();
      });
    }
    const lstBackdrop = $id('listingDetailModal');
    if (lstBackdrop) {
      lstBackdrop.addEventListener('click', (e) => {
        if (e.target === lstBackdrop) closeListingDetailModal();
      });
    }

    // Auto-hydrate if user dashboard already opened before dashboard-hub.js finished loading
    if (typeof window.__apexxGetCurrentUser === 'function') {
      const existingUser = window.__apexxGetCurrentUser();
      if (existingUser && !currentUser) {
        window.ApexxDashboardHub.onUserLoaded(existingUser);
      }
    }
  }

  window.ApexxDashboardHub = {
    renderProfile(u) {
      renderEditableProfileHub(u || currentUser);
    },
    onUserLoaded(user) {
      if (!user) return;
      currentUser = user;
      const norm = [...new Set((user.interests || []).map(normalizeInterest).filter(Boolean))];
      draftInterests = [...norm];
      savedInterestsSnapshot = [...norm];
      hasUnsavedInterests = false;
      syncUserHeaderAvatar(user);
      renderMyInterestsHub();
      updateInterestsSaveState();
      renderEditableProfileHub(user);
      loadOverviewCommandCenter();
      loadVerifiedMarketplace();
    },
    onViewSwitch(view) {
      if (view === 'overview') loadOverviewCommandCenter();
      if (view === 'search') loadVerifiedMarketplace();
      if (view === 'interests') {
        renderMyInterestsHub();
        renderMatchedListingsForInterests();
        renderWatchlistSection();
      }
      if (view === 'profile') renderEditableProfileHub(currentUser);
    },
    getDraftInterests() {
      return [...draftInterests];
    },
    markInterestsSaved(savedList) {
      const norm = [...new Set((savedList || []).map(normalizeInterest).filter(Boolean))];
      draftInterests = [...norm];
      savedInterestsSnapshot = [...norm];
      hasUnsavedInterests = false;
      if (currentUser) currentUser.interests = [...norm];
      renderMyInterestsHub();
      renderMatchedListingsForInterests();
      renderEditableProfileHub(currentUser);
      updateInterestsSaveState(`Saved just now (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDashboardHub);
  } else {
    initDashboardHub();
  }
})();
