/**
 * APEXXCRESTWAY — Tool 2: Cadastral Coordinate Engine & Master Plan Verifier (FCT / Abuja · Zone 32N)
 * Adds Multi-Beacon / Polygon Schedule, Area & Closure Calculation, Map Layers Toggle,
 * Export PDF / KML / GeoJSON, Plot Labels, Collapsible Technical Audit Details & Guarded Soft Delete.
 */
(() => {
  'use strict';

  const API_ORIGIN = (typeof API_BASE !== 'undefined' && API_BASE)
    ? API_BASE
    : 'https://apexxcrestway-api.apexxcrestway.workers.dev';

  const $id = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  let lastGisPayload = null;
  let lastPolygonCoords = []; // [{ label, northing, easting, lat, lng }]
  let activeMapLayerFlags = { acquisitions: true, corridors: false, green: false };

  // Pure JS Minna Datum UTM Zone 32N -> WGS-84 converter (Clarke 1880 + SURCON Molodensky ΔX=-92, ΔY=-93, ΔZ=+122)
  function minnaUtmToWgs84Client(easting, northing, zone = 32) {
    const a = 6378249.145;
    const f = 1 / 293.465;
    const e2 = 2 * f - f * f;
    const ePrime2 = e2 / (1 - e2);
    const k0 = 0.9996;
    const x = easting - 500000.0;
    const y = northing;
    const M = y / k0;
    const mu = M / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * Math.pow(e2, 3)) / 256));
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    const phi1 = mu
      + ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu)
      + ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu)
      + ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu);
    const N1 = a / Math.sqrt(1 - e2 * Math.sin(phi1) * Math.sin(phi1));
    const T1 = Math.tan(phi1) * Math.tan(phi1);
    const C1 = ePrime2 * Math.cos(phi1) * Math.cos(phi1);
    const R1 = (a * (1 - e2)) / Math.pow(1 - e2 * Math.sin(phi1) * Math.sin(phi1), 1.5);
    const D = x / (N1 * k0);
    let latRad = phi1 - ((N1 * Math.tan(phi1)) / R1) * (
      (D * D) / 2
      - ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ePrime2) * Math.pow(D, 4)) / 24
      + ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ePrime2 - 3 * C1 * C1) * Math.pow(D, 6)) / 720
    );
    const lon0 = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);
    let lngRad = lon0 + (
      D
      - ((1 + 2 * T1 + C1) * Math.pow(D, 3)) / 6
      + ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ePrime2 + 24 * T1 * T1) * Math.pow(D, 5)) / 120
    ) / Math.cos(phi1);

    // Molodensky Datum Shift (Minna -> WGS-84: dX=-92, dY=-93, dZ=+122)
    const dX = -92, dY = -93, dZ = 122;
    const da = 6378137.0 - a;
    const df = (1 / 298.257223563) - f;
    const sinLat = Math.sin(latRad), cosLat = Math.cos(latRad);
    const sinLng = Math.sin(lngRad), cosLng = Math.cos(lngRad);
    const rn = a / Math.sqrt(1 - e2 * sinLat * sinLat);
    const rm = (a * (1 - e2)) / Math.pow(1 - e2 * sinLat * sinLat, 1.5);
    const dLat = ((-dX * sinLat * cosLng - dY * sinLat * sinLng + dZ * cosLat) + (a * df + f * da) * Math.sin(2 * latRad)) / rm;
    const dLng = (-dX * sinLng + dY * cosLng) / (rn * cosLat);
    latRad += dLat;
    lngRad += dLng;
    return {
      lat: Math.round((latRad * 180 / Math.PI) * 1000000) / 1000000,
      lng: Math.round((lngRad * 180 / Math.PI) * 1000000) / 1000000
    };
  }

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (deg) => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Planar UTM Shoelace area in sqm (exact for survey beacons in meters)
  function computePolygonMetrics(beacons) {
    if (!beacons || beacons.length < 3) return { areaSqm: 0, hectares: 0, perimeterM: 0, segments: [] };
    let area2 = 0;
    let perimeterM = 0;
    const segments = [];
    for (let i = 0; i < beacons.length; i++) {
      const a = beacons[i];
      const b = beacons[(i + 1) % beacons.length];
      area2 += (a.easting * b.northing) - (b.easting * a.northing);
      const dist = Math.hypot(b.easting - a.easting, b.northing - a.northing);
      perimeterM += dist;
      segments.push({ from: a.label, to: b.label, meters: Math.round(dist * 100) / 100 });
    }
    const areaSqm = Math.abs(area2) / 2;
    return {
      areaSqm: Math.round(areaSqm * 100) / 100,
      hectares: Math.round((areaSqm / 10000) * 10000) / 10000,
      perimeterM: Math.round(perimeterM * 100) / 100,
      segments
    };
  }

  /* ==================== MULTI-BEACON ROW MANAGER ==================== */
  function addBeaconRow(label = '', northing = '', easting = '') {
    const tbody = $id('gisBeaconRows');
    if (!tbody) return;
    const idx = tbody.children.length + 1;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" class="gis-b-lbl" value="${esc(label || 'PB' + idx)}" style="width:76px; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;"></td>
      <td><input type="text" class="gis-b-n" value="${esc(northing)}" placeholder="e.g. 998500.00" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;"></td>
      <td><input type="text" class="gis-b-e" value="${esc(easting)}" placeholder="e.g. 334000.00" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;"></td>
      <td><button type="button" class="gis-b-rm" style="background:none; border:1px solid #fecaca; color:#dc2626; border-radius:6px; padding:4px 8px; font-size:11px; cursor:pointer;">Remove</button></td>
    `;
    tr.querySelector('.gis-b-rm').addEventListener('click', () => {
      if (tbody.children.length > 3) tr.remove();
    });
    tbody.appendChild(tr);
  }

  function seedDefaultBeacons() {
    const tbody = $id('gisBeaconRows');
    if (!tbody || tbody.children.length) return;
    // Sample 600sqm Guzape FCT Abuja rectangular beacon schedule (Zone 32N)
    addBeaconRow('PB1', '998500.00', '334000.00');
    addBeaconRow('PB2', '998500.00', '334020.00');
    addBeaconRow('PB3', '998530.00', '334020.00');
    addBeaconRow('PB4', '998530.00', '334000.00');
  }

  function parseCsvBeacons(text) {
    const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const out = [];
    for (const line of lines) {
      const parts = line.split(/[,\t;]+|\s{2,}/).map(s => s.trim()).filter(Boolean);
      if (parts.length === 2) {
        const n = parseFloat(parts[0]), e = parseFloat(parts[1]);
        if (!isNaN(n) && !isNaN(e)) out.push({ label: `PB${out.length + 1}`, northing: n, easting: e });
      } else if (parts.length >= 3) {
        const n = parseFloat(parts[1]), e = parseFloat(parts[2]);
        if (!isNaN(n) && !isNaN(e)) out.push({ label: parts[0], northing: n, easting: e });
      }
    }
    return out;
  }

  /* ==================== EXPORT HELPERS (PDF / KML / GeoJSON) ==================== */
  function downloadTextFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  window.exportGisGeoJson = function () {
    if (!lastGisPayload) return;
    const p = lastGisPayload;
    const features = [];
    if (lastPolygonCoords.length >= 3) {
      const ring = lastPolygonCoords.map(c => [c.lng, c.lat]);
      ring.push([lastPolygonCoords[0].lng, lastPolygonCoords[0].lat]);
      features.push({
        type: 'Feature',
        properties: { name: p.plotLabel || 'FCT Abuja Plot Polygon', zone: 'UTM Zone 32N', datum: 'Minna -> WGS-84', areaSqm: p.areaSqm || 0 },
        geometry: { type: 'Polygon', coordinates: [ring] }
      });
    } else {
      features.push({
        type: 'Feature',
        properties: { name: p.plotLabel || 'FCT Abuja Plot Pin', zone: 'UTM Zone 32N', datum: 'Minna -> WGS-84', verdict: p.zoneType },
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] }
      });
    }
    downloadTextFile(`apexx-fct-plot-${Date.now()}.geojson`, JSON.stringify({ type: 'FeatureCollection', features }, null, 2), 'application/geo+json');
  };

  window.exportGisKml = function () {
    if (!lastGisPayload) return;
    const p = lastGisPayload;
    const name = esc(p.plotLabel || 'APEXXCRESTWAY FCT Abuja Plot');
    let geomXml = `<Point><coordinates>${p.lng},${p.lat},0</coordinates></Point>`;
    if (lastPolygonCoords.length >= 3) {
      const ringStr = [...lastPolygonCoords, lastPolygonCoords[0]].map(c => `${c.lng},${c.lat},0`).join(' ');
      geomXml = `<Polygon><outerBoundaryIs><LinearRing><coordinates>${ringStr}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
    }
    const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${name}</name>
    <Placemark>
      <name>${name}</name>
      <description>FCT Abuja · UTM Zone 32N · Minna Datum to WGS-84 (dX=-92m, dY=-93m, dZ=+122m) · Zone: ${esc(p.matchedZone || p.zoneType || 'Uncommitted')}</description>
      ${geomXml}
    </Placemark>
  </Document>
</kml>`;
    downloadTextFile(`apexx-fct-plot-${Date.now()}.kml`, kml, 'application/vnd.google-earth.kml+xml');
  };

  window.exportGisPdfSheet = function () {
    if (!lastGisPayload) return;
    const p = lastGisPayload;
    const win = window.open('', '_blank', 'width=760,height=840');
    if (!win) return;
    const beaconRows = lastPolygonCoords.length >= 3
      ? `<h3>Survey Beacon Schedule (${lastPolygonCoords.length} Beacons · Closed Polygon)</h3>
         <table><thead><tr><th>Beacon</th><th>Northing (m)</th><th>Easting (m)</th><th>WGS-84 Lat</th><th>WGS-84 Lng</th></tr></thead><tbody>
         ${lastPolygonCoords.map(c => `<tr><td>${esc(c.label)}</td><td>${c.northing}</td><td>${c.easting}</td><td>${c.lat.toFixed(6)}</td><td>${c.lng.toFixed(6)}</td></tr>`).join('')}
         </tbody></table>`
      : '';
    win.document.write(`<!DOCTYPE html><html><head><title>APEXXCRESTWAY Cadastral Verification Sheet</title>
      <style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#0b1b30;padding:28px;max-width:700px;margin:0 auto;}
      .head{border-bottom:2px solid #0b1b30;padding-bottom:12px;margin-bottom:16px;}
      table{width:100%;border-collapse:collapse;margin:12px 0;} th,td{border:1px solid #cbd5e1;padding:8px 10px;font-size:12.5px;text-align:left;} th{background:#f8fafc;}
      .note{margin-top:18px;padding:12px;background:#f8fafc;border:1px solid #cbd5e1;font-size:11.5px;color:#475569;}
      @media print{.noprint{display:none;}}</style></head><body>
      <div class="head"><h1 style="margin:0;font-size:20px;">APEXXCRESTWAY — Cadastral Verification Sheet</h1><div style="font-size:12px;color:#475569;">FCT / Abuja Master Plan &amp; Datum Conversion Report</div></div>
      <table>
        <tr><th style="width:36%;">Plot / File Label</th><td>${esc(p.plotLabel || 'Unlabeled FCT Plot')}</td></tr>
        <tr><th>WGS-84 Coordinates (Center)</th><td>${Number(p.lat).toFixed(6)}° N, ${Number(p.lng).toFixed(6)}° E</td></tr>
        <tr><th>Active UTM Zone &amp; Datum</th><td>Zone 32N (FCT / Abuja · CM 9°E) · Minna Datum (Clarke 1880) → WGS-84</td></tr>
        <tr><th>SURCON/OSGOF Molodensky Shift</th><td>ΔX = -92m, ΔY = -93m, ΔZ = +122m</td></tr>
        <tr><th>Resolved Mapbox Address</th><td>${esc(p.resolvedLocation || 'FCT Abuja')}</td></tr>
        <tr><th>Master Plan / Acquisition Status</th><td>${esc(p.matchedZone || p.zoneType || 'No Committed Acquisition Overlap')}</td></tr>
        ${p.areaSqm ? `<tr><th>Calculated Plot Area</th><td>${Number(p.areaSqm).toLocaleString('en-NG')} sqm (${(Number(p.areaSqm) / 10000).toFixed(4)} ha)</td></tr>` : ''}
      </table>
      ${beaconRows}
      <div class="note">Prepared for sharing with a SURCON-licensed surveyor for physical beacon re-establishment and official AGIS / FCDA cadastral charting verification.</div>
      <div class="noprint" style="margin-top:14px;"><button onclick="window.print()" style="padding:9px 18px;background:#0b1b30;color:#fff;border:none;border-radius:7px;font-weight:700;cursor:pointer;">Print / Save as PDF</button></div>
    </body></html>`);
    win.document.close();
  };

  /* ==================== POLYGON RUNNER ==================== */
  async function runPolygonCheck() {
    const resBox = $id('gisResult');
    const btn = $id('gisCheckBtn');
    const plotLabel = ($id('gisPlotLabel')?.value || '').trim();
    const csvRaw = ($id('gisCsvPaste')?.value || '').trim();

    let beacons = [];
    if (csvRaw) {
      beacons = parseCsvBeacons(csvRaw);
    } else {
      document.querySelectorAll('#gisBeaconRows tr').forEach((tr, i) => {
        const lbl = tr.querySelector('.gis-b-lbl')?.value.trim() || `PB${i + 1}`;
        const n = parseFloat(tr.querySelector('.gis-b-n')?.value);
        const e = parseFloat(tr.querySelector('.gis-b-e')?.value);
        if (!isNaN(n) && !isNaN(e)) beacons.push({ label: lbl, northing: n, easting: e });
      });
    }

    if (beacons.length < 3) {
      if (resBox) {
        resBox.className = 'result-box show';
        resBox.innerHTML = '<div class="msg-box msg-err">Enter at least 3 valid Northing/Easting beacon pairs (or paste a CSV schedule) to form a closed plot polygon.</div>';
      }
      return;
    }

    const converted = beacons.map((b) => ({
      ...b,
      ...minnaUtmToWgs84Client(b.easting, b.northing, 32)
    }));
    const metrics = computePolygonMetrics(converted);
    const centerLat = converted.reduce((s, c) => s + c.lat, 0) / converted.length;
    const centerLng = converted.reduce((s, c) => s + c.lng, 0) / converted.length;

    lastPolygonCoords = converted;

    if (btn) { btn.disabled = true; btn.textContent = 'Verifying Polygon...'; }
    try {
      const resp = await fetch(`${API_ORIGIN}/api/tools/gis-check`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: centerLat,
          lng: centerLng,
          northing: converted[0].northing,
          easting: converted[0].easting,
          utmZone: 32,
          plotLabel: plotLabel || `Polygon (${converted.length} Beacons)`,
          polygonPoints: converted,
          areaSqm: metrics.areaSqm
        })
      });
      const d = await resp.json();
      if (d.status !== 'success') {
        if (resBox) { resBox.className = 'result-box show'; resBox.innerHTML = `<div class="msg-box msg-err">${esc(d.message || 'Polygon verification failed.')}</div>`; }
        return;
      }
      lastGisPayload = { ...d, areaSqm: metrics.areaSqm, plotLabel: plotLabel || d.plotLabel };
      renderEnhancedGisOutput(lastGisPayload, metrics);
      if (typeof window.renderGisMapWithPolygon === 'function') {
        window.renderGisMapWithPolygon(d, converted, activeMapLayerFlags);
      }
      loadEnhancedGisHistory();
    } catch (_) {
      if (resBox) { resBox.className = 'result-box show'; resBox.innerHTML = '<div class="msg-box msg-err">Unable to reach GIS verification engine.</div>'; }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Convert & Verify Boundaries'; }
    }
  }

  function renderEnhancedGisOutput(d, polyMetrics = null) {
    const resBox = $id('gisResult');
    if (!resBox) return;
    resBox.className = 'result-box show';
    const isAcq = !!d.isGovernmentAcquisition;
    const verdictCls = isAcq ? 'bad' : 'ok';
    const verdictTxt = isAcq
      ? `ALERT: Overlaps ${d.matchedZone || 'Committed Government Acquisition'}`
      : (d.matchedZone ? `Matched Corridor: ${d.matchedZone}` : 'No Committed Acquisition Overlap Detected');

    const polyHtml = polyMetrics
      ? `<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:8px; margin:10px 0;">
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:7px; padding:8px 10px;"><div style="font-size:11px; color:#64748b; font-weight:700;">Plot Area</div><div style="font-size:15px; font-weight:800; color:#0b1b30;">${polyMetrics.areaSqm.toLocaleString('en-NG')} sqm</div><div style="font-size:11px; color:#475569;">${polyMetrics.hectares} hectares</div></div>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:7px; padding:8px 10px;"><div style="font-size:11px; color:#64748b; font-weight:700;">Perimeter</div><div style="font-size:15px; font-weight:800; color:#0b1b30;">${polyMetrics.perimeterM.toLocaleString('en-NG')} m</div><div style="font-size:11px; color:#065f46; font-weight:700;">Closed Polygon (${lastPolygonCoords.length} beacons)</div></div>
        </div>
        <div style="font-size:11.5px; color:#334155; background:#f8fafc; border:1px solid #e2e8f0; border-radius:7px; padding:8px 10px; margin-bottom:10px;">
          <b>Beacon-to-Beacon Distances:</b> ${polyMetrics.segments.map(s => `${esc(s.from)}→${esc(s.to)}: <b>${s.meters}m</b>`).join(' · ')}
        </div>`
      : '';

    resBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <span class="verdict ${verdictCls}">${esc(verdictTxt)}</span>
        <span style="font-size:11.5px; font-weight:700; color:#1d4ed8;">Zone 32N (FCT / Abuja)</span>
      </div>
      <div style="font-size:13px; color:#0b1b30; margin-bottom:6px;">
        <b>WGS-84:</b> ${Number(d.lat).toFixed(6)}° N, ${Number(d.lng).toFixed(6)}° E
        ${d.resolvedLocation ? ` · <span style="color:#475569;">${esc(d.resolvedLocation)}</span>` : ''}
      </div>
      ${polyHtml}
      <div style="display:flex; flex-wrap:wrap; gap:7px; margin:10px 0;">
        <a href="${esc(d.googleMapsUrl)}" target="_blank" rel="noopener" class="btn-sm ghost" style="padding:5px 10px; height:auto; font-size:11.5px; text-decoration:none;">Google Maps Pin →</a>
        <a href="${esc(d.osmUrl)}" target="_blank" rel="noopener" class="btn-sm ghost" style="padding:5px 10px; height:auto; font-size:11.5px; text-decoration:none;">OpenStreetMap Terrain →</a>
        <button type="button" class="btn-sm ghost" style="padding:5px 10px; height:auto; font-size:11.5px;" onclick="window.exportGisPdfSheet()">Export PDF</button>
        <button type="button" class="btn-sm ghost" style="padding:5px 10px; height:auto; font-size:11.5px;" onclick="window.exportGisKml()">Export KML</button>
        <button type="button" class="btn-sm ghost" style="padding:5px 10px; height:auto; font-size:11.5px;" onclick="window.exportGisGeoJson()">Export GeoJSON</button>
      </div>
      <details style="margin-top:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:9px 12px; font-size:12px;">
        <summary style="font-weight:800; color:#0b1b30; cursor:pointer;">Technical &amp; Audit Details (UTM Zone 32N · Molodensky Shift · Cross-Links)</summary>
        <div style="margin-top:8px; display:grid; gap:5px; color:#334155;">
          <div><b>Active Projection:</b> UTM Zone 32N (FCT / Abuja · Central Meridian 9°E)</div>
          <div><b>Datum Transformation:</b> Minna Datum (Clarke 1880 RGS) → WGS-84 · SURCON/OSGOF Molodensky Shift (<b>ΔX = -92m, ΔY = -93m, ΔZ = +122m</b>)</div>
          ${d.plotLabel ? `<div><b>Plot / File Label:</b> ${esc(d.plotLabel)}</div>` : ''}
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
            <button type="button" class="btn-sm ghost" style="padding:4px 10px; height:auto; font-size:11.5px;" onclick="switchView('deed')">Link to Deed Scanner →</button>
            <button type="button" class="btn-sm ghost" style="padding:4px 10px; height:auto; font-size:11.5px;" onclick="switchView('omonile')">Check Area Safety &amp; Risk →</button>
          </div>
        </div>
      </details>
    `;
  }

  /* ==================== GUARDED SOFT DELETE + DEDUPLICATED HISTORY ==================== */
  window.deleteGisHistoryCheck = async function (checkId) {
    if (!confirm('Remove this coordinate check from your history? (Audit trail remains preserved.)')) return;
    try {
      const resp = await fetch(`${API_ORIGIN}/api/gis/history/${checkId}/delete`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const res = await resp.json().catch(() => ({}));
      if (resp.ok && res.status === 'success') {
        loadEnhancedGisHistory();
      } else {
        alert(res.message || 'Could not remove coordinate check.');
      }
    } catch (_) {
      alert('Network error removing check.');
    }
  };

  window.editGisHistoryLabel = async function (checkId, currentLabel) {
    const next = prompt('Enter Plot / File Label for this coordinate check:', currentLabel || '');
    if (next === null) return;
    try {
      await fetch(`${API_ORIGIN}/api/gis/history/${checkId}/label`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plotLabel: next.trim() })
      });
      loadEnhancedGisHistory();
    } catch (_) { }
  };

  async function loadEnhancedGisHistory() {
    const wrap = $id('gisHistoryWrap');
    if (!wrap) return;
    try {
      const resp = await fetch(`${API_ORIGIN}/api/gis/history`, { credentials: 'include', cache: 'no-store' });
      const res = await resp.json();
      const rows = (res && res.status === 'success' && Array.isArray(res.checks)) ? res.checks : [];
      if (!rows.length) {
        wrap.innerHTML = '<div style="font-size:12.5px; color:#64748b;">No coordinate checks saved yet.</div>';
        return;
      }
      wrap.innerHTML = `
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Plot Label</th>
                <th>WGS-84 Coordinates</th>
                <th>Zone / Verdict</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => {
                const locked = !!r.linked_escrow_id;
                const safeLblJs = esc(r.plot_label || '').replace(/'/g, "\\'");
                const trashBtn = locked
                  ? `<button type="button" disabled title="Locked: linked to an active listing or Milestone Escrow" style="background:none; border:1px solid #e2e8f0; border-radius:5px; padding:3px 6px; color:#94a3b8; cursor:not-allowed; font-size:10.5px;">Locked</button>`
                  : `<button type="button" onclick="window.deleteGisHistoryCheck(${Number(r.id)})" title="Remove check from history" aria-label="Delete check" style="background:none; border:1px solid #fecaca; border-radius:5px; padding:3px 6px; color:#dc2626; cursor:pointer; display:inline-flex; align-items:center;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>`;
                return `
                  <tr>
                    <td style="font-size:11.5px; white-space:nowrap;">${esc((r.created_at || '').slice(0, 10))}</td>
                    <td style="font-size:12px;">
                      <button type="button" onclick="window.editGisHistoryLabel(${Number(r.id)}, '${safeLblJs}')" style="background:none; border:none; padding:0; color:#0b1b30; font-weight:700; cursor:pointer; text-align:left;" title="Click to add or edit plot label">
                        ${r.plot_label ? esc(r.plot_label) : '<span style="color:#94a3b8; font-weight:500;">+ Add label</span>'}
                      </button>
                      ${r.area_sqm ? `<div style="font-size:10.5px; color:#1d4ed8;">${Number(r.area_sqm).toLocaleString('en-NG')} sqm</div>` : ''}
                    </td>
                    <td style="font-size:12px; font-family:monospace;">${Number(r.converted_lat).toFixed(5)}, ${Number(r.converted_lng).toFixed(5)}</td>
                    <td style="font-size:11.5px;">${esc(r.matched_zone || (r.zone_type || 'Uncommitted').replace(/_/g, ' '))}</td>
                    <td>
                      <div style="display:flex; align-items:center; gap:5px;">
                        <button type="button" class="btn-sm ghost" style="padding:3px 8px; height:auto; font-size:11px;" onclick="window.replotGisCheck(${Number(r.converted_lat)}, ${Number(r.converted_lng)})">Re-Plot</button>
                        ${trashBtn}
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (_) {
      wrap.innerHTML = '<div style="font-size:12.5px; color:#dc2626;">Could not load coordinate history.</div>';
    }
  }

  function initGisEngine() {
    seedDefaultBeacons();
    const polyTab = $id('gisModePolygon');
    const cadTab = $id('gisModeCadastral');
    const gpsTab = $id('gisModeGps');
    const polyFields = $id('gisPolygonFields');
    const cadFields = $id('gisCadastralFields');
    const gpsFields = $id('gisGpsFields');

    function setGisTabStyle(activeBtn) {
      [cadTab, gpsTab, polyTab].forEach((b) => {
        if (!b) return;
        const isAct = b === activeBtn;
        b.className = isAct ? 'btn-sm' : 'btn-sm ghost';
        b.style.background = isAct ? '#0A192F' : '';
        b.style.color = isAct ? '#C5A880' : '';
        b.style.border = isAct ? '1px solid #C5A880' : '';
      });
    }

    if (polyTab) {
      polyTab.addEventListener('click', () => {
        window.__apexxGisMode = 'polygon';
        if (cadFields) cadFields.style.display = 'none';
        if (gpsFields) gpsFields.style.display = 'none';
        if (polyFields) polyFields.style.display = 'block';
        setGisTabStyle(polyTab);
      });
    }
    if (cadTab) {
      cadTab.addEventListener('click', () => {
        window.__apexxGisMode = 'cadastral';
        if (polyFields) polyFields.style.display = 'none';
        setGisTabStyle(cadTab);
      });
    }
    if (gpsTab) {
      gpsTab.addEventListener('click', () => {
        window.__apexxGisMode = 'gps';
        if (polyFields) polyFields.style.display = 'none';
        setGisTabStyle(gpsTab);
      });
    }

    const addBtn = $id('gisAddBeaconBtn');
    if (addBtn) addBtn.addEventListener('click', () => addBeaconRow('', '', ''));

    const layersBtn = $id('gisMapLayersBtn');
    const layersMenu = $id('gisMapLayersMenu');
    if (layersBtn && layersMenu) {
      layersBtn.addEventListener('click', () => {
        layersMenu.style.display = layersMenu.style.display === 'none' ? 'block' : 'none';
      });
      layersMenu.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.addEventListener('change', () => {
          activeMapLayerFlags[cb.dataset.layer] = cb.checked;
          if (lastGisPayload && typeof window.renderGisMapWithPolygon === 'function') {
            window.renderGisMapWithPolygon(lastGisPayload, lastPolygonCoords, activeMapLayerFlags);
          }
        });
      });
    }
  }

  window.ApexxGisEngine = {
    runPolygonCheck,
    loadEnhancedGisHistory,
    renderEnhancedGisOutput,
    setLastSinglePoint(payload) {
      lastPolygonCoords = [];
      lastGisPayload = payload;
      renderEnhancedGisOutput(payload, null);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGisEngine);
  } else {
    initGisEngine();
  }
})();
