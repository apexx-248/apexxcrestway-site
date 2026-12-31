/**
 * APEXXCRESTWAY — Phase 2 Modular AI Deed Document Scanner Client
 * Handles file validation, drag-and-drop selection, FormData upload to R2 + OCR API,
 * loading lock state, structured verification rendering, and stored document table sync.
 */
(() => {
  'use strict';

  const API_ORIGIN = (typeof API_BASE !== 'undefined' && API_BASE)
    ? API_BASE
    : 'https://apexxcrestway-api.apexxcrestway.workers.dev';

  const DEED_VERIFICATION_API_URL = `${API_ORIGIN}/api/documents/upload`;
  const DEED_DOCUMENTS_LIST_URL = `${API_ORIGIN}/api/documents`;
  const DEED_DOCUMENT_DOWNLOAD_URL = `${API_ORIGIN}/api/documents/download`;

  const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
  const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];
  const ALLOWED_MIME_TYPES = new Set([
    'application/pdf',
    'image/jpeg',
    'image/jpg',
    'image/png'
  ]);

  let selectedFile = null;
  let isScanning = false;
  let storedDocsCache = [];
  let pendingDeleteDoc = null;

  const byId = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return (value ?? '').toString()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function getActiveUserEmail() {
    try {
      if (typeof session !== 'undefined' && session && typeof session.get === 'function') {
        const u = session.get();
        return u ? (u.email || u.gmail || '') : '';
      }
      const raw = sessionStorage.getItem('apexx_customer');
      if (!raw) return '';
      const u = JSON.parse(raw);
      return u ? (u.email || u.gmail || '') : '';
    } catch (_) {
      return '';
    }
  }

  function validateDeedFile(file) {
    if (!file) {
      return 'Select a deed document (PDF, JPG, JPEG, or PNG) before running verification.';
    }
    const lowerName = (file.name || '').toLowerCase();
    const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    const hasValidMime = !file.type || ALLOWED_MIME_TYPES.has(file.type.toLowerCase());

    if (!hasValidExt || !hasValidMime) {
      return 'Unsupported file format. Accepted formats are PDF, JPG, JPEG, and PNG.';
    }
    if (file.size <= 0) {
      return 'The selected file appears to be empty.';
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `File exceeds the 15 MB limit (${formatBytes(file.size)} selected).`;
    }
    return null;
  }

  function setSelectedFile(file) {
    const fileInput = byId('deed-file-input');
    const idleBox = byId('deed-dropzone-idle');
    const previewBox = byId('deed-file-preview');
    const nameEl = byId('deed-file-name');
    const sizeEl = byId('deed-file-size');

    if (!file) {
      selectedFile = null;
      if (fileInput) fileInput.value = '';
      if (previewBox) previewBox.style.display = 'none';
      if (idleBox) idleBox.style.display = 'flex';
      if (nameEl) nameEl.textContent = '';
      if (sizeEl) sizeEl.textContent = '';
      return;
    }

    const validationError = validateDeedFile(file);
    if (validationError) {
      selectedFile = null;
      if (fileInput) fileInput.value = '';
      if (previewBox) previewBox.style.display = 'none';
      if (idleBox) idleBox.style.display = 'flex';
      renderErrorOutput(validationError);
      return;
    }

    selectedFile = file;
    if (nameEl) nameEl.textContent = file.name;
    if (sizeEl) sizeEl.textContent = formatBytes(file.size);
    if (idleBox) idleBox.style.display = 'none';
    if (previewBox) previewBox.style.display = 'flex';
    clearOutputIfValidationError();
  }

  function clearOutputIfValidationError() {
    const output = byId('deed-scan-output');
    if (output && output.dataset.state === 'error') {
      output.style.display = 'none';
      output.innerHTML = '';
      delete output.dataset.state;
    }
  }

  function renderProcessingOutput(category, regNumber) {
    const output = byId('deed-scan-output');
    if (!output) return;
    output.dataset.state = 'loading';
    output.style.display = 'block';
    output.innerHTML = `
      <div class="deed-status-loading">
        <span class="deed-spinner" aria-hidden="true"></span>
        <div>
          <div class="deed-loading-title">Uploading and scanning document</div>
          <div class="deed-loading-sub">Archiving ${escapeHtml(category)}${regNumber ? ` (${escapeHtml(regNumber)})` : ''} to Cloudflare R2 and running verification checks...</div>
        </div>
      </div>
    `;
  }

  function renderErrorOutput(message) {
    const output = byId('deed-scan-output');
    if (!output) return;
    output.dataset.state = 'error';
    output.style.display = 'block';
    output.innerHTML = `
      <div class="deed-output-error" role="alert">
        <div class="deed-output-error-title">Verification Could Not Proceed</div>
        <p>${escapeHtml(message)}</p>
      </div>
    `;
  }

  function buildStructuredFieldsHtml(data) {
    const ext = data.extractedFields && typeof data.extractedFields === 'object'
      ? data.extractedFields
      : {};

    const rows = [
      ['Document Category', data.docType || data.category || 'Deed of Assignment'],
      ['Registration / Plan Number', ext.detectedRegNumber || ext.regNumber || data.regNumber || 'Not detected'],
      ['Analysis Engine', data.aiEngine || ext.aiEngine || 'Statutory Forensics Validator']
    ];

    if (ext.grantor) rows.push(['Grantor / Assignor', ext.grantor]);
    if (ext.grantee) rows.push(['Grantee / Assignee', ext.grantee]);
    if (ext.executionDate || ext.dateOfExecution) rows.push(['Execution Date', ext.executionDate || ext.dateOfExecution]);
    if (ext.surveyPlanNumber) rows.push(['Survey Plan Number', ext.surveyPlanNumber]);
    if (ext.surveyorName) rows.push(['SURCON Surveyor', ext.surveyorName]);
    if (ext.surveyCoordinates) rows.push(['Survey Coordinates', ext.surveyCoordinates]);
    if (typeof ext.hasGovernorConsent === 'boolean') {
      rows.push(['Governor\'s Consent Stamp', ext.hasGovernorConsent ? 'Detected in scan' : 'Not detected']);
    }
    if (typeof ext.hasSurconSeal === 'boolean') {
      rows.push(['SURCON Official Seal', ext.hasSurconSeal ? 'Detected in scan' : 'Not detected']);
    }
    if (typeof ext.hasBeaconNumbers === 'boolean') {
      rows.push(['Beacon Identifiers', ext.hasBeaconNumbers ? 'Detected in scan' : 'Not detected']);
    }
    if (data.notes || ext.clientNotes) rows.push(['Reference Notes', data.notes || ext.clientNotes]);
    if (data.r2Key) rows.push(['Storage Object Key', data.r2Key]);

    return rows.map(([k, v]) => `
      <div class="deed-kv-row">
        <span class="deed-kv-key">${escapeHtml(k)}</span>
        <span class="deed-kv-val">${escapeHtml(v)}</span>
      </div>
    `).join('');
  }

  function renderSuccessOutput(data) {
    const output = byId('deed-scan-output');
    if (!output) return;

    output.dataset.state = 'ready';
    output.style.display = 'block';

    const verdict = (data.verdict || 'review').toLowerCase();
    const verdictMeta = verdict === 'clear'
      ? { cls: 'deed-badge-clear', text: 'Title Clear' }
      : verdict === 'high_risk'
        ? { cls: 'deed-badge-risk', text: 'High Risk Flagged' }
        : { cls: 'deed-badge-review', text: 'Manual Registry Review Required' };

    const flags = Array.isArray(data.flags) ? data.flags : [];
    const ext = data.extractedFields && typeof data.extractedFields === 'object' ? data.extractedFields : {};
    const riskScore = typeof data.riskScore === 'number' ? data.riskScore : 0;

    const flagsSection = flags.length
      ? `<div class="deed-flags-panel">
           <div class="deed-section-label">Anomaly and Compliance Flags</div>
           <ul class="deed-flags-list">${flags.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
         </div>`
      : `<div class="deed-clear-panel">
           No structural or syntax anomalies flagged in this document submission.
         </div>`;

    const summarySection = ext.summary
      ? `<div class="deed-summary-block">
           <div class="deed-section-label">Extracted Summary</div>
           <p>${escapeHtml(ext.summary)}</p>
         </div>`
      : '';

    const ocrSnippetSection = ext.ocrSnippet
      ? `<div class="deed-ocr-snippet">
           <div class="deed-section-label">OCR Text Excerpt</div>
           <pre>${escapeHtml(ext.ocrSnippet)}</pre>
         </div>`
      : '';

    const downloadAction = data.r2Key
      ? `<a class="deed-download-link" href="${DEED_DOCUMENT_DOWNLOAD_URL}?key=${encodeURIComponent(data.r2Key)}" target="_blank" rel="noopener noreferrer">View Archived Document</a>`
      : '';

    output.innerHTML = `
      <div class="deed-output-header">
        <div class="deed-output-badges">
          <span class="deed-badge ${verdictMeta.cls}">${escapeHtml(verdictMeta.text)}</span>
          <span style="font-size:11.5px; font-weight:700; color:#1d4ed8; background:#eff6ff; border:1px solid #bfdbfe; padding:3px 9px; border-radius:999px;">FCT / ${escapeHtml(data.extractedFields?.areaCouncil || 'AMAC')}</span>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          ${data.id ? `<button type="button" class="btn-sm ghost" style="padding:4px 10px; height:auto; font-size:11.5px;" onclick="window.openDeedCertificate(${Number(data.id)})">Verification Certificate</button>` : ''}
          ${downloadAction}
        </div>
      </div>
      ${summarySection}
      <div class="deed-kv-grid">
        ${buildStructuredFieldsHtml(data)}
      </div>
      ${flagsSection}
      ${ocrSnippetSection}
      <div style="margin-top:12px; padding-top:10px; border-top:1px solid #e2e8f0; display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn-sm ghost" style="padding:5px 11px; height:auto; font-size:11.5px;" onclick="switchView('gis')">Verify Coordinates in GIS Engine →</button>
        <button type="button" class="btn-sm ghost" style="padding:5px 11px; height:auto; font-size:11.5px;" onclick="switchView('omonile')">Check Area Safety &amp; Risk →</button>
        ${(data.verdict || '').toLowerCase() !== 'clear' ? `<button type="button" class="btn-sm" style="padding:5px 11px; height:auto; font-size:11.5px;" onclick="window.requestManualLegalReview('${escapeHtml(data.fileName || '').replace(/'/g, "\\'")}', '${escapeHtml(data.regNumber || '').replace(/'/g, "\\'")}')">Request Manual Legal Review →</button>` : ''}
      </div>
    `;
  }

  function renderStepProgress(category, regNumber) {
    const output = byId('deed-scan-output');
    if (!output) return;
    output.style.display = 'block';
    output.innerHTML = `
      <div style="padding:14px 16px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:9px;">
        <div style="font-size:13px; font-weight:800; color:#0b1b30; margin-bottom:10px;">Scanning ${escapeHtml(category)}${regNumber ? ` (${escapeHtml(regNumber)})` : ''} against FCT / AGIS Standards</div>
        <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:8px; font-size:11.5px;">
          <div id="deedStep1" style="padding:7px 9px; border-radius:7px; background:#eff6ff; border:1px solid #bfdbfe; color:#1d4ed8; font-weight:700;">1. Upload to R2</div>
          <div id="deedStep2" style="padding:7px 9px; border-radius:7px; background:#ffffff; border:1px solid #e2e8f0; color:#64748b; font-weight:600;">2. AI OCR &amp; Seals</div>
          <div id="deedStep3" style="padding:7px 9px; border-radius:7px; background:#ffffff; border:1px solid #e2e8f0; color:#64748b; font-weight:600;">3. AGIS Format Check</div>
          <div id="deedStep4" style="padding:7px 9px; border-radius:7px; background:#ffffff; border:1px solid #e2e8f0; color:#64748b; font-weight:600;">4. Forensic Report</div>
        </div>
      </div>
    `;
    setTimeout(() => {
      const s2 = byId('deedStep2');
      if (s2) { s2.style.background = '#eff6ff'; s2.style.borderColor = '#bfdbfe'; s2.style.color = '#1d4ed8'; s2.style.fontWeight = '700'; }
    }, 650);
    setTimeout(() => {
      const s3 = byId('deedStep3');
      if (s3) { s3.style.background = '#eff6ff'; s3.style.borderColor = '#bfdbfe'; s3.style.color = '#1d4ed8'; s3.style.fontWeight = '700'; }
    }, 1500);
  }

  async function runDeedScan() {
    if (isScanning) return;

    const categoryEl = byId('deed-category');
    const councilEl = byId('deed-area-council');
    const regEl = byId('deed-reg-number');
    const notesEl = byId('deed-notes');
    const submitBtn = byId('run-deed-scan-btn');

    const category = categoryEl ? categoryEl.value.trim() : 'Deed of Assignment';
    const areaCouncil = councilEl ? councilEl.value.trim() : 'AMAC';
    const registrationNumber = regEl ? regEl.value.trim() : '';
    const notes = notesEl ? notesEl.value.trim() : '';

    const fileError = validateDeedFile(selectedFile);
    if (fileError) {
      renderErrorOutput(fileError);
      return;
    }

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('category', category);
    formData.append('docType', category);
    formData.append('areaCouncil', areaCouncil);
    formData.append('registrationNumber', registrationNumber);
    formData.append('regNumber', registrationNumber);
    formData.append('notes', notes);

    const userEmail = getActiveUserEmail();
    if (userEmail) {
      formData.append('email', userEmail);
    }

    isScanning = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.dataset.originalLabel = submitBtn.textContent;
      submitBtn.textContent = 'Scanning Document...';
    }
    renderStepProgress(category, registrationNumber);

    try {
      const response = await fetch(DEED_VERIFICATION_API_URL, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        body: formData
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload || payload.status !== 'success') {
        const errMsg = (payload && payload.message)
          ? payload.message
          : `Document verification failed (HTTP ${response.status}).`;
        renderErrorOutput(errMsg);
        return;
      }

      renderSuccessOutput(payload);
      await loadUserDocuments();
    } catch (_) {
      renderErrorOutput('Unable to reach the verification API right now. Check your connection and try again.');
    } finally {
      isScanning = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = submitBtn.dataset.originalLabel || 'Verify & Scan Document';
      }
    }
  }

  window.requestManualLegalReview = function (fileName, regNumber) {
    if (typeof window.closeDeedReportModal === 'function') window.closeDeedReportModal();
    if (typeof window.switchView === 'function') window.switchView('chat');
    setTimeout(() => {
      const inp = byId('dashChatInput');
      if (inp) {
        inp.value = `Manual Legal Review Request (FCT/AGIS): Please review "${fileName || 'my uploaded deed'}"${regNumber ? ` (Reg No: ${regNumber})` : ''} with our compliance desk.`;
        inp.focus();
      }
    }, 100);
  };

  window.openDeedCertificate = function (docId) {
    const doc = storedDocsCache.find(d => Number(d.id) === Number(docId));
    if (!doc) return;
    const verdict = (doc.verdict || 'review').toUpperCase();
    const certId = `APX-FCT-${String(doc.id).padStart(5, '0')}`;
    const verifyUrl = `https://apexxcrestway.com/dashboard#deed`;
    const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&data=${encodeURIComponent(verifyUrl + '?cert=' + certId)}`;
    const ef = doc.extractedFields || {};
    const win = window.open('', '_blank', 'width=760,height=840');
    if (!win) return;
    win.document.write(`<!DOCTYPE html><html><head><title>APEXXCRESTWAY Verification Certificate ${certId}</title>
      <style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#0b1b30;padding:30px;max-width:680px;margin:0 auto;}
      .head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0b1b30;padding-bottom:14px;margin-bottom:18px;}
      .badge{display:inline-block;padding:4px 12px;border-radius:999px;font-weight:800;font-size:12px;background:${verdict === 'CLEAR' ? '#ecfdf5' : '#fef2f2'};color:${verdict === 'CLEAR' ? '#065f46' : '#991b1b'};border:1px solid ${verdict === 'CLEAR' ? '#a7f3d0' : '#fecaca'};}
      table{width:100%;border-collapse:collapse;margin:14px 0;} td{border:1px solid #e2e8f0;padding:9px 12px;font-size:13px;} td:first-child{font-weight:700;background:#f8fafc;width:36%;}
      .foot{margin-top:20px;padding:12px;background:#f8fafc;border:1px solid #cbd5e1;font-size:11.5px;color:#475569;}
      @media print{.noprint{display:none;}}</style></head><body>
      <div class="head">
        <div><h1 style="margin:0;font-size:20px;">APEXXCRESTWAY</h1><div style="font-size:12px;color:#475569;">FCT / Abuja Title Document Verification Summary</div></div>
        <img src="${qrSrc}" alt="QR Verification" width="90" height="90" style="border:1px solid #cbd5e1;padding:3px;border-radius:6px;">
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <div><b>Certificate ID:</b> ${certId}</div>
        <span class="badge">${verdict === 'CLEAR' ? 'VERIFIED (CLEAR)' : verdict}</span>
      </div>
      <table>
        <tr><td>Document Category</td><td>${escapeHtml(doc.docType || '—')}</td></tr>
        <tr><td>File Name</td><td>${escapeHtml(doc.fileName || '—')}</td></tr>
        <tr><td>FCT Area Council</td><td>${escapeHtml(doc.areaCouncil || 'AMAC')}, FCT Abuja</td></tr>
        <tr><td>Statutory Reg / Plan No.</td><td>${escapeHtml(doc.regNumber || 'Not provided')}</td></tr>
        <tr><td>Grantor / Assignor</td><td>${escapeHtml(ef.grantor || '—')}</td></tr>
        <tr><td>Grantee / Assignee</td><td>${escapeHtml(ef.grantee || '—')}</td></tr>
        <tr><td>SURCON Seal / Signatures</td><td>${typeof ef.hasSurconSeal === 'boolean' ? (ef.hasSurconSeal ? 'Detected' : 'Not detected') : 'Screened'}</td></tr>
        <tr><td>Compliance Desk Notes</td><td>${escapeHtml(doc.reviewNotes || ef.summary || 'Automated FCT/AGIS document check completed.')}</td></tr>
        <tr><td>Scan Timestamp</td><td>${escapeHtml(doc.createdAt || '—')}</td></tr>
      </table>
      <div class="foot">This certificate summarizes APEXXCRESTWAY's automated and compliance-desk screening. Final legal title confirmation remains subject to physical AGIS / FCDA registry search.</div>
      <div class="noprint" style="margin-top:16px;"><button onclick="window.print()" style="padding:9px 18px;background:#0b1b30;color:#fff;border:none;border-radius:7px;font-weight:700;cursor:pointer;">Print / Save as PDF</button></div>
    </body></html>`);
    win.document.close();
  };

  window.openDeedReportModal = function (docId) {
    const doc = storedDocsCache.find(d => Number(d.id) === Number(docId));
    const modal = byId('deedReportModal');
    const body = byId('deedReportModalBody');
    if (!doc || !modal || !body) return;

    const verdict = (doc.verdict || 'review').toLowerCase();
    const badgeCls = verdict === 'clear' ? 'deed-badge-clear' : verdict === 'high_risk' ? 'deed-badge-risk' : 'deed-badge-review';
    const badgeText = verdict === 'clear' ? 'Verified' : verdict === 'high_risk' ? 'High Risk' : 'Review';
    const ef = doc.extractedFields || {};
    const flags = Array.isArray(doc.flags) ? doc.flags : [];
    const safeNameJs = escapeHtml(doc.fileName || '').replace(/'/g, "\\'");
    const safeRegJs = escapeHtml(doc.regNumber || '').replace(/'/g, "\\'");

    const checks = [
      ['FCT / AGIS Jurisdiction', `${doc.areaCouncil || 'AMAC'} Area Council, FCT Abuja`],
      ['Statutory Registration Format', doc.regNumber ? `Recorded (${doc.regNumber})` : 'Missing registration / plan number'],
      ['Signature & Seal Detection', typeof ef.hasSurconSeal === 'boolean' ? (ef.hasSurconSeal ? 'Official Seal Detected' : 'Seal Not Detected — Manual Check Advised') : (ef.aiEngine || 'Screened')],
      ['Governor\'s Consent / Title Stamp', typeof ef.hasGovernorConsent === 'boolean' ? (ef.hasGovernorConsent ? 'Detected' : 'Not Detected') : 'Check on AGIS Registry'],
      ['Metadata & Tampering Signals', flags.length ? `${flags.length} flag(s) noted below` : 'No tampering anomalies detected'],
      ['Grantor / Grantee', (ef.grantor || ef.grantee) ? `${ef.grantor || '—'} → ${ef.grantee || '—'}` : 'Not extracted']
    ];

    body.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
        <div>
          <div style="font-size:15px; font-weight:800; color:#0b1b30;">${escapeHtml(doc.fileName || 'Document')}</div>
          <div style="font-size:12px; color:#64748b;">${escapeHtml(doc.docType || 'Title Document')} · ${escapeHtml(doc.areaCouncil || 'AMAC')}, FCT Abuja</div>
        </div>
        <span class="deed-badge ${badgeCls}">${escapeHtml(badgeText)}</span>
      </div>
      ${ef.summary ? `<div style="background:#f8fafc; border-left:3px solid #1d4ed8; padding:10px 12px; border-radius:6px; font-size:12.5px; color:#1e293b; margin-bottom:12px;"><b>Verification Summary:</b> ${escapeHtml(ef.summary)}</div>` : ''}
      <div style="display:grid; gap:7px; margin-bottom:14px;">
        ${checks.map(([k, v]) => `
          <div style="display:flex; justify-content:space-between; gap:10px; padding:8px 10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:7px; font-size:12.5px;">
            <span style="color:#475569; font-weight:700;">${escapeHtml(k)}</span>
            <span style="color:#0b1b30; font-weight:600; text-align:right;">${escapeHtml(v)}</span>
          </div>
        `).join('')}
      </div>
      ${flags.length ? `<div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:10px 12px; font-size:12px; color:#991b1b; margin-bottom:12px;"><b>Why This Requires Review:</b><ul style="margin:6px 0 0 18px; padding:0;">${flags.map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul></div>` : ''}
      ${doc.reviewNotes ? `<div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:8px; padding:10px 12px; font-size:12px; color:#065f46; margin-bottom:12px;"><b>Compliance Desk Note:</b> ${escapeHtml(doc.reviewNotes)}</div>` : ''}
      <div style="display:flex; flex-wrap:wrap; gap:8px; padding-top:10px; border-top:1px solid #e2e8f0;">
        ${verdict !== 'clear' ? `<button type="button" class="btn-sm" onclick="window.requestManualLegalReview('${safeNameJs}', '${safeRegJs}')">Request Manual Legal Review →</button>` : ''}
        <button type="button" class="btn-sm ghost" style="font-size:12px; padding:6px 11px; height:auto;" onclick="window.openDeedCertificate(${Number(doc.id)})">Verification Certificate (PDF)</button>
        <button type="button" class="btn-sm ghost" style="font-size:12px; padding:6px 11px; height:auto;" onclick="window.closeDeedReportModal(); switchView('gis')">Inspect in GIS Coordinates →</button>
        <button type="button" class="btn-sm ghost" style="font-size:12px; padding:6px 11px; height:auto;" onclick="window.closeDeedReportModal(); switchView('omonile')">Check Area Safety →</button>
      </div>
    `;
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  };

  window.closeDeedReportModal = function () {
    const modal = byId('deedReportModal');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = '';
  };

  window.openDeedDeleteModal = function (docId) {
    const doc = storedDocsCache.find(d => Number(d.id) === Number(docId));
    if (!doc) return;
    if (doc.lockedForDeletion) return;
    pendingDeleteDoc = doc;
    const modal = byId('deedDeleteModal');
    const info = byId('deedDeleteInfo');
    const reason = byId('deedDeleteReason');
    const msg = byId('deedDeleteMsg');
    if (info) {
      info.innerHTML = `You are about to remove <b>${escapeHtml(doc.fileName || 'Document')}</b>${doc.regNumber ? ` (Reg No: <b>${escapeHtml(doc.regNumber)}</b>)` : ''} from your active table. A compliance audit log will remain preserved.`;
    }
    if (reason) reason.value = '';
    if (msg) msg.textContent = '';
    if (modal) {
      modal.style.display = 'flex';
      document.body.style.overflow = 'hidden';
    }
  };

  window.closeDeedDeleteModal = function () {
    pendingDeleteDoc = null;
    const modal = byId('deedDeleteModal');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = '';
  };

  async function confirmDeedSoftDelete() {
    if (!pendingDeleteDoc) return;
    const btn = byId('deedConfirmDeleteBtn');
    const msg = byId('deedDeleteMsg');
    const reason = (byId('deedDeleteReason')?.value || '').trim();
    if (btn) { btn.disabled = true; btn.textContent = 'Removing...'; }
    try {
      const resp = await fetch(`${API_ORIGIN}/api/documents/${pendingDeleteDoc.id}/delete`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason || 'Archived by user' })
      });
      const res = await resp.json().catch(() => ({}));
      if (resp.ok && res.status === 'success') {
        window.closeDeedDeleteModal();
        await loadUserDocuments();
      } else if (msg) {
        msg.style.color = '#dc2626';
        msg.textContent = res.message || 'Could not remove document.';
      }
    } catch (_) {
      if (msg) { msg.style.color = '#dc2626'; msg.textContent = 'Network error removing document.'; }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Confirm Remove'; }
    }
  }

  function renderStoredDocumentsTable() {
    const tbody = byId('deedTableBody');
    if (!tbody) return;
    const q = (byId('deedFilterSearch')?.value || '').trim().toLowerCase();
    const cat = byId('deedFilterCat')?.value || 'all';
    const vFilter = byId('deedFilterVerdict')?.value || 'all';

    let list = [...storedDocsCache];
    if (q) {
      list = list.filter(d => `${d.fileName || ''} ${d.regNumber || ''} ${d.docType || ''} ${d.areaCouncil || ''}`.toLowerCase().includes(q));
    }
    if (cat !== 'all') {
      list = list.filter(d => (d.docType || '').toLowerCase().includes(cat.toLowerCase()));
    }
    if (vFilter !== 'all') {
      list = list.filter(d => (d.verdict || 'review').toLowerCase() === vFilter);
    }

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="deed-table-empty">No matching verification documents found.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((d) => {
      const verdict = (d.verdict || 'review').toLowerCase();
      const badgeCls = verdict === 'clear' ? 'deed-badge-clear' : verdict === 'high_risk' ? 'deed-badge-risk' : 'deed-badge-review';
      const badgeText = verdict === 'clear' ? 'Verified' : verdict === 'high_risk' ? 'High Risk' : 'Review';
      const dlLink = d.r2Key
        ? `<a href="${DEED_DOCUMENT_DOWNLOAD_URL}?key=${encodeURIComponent(d.r2Key)}" target="_blank" rel="noopener noreferrer" class="deed-table-link">Download</a>`
        : '—';
      const dateStr = d.createdAt ? new Date(d.createdAt).toLocaleDateString() : '—';
      const trashBtn = d.lockedForDeletion
        ? `<button type="button" disabled title="Locked: attached to an active Milestone Escrow or verified listing" style="background:none; border:1px solid #e2e8f0; border-radius:6px; padding:3px 6px; color:#94a3b8; cursor:not-allowed; font-size:11px;">Locked</button>`
        : `<button type="button" onclick="window.openDeedDeleteModal(${Number(d.id)})" title="Remove document from active table" aria-label="Delete document" style="background:none; border:1px solid #fecaca; border-radius:6px; padding:4px 6px; color:#dc2626; cursor:pointer; display:inline-flex; align-items:center;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>`;

      return `
        <tr>
          <td>
            <span class="deed-cat-tag">${escapeHtml((d.docType || 'document').replace(/_/g, ' '))}</span>
            <div style="font-size:10.5px; color:#64748b; margin-top:2px;">${escapeHtml(d.areaCouncil || 'AMAC')}, FCT</div>
          </td>
          <td class="deed-file-cell">
            <button type="button" onclick="window.openDeedReportModal(${Number(d.id)})" style="background:none; border:none; padding:0; text-align:left; font-weight:700; color:#0b1b30; cursor:pointer; text-decoration:underline;">${escapeHtml(d.fileName || 'document.pdf')}</button>
          </td>
          <td>${escapeHtml(d.regNumber || '—')}</td>
          <td>
            <button type="button" onclick="window.openDeedReportModal(${Number(d.id)})" style="background:none; border:none; padding:0; cursor:pointer;">
              <span class="deed-badge deed-badge-sm ${badgeCls}">${escapeHtml(badgeText)}</span>
            </button>
            ${d.reviewNotes ? `<div style="font-size:11px; color:#334155; margin-top:4px; max-width:200px; line-height:1.35;"><b>Desk:</b> ${escapeHtml(d.reviewNotes)}</div>` : ''}
          </td>
          <td class="deed-date-cell">${escapeHtml(dateStr)}</td>
          <td>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
              <button type="button" onclick="window.openDeedReportModal(${Number(d.id)})" class="btn-sm ghost" style="padding:3px 8px; height:auto; font-size:11px;">Report</button>
              ${dlLink}
              ${trashBtn}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function loadUserDocuments() {
    const tbody = byId('deedTableBody');
    if (!tbody) return;

    try {
      const response = await fetch(DEED_DOCUMENTS_LIST_URL, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store'
      });
      const res = await response.json().catch(() => null);

      if (response.ok && res && res.status === 'success' && Array.isArray(res.documents)) {
        storedDocsCache = res.documents;
        renderStoredDocumentsTable();
      } else {
        tbody.innerHTML = '<tr><td colspan="6" class="deed-table-empty">No documents uploaded yet. Select a deed or survey plan above to begin verification.</td></tr>';
      }
    } catch (_) {
      tbody.innerHTML = '<tr><td colspan="6" class="deed-table-error">Could not load stored verification documents.</td></tr>';
    }
  }

  function initDeedScanner() {
    const form = byId('deed-scanner-form');
    const fileInput = byId('deed-file-input');
    const dropzone = byId('deed-dropzone');
    const clearBtn = byId('deed-clear-file-btn');
    const scanBtn = byId('run-deed-scan-btn');
    const refreshBtn = byId('deedRefreshListBtn');

    if (!form || !fileInput || !dropzone || !scanBtn) return;

    if (form.dataset.initialized === 'true') return;
    form.dataset.initialized = 'true';

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runDeedScan();
    });

    dropzone.addEventListener('click', (e) => {
      if (e.target && e.target.closest('#deed-clear-file-btn')) return;
      fileInput.click();
    });

    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (document.activeElement && document.activeElement.id === 'deed-clear-file-btn') return;
        e.preventDefault();
        fileInput.click();
      }
    });

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });

    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('is-dragover');
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      const droppedFiles = e.dataTransfer && e.dataTransfer.files;
      if (droppedFiles && droppedFiles.length > 0) {
        setSelectedFile(droppedFiles[0]);
      }
    });

    fileInput.addEventListener('change', (e) => {
      const files = e.target.files;
      setSelectedFile(files && files.length > 0 ? files[0] : null);
    });

    if (clearBtn) {
      clearBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setSelectedFile(null);
      });
    }

    scanBtn.addEventListener('click', (e) => {
      e.preventDefault();
      runDeedScan();
    });

    if (refreshBtn) {
      refreshBtn.addEventListener('click', (e) => {
        e.preventDefault();
        loadUserDocuments();
      });
    }

    ['deedFilterSearch', 'deedFilterCat', 'deedFilterVerdict'].forEach((id) => {
      const el = byId(id);
      if (el) el.addEventListener(id === 'deedFilterSearch' ? 'input' : 'change', renderStoredDocumentsTable);
    });
    const confirmDel = byId('deedConfirmDeleteBtn');
    if (confirmDel) confirmDel.addEventListener('click', confirmDeedSoftDelete);

    const deedView = byId('userView-deed');
    if (deedView && deedView.style.display !== 'none') {
      loadUserDocuments();
    }
  }

  window.loadUserDocuments = loadUserDocuments;
  window.ApexxDeedScanner = {
    DEED_VERIFICATION_API_URL,
    initDeedScanner,
    runDeedScan,
    loadUserDocuments,
    clearSelectedFile: () => setSelectedFile(null)
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDeedScanner);
  } else {
    initDeedScanner();
  }
})();
