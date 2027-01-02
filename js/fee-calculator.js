/**
 * APEXXCRESTWAY — Phase 2/3 3-Sector FCT Fee Calculators & Linked Tool 6/8/10 Engine
 * Handles Land (FCT), Real Estate Sale (FCT), Escrow Construction (FCT),
 * Legacy Multi-State Schedules, and escrow/construction budget handoffs.
 */
(() => {
  'use strict';

  const API_ORIGIN = (typeof API_BASE !== 'undefined' && API_BASE)
    ? API_BASE
    : 'https://apexxcrestway-api.apexxcrestway.workers.dev';

  const SECTOR_CALC_URL = `${API_ORIGIN}/api/calculator/sector`;
  const LEGACY_CALC_URL = `${API_ORIGIN}/api/tools/fee-calculator`;
  const BUDGET_SUMMARY_URL = `${API_ORIGIN}/api/construction/budget-summary`;
  const WALLET_SCHEDULE_URL = `${API_ORIGIN}/api/wallet/fee-schedule`;

  let activeSector = 'land'; // 'land' | 'real_estate' | 'escrow_construction' | 'legacy'
  let fundingMode = 'upfront'; // 'upfront' | 'tranche'
  let includeOverrides = {};
  let lastSectorResult = null;
  let lastConstructionResult = null;
  let escrowValueManuallyEdited = false;

  const TRANCHE_1_CODES = new Set(['L01', 'L02', 'L03']);
  const TRANCHE_2_CODES = new Set(['L04', 'L05', 'L06']);
  const SELLER_CODES = new Set(['L11']);
  const RESERVE_CODES = new Set(['H02', 'H03', 'H04']);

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

  function numVal(str) {
    return parseFloat((str ?? '').toString().replace(/[^0-9.]/g, '')) || 0;
  }

  function bindNumericFormatter(inputEl, extraOnInput) {
    if (!inputEl) return;
    inputEl.addEventListener('input', (e) => {
      const n = numVal(e.target.value);
      e.target.value = n ? Math.round(n).toLocaleString('en-NG') : '';
      if (typeof extraOnInput === 'function') extraOnInput(n);
    });
  }

  function formatRateCell(item) {
    if (['BUILD', 'ESCROW', 'PROFIT', 'SALE', 'LAND', 'GAIN', 'HOLD'].includes(item.basis)) {
      return `${Math.round(item.selectedRate * 10000) / 100}%`;
    }
    return ngnFmt(item.selectedRate);
  }

  function feeNatureBadge(code, payer) {
    if (code === 'L08' || code === 'R08') return '<span class="fee-nature-tag recurring">Annual / Recurring (Year 1)</span>';
    if (RESERVE_CODES.has(code)) return '<span class="fee-nature-tag reserve">Protected Escrow Reserve</span>';
    if (SELLER_CODES.has(code) || (payer || '').toLowerCase() === 'seller') return '<span class="fee-nature-tag seller">Seller Settlement Share</span>';
    return '';
  }

  function renderItemRow(it) {
    return `
      <tr class="${it.included ? '' : 'fee-row-excluded'}">
        <td class="fee-code-cell">${escHtml(it.code)}</td>
        <td>
          <div class="fee-item-title">${escHtml(it.feeItem)}${feeNatureBadge(it.code, it.payer)}</div>
          <div class="fee-item-meta">${escHtml(it.timing)} · Paid to ${escHtml(it.paidTo)}</div>
          ${it.notes ? `<div class="fee-item-note">${escHtml(it.notes)}</div>` : ''}
        </td>
        <td class="fee-mono-cell">${formatRateCell(it)}</td>
        <td><span class="fee-payer-pill">${escHtml(it.payer)}</span></td>
        <td style="text-align:center;">
          <input type="checkbox" class="fee-include-toggle" data-item-code="${escHtml(it.code)}" ${it.included ? 'checked' : ''} aria-label="Include ${escHtml(it.feeItem)}">
        </td>
        <td class="fee-amt-cell">${ngnFmt(it.selectedNgn)}</td>
      </tr>`;
  }

  function renderLandEscrowPlan(data) {
    const items = data.items || [];
    const baseLand = Number(data.primaryBase || 0);

    const t1Items = items.filter(i => TRANCHE_1_CODES.has(i.code));
    const t2Items = items.filter(i => TRANCHE_2_CODES.has(i.code));
    const sellerItems = items.filter(i => SELLER_CODES.has(i.code) || (i.payer || '').toLowerCase() === 'seller');
    const t3Items = items.filter(i => !TRANCHE_1_CODES.has(i.code) && !TRANCHE_2_CODES.has(i.code) && !SELLER_CODES.has(i.code) && (i.payer || '').toLowerCase() !== 'seller');

    const sumSelected = arr => arr.reduce((acc, i) => acc + (i.included ? Number(i.selectedNgn || 0) : 0), 0);
    const t1Total = sumSelected(t1Items);
    const t2FeesTotal = sumSelected(t2Items);
    const t2Total = baseLand + t2FeesTotal;
    const t3Total = sumSelected(t3Items);
    const sellerTotal = sumSelected(sellerItems);
    const buyerFeesTotal = t1Total + t2FeesTotal + t3Total;
    const buyerTotalTarget = baseLand + buyerFeesTotal;
    const buyerFeePct = baseLand > 0 ? ((buyerFeesTotal / baseLand) * 100).toFixed(2) : '0.00';

    // Smart conflict warning: L12 (Omonile/community settlement) with AGIS title fees L01/L07
    const l12On = items.some(i => i.code === 'L12' && i.included);
    const titleFeeOn = items.some(i => (i.code === 'L01' || i.code === 'L07') && i.included);
    const conflictAlertHtml = (l12On && titleFeeOn)
      ? `<div class="fee-conflict-alert">
           <b>Title vs. Community Levy Check (L12):</b> You enabled <b>Community / Omonile Settlement (L12)</b> alongside AGIS Title Search / C of O fees (L01/L07). Gazetted or FCDA-allocated plots in Abuja normally do not require omonile settlements. Check <button type="button" style="background:none; border:none; color:#991b1b; font-weight:800; text-decoration:underline; cursor:pointer; padding:0;" onclick="switchView('omonile')">Area Safety &amp; Land Risk Check</button> before keeping L12 enabled.
         </div>`
      : '';

    // Coverage meter logic
    const depositInput = numVal(byId('feeEscrowDeposit')?.value);
    const topupInput = numVal(byId('feeEscrowTopup')?.value);
    const fundCurrency = byId('feeFundingCurrency')?.value || 'NGN';
    const currentDeposit = fundingMode === 'upfront' ? buyerTotalTarget : depositInput;

    const cumT1 = t1Total;
    const cumT2 = t1Total + t2Total;
    const cumT3 = buyerTotalTarget;

    const t1Unlocked = currentDeposit >= cumT1 && cumT1 > 0;
    const t2Unlocked = currentDeposit >= cumT2 && cumT2 > 0;
    const t3Unlocked = currentDeposit >= cumT3 && cumT3 > 0;

    const unlockedNames = [];
    if (t1Unlocked) unlockedNames.push('Tranche 1 (Verification & Protection)');
    if (t2Unlocked) unlockedNames.push('Tranche 2 (Acquisition & Transfer)');
    if (t3Unlocked) unlockedNames.push('Tranche 3 (Post-Transfer & Site Readiness)');

    let nextMilestone = 'All 3 Tranches Fully Funded';
    let shortfallNgn = 0;
    if (!t1Unlocked) {
      nextMilestone = 'Tranche 1 — Verification & Protection';
      shortfallNgn = Math.max(0, cumT1 - currentDeposit);
    } else if (!t2Unlocked) {
      nextMilestone = 'Tranche 2 — Acquisition & Transfer';
      shortfallNgn = Math.max(0, cumT2 - currentDeposit);
    } else if (!t3Unlocked) {
      nextMilestone = 'Tranche 3 — Post-Transfer & Site Readiness';
      shortfallNgn = Math.max(0, cumT3 - currentDeposit);
    }

    const coveragePct = buyerTotalTarget > 0 ? Math.min(100, Math.round((currentDeposit / buyerTotalTarget) * 1000) / 10) : 0;
    const estMonths = (shortfallNgn > 0 && topupInput > 0) ? Math.ceil(shortfallNgn / topupInput) : 0;

    const fxNoteHtml = fundCurrency !== 'NGN'
      ? `<div style="margin-top:8px; padding:8px 10px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; font-size:11.5px; color:#1e3a8a;">
           <b>Wallet &amp; FX Conversion Awareness (${escHtml(fundCurrency)} → NGN):</b> All escrow milestones are tracked in NGN. Multi-month installment funding in ${escHtml(fundCurrency)} carries FX rate and conversion timing risk until converted and credited into your NGN escrow balance.
         </div>`
      : `<div style="margin-top:8px; font-size:11.5px; color:#475569;">
           <b>Wallet &amp; FX Note:</b> Estimates are tracked in NGN escrow balance. If funding from abroad in USD, GBP, or EUR via Wallet &amp; FX, multi-month installments carry FX conversion timing risk until credited.
         </div>`;

    const buildTrancheCard = (num, title, subtitle, rows, totalNgn, unlocked, includeBaseRow) => `
      <div class="escrow-tranche-card">
        <div class="escrow-tranche-head">
          <div>
            <div style="font-size:13px; font-weight:800; color:#081830;">Tranche ${num} — ${title}</div>
            <div style="font-size:11.5px; color:#475569;">${subtitle}</div>
          </div>
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="tranche-pill ${unlocked ? 'unlocked' : 'locked'}">${unlocked ? 'Unlocked' : 'Locked Until Funded'}</span>
            <strong style="font-size:14px; color:#081830;">${ngnFmt(totalNgn)}</strong>
          </div>
        </div>
        <div class="admin-table-wrap">
          <table class="admin-table fee-schedule-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Milestone Item &amp; Escrow Release Trigger</th>
                <th>Rate</th>
                <th>Payer</th>
                <th>Include</th>
                <th>Selected ₦</th>
              </tr>
            </thead>
            <tbody>
              ${includeBaseRow ? `
                <tr style="background:#f8fafc;">
                  <td class="fee-code-cell">BASE</td>
                  <td>
                    <div class="fee-item-title">Base Land Purchase Capital</div>
                    <div class="fee-item-meta">Pre-funded · Released to seller strictly upon executed Deed of Assignment &amp; AGIS verification</div>
                  </td>
                  <td class="fee-mono-cell">100%</td>
                  <td><span class="fee-payer-pill">Buyer</span></td>
                  <td style="text-align:center; font-size:11px; color:#64748b;">Core</td>
                  <td class="fee-amt-cell">${ngnFmt(baseLand)}</td>
                </tr>` : ''}
              ${rows.map(renderItemRow).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    const notesHtml = (data.notes || []).length
      ? `<div class="fee-notes-card">
           <div class="fee-section-title">FCT Escrow &amp; Regulatory Baselines</div>
           <ul>${data.notes.map((n) => `<li>${escHtml(n)}</li>`).join('')}</ul>
         </div>`
      : '';

    return `
      <div class="fee-plan-banner">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
          <div>
            <strong>Personal Pre-Funded Escrow Plan (${escHtml(data.state)} · ${escHtml(data.scenario)} Scenario · ${escHtml(data.districtTier || 'Mid')} Tier ${data.tierMultiplier || 1.5}x)</strong>
            <div style="margin-top:2px;">Planning Baseline (Subject to AGIS / FCDA billing assessment). Conditional risk items (L09, L10, L12, H03, H04) are unchecked by default — toggle on only if they apply to your plot.</div>
          </div>
          <button type="button" class="btn-sm ghost" id="feePrintBtn" style="padding:5px 12px; height:auto; font-size:11.5px; background:#fff; border:1px solid #93c5fd; color:#1e40af;">Download Personal Escrow Plan (PDF)</button>
        </div>
      </div>

      ${conflictAlertHtml}

      <div class="fee-hero-total">
        <div>
          <div class="fee-hero-label">Total Buyer Pre-Funded Escrow Target</div>
          <div class="fee-hero-base">Base Land (${ngnFmt(baseLand)}) + Buyer Fees &amp; Reserves (${ngnFmt(buyerFeesTotal)} · ${buyerFeePct}%)</div>
        </div>
        <div class="fee-hero-right">
          <div class="fee-hero-amount">${ngnFmt(buyerTotalTarget)}</div>
          <div class="fee-hero-pct">${fundingMode === 'upfront' ? '100% Upfront Funding Mode' : 'Pay-As-You-Earn Tranche Mode'}</div>
        </div>
      </div>

      <!-- Live Escrow Coverage Meter -->
      <div class="escrow-meter-card">
        <div style="display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:8px;">
          <div style="font-size:13px; font-weight:800; color:#081830;">Live Escrow Coverage Meter</div>
          <div style="font-size:12.5px; font-weight:700; color:#1d4ed8;">${ngnFmt(currentDeposit)} deposited of ${ngnFmt(buyerTotalTarget)} (${coveragePct}%)</div>
        </div>
        <div class="escrow-meter-bar"><div class="escrow-meter-fill" style="width:${coveragePct}%;"></div></div>
        <div class="kv-row" style="padding:5px 0;">
          <span class="k">Unlocked Stages</span>
          <span class="v" style="color:${unlockedNames.length ? '#065f46' : '#64748b'};">${unlockedNames.length ? unlockedNames.join(' · ') : 'None yet — fund Tranche 1 first'}</span>
        </div>
        <div class="kv-row" style="padding:5px 0;">
          <span class="k">Next Unlockable Milestone</span>
          <span class="v">${escHtml(nextMilestone)}</span>
        </div>
        <div class="kv-row" style="padding:5px 0;">
          <span class="k">Exact Naira Shortfall Remaining</span>
          <span class="v" style="color:${shortfallNgn > 0 ? '#991b1b' : '#065f46'}; font-weight:800;">
            ${shortfallNgn > 0 ? `${ngnFmt(shortfallNgn)}${estMonths ? ` (~${estMonths} mo at ${ngnFmt(topupInput)}/mo)` : ''}` : '₦0 — Ready to unlock'}
          </span>
        </div>
        <div style="margin-top:8px; font-size:11.5px; color:#475569; line-height:1.45;">
          <b>Price-Lock Rule:</b> Depositing into escrow builds your protected balance and unlocks eligible stages, but does not automatically lock a seller's asking price unless staged payment terms are formally agreed. Unspent reserve buffers (H02–H04) remain protected in escrow.
        </div>
        ${fxNoteHtml}
      </div>

      <!-- Primary CTA & Cross-Tool Handoff -->
      <div class="fee-escrow-handoff" style="display:flex; flex-wrap:wrap; align-items:center; gap:10px;">
        <button type="button" class="btn-sm" id="feeApplyToEscrowBtn" style="background:#1d4ed8; color:#fff; border:none;">
          Create Escrow Plan with These Numbers →
        </button>
        <button type="button" class="btn-sm ghost" onclick="switchView('deed')">Verify Title (Deed Scanner)</button>
        <button type="button" class="btn-sm ghost" onclick="switchView('gis')">Check Plot (GIS Coordinates)</button>
        <button type="button" class="btn-sm ghost" onclick="switchView('omonile')">Check Area Safety &amp; Risk</button>
      </div>

      ${buildTrancheCard(1, 'Verification & Protection (Fund First)', 'Protects your capital before committing major purchase funds — AGIS search, SURCON survey & legal due diligence.', t1Items, t1Total, t1Unlocked, false)}
      ${buildTrancheCard(2, 'Acquisition & Transfer', 'Base land purchase price plus Deed of Assignment, Ministerial Consent/Registration, and Stamp Duty.', t2Items, t2Total, t2Unlocked, true)}
      ${buildTrancheCard(3, 'Post-Transfer, Site Readiness & Protected Reserves', 'C of O processing, annual Ground Rent (Year 1), fencing/beaconing, and optional protected reserve buffers (H02–H04).', t3Items, t3Total, t3Unlocked, false)}

      ${sellerItems.length ? `
        <div class="escrow-tranche-card">
          <div class="escrow-tranche-head">
            <div>
              <div style="font-size:13px; font-weight:800; color:#081830;">Seller Settlement View (Separate from Buyer Target)</div>
              <div style="font-size:11.5px; color:#475569;">Statutory tax on the seller's capital gain (Nigeria Tax Act 2025) — tracked separately so you know what is yours vs. the seller's.</div>
            </div>
            <strong style="font-size:14px; color:#475569;">${ngnFmt(sellerTotal)}</strong>
          </div>
          <div class="admin-table-wrap">
            <table class="admin-table fee-schedule-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Seller Statutory Line</th>
                  <th>Rate</th>
                  <th>Payer</th>
                  <th>Include</th>
                  <th>Selected ₦</th>
                </tr>
              </thead>
              <tbody>${sellerItems.map(renderItemRow).join('')}</tbody>
            </table>
          </div>
        </div>` : ''}

      ${notesHtml}
    `;
  }

  function renderSectorResult(data) {
    const box = byId('feeResult');
    if (!box) return;
    box.className = 'result-box show';
    lastSectorResult = data;

    if (data.sector === 'land') {
      box.innerHTML = renderLandEscrowPlan(data);
      box.querySelectorAll('.fee-include-toggle').forEach((chk) => {
        chk.addEventListener('change', (e) => {
          const code = e.target.dataset.itemCode;
          includeOverrides[code] = e.target.checked;
          runFeeCalculation();
        });
      });
      const handoffBtn = byId('feeApplyToEscrowBtn');
      if (handoffBtn) {
        handoffBtn.addEventListener('click', () => applyLandPlanToEscrow(data));
      }
      const printBtn = byId('feePrintBtn');
      if (printBtn) printBtn.addEventListener('click', () => window.print());
      return;
    }

    const pctDisplay = (Math.round(data.pctOfBase * 100) / 100).toFixed(2);

    const groupsHtml = (data.groups || []).map((g) => `
      <div class="fee-summary-tile">
        <div class="fee-tile-label">${escHtml(g.group)}</div>
        <div class="fee-tile-val">${ngnFmt(g.amountNgn)}</div>
        <div class="fee-tile-sub">${(Math.round(g.pctOfBase * 100) / 100).toFixed(2)}% of base</div>
      </div>
    `).join('');

    const payersHtml = (data.whoPays || []).map((p) => `
      <div class="fee-payer-row">
        <span class="fee-payer-name">${escHtml(p.payer)}</span>
        <span class="fee-payer-share">${p.sharePct.toFixed(1)}% share</span>
        <span class="fee-payer-amt">${ngnFmt(p.amountNgn)}</span>
      </div>
    `).join('');

    const cashFlowHtml = (data.cashFlowItems && data.cashFlowItems.length)
      ? `<div class="fee-cashflow-card">
           <div class="fee-section-title">Cash-Flow Items (Timing Only — Not Extra Sunk Cost)</div>
           ${data.cashFlowItems.map((cf) => `
             <div class="fee-kv-row">
               <div>
                 <div class="fee-kv-k">${escHtml(cf.item)}</div>
                 <div class="fee-kv-sub">${escHtml(cf.rangeLabel)} · Default ${(cf.rate * 100).toFixed(1)}%</div>
               </div>
               <div class="fee-kv-v">${ngnFmt(cf.amountNgn)}</div>
             </div>
           `).join('')}
         </div>`
      : '';

    const itemsRowsHtml = (data.items || []).map(renderItemRow).join('');

    const escrowHandoffBtn = data.sector === 'escrow_construction'
      ? `<div class="fee-escrow-handoff">
           <button type="button" class="btn-sm" id="feeApplyToEscrowBtn" style="background:#1d4ed8; color:#fff; border:none;">
             Create Escrow Plan with These Numbers →
           </button>
           <span class="fee-handoff-hint">Transfers contract value, milestones count, and E01-E08 fee breakdown to Milestone Escrow.</span>
         </div>`
      : '';

    const notesHtml = (data.notes || []).length
      ? `<div class="fee-notes-card">
           <div class="fee-section-title">Verification &amp; Source Notes (${escHtml(data.state)} ${escHtml(data.sector.replace(/_/g, ' ').toUpperCase())})</div>
           <ul>${data.notes.map((n) => `<li>${escHtml(n)}</li>`).join('')}</ul>
         </div>`
      : '';

    box.innerHTML = `
      <div class="fee-plan-banner">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
          <div>
            <strong>Planning Baseline (${escHtml(data.state)} · ${escHtml(data.scenario)} Scenario${data.districtTier ? ` · ${escHtml(data.districtTier)} Tier ${data.tierMultiplier}x` : ''})</strong>
            <div style="margin-top:2px;">Planning Baseline (Subject to AGIS / FCDA billing assessment). Escrow rules govern fund custody and milestone release.</div>
          </div>
          <button type="button" class="btn-sm ghost" id="feePrintBtn" style="padding:5px 12px; height:auto; font-size:11.5px; background:#fff; border:1px solid #93c5fd; color:#1e40af;">Download Personal Escrow Plan (PDF)</button>
        </div>
      </div>

      <div class="fee-hero-total">
        <div>
          <div class="fee-hero-label">Total ${escHtml(data.sector.replace(/_/g, ' '))} Costs</div>
          <div class="fee-hero-base">Base Value: ${ngnFmt(data.primaryBase)}</div>
        </div>
        <div class="fee-hero-right">
          <div class="fee-hero-amount">${ngnFmt(data.totalCostNgn)}</div>
          <div class="fee-hero-pct">${pctDisplay}% of base value</div>
        </div>
      </div>

      <div class="fee-groups-grid">${groupsHtml}</div>

      <div class="fee-split-card">
        <div class="fee-section-title">Who Pays Breakdown</div>
        ${payersHtml}
      </div>

      ${cashFlowHtml}
      ${escrowHandoffBtn}

      <div class="fee-schedule-wrap">
        <div class="fee-section-title">Detailed Fee Schedule (Toggle lines to include/exclude)</div>
        <div class="admin-table-wrap">
          <table class="admin-table fee-schedule-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Fee Item</th>
                <th>Rate</th>
                <th>Payer</th>
                <th>Include</th>
                <th>Selected ₦</th>
              </tr>
            </thead>
            <tbody>${itemsRowsHtml}</tbody>
          </table>
        </div>
      </div>

      ${notesHtml}
    `;

    // Attach Include? toggle listeners
    box.querySelectorAll('.fee-include-toggle').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const code = e.target.dataset.itemCode;
        includeOverrides[code] = e.target.checked;
        runFeeCalculation();
      });
    });

    const handoffBtn = byId('feeApplyToEscrowBtn');
    if (handoffBtn && data.sector === 'escrow_construction') {
      handoffBtn.addEventListener('click', () => {
        lastConstructionResult = data;
        applyConstructionScheduleToEscrow(data);
      });
    }
    const printBtn = byId('feePrintBtn');
    if (printBtn) {
      printBtn.addEventListener('click', () => window.print());
    }
  }

  function applyLandPlanToEscrow(data) {
    const buyerFees = (data.items || [])
      .filter(i => i.included && !SELLER_CODES.has(i.code) && (i.payer || '').toLowerCase() !== 'seller')
      .reduce((acc, i) => acc + Number(i.selectedNgn || 0), 0);
    const totalTarget = Number(data.primaryBase || 0) + buyerFees;
    if (byId('escrowSector')) byId('escrowSector').value = 'land';
    if (byId('escrowMilestonesGroup')) byId('escrowMilestonesGroup').style.display = 'none';
    if (byId('escrowAmount')) byId('escrowAmount').value = Math.round(totalTarget).toLocaleString('en-NG');
    if (byId('escrowCurrency') && byId('feeFundingCurrency')) {
      byId('escrowCurrency').value = byId('feeFundingCurrency').value || 'NGN';
    }
    if (typeof window.switchView === 'function') {
      window.switchView('escrow');
    } else {
      const navBtn = document.querySelector('.side-link[data-view="escrow"]');
      if (navBtn) navBtn.click();
    }
  }

  function applyConstructionScheduleToEscrow(data) {
    if (byId('escrowSector')) byId('escrowSector').value = 'escrow_construction';
    if (byId('escrowMilestonesGroup')) byId('escrowMilestonesGroup').style.display = 'grid';
    if (byId('escrowAmount')) byId('escrowAmount').value = Math.round(data.bases.ESCROW || data.primaryBase).toLocaleString('en-NG');
    if (byId('escrowMilestonesCount')) byId('escrowMilestonesCount').value = String(data.bases.MILE || 6);
    if (byId('escrowPartiesKyc')) byId('escrowPartiesKyc').value = String(data.bases.PARTY || 2);
    if (byId('escrowScenario')) byId('escrowScenario').value = (data.scenario || 'Default').toLowerCase();
    if (typeof window.switchView === 'function') {
      window.switchView('escrow');
    } else {
      const navBtn = document.querySelector('.side-link[data-view="escrow"]');
      if (navBtn) navBtn.click();
    }
  }

  function renderLegacyResult(d) {
    const box = byId('feeResult');
    if (!box) return;
    const b = d.breakdown;
    const row = (k, v, sub = '') => `
      <div class="kv-row">
        <span class="k">${k} ${sub ? `<small style="opacity:.7; font-size:11px;">(${sub})</small>` : ''}</span>
        <span class="v">${ngnFmt(v)}</span>
      </div>`;

    box.className = 'result-box show';
    box.innerHTML = `
      <div class="fee-plan-banner">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
          <div>
            <strong>Planning Baseline · ${escHtml(d.state)}</strong>
            <div style="margin-top:2px;">${escHtml(d.baselineNote || 'Using FCT Abuja planning baseline rates (State-specific schedule pending; subject to change).')}</div>
          </div>
          <button type="button" class="btn-sm ghost" id="feeLegacyPrintBtn" style="padding:5px 12px; height:auto; font-size:11.5px; background:#fff; border:1px solid #93c5fd; color:#1e40af;">Print / Save PDF Breakdown</button>
        </div>
      </div>
      <div style="font-size:14px; font-weight:800; color:var(--ink); margin-bottom:10px;">
        Statutory Outlay Breakdown · ${escHtml(d.state)}
      </div>
      ${row('Purchase Price', d.propertyPrice)}
      ${row('Agency & Brokerage Fee', b.agencyFee, `${b.agencyPct}% standard`)}
      ${row('Legal Conveyance Fee', b.legalFee, `${b.legalPct}% NBA scale`)}
      ${row('Registered Cadastral Survey', b.surveyFee, 'SURCON regulated')}
      ${row('Statutory Stamp Duty', b.stampDuty, `${b.stampPct}% FIRS / NRS`)}
      ${row('Governor\'s Consent / Ministerial Fee', b.governorConsentFee, `${b.consentPct}% State Lands Bureau`)}
      ${row('Capital Gains Tax Reserve', b.capitalGainsTax, `${b.cgtPct}% CGT Act`)}
      <div class="kv-row" style="background:#f8fafc; padding:8px 10px; border-radius:6px; margin:8px 0;">
        <span class="k" style="font-weight:700;">Total Statutory Closing Costs</span>
        <span class="v" style="font-weight:800; color:#1d4ed8;">${ngnFmt(b.totalHiddenFees)} (${b.feePercentageOfPrice}% of price)</span>
      </div>
      <div class="kv-row total" style="border-top:2px solid var(--ink); padding-top:10px; margin-top:8px;">
        <span class="k" style="font-size:15px; font-weight:800;">Net Acquisition Outlay</span>
        <span class="v" style="font-size:16px; font-weight:800; color:#1d4ed8;">${ngnFmt(d.grandTotal)}</span>
      </div>
    `;
    const legacyPrintBtn = byId('feeLegacyPrintBtn');
    if (legacyPrintBtn) {
      legacyPrintBtn.addEventListener('click', () => window.print());
    }
  }

  async function runFeeCalculation() {
    const box = byId('feeResult');
    if (!box) return;

    box.className = 'result-box show';
    box.innerHTML = 'Calculating sector schedule...';

    try {
      if (activeSector === 'legacy') {
        const price = numVal(byId('feeLegacyPrice')?.value);
        const state = byId('feeLegacyState')?.value || 'Lagos';
        const titleType = byId('feeLegacyTitle')?.value || 'governor_consent';
        if (price <= 0) {
          box.innerHTML = '<div class="msg-box msg-err">Enter a valid property purchase price.</div>';
          return;
        }
        const r = await fetch(LEGACY_CALC_URL, {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ priceNgn: price, state, titleType })
        });
        const d = await r.json();
        if (d.status !== 'success') {
          box.innerHTML = `<div class="msg-box msg-err">${escHtml(d.message || 'Calculation failed.')}</div>`;
          return;
        }
        renderLegacyResult(d);
        return;
      }

      let payload = { state: 'FCT', sector: activeSector, includeOverrides };

      if (activeSector === 'land') {
        payload = {
          ...payload,
          districtTier: byId('feeLandTier')?.value || 'Mid',
          landValue: numVal(byId('feeLandValue')?.value),
          plotSizeSqm: numVal(byId('feeLandSqm')?.value),
          sellerGain: numVal(byId('feeLandSellerGain')?.value),
          delayMonths: parseFloat(byId('feeLandDelay')?.value || '0') || 0,
          scenario: byId('feeLandScenario')?.value || 'default'
        };
      } else if (activeSector === 'real_estate') {
        payload = {
          ...payload,
          districtTier: byId('feeReTier')?.value || 'Mid',
          salePrice: numVal(byId('feeReSalePrice')?.value),
          scenario: byId('feeReScenario')?.value || 'default'
        };
      } else if (activeSector === 'escrow_construction') {
        const cost = numVal(byId('feeConCost')?.value);
        const escVal = numVal(byId('feeConEscrow')?.value);
        payload = {
          ...payload,
          constructionCost: cost,
          builtUpAreaSqm: numVal(byId('feeConSqm')?.value),
          escrowValue: escVal > 0 ? escVal : cost,
          milestonesCount: parseInt(byId('feeConMilestones')?.value || '6', 10) || 6,
          partiesKycCount: parseInt(byId('feeConParties')?.value || '2', 10) || 2,
          projectedProfit: numVal(byId('feeConProfit')?.value),
          scenario: byId('feeConScenario')?.value || 'default'
        };
      }

      const resp = await fetch(SECTOR_CALC_URL, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await resp.json();
      if (!resp.ok || data.status !== 'success') {
        box.innerHTML = `<div class="msg-box msg-err">${escHtml(data.message || 'Could not compute fee schedule.')}</div>`;
        return;
      }
      if (activeSector === 'escrow_construction') lastConstructionResult = data;
      renderSectorResult(data);
    } catch (_) {
      box.innerHTML = '<div class="msg-box msg-err">Fee schedule API is unreachable right now.</div>';
    }
  }

  function switchFeeSectorTab(sector) {
    activeSector = sector;
    includeOverrides = {};
    document.querySelectorAll('.fee-sector-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.sector === sector);
    });
    ['land', 'real_estate', 'escrow_construction', 'legacy'].forEach((s) => {
      const panel = byId(`feePanel-${s}`);
      if (panel) panel.style.display = s === sector ? 'block' : 'none';
    });
    const res = byId('feeResult');
    if (res) {
      res.className = 'result-box';
      res.innerHTML = '';
    }
  }

  async function loadConstructionBudgetSummary() {
    const wrap = byId('buildBudgetSummary');
    if (!wrap) return;
    wrap.innerHTML = '<div class="dash-note" style="margin-top:0;">Loading construction budget reserves &amp; escalation controls...</div>';
    try {
      const dealId = sessionStorage.getItem('apexx_deal_id') || '';
      const url = dealId ? `${BUDGET_SUMMARY_URL}?dealId=${encodeURIComponent(dealId)}` : BUDGET_SUMMARY_URL;
      const resp = await fetch(url, { credentials: 'include', cache: 'no-store' });
      const d = await resp.json();
      if (d.status !== 'success') throw new Error();

      const c = d.budgetControls || {};
      const lines = [
        c.contingency && ['C09 Contingency Reserve', c.contingency.selectedNgn, `${(c.contingency.selectedRate * 100).toFixed(1)}%`],
        c.priceEscalationReserve && ['C10 Material Escalation Reserve', c.priceEscalationReserve.selectedNgn, `${(c.priceEscalationReserve.selectedRate * 100).toFixed(1)}%`],
        c.variationsReserve && ['C14 Variations / Change Orders', c.variationsReserve.selectedNgn, `${(c.variationsReserve.selectedRate * 100).toFixed(1)}%`],
        c.documentedSiteLevies && ['H01 Receipted Site Community Levies', c.documentedSiteLevies.selectedNgn, `${(c.documentedSiteLevies.selectedRate * 100).toFixed(2)}%`],
        c.milestoneInspectionFee && [`E02 Independent Inspection (${d.milestonesCount} milestones)`, c.milestoneInspectionFee.selectedNgn, `${ngnFmt(c.milestoneInspectionFee.selectedRate)}/visit`],
        c.constructionVat && ['T01 VAT on Construction Services', c.constructionVat.selectedNgn, '7.5% NRS']
      ].filter(Boolean);

      const matRows = (d.materialsBenchmarkSnapshot || []).map((m) =>
        `<span class="fee-mat-chip">${escHtml(m.material)}: ${ngnFmt(m.price_ngn)} (${escHtml(m.unit)})</span>`
      ).join('');

      wrap.innerHTML = `
        <div class="fee-budget-card">
          <div class="fee-kv-row">
            <span class="fee-kv-k"><b>${d.isLiveDeal ? `Linked Escrow Contract (${escHtml(d.dealCode || '#' + d.sourceDealId)})` : 'Reference FCT Planning Baseline (No active construction deal selected)'}</b></span>
            <span class="fee-kv-v">${ngnFmt(d.contractSumNgn)}</span>
          </div>
          ${lines.map(([lbl, val, tag]) => `
            <div class="fee-kv-row">
              <span class="fee-kv-k">${escHtml(lbl)} <small>(${escHtml(tag)})</small></span>
              <span class="fee-kv-v">${ngnFmt(val)}</span>
            </div>
          `).join('')}
          ${(d.cashFlowSchedule || []).length ? `
            <div style="margin-top:10px; padding-top:8px; border-top:1px solid #e2e8f0;">
              <div class="fee-section-title">Escrow Cash-Flow Mechanics</div>
              ${d.cashFlowSchedule.map((cf) => `
                <div class="fee-kv-row">
                  <span class="fee-kv-k">${escHtml(cf.item)} (${escHtml(cf.rangeLabel)})</span>
                  <span class="fee-kv-v">${ngnFmt(cf.amountNgn)}</span>
                </div>
              `).join('')}
            </div>
          ` : ''}
          ${matRows ? `
            <div style="margin-top:10px; padding-top:8px; border-top:1px solid #e2e8f0;">
              <div class="fee-section-title">Tracked Supply-Chain Benchmarks Hedged by C10</div>
              <div class="fee-mat-chips">${matRows}</div>
            </div>
          ` : ''}
        </div>
      `;
    } catch (_) {
      wrap.innerHTML = '<div class="dash-note" style="margin-top:0;">Construction budget reserve summary is temporarily unavailable.</div>';
    }
  }

  async function loadWalletFeeSchedule() {
    const wrap = byId('walletPlanningFees');
    if (!wrap) return;
    try {
      const resp = await fetch(WALLET_SCHEDULE_URL, { credentials: 'include', cache: 'no-store' });
      const d = await resp.json();
      if (d.status !== 'success' || !Array.isArray(d.planningAssumptions)) return;
      wrap.innerHTML = `
        <div class="fee-section-title" style="margin-bottom:8px;">Planned Settlement &amp; Compliance Cost Parameters (From Escrow Schedule E03–E06)</div>
        ${d.planningAssumptions.map((r) => `
          <div class="fee-kv-row">
            <div>
              <div class="fee-kv-k"><b>${escHtml(r.item_code)}</b> · ${escHtml(r.fee_item)}</div>
              <div class="fee-kv-sub">${escHtml(r.timing)} · ${escHtml(r.paid_to)}${r.notes ? ` · ${escHtml(r.notes)}` : ''}</div>
            </div>
            <div class="fee-kv-v">${['ESCROW'].includes(r.basis) ? `${(r.default_rate * 100).toFixed(2)}% (${(r.min_rate * 100).toFixed(2)}–${(r.max_rate * 100).toFixed(2)}%)` : `${ngnFmt(r.default_rate)} (${ngnFmt(r.min_rate)}–${ngnFmt(r.max_rate)})`}</div>
          </div>
        `).join('')}
      `;
    } catch (_) { }
  }

  function initFeeAndEscrowControllers() {
    document.querySelectorAll('.fee-sector-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchFeeSectorTab(btn.dataset.sector));
    });

    document.querySelectorAll('.fee-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        fundingMode = btn.dataset.fundingMode === 'tranche' ? 'tranche' : 'upfront';
        document.querySelectorAll('.fee-mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
        const trInputs = byId('feeTrancheInputs');
        if (trInputs) trInputs.style.display = fundingMode === 'tranche' ? 'grid' : 'none';
        if (activeSector === 'land' && lastSectorResult && lastSectorResult.sector === 'land') {
          renderSectorResult(lastSectorResult);
        }
      });
    });

    const rerenderLandMeter = () => {
      if (activeSector === 'land' && lastSectorResult && lastSectorResult.sector === 'land') {
        renderSectorResult(lastSectorResult);
      }
    };
    bindNumericFormatter(byId('feeEscrowDeposit'), rerenderLandMeter);
    bindNumericFormatter(byId('feeEscrowTopup'), rerenderLandMeter);
    if (byId('feeFundingCurrency')) {
      byId('feeFundingCurrency').addEventListener('change', rerenderLandMeter);
    }

    [
      'feeLandValue', 'feeLandSqm', 'feeLandSellerGain',
      'feeReSalePrice', 'feeConSqm', 'feeConEscrow', 'feeConProfit', 'feeLegacyPrice'
    ].forEach((id) => bindNumericFormatter(byId(id)));

    bindNumericFormatter(byId('feeConCost'), (val) => {
      const escEl = byId('feeConEscrow');
      if (escEl && !escrowValueManuallyEdited) {
        escEl.value = val ? Math.round(val).toLocaleString('en-NG') : '';
      }
    });
    if (byId('feeConEscrow')) {
      byId('feeConEscrow').addEventListener('input', () => { escrowValueManuallyEdited = true; });
    }

    if (byId('feeBtn')) {
      byId('feeBtn').addEventListener('click', runFeeCalculation);
    }

    if (byId('escrowSector')) {
      byId('escrowSector').addEventListener('change', (e) => {
        const isCon = e.target.value === 'escrow_construction';
        if (byId('escrowMilestonesGroup')) byId('escrowMilestonesGroup').style.display = isCon ? 'grid' : 'none';
      });
    }

    loadConstructionBudgetSummary();
    loadWalletFeeSchedule();
  }

  window.ApexxFeeCalculators = {
    initFeeAndEscrowControllers,
    switchFeeSectorTab,
    runFeeCalculation,
    loadConstructionBudgetSummary,
    loadWalletFeeSchedule,
    getLastConstructionResult: () => lastConstructionResult
  };
  window.loadConstructionBudgetSummary = loadConstructionBudgetSummary;
  window.loadWalletFeeSchedule = loadWalletFeeSchedule;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFeeAndEscrowControllers);
  } else {
    initFeeAndEscrowControllers();
  }
})();
