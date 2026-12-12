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
          <span class="deed-score-pill">Risk Score: ${escapeHtml(String(riskScore))}/100</span>
        </div>
        ${downloadAction}
      </div>
      ${summarySection}
      <div class="deed-kv-grid">
        ${buildStructuredFieldsHtml(data)}
      </div>
      ${flagsSection}
      ${ocrSnippetSection}
    `;
  }

  async function runDeedScan() {
    if (isScanning) return;

    const categoryEl = byId('deed-category');
    const regEl = byId('deed-reg-number');
    const notesEl = byId('deed-notes');
    const submitBtn = byId('run-deed-scan-btn');

    const category = categoryEl ? categoryEl.value.trim() : 'Deed of Assignment';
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
    renderProcessingOutput(category, registrationNumber);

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

      if (response.ok && res && res.status === 'success' && Array.isArray(res.documents) && res.documents.length) {
        tbody.innerHTML = res.documents.map((d) => {
          const verdict = (d.verdict || 'review').toLowerCase();
          const badgeCls = verdict === 'clear'
            ? 'deed-badge-clear'
            : verdict === 'high_risk'
              ? 'deed-badge-risk'
              : 'deed-badge-review';
          const badgeText = verdict === 'clear'
            ? 'Verified'
            : verdict === 'high_risk'
              ? 'High Risk'
              : 'Review';
          const dlLink = d.r2Key
            ? `<a href="${DEED_DOCUMENT_DOWNLOAD_URL}?key=${encodeURIComponent(d.r2Key)}" target="_blank" rel="noopener noreferrer" class="deed-table-link">Download</a>`
            : '—';
          const dateStr = d.createdAt ? new Date(d.createdAt).toLocaleDateString() : '—';

          return `
            <tr>
              <td><span class="deed-cat-tag">${escapeHtml((d.docType || 'document').replace(/_/g, ' '))}</span></td>
              <td class="deed-file-cell">${escapeHtml(d.fileName || 'document.pdf')}</td>
              <td>${escapeHtml(d.regNumber || '—')}</td>
              <td>
                <span class="deed-badge deed-badge-sm ${badgeCls}">${escapeHtml(badgeText)}</span>
                ${d.reviewNotes ? `<div style="font-size:11px; color:#334155; margin-top:4px; max-width:200px; line-height:1.35;"><b>Desk:</b> ${escapeHtml(d.reviewNotes)}</div>` : ''}
                ${d.reviewedBy ? `<div style="font-size:10px; color:#065f46; margin-top:2px;">Signed off by Compliance Desk</div>` : ''}
              </td>
              <td><strong>${escapeHtml(String(d.riskScore ?? 0))}</strong>/100</td>
              <td class="deed-date-cell">${escapeHtml(dateStr)}</td>
              <td>${dlLink}</td>
            </tr>
          `;
        }).join('');
      } else {
        tbody.innerHTML = '<tr><td colspan="7" class="deed-table-empty">No documents uploaded yet. Select a deed or survey plan above to begin verification.</td></tr>';
      }
    } catch (_) {
      tbody.innerHTML = '<tr><td colspan="7" class="deed-table-error">Could not load stored verification documents.</td></tr>';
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
