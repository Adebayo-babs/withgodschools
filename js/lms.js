/* =====================================================
   WITH GOD Schools — Shared Utilities (v2)
   ===================================================== */

const LMS = (() => {
  /* ── School's deployed Apps Script web app URL.
        Set once here and nobody has to paste a link to sign in.
        Leave as '' to make the portals ask for the URL instead
        (useful if you reuse this project for another school). ── */
  const API_URL = 'https://script.google.com/macros/s/AKfycbx1BkGqxxFY3NX9nHrAo7-9oDc79t22zGyX8lR17GttUJ3NylTn-huHqELEMaTmTB36/exec';

  let _api = API_URL, _pin = '';

  const SCHOOL = {
    name:    'WITH GOD SCHOOLS (NUR., PRY. & SEC.)',
    motto:   'God Is Our Strength',
    address: '9, Olowora Street, Igando, Lagos.',
    phone:   '08189860086',
    email:   '',
  };

  const store = {
    get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
    del: k => localStorage.removeItem(k),
  };

  let _toastTimer;
  function toast(msg, type = '') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'show' + (type ? ' ' + type : '');
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => el.className = '', 3500);
  }

  function spin(el, label = 'Loading…') {
    if (!el) return;
    el.innerHTML = `<div class="loading-row"><span class="spinner"></span>${label}</div>`;
  }

  function setApi(url) { _api = url; }
  function getApi()    { return _api; }
  function setPin(pin) { _pin = pin || ''; }

  async function GET(action, params = {}) {
    const q = new URLSearchParams({ action, ...params });
    if (_pin) q.set('pin', _pin);
    const r = await fetch(`${_api}?${q.toString()}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  async function POST(payload) {
    if (_pin && !payload.pin) payload.pin = _pin;
    const r = await fetch(_api, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  /* ── Grading — single scale, matches the printed report card ── */
  function grade(t) {
    if (t >= 70) return 'A';
    if (t >= 60) return 'B';
    if (t >= 50) return 'C';
    if (t >= 40) return 'D';
    if (t >= 30) return 'E';
    return 'F';
  }
  const gradePoint = g => ({ A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 }[g] ?? '');
  const gradeRemark = g => ({
    A: 'Excellent', B: 'Very good', C: 'Good', D: 'Pass', E: 'Poor', F: 'Fail',
  }[g] || '');
  const gradeMsg = g => ({
    A: 'Excellent — keep it up!',
    B: 'Very good performance.',
    C: 'Good. Keep pushing higher.',
    D: 'A pass. More effort needed.',
    E: 'Poor. Please study harder.',
    F: 'Please see your teacher for guidance.',
  }[g] || '');

  function relTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso); if (isNaN(d)) return iso;
    const diff = Date.now() - d;
    if (diff < 60000)    return 'Just now';
    if (diff < 3600000)  return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return d.toLocaleDateString();
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* Strips invisible Unicode formatting characters — most notably
     right-to-left override marks — that can silently ride along when text
     is copy-pasted from Word, PDF, or some CSV exports. They don't show up
     while typing, but make text render mirrored/scrambled even though the
     underlying characters are technically untouched. Applied to any
     question, option, or subject text before it's saved. */
  function sanitizeText(str) {
    return String(str ?? '')
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
      .trim();
  }

  function showPage(id) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const p = document.getElementById(id);
    if (p) p.classList.add('active');
  }

  function setActive(id) {
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
  }

  /* ── Passport photo: read, resize, compress to fit a Sheets cell ── */
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Please choose an image file (JPG or PNG)')); return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('That file is not a valid image'));
        img.onload = () => {
          const MAX = 240;
          const scale = Math.min(1, MAX / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width  = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          // Step quality down until the base64 string fits comfortably in one cell
          let q = 0.8, data = canvas.toDataURL('image/jpeg', q);
          while (data.length > 45000 && q > 0.25) {
            q -= 0.1;
            data = canvas.toDataURL('image/jpeg', q);
          }
          if (data.length > 45000) { reject(new Error('Photo is too detailed to compress — try a plainer one')); return; }
          resolve(data);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ══════════════════════════════════════════════════════
     FULL REPORT CARD RENDERER — matches the printed format.
     Used by both the student portal and the staff portal.
     data = { student, subjects[], traits[], summary } from getReport
     ══════════════════════════════════════════════════════ */
  function renderReportCard(area, data) {
    const s   = data.student || {};
    const sub = Array.isArray(data.subjects) ? data.subjects : [];
    const tt  = Array.isArray(data.traits)   ? data.traits   : [];
    const sum = data.summary || {};

    const affective   = tt.filter(t => t['Category'] === 'Affective');
    const psychomotor = tt.filter(t => t['Category'] === 'Psychomotor');

    const v = (x, dash = '-') => (x === undefined || x === null || x === '' ? dash : x);

    /* Subject rows — statistics are computed server-side */
    const subjectRows = sub.map(x => {
      const g = grade(x.total);
      return `<tr>
        <td class="rc-sub">${esc(x.subject || '')}</td>
        <td>${x.test1}</td><td>${x.test2}</td><td>${x.exam}</td>
        <td class="rc-b">${x.total}</td>
        <td class="rc-b">${g}</td>
        <td>${v(x.classAvg)}</td>
        <td>${v(x.weighted)}</td>
        <td>${v(x.highest)}</td>
        <td>${v(x.lowest)}</td>
        <td class="rc-remark">${gradeRemark(g)}</td>
      </tr>`;
    }).join('');

    // Pad to a fixed-height table like the printed sheet
    const padRows = Math.max(0, 12 - sub.length);
    const emptyRows = Array.from({ length: padRows }, () =>
      `<tr class="rc-empty-row"><td class="rc-sub">&nbsp;</td>${'<td></td>'.repeat(9)}<td></td></tr>`).join('');

    const traitRow = t => `<tr><td class="rc-sub">${esc(t['Trait'] || '')}</td><td class="rc-b" style="text-align:center">${v(t['Rating'])}</td></tr>`;

    const passport = s['Passport'] && String(s['Passport']).startsWith('data:image/')
      ? `<img src="${s['Passport']}" alt="Student passport" class="rc-passport-img"/>`
      : `<div class="rc-passport-empty">No<br/>passport</div>`;

    const gender = s['Gender'] === 'M' ? 'M' : s['Gender'] === 'F' ? 'F' : '-';

    area.innerHTML = `
    <div class="rc-print-btn no-print">
      <button class="btn btn-whatsapp btn-sm" onclick="LMS.shareReportPDF('${esc(s['Name'] || 'Report')}')">📤 Share to WhatsApp</button>
      <button class="btn btn-subtle btn-sm" onclick="window.print()">🖨️ Print / Save as PDF</button>
    </div>

    <div class="rc-sheet" id="rc-sheet">

      <!-- ── Letterhead ── -->
      <div class="rc-letterhead">
        <div class="rc-lh-text">
          <div class="rc-school-name">${esc(SCHOOL.name)}</div>
          <div class="rc-school-motto">${esc(SCHOOL.motto)}</div>
          <div class="rc-school-line">Address: ${esc(SCHOOL.address)}</div>
          <div class="rc-school-line">Phone No: ${esc(SCHOOL.phone)}</div>
          <div class="rc-school-line">Email: ${esc(SCHOOL.email)}</div>
        </div>
        <div class="rc-passport">${passport}</div>
      </div>

      <div class="rc-title">REPORT</div>

      <!-- ── Bio block ── -->
      <table class="rc-bio">
        <tr>
          <td class="rc-k">Session</td><td class="rc-v">${esc(v(s['Session']))}</td>
          <td class="rc-k">Term</td><td class="rc-v">${esc(v(s['Term']))}</td>
          <td class="rc-v rc-agecell" rowspan="2">Age: ${esc(v(s['Age']))}<br/>Gender: ${gender}</td>
        </tr>
        <tr>
          <td class="rc-k">Name of student</td><td class="rc-v rc-b">${esc(v(s['Name']))}</td>
          <td class="rc-k">Reg. No</td><td class="rc-v">${esc(v(s['Reg No']))}</td>
        </tr>
        <tr>
          <td class="rc-k">Class</td><td class="rc-v">${esc(v(s['Class']))}</td>
          <td class="rc-k">Next term begins</td><td class="rc-v">${esc(v(s['Next Term']))}</td>
          <td class="rc-v">Term ended: ${esc(v(s['Term Ended']))}</td>
        </tr>
      </table>

      <!-- ── Summary block ── -->
      <table class="rc-bio rc-summary">
        <tr>
          <td class="rc-k">Overall total score</td><td class="rc-v">${v(sum.overallTotal)}</td>
          <td class="rc-k">No. of students in class</td><td class="rc-v">${v(sum.classCount)}</td>
          <td class="rc-k">No. of days school opened</td><td class="rc-v">${esc(v(s['Days Opened']))}</td>
        </tr>
        <tr>
          <td class="rc-k">Student's average score</td><td class="rc-v">${v(sum.average)}</td>
          <td class="rc-k">Class average score</td><td class="rc-v">${v(sum.classAvg)}</td>
          <td class="rc-k">No. of days present</td><td class="rc-v">${esc(v(s['Days Present']))}</td>
        </tr>
        <tr>
          <td class="rc-k">Highest average in class</td><td class="rc-v">${v(sum.highestAvg)}</td>
          <td class="rc-k">Lowest average in class</td><td class="rc-v">${v(sum.lowestAvg)}</td>
          <td class="rc-k">No. of days absent</td><td class="rc-v">${esc(v(s['Days Absent']))}</td>
        </tr>
        <tr>
          <td class="rc-k"></td><td class="rc-v"></td>
          <td class="rc-k">Overall performance</td><td class="rc-v rc-b">${esc(v(sum.performance))}</td>
          <td class="rc-k"></td><td class="rc-v"></td>
        </tr>
      </table>

      <!-- ── Subject table ── -->
      <table class="rc-subjects">
        <thead>
          <tr>
            <th class="rc-sub-h">SUBJECT</th>
            <th><span>Test 1 (20)</span></th>
            <th><span>Test 2 (20)</span></th>
            <th><span>Exam (60)</span></th>
            <th><span>Total (100)</span></th>
            <th><span>Grade</span></th>
            <th><span>Class Average</span></th>
            <th><span>Weighted Score</span></th>
            <th><span>Highest in Class</span></th>
            <th><span>Lowest in Class</span></th>
            <th><span>Remark</span></th>
          </tr>
        </thead>
        <tbody>
          ${subjectRows || `<tr><td colspan="11" class="rc-none">No subject scores entered yet</td></tr>`}
          ${subjectRows ? emptyRows : ''}
        </tbody>
      </table>

      <!-- ── Traits, skills, keys ── -->
      <div class="rc-lower">
        <div>
          <table class="rc-traits">
            <thead><tr><th class="rc-sub-h">AFFECTIVE TRAITS</th><th>RATING</th></tr></thead>
            <tbody>${affective.slice(0, 13).map(traitRow).join('') || `<tr><td colspan="2" class="rc-none">Not entered</td></tr>`}</tbody>
          </table>
        </div>
        <div>
          ${affective.length > 13 ? `
          <table class="rc-traits">
            <thead><tr><th class="rc-sub-h">AFFECTIVE TRAITS</th><th>RATING</th></tr></thead>
            <tbody>${affective.slice(13).map(traitRow).join('')}</tbody>
          </table>` : ''}
          <table class="rc-traits">
            <thead><tr><th class="rc-sub-h">PSYCHOMOTOR SKILLS</th><th>RATING</th></tr></thead>
            <tbody>${psychomotor.map(traitRow).join('') || `<tr><td colspan="2" class="rc-none">Not entered</td></tr>`}</tbody>
          </table>
        </div>
        <div>
          <table class="rc-traits rc-key">
            <thead><tr><th>SCORE RANGE</th><th>GRADE</th><th>GRADE POINT</th><th>MEANING</th></tr></thead>
            <tbody>
              <tr><td>0% - &lt;30%</td><td class="rc-b">F</td><td>0</td><td>Fail</td></tr>
              <tr><td>&ge;30% - &lt;40%</td><td class="rc-b">E</td><td>1</td><td>Poor</td></tr>
              <tr><td>&ge;40% - &lt;50%</td><td class="rc-b">D</td><td>2</td><td>Pass</td></tr>
              <tr><td>&ge;50% - &lt;60%</td><td class="rc-b">C</td><td>3</td><td>Good</td></tr>
              <tr><td>&ge;60% - &lt;70%</td><td class="rc-b">B</td><td>4</td><td>Very good</td></tr>
              <tr><td>&ge;70% - 100%</td><td class="rc-b">A</td><td>5</td><td>Excellent</td></tr>
            </tbody>
          </table>
          <table class="rc-traits rc-key">
            <thead><tr><th>KEY</th><th>MEANING</th></tr></thead>
            <tbody>
              <tr><td class="rc-b">5</td><td>Maintains an excellent degree of observation</td></tr>
              <tr><td class="rc-b">4</td><td>Maintains high level of observation trait</td></tr>
              <tr><td class="rc-b">3</td><td>Acceptable level of observation trait</td></tr>
              <tr><td class="rc-b">2</td><td>Shows minimal level of observation trait</td></tr>
              <tr><td class="rc-b">1</td><td>Has no regard for observation trait</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- ── Remarks ── -->
      <table class="rc-remarks">
        <tr><td class="rc-k">Academic adviser's report</td><td class="rc-v">${esc(v(s['Adviser Report']))}</td></tr>
        <tr><td class="rc-k">Form master's report</td><td class="rc-v">${esc(v(s['Form Master Report']))}</td></tr>
        <tr><td class="rc-k">Principal's report</td><td class="rc-v">${esc(v(s['Principal Report']))}</td></tr>
      </table>
    </div>`;
  }

  function ordinal(n) {
    n = parseInt(n);
    if (!n || n < 1) return '-';
    const s = ['th', 'st', 'nd', 'rd'], x = n % 100;
    return n + (s[(x - 20) % 10] || s[x] || s[0]);
  }

  /* ── Share the on-screen report card as a PDF via WhatsApp ──
     Uses the Web Share API (with a real PDF file) where the browser
     supports it — mainly mobile, where WhatsApp appears directly in
     the share sheet. Elsewhere, downloads the PDF and opens WhatsApp
     so the file can be attached manually. ── */
  async function shareReportPDF(studentName) {
    const sheet = document.getElementById('rc-sheet');
    if (!sheet) { toast('Nothing to share yet', 'error'); return; }
    if (typeof html2canvas === 'undefined' || typeof window.jspdf === 'undefined') {
      toast('PDF tools failed to load — check your connection and reload', 'error');
      return;
    }
    toast('Preparing PDF…');
    // Headers switch to plain horizontal text just for the capture,
    // since rotated CSS text doesn't render reliably to canvas.
    sheet.classList.add('pdf-capture');
    try {
      const canvas = await html2canvas(sheet, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({
        orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
        unit: 'pt', format: [canvas.width, canvas.height],
      });
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, canvas.width, canvas.height);
      const blob = pdf.output('blob');
      const filename = `${(studentName || 'Report').replace(/[^\w\- ]/g, '').trim() || 'Report'} - Report Card.pdf`;
      const file = new File([blob], filename, { type: 'application/pdf' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename, text: 'School report card' });
        toast('Shared!', 'success');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast('PDF downloaded — attach it to a WhatsApp chat', 'success');
        window.open('https://wa.me/?text=' + encodeURIComponent(`${studentName || 'Student'}'s report card is attached.`), '_blank');
      }
    } catch (err) {
      toast('Could not create the PDF — try Print instead', 'error');
    } finally {
      sheet.classList.remove('pdf-capture');
    }
  }

  return {
    SCHOOL, API_URL, store, toast, spin, setApi, getApi, setPin, GET, POST,
    grade, gradePoint, gradeRemark, gradeMsg, relTime, esc, sanitizeText,
    showPage, setActive, compressImage, renderReportCard, ordinal, shareReportPDF,
  };
})();
