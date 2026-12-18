/**
 * APEXXCRESTWAY — Phase 2 Admin Data Tools Workspace
 * Provides staff editors for:
 *  - Tool 4: FCT Sector Fee Items (sector_fee_items) & State Fee Schedules
 *  - Tool 7: Supply Chain Materials Price Logging (material_prices)
 *  - Tool 3: Area Risk Profiles & Incident / Disputed Claims Moderation
 */
(() => {
  'use strict';

  const API_ORIGIN = (typeof API_BASE !== 'undefined' && API_BASE)
    ? API_BASE
    : 'https://apexxcrestway-api.apexxcrestway.workers.dev';

  const byId = (id) => document.getElementById(id);

  function escHtml(v) {
    return (v ?? '').toString()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function ngnFmt(n) {
    return '₦' + Math.round(Number(n || 0)).toLocaleString('en-NG');
  }

  function todayIsoDate() {
    return new Date().toISOString().slice(0, 10);
  }

  async function adminApi(path, opts = {}) {
    const res = await fetch(API_ORIGIN + path, {
      method: opts.method || 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    return res.json();
  }

  function openDataOpsWorkspace(initialTab = 'fees') {
    const emptyPrompt = byId('adminEmptyPrompt');
    const clientView = byId('adminClientViewContainer');
    const dataOpsPane = byId('adminDataOpsPane');
    const detailPane = byId('adminActiveClientPane');
    const workspace = byId('adminWorkspace');

    if (emptyPrompt) emptyPrompt.style.display = 'none';
    if (clientView) clientView.style.display = 'none';
    if (dataOpsPane) dataOpsPane.style.display = 'flex';
    if (detailPane) detailPane.style.display = 'flex';
    if (workspace) workspace.classList.add('mobile-detail-active');

    const dropdown = byId('adminSystemDropdown');
    if (dropdown) dropdown.style.display = 'none';

    switchDataOpsTab(initialTab);
  }

  function closeDataOpsWorkspace() {
    const dataOpsPane = byId('adminDataOpsPane');
    const emptyPrompt = byId('adminEmptyPrompt');
    if (dataOpsPane) dataOpsPane.style.display = 'none';
    if (emptyPrompt && (!byId('adminClientViewContainer') || byId('adminClientViewContainer').style.display === 'none')) {
      emptyPrompt.style.display = 'flex';
    }
    const workspace = byId('adminWorkspace');
    if (workspace && window.innerWidth <= 860) {
      workspace.classList.remove('mobile-detail-active');
    }
  }

  function switchDataOpsTab(tab) {
    document.querySelectorAll('.admin-ops-tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.opsTab === tab);
    });
    ['fees', 'materials', 'omonile', 'listings', 'deeds', 'gis', 'kyc', 'compliance'].forEach((t) => {
      const el = byId(`adminOpsTab-${t}`);
      if (el) el.style.display = t === tab ? 'block' : 'none';
    });
    if (tab === 'fees') loadAdminFeeItems();
    if (tab === 'materials') loadAdminMaterialsList();
    if (tab === 'omonile') loadAdminOmonileData();
    if (tab === 'listings') loadAdminListings();
    if (tab === 'deeds') loadAdminDeedScans();
    if (tab === 'gis') loadAdminGisZones();
    if (tab === 'kyc') loadAdminKycQueue();
    if (tab === 'compliance') loadAdminComplianceData();
  }

  // ==================== TOOL 4: ADMIN FEE RATE EDITOR ====================
  async function loadAdminFeeItems() {
    const wrap = byId('adminFeeItemsTableWrap');
    const stateWrap = byId('adminStateFeeTableWrap');
    const sector = byId('adminFeeSectorSelect')?.value || 'land';
    if (!wrap) return;
    wrap.innerHTML = '<div class="admin-empty-state">Loading fee schedule lines...</div>';

    try {
      const [secRes, stateRes] = await Promise.all([
        adminApi(`/api/calculator/sector-items?state=FCT&sector=${encodeURIComponent(sector)}`),
        adminApi('/api/calculator/rates')
      ]);

      const items = secRes.items || [];
      wrap.innerHTML = items.length ? `
        <table class="admin-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Fee Item</th>
              <th>Basis</th>
              <th>Min Rate</th>
              <th>Default Rate</th>
              <th>Max Rate</th>
              <th>Include</th>
              <th>Last Verified</th>
              <th>Save</th>
            </tr>
          </thead>
          <tbody>
            ${items.map((it) => `
              <tr data-fee-id="${it.id}">
                <td><strong>${escHtml(it.item_code)}</strong></td>
                <td style="min-width:180px;">
                  <div style="font-weight:600;">${escHtml(it.fee_item)}</div>
                  <div style="font-size:10.5px; color:#64748b;">${escHtml(it.payer)} · ${escHtml(it.fee_group)}</div>
                </td>
                <td>${escHtml(it.basis)}</td>
                <td><input type="number" step="any" class="adm-in-min" value="${it.min_rate}" style="width:76px; padding:4px 6px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                <td><input type="number" step="any" class="adm-in-def" value="${it.default_rate}" style="width:76px; padding:4px 6px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                <td><input type="number" step="any" class="adm-in-max" value="${it.max_rate}" style="width:76px; padding:4px 6px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                <td style="text-align:center;"><input type="checkbox" class="adm-in-inc" ${it.include_default ? 'checked' : ''}></td>
                <td style="min-width:140px;">
                  <div style="display:flex; gap:4px; align-items:center;">
                    <input type="date" class="adm-in-ver" value="${escHtml(it.last_verified || '')}" style="width:112px; padding:3px 5px; border:1px solid #cbd5e1; border-radius:4px; font-size:11px;">
                    <button type="button" class="adm-stamp-today admin-top-btn" style="padding:3px 6px; font-size:10px; border-color:#cbd5e1; color:#334155;">Today</button>
                  </div>
                </td>
                <td>
                  <button type="button" class="adm-save-sector-fee admin-top-btn" style="padding:4px 10px; font-size:11px; border-color:#1d4ed8; color:#1d4ed8;">Save</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : '<div class="admin-empty-state">No fee items loaded.</div>';

      wrap.querySelectorAll('.adm-stamp-today').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const tr = e.target.closest('tr');
          const verInput = tr.querySelector('.adm-in-ver');
          if (verInput) verInput.value = todayIsoDate();
        });
      });

      wrap.querySelectorAll('.adm-save-sector-fee').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          const tr = e.target.closest('tr');
          const id = parseInt(tr.dataset.feeId, 10);
          const orig = btn.textContent;
          btn.disabled = true;
          btn.textContent = '...';
          try {
            const resp = await adminApi('/api/admin/calculator/sector-item', {
              method: 'POST',
              body: {
                id,
                minRate: parseFloat(tr.querySelector('.adm-in-min').value),
                defaultRate: parseFloat(tr.querySelector('.adm-in-def').value),
                maxRate: parseFloat(tr.querySelector('.adm-in-max').value),
                includeDefault: tr.querySelector('.adm-in-inc').checked,
                lastVerified: tr.querySelector('.adm-in-ver').value
              }
            });
            btn.textContent = resp.status === 'success' ? 'Saved' : 'Error';
            setTimeout(() => { btn.textContent = orig; btn.disabled = false; }, 1600);
          } catch (_) {
            btn.textContent = 'Error';
            setTimeout(() => { btn.textContent = orig; btn.disabled = false; }, 1600);
          }
        });
      });

      if (stateWrap) {
        const rates = stateRes.rates || [];
        stateWrap.innerHTML = rates.length ? `
          <table class="admin-table">
            <thead>
              <tr><th>State</th><th>Agency %</th><th>Legal %</th><th>Survey (₦)</th><th>Stamp %</th><th>Consent %</th><th>CGT %</th><th>Effective</th><th>Save</th></tr>
            </thead>
            <tbody>
              ${rates.map((r) => `
                <tr data-state-name="${escHtml(r.state)}">
                  <td><strong>${escHtml(r.state)}</strong></td>
                  <td><input type="number" step="0.1" class="st-agency" value="${r.agency_fee_pct}" style="width:58px; padding:3px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                  <td><input type="number" step="0.1" class="st-legal" value="${r.legal_fee_pct}" style="width:58px; padding:3px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                  <td><input type="number" step="1000" class="st-survey" value="${r.survey_fee_ngn}" style="width:88px; padding:3px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                  <td><input type="number" step="0.1" class="st-stamp" value="${r.stamp_duty_pct}" style="width:58px; padding:3px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                  <td><input type="number" step="0.1" class="st-consent" value="${r.consent_fee_pct}" style="width:58px; padding:3px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                  <td><input type="number" step="0.1" class="st-cgt" value="${r.capital_gains_pct}" style="width:58px; padding:3px; border:1px solid #cbd5e1; border-radius:4px;"></td>
                  <td style="font-size:11px;">${escHtml((r.effective_date || '').slice(0, 10))}</td>
                  <td><button type="button" class="st-save-btn admin-top-btn" style="padding:3px 9px; font-size:11px; border-color:#1d4ed8; color:#1d4ed8;">Save</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty-state">No state schedules found.</div>';

        stateWrap.querySelectorAll('.st-save-btn').forEach((btn) => {
          btn.addEventListener('click', async (e) => {
            const tr = e.target.closest('tr');
            btn.disabled = true;
            btn.textContent = '...';
            try {
              const resp = await adminApi('/api/admin/calculator/state-schedule', {
                method: 'POST',
                body: {
                  state: tr.dataset.stateName,
                  agencyPct: parseFloat(tr.querySelector('.st-agency').value),
                  legalPct: parseFloat(tr.querySelector('.st-legal').value),
                  surveyNgn: parseFloat(tr.querySelector('.st-survey').value),
                  stampPct: parseFloat(tr.querySelector('.st-stamp').value),
                  consentPct: parseFloat(tr.querySelector('.st-consent').value),
                  cgtPct: parseFloat(tr.querySelector('.st-cgt').value)
                }
              });
              btn.textContent = resp.status === 'success' ? 'Saved' : 'Error';
              setTimeout(() => { btn.textContent = 'Save'; btn.disabled = false; }, 1600);
            } catch (_) {
              btn.textContent = 'Save';
              btn.disabled = false;
            }
          });
        });
      }
    } catch (_) {
      wrap.innerHTML = '<div class="admin-empty-state">Unable to load fee schedules.</div>';
    }
  }

  // ==================== TOOL 7: ADMIN MATERIALS PRICE ENTRY ====================
  async function loadAdminMaterialsList() {
    const wrap = byId('adminMatListWrap');
    if (!wrap) return;
    wrap.innerHTML = '<div class="admin-empty-state">Loading material log...</div>';
    try {
      const res = await adminApi('/api/construction/materials');
      const rows = (res.history || res.materials || []).slice().reverse().slice(0, 30);
      wrap.innerHTML = rows.length ? `
        <table class="admin-table">
          <thead>
            <tr><th>Material</th><th>Category</th><th>Region</th><th>Unit</th><th>Price (₦)</th><th>Source Notes</th><th>Logged Date</th></tr>
          </thead>
          <tbody>
            ${rows.map((m) => `
              <tr>
                <td style="font-weight:600;">${escHtml(m.material)}</td>
                <td><span class="admin-pill-badge badge-role">${escHtml(m.category || 'cement')}</span></td>
                <td>${escHtml(m.region || 'Lagos')}</td>
                <td>${escHtml(m.unit)}</td>
                <td><strong>${ngnFmt(m.price_ngn)}</strong></td>
                <td style="font-size:11px;">${escHtml(m.source_notes || '—')}</td>
                <td style="font-size:11px;">${escHtml((m.recorded_at || '').slice(0, 16))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : '<div class="admin-empty-state">No material price entries yet.</div>';
    } catch (_) {
      wrap.innerHTML = '<div class="admin-empty-state">Unable to load material prices.</div>';
    }
  }

  async function submitAdminMaterialPrice() {
    const msg = byId('adminMatMsg');
    const btn = byId('adminMatSaveBtn');
    const material = byId('adminMatName')?.value.trim();
    const category = byId('adminMatCat')?.value || 'cement';
    const unit = byId('adminMatUnit')?.value.trim();
    const priceNgn = parseFloat((byId('adminMatPrice')?.value || '').replace(/[^0-9.]/g, '')) || 0;
    const region = byId('adminMatRegion')?.value || 'Lagos';
    const sourceNotes = byId('adminMatSource')?.value.trim();

    if (!material || !unit || priceNgn <= 0) {
      if (msg) msg.innerHTML = '<div class="msg-box msg-err">Enter material name, unit, and valid Naira price.</div>';
      return;
    }

    if (btn) { btn.disabled = true; btn.textContent = 'Logging...'; }
    try {
      const res = await adminApi('/api/construction/materials/update', {
        method: 'POST',
        body: { material, category, unit, priceNgn, region, sourceNotes }
      });
      if (res.status === 'success') {
        if (msg) msg.innerHTML = `<div class="msg-box msg-ok">${escHtml(res.message)}</div>`;
        if (byId('adminMatPrice')) byId('adminMatPrice').value = '';
        await loadAdminMaterialsList();
        if (typeof window.loadMaterials === 'function') window.loadMaterials();
      } else {
        if (msg) msg.innerHTML = `<div class="msg-box msg-err">${escHtml(res.message || 'Failed to log price.')}</div>`;
      }
    } catch (_) {
      if (msg) msg.innerHTML = '<div class="msg-box msg-err">Network error logging price.</div>';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Log Material Price'; }
    }
  }

  // ==================== TOOL 3: ADMIN AREA RISK & REPORT DISPUTES ====================
  async function loadAdminOmonileData() {
    const profilesWrap = byId('adminOmoProfilesWrap');
    const reportsWrap = byId('adminOmoReportsWrap');
    if (!profilesWrap || !reportsWrap) return;

    try {
      const res = await adminApi('/api/admin/omonile');
      const profiles = res.profiles || [];
      const reports = res.reports || [];

      profilesWrap.innerHTML = profiles.length ? `
        <table class="admin-table">
          <thead>
            <tr><th>Area</th><th>State / LGA</th><th>Double-Sale</th><th>Youth Risk</th><th>Reports</th><th>Updated</th><th>Action</th></tr>
          </thead>
          <tbody>
            ${profiles.map((p) => `
              <tr>
                <td style="font-weight:700;">${escHtml(p.area)}</td>
                <td>${escHtml(p.state || '—')}${p.lga ? ` / ${escHtml(p.lga)}` : ''}</td>
                <td><span class="admin-pill-badge badge-status">${escHtml((p.double_sale_risk || '—').toUpperCase())}</span></td>
                <td><span class="admin-pill-badge badge-status">${escHtml((p.youth_disruption_risk || '—').toUpperCase())}</span></td>
                <td>${p.reports_count ?? 0}</td>
                <td style="font-size:11px;">${escHtml((p.updated_at || '').slice(0, 10))}</td>
                <td><button type="button" class="adm-omo-edit admin-top-btn" data-area="${escHtml(p.area)}" style="padding:3px 8px; font-size:11px; border-color:#1d4ed8; color:#1d4ed8;">Edit</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : '<div class="admin-empty-state">No area risk profiles recorded yet.</div>';

      profilesWrap.querySelectorAll('.adm-omo-edit').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = profiles.find((x) => x.area === btn.dataset.area);
          if (!item) return;
          if (byId('adminOmoArea')) byId('adminOmoArea').value = item.area || '';
          if (byId('adminOmoState')) byId('adminOmoState').value = item.state || 'FCT';
          if (byId('adminOmoLga')) byId('adminOmoLga').value = item.lga || '';
          if (byId('adminOmoDouble')) byId('adminOmoDouble').value = item.double_sale_risk || 'medium';
          if (byId('adminOmoYouth')) byId('adminOmoYouth').value = item.youth_disruption_risk || 'medium';
          if (byId('adminOmoReps')) byId('adminOmoReps').value = item.community_reps || '';
          if (byId('adminOmoLitigation')) byId('adminOmoLitigation').value = item.litigation_history || '';
          if (byId('adminOmoNotes')) byId('adminOmoNotes').value = item.notes || '';
          if (byId('adminOmoOverallRating')) byId('adminOmoOverallRating').value = item.overall_rating || 'Moderate';
          if (byId('adminOmoAuditDate')) byId('adminOmoAuditDate').value = item.last_audit_date || todayIsoDate();
          if (byId('adminOmoGovtAcq')) byId('adminOmoGovtAcq').value = item.govt_acquisition_status || '';
          if (byId('adminOmoSummary')) byId('adminOmoSummary').value = item.summary || '';
          if (byId('adminOmoHiddenLevies')) byId('adminOmoHiddenLevies').value = item.hidden_levies || '';
          if (byId('adminOmoFlood')) byId('adminOmoFlood').value = item.flood_vulnerability || '';
          if (byId('adminOmoSoil')) byId('adminOmoSoil').value = item.soil_foundation || '';
          if (byId('adminOmoAccess')) byId('adminOmoAccess').value = item.access_security || '';
          if (byId('adminOmoUtilities')) byId('adminOmoUtilities').value = item.utilities_growth || '';
          byId('adminOmoArea')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });

      reportsWrap.innerHTML = reports.length ? `
        <table class="admin-table">
          <thead>
            <tr><th>ID</th><th>Area &amp; Type</th><th>Description / Reporter</th><th>Status</th><th>Moderate</th></tr>
          </thead>
          <tbody>
            ${reports.map((r) => `
              <tr data-report-id="${r.id}">
                <td>#${r.id}</td>
                <td>
                  <div style="font-weight:700;">${escHtml(r.area)}</div>
                  <div style="font-size:11px; color:#64748b;">${escHtml(r.issue_type)}</div>
                </td>
                <td style="max-width:260px;">
                  <div>${escHtml(r.description)}</div>
                  <div style="font-size:10.5px; color:#64748b; margin-top:3px;">${escHtml(r.reporter_email || 'Anonymous')} · ${escHtml((r.created_at || '').slice(0, 10))}</div>
                </td>
                <td><span class="admin-pill-badge badge-status">${escHtml((r.status || 'pending').toUpperCase())}</span></td>
                <td style="display:flex; gap:4px; flex-wrap:wrap;">
                  <button type="button" class="adm-rep-action admin-top-btn" data-st="verified" style="padding:3px 7px; font-size:10.5px; border-color:#047857; color:#047857;">Verify</button>
                  <button type="button" class="adm-rep-action admin-top-btn" data-st="disputed" style="padding:3px 7px; font-size:10.5px; border-color:#1d4ed8; color:#1d4ed8;">Disputed</button>
                  <button type="button" class="adm-rep-action admin-top-btn" data-st="dismissed" style="padding:3px 7px; font-size:10.5px; border-color:#dc2626; color:#dc2626;">Dismiss</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : '<div class="admin-empty-state">No community incident reports or disputes submitted yet.</div>';

      reportsWrap.querySelectorAll('.adm-rep-action').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const tr = btn.closest('tr');
          const id = tr.dataset.reportId;
          const st = btn.dataset.st;
          btn.disabled = true;
          try {
            await adminApi(`/api/admin/omonile-reports/${id}/status`, {
              method: 'POST',
              body: { status: st }
            });
            await loadAdminOmonileData();
          } finally {
            btn.disabled = false;
          }
        });
      });
    } catch (_) {
      profilesWrap.innerHTML = '<div class="admin-empty-state">Unable to load area risk records.</div>';
      reportsWrap.innerHTML = '';
    }
  }

  async function submitAdminOmonileUpsert() {
    const msg = byId('adminOmoMsg');
    const btn = byId('adminOmoSaveBtn');
    const body = {
      area: byId('adminOmoArea')?.value.trim(),
      state: byId('adminOmoState')?.value.trim() || 'FCT',
      lga: byId('adminOmoLga')?.value.trim(),
      doubleSaleRisk: byId('adminOmoDouble')?.value || 'medium',
      youthDisruptionRisk: byId('adminOmoYouth')?.value || 'medium',
      communityReps: byId('adminOmoReps')?.value.trim(),
      litigationHistory: byId('adminOmoLitigation')?.value.trim(),
      notes: byId('adminOmoNotes')?.value.trim(),
      overallRating: byId('adminOmoOverallRating')?.value || 'Moderate',
      lastAuditDate: byId('adminOmoAuditDate')?.value || todayIsoDate(),
      govtAcquisitionStatus: byId('adminOmoGovtAcq')?.value.trim(),
      summary: byId('adminOmoSummary')?.value.trim(),
      hiddenLevies: byId('adminOmoHiddenLevies')?.value.trim(),
      floodVulnerability: byId('adminOmoFlood')?.value.trim(),
      soilFoundation: byId('adminOmoSoil')?.value.trim(),
      accessSecurity: byId('adminOmoAccess')?.value.trim(),
      utilitiesGrowth: byId('adminOmoUtilities')?.value.trim()
    };
    if (!body.area) {
      if (msg) msg.innerHTML = '<div class="msg-box msg-err">Area name is required.</div>';
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
      const res = await adminApi('/api/admin/omonile/upsert', { method: 'POST', body });
      if (res.status === 'success') {
        if (msg) msg.innerHTML = `<div class="msg-box msg-ok">${escHtml(res.message)}</div>`;
        await loadAdminOmonileData();
      } else {
        if (msg) msg.innerHTML = `<div class="msg-box msg-err">${escHtml(res.message || 'Save failed.')}</div>`;
      }
    } catch (_) {
      if (msg) msg.innerHTML = '<div class="msg-box msg-err">Network error saving profile.</div>';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Save Area Profile'; }
    }
  }

  // ==================== TOOL 5: ADMIN VERIFIED LISTINGS MANAGER ====================
  async function loadAdminListings() {
    const wrap = byId('adminListingsTableWrap');
    if (!wrap) return;
    wrap.innerHTML = '<div class="admin-empty-state">Loading marketplace listings...</div>';
    try {
      const res = await adminApi('/api/admin/listings');
      const rows = res.listings || [];
      wrap.innerHTML = rows.length ? `
        <table class="admin-table">
          <thead>
            <tr>
              <th>Property &amp; Location</th>
              <th>Category</th>
              <th>Price</th>
              <th>Badge &amp; Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((l) => `
              <tr data-listing-id="${l.id}">
                <td>
                  <div style="font-weight:700;">${escHtml(l.title)}</div>
                  <div style="font-size:11px; color:#64748b;">${escHtml(l.location_address)}${l.lga ? `, ${escHtml(l.lga)}` : ''} · ${escHtml(l.state || 'FCT Abuja')}</div>
                  ${l.c_of_o_number || l.survey_plan_number ? `<div style="font-size:10.5px; color:#475569; margin-top:2px;">${l.c_of_o_number ? `Title: ${escHtml(l.c_of_o_number)}` : ''}${l.survey_plan_number ? ` · Survey: ${escHtml(l.survey_plan_number)}` : ''}</div>` : ''}
                </td>
                <td><span class="admin-pill-badge badge-role">${escHtml(l.category || 'land')}</span></td>
                <td style="font-weight:700;">${ngnFmt((l.price_kobo || 0) / 100)}</td>
                <td>
                  <select class="adm-lst-badge" style="min-width:130px; margin-bottom:4px;">
                    <option value="apexx_verified" ${l.verification_badge === 'apexx_verified' ? 'selected' : ''}>Apexx Verified</option>
                    <option value="surveyor_inspected" ${l.verification_badge === 'surveyor_inspected' ? 'selected' : ''}>Surveyor Inspected</option>
                    <option value="title_checked" ${l.verification_badge === 'title_checked' ? 'selected' : ''}>Title Checked</option>
                    <option value="unverified" ${l.verification_badge === 'unverified' ? 'selected' : ''}>Unverified</option>
                  </select>
                  <select class="adm-lst-status" style="min-width:130px;">
                    <option value="active" ${l.status === 'active' ? 'selected' : ''}>Active (Live)</option>
                    <option value="pending_review" ${l.status === 'pending_review' ? 'selected' : ''}>Pending Review</option>
                    <option value="sold" ${l.status === 'sold' ? 'selected' : ''}>Sold</option>
                    <option value="rejected" ${l.status === 'rejected' ? 'selected' : ''}>Rejected</option>
                  </select>
                </td>
                <td>
                  <button type="button" class="adm-lst-save admin-top-btn" style="padding:4px 10px; font-size:11px; border-color:#1d4ed8; color:#1d4ed8;">Save</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : '<div class="admin-empty-state">No marketplace listings created yet. Publish your first verified Abuja listing above.</div>';

      wrap.querySelectorAll('.adm-lst-save').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const tr = btn.closest('tr');
          const id = tr.dataset.listingId;
          const verificationBadge = tr.querySelector('.adm-lst-badge')?.value || 'apexx_verified';
          const status = tr.querySelector('.adm-lst-status')?.value || 'active';
          btn.disabled = true;
          btn.textContent = '...';
          try {
            await adminApi(`/api/admin/listings/${id}/verify`, {
              method: 'POST',
              body: { verificationBadge, status }
            });
            btn.textContent = 'Saved';
            if (typeof window.loadMarketplaceListings === 'function') window.loadMarketplaceListings();
            setTimeout(() => { btn.textContent = 'Save'; btn.disabled = false; }, 1000);
          } catch (_) {
            btn.textContent = 'Error';
            btn.disabled = false;
          }
        });
      });
    } catch (_) {
      wrap.innerHTML = '<div class="admin-empty-state">Failed to load listings.</div>';
    }
  }

  async function submitAdminListing() {
    const msg = byId('adminLstMsg');
    const btn = byId('adminLstSaveBtn');
    const body = {
      title: byId('adminLstTitle')?.value.trim(),
      category: byId('adminLstCategory')?.value || 'land',
      priceNgn: byId('adminLstPrice')?.value.trim(),
      location: byId('adminLstLocation')?.value.trim(),
      state: byId('adminLstState')?.value.trim() || 'FCT Abuja',
      lga: byId('adminLstLga')?.value.trim() || 'AMAC',
      cOfONumber: byId('adminLstTitleRef')?.value.trim(),
      surveyPlanNumber: byId('adminLstSurveyRef')?.value.trim(),
      lat: byId('adminLstLat')?.value.trim(),
      lng: byId('adminLstLng')?.value.trim(),
      verificationBadge: byId('adminLstBadge')?.value || 'apexx_verified',
      description: byId('adminLstDesc')?.value.trim(),
      status: 'active'
    };
    if (!body.title || !body.priceNgn || !body.location) {
      if (msg) msg.innerHTML = '<div class="msg-box msg-err">Title, Naira price, and location are required.</div>';
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = 'Publishing...'; }
    try {
      const res = await adminApi('/api/admin/listings/create', { method: 'POST', body });
      if (res.status === 'success') {
        if (msg) msg.innerHTML = `<div class="msg-box msg-ok">${escHtml(res.message)}</div>`;
        ['adminLstTitle', 'adminLstPrice', 'adminLstLocation', 'adminLstTitleRef', 'adminLstSurveyRef', 'adminLstDesc'].forEach(id => {
          if (byId(id)) byId(id).value = '';
        });
        await loadAdminListings();
        if (typeof window.loadMarketplaceListings === 'function') window.loadMarketplaceListings();
      } else {
        if (msg) msg.innerHTML = `<div class="msg-box msg-err">${escHtml(res.message || 'Publish failed.')}</div>`;
      }
    } catch (_) {
      if (msg) msg.innerHTML = '<div class="msg-box msg-err">Network error publishing listing.</div>';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Publish Verified Listing'; }
    }
  }

  // ==================== TOOL 1: ADMIN DEED SCANS COMPLIANCE QUEUE ====================
  async function loadAdminDeedScans() {
    const wrap = byId('adminDeedsTableWrap');
    if (!wrap) return;
    wrap.innerHTML = '<div class="admin-empty-state">Loading title document scans...</div>';
    try {
      const res = await adminApi('/api/admin/deed-scans');
      const rows = res.scans || [];
      wrap.innerHTML = rows.length ? `
        <div style="display:flex; flex-direction:column; gap:12px;">
          ${rows.map((s) => {
            const ef = s.extractedFields || {};
            const vCls = s.verdict === 'clear' ? 'v-clear' : s.verdict === 'high_risk' ? 'v-risk' : 'v-review';
            const fileUrl = s.r2Key ? `${API_ORIGIN}/api/documents/download?key=${encodeURIComponent(s.r2Key)}` : '';
            const details = [
              ef.grantor && ['Grantor', ef.grantor],
              ef.grantee && ['Grantee', ef.grantee],
              (s.regNumber || ef.regNumber) && ['Reg Number', s.regNumber || ef.regNumber],
              ef.surveyPlanNumber && ['Survey Plan', ef.surveyPlanNumber],
              ef.surveyorName && ['Surveyor', ef.surveyorName],
              typeof ef.hasGovernorConsent === 'boolean' && ['Governor\'s Consent', ef.hasGovernorConsent ? 'Detected' : 'Not detected'],
              typeof ef.hasSurconSeal === 'boolean' && ['SURCON Seal', ef.hasSurconSeal ? 'Detected' : 'Not detected'],
              typeof ef.hasBeaconNumbers === 'boolean' && ['Beacon Numbers', ef.hasBeaconNumbers ? 'Detected' : 'Not detected']
            ].filter(Boolean);
            const flagsList = Array.isArray(s.flags) ? s.flags : [];
            return `
              <div data-scan-id="${s.id}" style="background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:13px 15px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
                  <div>
                    <div style="font-size:13.5px; font-weight:800; color:#081830;">${escHtml(s.fileName || s.docType)}</div>
                    <div style="font-size:11.5px; color:#64748b; margin-top:2px;">
                      <b>${escHtml(s.userEmail)}</b> · ${escHtml((s.docType || '').replace(/_/g, ' '))} · ${escHtml((s.createdAt || '').slice(0, 16))}
                      ${ef.aiEngine ? ` · <span style="color:#1d4ed8; font-weight:700;">${escHtml(ef.aiEngine)}</span>` : ''}
                    </div>
                  </div>
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="verdict ${vCls}" style="font-size:10px; padding:3px 9px;">${escHtml((s.verdict || 'review').toUpperCase())} · ${s.riskScore ?? 0}/100</span>
                    ${fileUrl ? `<button type="button" class="adm-deed-preview admin-top-btn" data-url="${escHtml(fileUrl)}" data-name="${escHtml(s.fileName || 'Document')}" data-type="${escHtml(ef.mimeType || '')}" style="padding:4px 9px; font-size:11px; border-color:#1d4ed8; color:#1d4ed8;">Inspect Document</button>` : ''}
                    ${fileUrl ? `<a href="${escHtml(fileUrl)}" target="_blank" class="admin-top-btn" style="padding:4px 9px; font-size:11px; text-decoration:none; color:#334155;">Download</a>` : ''}
                  </div>
                </div>
                ${ef.summary ? `<div style="margin-top:9px; padding:8px 10px; background:#f8fafc; border-left:3px solid #1d4ed8; border-radius:4px; font-size:12px; color:#1e293b; line-height:1.45;"><b>AI Forensic Summary:</b> ${escHtml(ef.summary)}</div>` : ''}
                ${details.length ? `<div style="margin-top:9px; display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:6px 12px; font-size:11.5px; background:#f8fafc; padding:8px 10px; border-radius:6px; border:1px solid #e2e8f0;">
                  ${details.map(([k, v]) => `<div><span style="color:#64748b;">${escHtml(k)}:</span> <b style="color:#081830;">${escHtml(v)}</b></div>`).join('')}
                </div>` : ''}
                ${flagsList.length ? `<div style="margin-top:8px; font-size:11.5px; color:#991b1b; background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:7px 10px;"><b>Flags Detected:</b> ${flagsList.map(f => escHtml(f)).join(' · ')}</div>` : ''}
                <div style="margin-top:10px; padding-top:10px; border-top:1px solid #f1f5f9; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <select class="adm-deed-verdict" style="width:auto; min-width:140px;">
                    <option value="clear" ${s.verdict === 'clear' ? 'selected' : ''}>CLEAR (Verified)</option>
                    <option value="review" ${s.verdict === 'review' ? 'selected' : ''}>REVIEW (Manual Check)</option>
                    <option value="high_risk" ${s.verdict === 'high_risk' ? 'selected' : ''}>HIGH RISK (Flagged)</option>
                  </select>
                  <input type="text" class="adm-deed-note" value="${escHtml(s.reviewNotes || '')}" placeholder="Compliance desk note for client..." style="flex:1; min-width:190px;">
                  <button type="button" class="adm-deed-save admin-top-btn" style="padding:5px 12px; font-size:11.5px; background:#081830; color:#fff; border-color:#081830;">Save &amp; Notify</button>
                  ${s.reviewedBy ? `<span style="font-size:10.5px; color:#065f46;">Reviewed by ${escHtml(s.reviewedBy)}</span>` : ''}
                </div>
              </div>`;
          }).join('')}
        </div>
      ` : '<div class="admin-empty-state">No title documents scanned yet.</div>';

      wrap.querySelectorAll('.adm-deed-preview').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof window.openChatAttachmentPreview === 'function') {
            window.openChatAttachmentPreview(btn.dataset.url, btn.dataset.name, btn.dataset.type || '', 0);
          } else {
            window.open(btn.dataset.url, '_blank');
          }
        });
      });

      wrap.querySelectorAll('.adm-deed-save').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const card = btn.closest('[data-scan-id]');
          const id = card.dataset.scanId;
          const verdict = card.querySelector('.adm-deed-verdict')?.value || 'review';
          const reviewNotes = card.querySelector('.adm-deed-note')?.value.trim() || '';
          btn.disabled = true;
          btn.textContent = '...';
          try {
            await adminApi(`/api/admin/deed-scans/${id}/review`, {
              method: 'POST',
              body: { verdict, reviewNotes }
            });
            btn.textContent = 'Notified';
            setTimeout(() => loadAdminDeedScans(), 900);
          } catch (_) {
            btn.textContent = 'Error';
            btn.disabled = false;
          }
        });
      });
    } catch (_) {
      wrap.innerHTML = '<div class="admin-empty-state">Failed to load deed scans.</div>';
    }
  }

  // ==================== TOOL 2: ADMIN GIS ACQUISITION ZONES MANAGER ====================
  async function loadAdminGisZones() {
    const zWrap = byId('adminGisZonesTableWrap');
    const cWrap = byId('adminGisChecksTableWrap');
    if (!zWrap) return;
    zWrap.innerHTML = '<div class="admin-empty-state">Loading GIS acquisition zones...</div>';
    try {
      const res = await adminApi('/api/admin/gis-zones');
      const zones = res.zones || [];
      const checks = res.checks || [];

      zWrap.innerHTML = zones.length ? `
        <table class="admin-table">
          <thead>
            <tr><th>Zone Name &amp; State</th><th>Type</th><th>Lat / Lng Bounds</th><th>UTM</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${zones.map((z) => `
              <tr>
                <td>
                  <div style="font-weight:700;">${escHtml(z.name)}</div>
                  <div style="font-size:11px; color:#64748b;">${escHtml(z.state || 'Abuja')}</div>
                </td>
                <td><span class="admin-pill-badge badge-status">${escHtml(z.zone_type)}</span></td>
                <td style="font-family:var(--mono); font-size:11px;">Lat ${Number(z.min_lat).toFixed(4)}–${Number(z.max_lat).toFixed(4)}<br>Lng ${Number(z.min_lng).toFixed(4)}–${Number(z.max_lng).toFixed(4)}</td>
                <td>${escHtml(z.utm_zone || 32)}N</td>
                <td style="display:flex; gap:5px; flex-wrap:wrap;">
                  <button type="button" class="adm-gis-edit admin-top-btn" data-id="${z.id}" style="padding:3px 8px; font-size:11px; border-color:#1d4ed8; color:#1d4ed8;">Edit</button>
                  <button type="button" class="adm-gis-del admin-top-btn" data-id="${z.id}" style="padding:3px 8px; font-size:11px; border-color:#dc2626; color:#dc2626;">Delete</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : '<div class="admin-empty-state">No GIS zones configured yet.</div>';

      zWrap.querySelectorAll('.adm-gis-edit').forEach((btn) => {
        btn.addEventListener('click', () => {
          const z = zones.find(x => String(x.id) === btn.dataset.id);
          if (!z) return;
          if (byId('adminGisId')) byId('adminGisId').value = String(z.id);
          if (byId('adminGisName')) byId('adminGisName').value = z.name || '';
          if (byId('adminGisState')) byId('adminGisState').value = z.state || 'Abuja';
          if (byId('adminGisType')) byId('adminGisType').value = z.zone_type || 'committed_acquisition';
          if (byId('adminGisMinLat')) byId('adminGisMinLat').value = z.min_lat ?? '';
          if (byId('adminGisMaxLat')) byId('adminGisMaxLat').value = z.max_lat ?? '';
          if (byId('adminGisMinLng')) byId('adminGisMinLng').value = z.min_lng ?? '';
          if (byId('adminGisMaxLng')) byId('adminGisMaxLng').value = z.max_lng ?? '';
          if (byId('adminGisUtm')) byId('adminGisUtm').value = String(z.utm_zone || 32);
          byId('adminGisName')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });

      zWrap.querySelectorAll('.adm-gis-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Delete this GIS boundary zone?')) return;
          btn.disabled = true;
          try {
            await fetch(`${API_ORIGIN}/api/admin/gis-zones/${btn.dataset.id}`, { method: 'DELETE', credentials: 'include' });
            await loadAdminGisZones();
          } finally {
            btn.disabled = false;
          }
        });
      });

      if (cWrap) {
        cWrap.innerHTML = checks.length ? `
          <table class="admin-table">
            <thead>
              <tr><th>User</th><th>Converted WGS-84</th><th>Matched Zone / Status</th><th>Date</th></tr>
            </thead>
            <tbody>
              ${checks.map((c) => `
                <tr>
                  <td style="font-size:11.5px;">${escHtml(c.user_email || 'Guest')}</td>
                  <td style="font-family:var(--mono); font-size:11px;">${Number(c.converted_lat || 0).toFixed(5)}, ${Number(c.converted_lng || 0).toFixed(5)}</td>
                  <td><span class="admin-pill-badge badge-role">${escHtml(c.matched_zone || c.zone_type || 'uncommitted')}</span></td>
                  <td style="font-size:11px;">${escHtml((c.created_at || '').slice(0, 16))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty-state">No user coordinate checks recorded yet.</div>';
      }
    } catch (_) {
      zWrap.innerHTML = '<div class="admin-empty-state">Failed to load GIS zones.</div>';
    }
  }

  async function submitAdminGisZone() {
    const msg = byId('adminGisMsg');
    const btn = byId('adminGisSaveBtn');
    const body = {
      id: parseInt(byId('adminGisId')?.value || '0', 10) || 0,
      name: byId('adminGisName')?.value.trim(),
      state: byId('adminGisState')?.value.trim() || 'Abuja',
      zoneType: byId('adminGisType')?.value || 'committed_acquisition',
      minLat: byId('adminGisMinLat')?.value.trim(),
      maxLat: byId('adminGisMaxLat')?.value.trim(),
      minLng: byId('adminGisMinLng')?.value.trim(),
      maxLng: byId('adminGisMaxLng')?.value.trim(),
      utmZone: byId('adminGisUtm')?.value || '32'
    };
    if (!body.name || !body.minLat || !body.maxLat || !body.minLng || !body.maxLng) {
      if (msg) msg.innerHTML = '<div class="msg-box msg-err">Zone name and all 4 lat/lng bounding coordinates are required.</div>';
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
      const res = await adminApi('/api/admin/gis-zones/upsert', { method: 'POST', body });
      if (res.status === 'success') {
        if (msg) msg.innerHTML = `<div class="msg-box msg-ok">${escHtml(res.message)}</div>`;
        if (byId('adminGisId')) byId('adminGisId').value = '';
        await loadAdminGisZones();
      } else {
        if (msg) msg.innerHTML = `<div class="msg-box msg-err">${escHtml(res.message || 'Save failed.')}</div>`;
      }
    } catch (_) {
      if (msg) msg.innerHTML = '<div class="msg-box msg-err">Network error saving GIS zone.</div>';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Save GIS Zone'; }
    }
  }

  // ==================== PHASE 4: MANUAL ADMIN KYC VERIFICATION QUEUE ====================
  async function loadAdminKycQueue() {
    const wrap = byId('adminKycQueueWrap');
    if (!wrap) return;
    wrap.innerHTML = '<div class="admin-empty-state">Loading KYC submissions...</div>';
    try {
      const res = await adminApi('/api/admin/kyc-queue');
      const rows = res.queue || [];
      wrap.innerHTML = rows.length ? `
        <table class="admin-table">
          <thead>
            <tr>
              <th>User</th>
              <th>ID Document &amp; Reference</th>
              <th>Status &amp; Tier</th>
              <th>Compliance Decision</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((u) => {
        const st = (u.kyc_status || 'unverified').toLowerCase();
        const stCls = st === 'verified' ? 'v-clear' : st === 'rejected' ? 'v-risk' : 'v-review';
        const docUrl = u.kyc_doc_r2_key ? `${API_ORIGIN}/api/documents/download?key=${encodeURIComponent(u.kyc_doc_r2_key)}` : '';
        const docName = u.kyc_doc_r2_key ? u.kyc_doc_r2_key.split('/').pop() : 'ID_Document';
        return `
                <tr data-kyc-email="${escHtml(u.email)}">
                  <td>
                    <div style="font-weight:700;">${escHtml(u.name || u.email)}</div>
                    <div style="font-size:11px; color:#64748b;">${escHtml(u.email)}</div>
                  </td>
                  <td>
                    <div style="font-weight:600; font-size:12px;">${escHtml(u.kyc_doc_type || 'ID Document')}</div>
                    <div style="font-family:var(--mono); font-size:11px; color:#334155;">Ref: ${escHtml(u.kyc_id_ref || '—')}</div>
                    ${docUrl ? `<button type="button" class="adm-kyc-preview admin-top-btn" data-url="${escHtml(docUrl)}" data-name="${escHtml(docName)}" style="margin-top:5px; padding:3px 9px; font-size:11px; border-color:#1d4ed8; color:#1d4ed8;">Inspect Uploaded ID</button>` : '<span style="font-size:11px; color:#94a3b8;">No file uploaded</span>'}
                  </td>
                  <td>
                    <span class="verdict ${stCls}" style="font-size:10px; padding:3px 8px;">${escHtml(st.toUpperCase())}</span>
                    <div style="margin-top:5px;">
                      <select class="adm-kyc-tier" style="min-width:105px;">
                        <option value="1" ${Number(u.kyc_tier) === 1 ? 'selected' : ''}>Tier 1</option>
                        <option value="2" ${Number(u.kyc_tier) === 2 || !u.kyc_tier ? 'selected' : ''}>Tier 2 (Verified)</option>
                        <option value="3" ${Number(u.kyc_tier) === 3 ? 'selected' : ''}>Tier 3 (Full KYC)</option>
                      </select>
                    </div>
                  </td>
                  <td>
                    <input type="text" class="adm-kyc-note" value="${escHtml(u.kyc_notes || '')}" placeholder="Verification note (optional)..." style="min-width:170px; margin-bottom:6px;">
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                      <button type="button" class="adm-kyc-act admin-top-btn" data-st="verified" style="padding:4px 10px; font-size:11px; background:#065f46; color:#fff; border-color:#065f46;">Verify User</button>
                      <button type="button" class="adm-kyc-act admin-top-btn" data-st="rejected" style="padding:4px 10px; font-size:11px; border-color:#dc2626; color:#dc2626;">Reject</button>
                    </div>
                  </td>
                </tr>`;
      }).join('')}
          </tbody>
        </table>
      ` : '<div class="admin-empty-state">No KYC documents submitted yet. When a user uploads their NIN or Passport, it will appear here for your manual approval.</div>';

      wrap.querySelectorAll('.adm-kyc-preview').forEach((btn) => {
        btn.addEventListener('click', () => {
          const url = btn.dataset.url;
          const name = btn.dataset.name || 'KYC_Document';
          if (typeof window.openChatAttachmentPreview === 'function') {
            window.openChatAttachmentPreview(url, name, '', 0);
          } else {
            window.open(url, '_blank');
          }
        });
      });

      wrap.querySelectorAll('.adm-kyc-act').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const tr = btn.closest('tr');
          const email = tr.dataset.kycEmail;
          const kycStatus = btn.dataset.st;
          let kycTier = parseInt(tr.querySelector('.adm-kyc-tier')?.value || '2', 10);
          if (kycStatus === 'verified' && kycTier < 2) kycTier = 2;
          const kycNotes = tr.querySelector('.adm-kyc-note')?.value.trim() || '';
          btn.disabled = true;
          btn.textContent = '...';
          try {
            await adminApi('/api/admin/kyc-tier', {
              method: 'POST',
              body: { email, kycTier, kycStatus, kycNotes }
            });
            await loadAdminKycQueue();
          } catch (_) {
            btn.textContent = 'Error';
            btn.disabled = false;
          }
        });
      });
    } catch (_) {
      wrap.innerHTML = '<div class="admin-empty-state">Failed to load KYC queue.</div>';
    }
  }

  // ==================== PHASE 4: API & COMPLIANCE READINESS ====================
  async function loadAdminComplianceData() {
    const intWrap = byId('adminIntegrationsWrap');
    const logWrap = byId('adminAuditLogsWrap');
    if (intWrap) intWrap.innerHTML = '<div class="admin-empty-state">Checking integration readiness...</div>';
    if (logWrap) logWrap.innerHTML = '<div class="admin-empty-state">Loading audit logs...</div>';

    try {
      const [intRes, logRes] = await Promise.all([
        adminApi('/api/admin/integrations'),
        adminApi('/api/admin/audit-logs')
      ]);

      const items = intRes.integrations || [];
      if (intWrap) {
        intWrap.innerHTML = items.length ? `
          <table class="admin-table">
            <thead>
              <tr>
                <th>Integration</th>
                <th>Expected Cloudflare Secret / Var</th>
                <th>Status</th>
                <th>Current Mode</th>
              </tr>
            </thead>
            <tbody>
              ${items.map((it) => `
                <tr>
                  <td style="font-weight:700;">${escHtml(it.label)}</td>
                  <td style="font-family:var(--mono); font-size:11.5px;">${escHtml(it.envVar)}</td>
                  <td><span class="verdict ${it.configured ? 'v-clear' : 'v-review'}" style="font-size:10.5px; padding:3px 9px;">${it.configured ? 'CONFIGURED' : 'AWAITING KEY'}</span></td>
                  <td>${escHtml(it.mode)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty-state">No integrations reported.</div>';
      }

      const logs = logRes.logs || [];
      if (logWrap) {
        logWrap.innerHTML = logs.length ? `
          <table class="admin-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              ${logs.map((l) => `
                <tr>
                  <td style="font-size:11px; white-space:nowrap;">${escHtml((l.created_at || '').slice(0, 19).replace('T', ' '))}</td>
                  <td style="font-size:11.5px;">${escHtml(l.actor_email)}</td>
                  <td><span class="admin-pill-badge badge-role">${escHtml(l.action)}</span></td>
                  <td style="font-size:11.5px;">${escHtml(l.entity_type)}${l.entity_id ? ` #${escHtml(l.entity_id)}` : ''}</td>
                  <td style="font-size:11px; max-width:260px; overflow:hidden; text-overflow:ellipsis;">${escHtml(l.details || '{}')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty-state">No audit logs recorded yet.</div>';
      }
    } catch (_) {
      if (intWrap) intWrap.innerHTML = '<div class="admin-empty-state">Failed to load integration status.</div>';
      if (logWrap) logWrap.innerHTML = '<div class="admin-empty-state">Failed to load audit logs.</div>';
    }
  }

  function initAdminDataTools() {
    const openFeesBtn = byId('adminOpenOpsFeesBtn');
    const openMatBtn = byId('adminOpenOpsMaterialsBtn');
    const openOmoBtn = byId('adminOpenOpsOmonileBtn');
    const openLstBtn = byId('adminOpenOpsListingsBtn');
    const openDeedsBtn = byId('adminOpenOpsDeedsBtn');
    const openGisBtn = byId('adminOpenOpsGisBtn');
    const openKycBtn = byId('adminOpenOpsKycBtn');
    const openCompBtn = byId('adminOpenOpsComplianceBtn');
    const backBtn = byId('adminDataOpsBackBtn');

    if (openFeesBtn) openFeesBtn.addEventListener('click', () => openDataOpsWorkspace('fees'));
    if (openMatBtn) openMatBtn.addEventListener('click', () => openDataOpsWorkspace('materials'));
    if (openOmoBtn) openOmoBtn.addEventListener('click', () => openDataOpsWorkspace('omonile'));
    if (openLstBtn) openLstBtn.addEventListener('click', () => openDataOpsWorkspace('listings'));
    if (openDeedsBtn) openDeedsBtn.addEventListener('click', () => openDataOpsWorkspace('deeds'));
    if (openGisBtn) openGisBtn.addEventListener('click', () => openDataOpsWorkspace('gis'));
    if (openKycBtn) openKycBtn.addEventListener('click', () => openDataOpsWorkspace('kyc'));
    if (openCompBtn) openCompBtn.addEventListener('click', () => openDataOpsWorkspace('compliance'));
    if (backBtn) backBtn.addEventListener('click', closeDataOpsWorkspace);
    if (byId('adminRefreshKycQueueBtn')) {
      byId('adminRefreshKycQueueBtn').addEventListener('click', loadAdminKycQueue);
    }

    if (byId('adminLstSaveBtn')) {
      byId('adminLstSaveBtn').addEventListener('click', submitAdminListing);
    }
    if (byId('adminGisSaveBtn')) {
      byId('adminGisSaveBtn').addEventListener('click', submitAdminGisZone);
    }
    if (byId('adminGisClearBtn')) {
      byId('adminGisClearBtn').addEventListener('click', () => {
        ['adminGisId', 'adminGisName', 'adminGisMinLat', 'adminGisMaxLat', 'adminGisMinLng', 'adminGisMaxLng'].forEach(id => {
          if (byId(id)) byId(id).value = '';
        });
      });
    }

    if (byId('adminRefreshComplianceBtn')) {
      byId('adminRefreshComplianceBtn').addEventListener('click', loadAdminComplianceData);
    }

    document.querySelectorAll('.admin-ops-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchDataOpsTab(btn.dataset.opsTab));
    });

    if (byId('adminFeeSectorSelect')) {
      byId('adminFeeSectorSelect').addEventListener('change', loadAdminFeeItems);
    }
    if (byId('adminMatSaveBtn')) {
      byId('adminMatSaveBtn').addEventListener('click', submitAdminMaterialPrice);
    }
    if (byId('adminOmoSaveBtn')) {
      byId('adminOmoSaveBtn').addEventListener('click', submitAdminOmonileUpsert);
    }
  }

  window.ApexxAdminDataTools = {
    openDataOpsWorkspace,
    closeDataOpsWorkspace,
    switchDataOpsTab
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdminDataTools);
  } else {
    initAdminDataTools();
  }
})();
