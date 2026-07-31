/* =====================================================
   WITH GOD Schools — Staff Portal Logic (v3)
   Staff self-register with a name + PIN they choose.
   Registering as Admin requires the school's Admin Setup
   Code. Teachers only see their own questions and results;
   the server enforces this — the UI just reflects it.
   ===================================================== */

let questions = [], correctAns = '', myRole = 'Teacher', myName = '', subjectList = [], selectedSubject = '', selectedClass = '';

(function init() {
  if (LMS.API_URL) LMS.setApi(LMS.API_URL);
  const saved = LMS.store.get('lms_teacher_pin');
  if (saved) document.getElementById('si-pin').value = saved;
})();

/* ── Sign in / Sign up tab toggle ── */
function switchTeacherTab(tab) {
  document.querySelectorAll('#teacher-auth .auth-tab').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('#teacher-auth .auth-panel').forEach(el => el.classList.remove('active'));
  document.getElementById('tab-' + tab).classList.add('active');
  document.getElementById('panel-' + tab).classList.add('active');
}

function onSignupRoleChange() {
  const isAdmin = document.getElementById('su-role').value === 'Admin';
  document.getElementById('su-admincode-group').style.display = isAdmin ? 'flex' : 'none';
}

async function teacherSignup() {
  const name  = document.getElementById('su-name').value.trim();
  const pin   = document.getElementById('su-pin').value;
  const pin2  = document.getElementById('su-pin2').value;
  const role  = document.getElementById('su-role').value;
  const code  = document.getElementById('su-admincode').value.trim();
  if (!name) { LMS.toast('Enter your name', 'error'); return; }
  if (pin.length < 4) { LMS.toast('PIN must be at least 4 characters', 'error'); return; }
  if (pin !== pin2)   { LMS.toast("PINs don't match", 'error'); return; }
  if (role === 'Admin' && !code) { LMS.toast('Enter the admin setup code', 'error'); return; }

  const btn = document.getElementById('signup-btn');
  btn.disabled = true; btn.textContent = 'Creating account…';
  try {
    const res = await LMS.POST({ action: 'teacherSignup', name, pin, role, adminCode: code });
    if (res?.error === 'name_taken') {
      LMS.toast('That name is already registered — try signing in, or use a different name', 'error');
    } else if (res?.error === 'pin_taken') {
      LMS.toast('That PIN is already in use — choose a different one', 'error');
    } else if (res?.error === 'invalid_admin_code') {
      LMS.toast('Wrong admin setup code', 'error');
    } else if (res?.error) {
      LMS.toast(res.error, 'error');
    } else {
      LMS.toast(`Account created as ${res.role} — sign in below`, 'success');
      document.getElementById('su-name').value = '';
      document.getElementById('su-pin').value = '';
      document.getElementById('su-pin2').value = '';
      document.getElementById('su-admincode').value = '';
      switchTeacherTab('signin');
      document.getElementById('si-pin').focus();
    }
  } catch {
    LMS.toast('Could not connect — check your internet and try again', 'error');
  }
  btn.disabled = false; btn.textContent = 'Create account →';
}

async function teacherLogin() {
  const pin = document.getElementById('si-pin').value.trim();
  if (!pin) { LMS.toast('Enter your PIN', 'error'); return; }
  const btn = document.getElementById('login-btn');
  btn.disabled = true; btn.textContent = 'Signing in…';
  try {
    const res = await LMS.GET('auth', { pin });
    if (res?.error === 'invalid_pin') {
      LMS.toast('Wrong PIN — sign up if you don\u2019t have an account yet', 'error');
    } else if (res?.error) {
      LMS.toast(res.error, 'error');
    } else {
      myName = res.name; myRole = res.role;
      LMS.setPin(pin);
      LMS.store.set('lms_teacher_pin', pin);
      const data = await LMS.GET('getQuestions');
      if (data?.error) { LMS.toast('Signed in, but could not load your questions: ' + data.error, 'error'); questions = []; }
      else questions = Array.isArray(data) ? data : [];
      bootDashboard();
    }
  } catch {
    LMS.toast('Could not connect — check your internet and try again', 'error');
  }
  btn.disabled = false; btn.textContent = 'Sign in →';
}

function bootDashboard() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('dashboard').style.display    = 'block';
  document.getElementById('t-avatar').textContent       = myName.charAt(0).toUpperCase();
  document.getElementById('t-name-display').textContent = myName;
  const roleEl = document.getElementById('t-role-display');
  roleEl.textContent = myRole;
  roleEl.className = 'role-badge' + (myRole === 'Admin' ? ' admin' : '');
  document.getElementById('conn-dot').className = 'dot dot-green';
  document.getElementById('conn-label').textContent = 'Connected';
  document.getElementById('q-count').textContent = questions.length;

  const isAdmin = myRole === 'Admin';

  // Admin oversees the school rather than writing exam content, so the
  // content-creation nav is hidden and the admin-only oversight pages
  // (Teachers, Students) appear instead.
  document.getElementById('nav-add').style.display     = isAdmin ? 'none' : 'flex';
  document.getElementById('nav-add-sep').style.display  = isAdmin ? 'none' : 'block';
  document.getElementById('nav-admin-sep-1').style.display = isAdmin ? 'block' : 'none';
  document.getElementById('nav-admin-sep-2').style.display = isAdmin ? 'block' : 'none';
  document.getElementById('nav-staff').style.display    = isAdmin ? 'flex' : 'none';
  document.getElementById('nav-students').style.display = isAdmin ? 'flex' : 'none';

  document.getElementById('bank-scope-note').textContent = isAdmin
    ? 'Showing questions from every teacher.'
    : 'Showing only questions you added.';
  document.getElementById('results-scope-note').textContent = isAdmin
    ? 'Showing results from every teacher\u2019s questions.'
    : 'Showing results only for your own questions.';

  if (isAdmin) {
    tNav('staff'); // Admin lands on school-wide oversight, not question entry
  } else {
    loadSubjectList();
  }
  loadResults();
}

function tLogout() { LMS.store.del('lms_teacher_pin'); window.location.reload(); }

function tNav(page) {
  LMS.showPage('page-' + page);
  LMS.setActive('nav-' + page);
  if (page === 'add') {
    document.getElementById('add-question-step').style.display = 'none';
    document.getElementById('add-subject-step').style.display = 'block';
    document.getElementById('q-class-select').value = '';
    selectedSubject = '';
    selectedClass = '';
    resetBulkUpload();
    loadSubjectList();
  }
  if (page === 'addstudent') resetAddStudentForm();
  if (page === 'bank')     loadQuestions();
  if (page === 'results')  loadResults();
  if (page === 'report')   resetReportCardPage();
  if (page === 'staff')    loadStaffOverview();
  if (page === 'students') loadStudentsOverview();
}

/* ── Subject list — shared across all teachers, built from every
      question ever added, so subject names stay consistent instead
      of each teacher typing their own variant. ── */
async function loadSubjectList() {
  const sel = document.getElementById('q-subject-select');
  if (!sel) return;
  let serverSubjects = [];
  try {
    const res = await LMS.GET('getSubjects');
    serverSubjects = Array.isArray(res) ? res : [];
  } catch { /* fall back to just the standard list below */ }
  // Always offer the report card's standard subjects first, in report-card
  // order, then any extra/custom subjects already in use, alphabetically.
  const extra = serverSubjects.filter(s => !SUBJECTS_LIST.includes(s)).sort();
  subjectList = [...SUBJECTS_LIST, ...extra];
  renderSubjectSelect();
}

function renderSubjectSelect(selected) {
  const sel = document.getElementById('q-subject-select');
  if (!sel) return;
  const options = subjectList.map(s =>
    `<option value="${LMS.esc(s)}"${s === selected ? ' selected' : ''}>${LMS.esc(s)}</option>`).join('');
  sel.innerHTML =
    `<option value="">Select a subject…</option>${options}<option value="__new__">+ Add new subject…</option>`;
  if (selected) sel.value = selected;
  onSubjectSelectChange();
}

function onSubjectSelectChange() {
  const sel = document.getElementById('q-subject-select');
  const newField = document.getElementById('q-subject-new');
  const isNew = sel.value === '__new__';
  newField.style.display = isNew ? 'block' : 'none';
  if (isNew) newField.focus(); else newField.value = '';
}

function currentSubjectValue() {
  const sel = document.getElementById('q-subject-select');
  if (sel.value === '__new__') return LMS.sanitizeText(document.getElementById('q-subject-new').value);
  return sel.value;
}

/* Step 1 → Step 2: lock in the subject AND class for this whole batch */
function startAddingQuestions() {
  const subj = currentSubjectValue();
  if (!subj) { LMS.toast('Select a subject, or add a new one', 'error'); return; }
  const clsRaw = document.getElementById('q-class-select').value;
  if (!clsRaw) { LMS.toast('Select which class these questions are for', 'error'); return; }
  selectedSubject = subj;
  selectedClass = clsRaw === '__all__' ? '' : clsRaw;
  document.getElementById('add-subject-label').textContent =
    `${subj} — ${clsRaw === '__all__' ? 'All classes' : clsRaw}`;
  document.getElementById('add-subject-step').style.display = 'none';
  document.getElementById('add-question-step').style.display = 'block';
  switchAddMode('single');
  clearQFields();
  document.getElementById('q-text').focus();
}

/* Step 2 → Step 1: pick a different subject/class (e.g. done with this batch) */
function changeSubject() {
  selectedSubject = '';
  selectedClass = '';
  document.getElementById('add-question-step').style.display = 'none';
  document.getElementById('add-subject-step').style.display = 'block';
  document.getElementById('q-class-select').value = '';
  renderSubjectSelect();
}

/* ── Three ways to add questions within Step 2 ── */
function switchAddMode(mode) {
  ['single', 'paste', 'bulk'].forEach(m => {
    document.getElementById('tab-' + m).classList.toggle('active', m === mode);
    document.getElementById('panel-' + m).classList.toggle('active', m === mode);
  });
}

/* ── Add question ── */
function setCorrect(l) {
  correctAns = l;
  ['A', 'B', 'C', 'D'].forEach(x => {
    document.getElementById('ltr-' + x).className = 'opt-letter' + (x === l ? ' selected' : '');
  });
  document.getElementById('correct-display').textContent = l;
}

/* Clears only the question fields — the locked-in subject stays put
   so a teacher can keep entering questions for the same subject. */
function clearQFields() {
  document.getElementById('q-text').value = '';
  ['A', 'B', 'C', 'D'].forEach(l => {
    document.getElementById('opt-' + l).value = '';
    document.getElementById('ltr-' + l).className = 'opt-letter';
  });
  correctAns = '';
  document.getElementById('correct-display').textContent = 'None selected';
}
function clearQForm() { clearQFields(); }

async function uploadQuestion() {
  const text = LMS.sanitizeText(document.getElementById('q-text').value);
  const optA = LMS.sanitizeText(document.getElementById('opt-A').value);
  const optB = LMS.sanitizeText(document.getElementById('opt-B').value);
  const optC = LMS.sanitizeText(document.getElementById('opt-C').value);
  const optD = LMS.sanitizeText(document.getElementById('opt-D').value);
  if (!selectedSubject) { LMS.toast('Choose a subject first', 'error'); changeSubject(); return; }
  if (!text || !optA || !optB || !optC || !optD) { LMS.toast('Fill in the question and all four options', 'error'); return; }
  if (!correctAns) { LMS.toast('Click a letter to mark the correct answer', 'error'); return; }
  const btn = document.getElementById('upload-btn');
  btn.disabled = true; btn.textContent = 'Uploading…';
  try {
    const r = await LMS.POST({
      action: 'addQuestion', questionId: 'Q' + Date.now(), question: text,
      optionA: optA, optionB: optB, optionC: optC, optionD: optD,
      correctAnswer: correctAns, subject: selectedSubject, forClass: selectedClass,
    });
    if (r?.success) {
      LMS.toast('Question uploaded!', 'success');
      if (!subjectList.includes(selectedSubject)) {
        subjectList.push(selectedSubject);
        subjectList.sort();
      }
      clearQFields();
      document.getElementById('q-text').focus();
      const cnt = document.getElementById('q-count');
      cnt.textContent = (parseInt(cnt.textContent) || 0) + 1;
    } else { LMS.toast(r?.error || 'Upload failed', 'error'); }
  } catch { LMS.toast('Upload failed — check your connection', 'error'); }
  btn.disabled = false; btn.textContent = 'Upload question';
}

/* ════════════════════════════════════════════════════
   BULK ADD — upload many questions at once for the
   subject/class locked in at Step 1, either by pasting
   typed-out questions or uploading a CSV. Both parse
   client-side, preview + validate every row before
   anything is sent, then submit sequentially (one
   addQuestion call per row) so progress and per-row
   failures are both visible.
   ════════════════════════════════════════════════════ */

let bulkRows = [];        // parsed + validated rows awaiting upload
let bulkPreviewId = '';   // which panel's preview/submit UI is active: 'bulk-preview' or 'paste-preview'

function resetBulkUpload() {
  bulkRows = [];
  const fileInput = document.getElementById('bulk-csv-file');
  if (fileInput) fileInput.value = '';
  const pasteText = document.getElementById('paste-text');
  if (pasteText) pasteText.value = '';
  ['bulk-preview', 'paste-preview'].forEach(id => {
    const el = document.getElementById(id); if (el) el.innerHTML = '';
  });
}

function downloadCsvTemplate() {
  const csv = 'Question,Option A,Option B,Option C,Option D,Correct Answer\r\n' +
    '"What is 2 + 2?",3,4,5,6,B\r\n' +
    '"What is the capital of Nigeria?",Abuja,Lagos,Kano,Ibadan,A\r\n' +
    '"Which planet is known as the Red Planet?",Earth,Venus,Mars,Jupiter,C\r\n';
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'question-upload-template.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* Minimal RFC4180-style CSV parser — handles quoted fields,
   embedded commas, and escaped ("") quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (inQuotes) {
      if (c === '"' && next === '"') { field += '"'; i++; }
      else if (c === '"') { inQuotes = false; }
      else { field += c; }
    } else {
      if (c === '"') { inQuotes = true; }
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\r') { /* ignore, \n handles the line break */ }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else { field += c; }
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(cell => cell.trim() !== ''));
}

function onBulkFileChosen(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => LMS.toast('Could not read that file', 'error');
  reader.onload = () => {
    let rows = parseCsv(LMS.sanitizeText(decodeCsvBytes(reader.result)));
    // Drop a header row if the first cell looks like a column label
    if (rows.length && /^question$/i.test((rows[0][0] || '').trim())) rows = rows.slice(1);

    const valid = [], errors = [];
    rows.forEach((r, i) => {
      const rowNum = i + 1;
      const [q, a, b, c, d, correctRaw] = r.map(x => (x || '').trim());
      if (!q || !a || !b || !c || !d) {
        errors.push(`Row ${rowNum}: missing question text or an option`); return;
      }
      const correct = (correctRaw || '').toUpperCase();
      if (!['A', 'B', 'C', 'D'].includes(correct)) {
        errors.push(`Row ${rowNum}: Correct Answer must be A, B, C, or D (got "${correctRaw || ''}")`); return;
      }
      valid.push({ question: q, optionA: a, optionB: b, optionC: c, optionD: d, correctAnswer: correct });
    });

    bulkRows = valid;
    bulkPreviewId = 'bulk-preview';
    renderBulkPreview(valid, errors, 'bulk-preview');
  };
  reader.readAsArrayBuffer(file);
}

/* Decodes CSV bytes robustly. Tries UTF-8 first; if that produces the
   "�" replacement character, the file almost certainly isn't UTF-8 —
   most commonly a CSV exported from Excel using plain "CSV (Comma
   delimited)" instead of "CSV UTF-8", which saves as Windows-1252. Falls
   back to that encoding, which fixes the vast majority of real-world
   mis-encoded uploads without the teacher needing to do anything differently. */
function decodeCsvBytes(buffer) {
  let text = new TextDecoder('utf-8').decode(buffer);
  if (text.includes('\uFFFD')) {
    try {
      const fallback = new TextDecoder('windows-1252').decode(buffer);
      if (!fallback.includes('\uFFFD')) text = fallback;
    } catch { /* browser doesn't support this decoder — keep the UTF-8 attempt */ }
  }
  // Strip a leading byte-order-mark some Excel exports include
  return text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
}

/* Parses questions typed like:
     1. Question text?
     A. Option A  B. Option B  C. Option C  D. Option D
     Answer: B
   Tolerant of "1)" vs "1.", options on one line or several,
   and "Answer:" in any case. */
function parsePastedText() {
  const text = LMS.sanitizeText(document.getElementById('paste-text').value);
  if (!text) { LMS.toast('Paste your questions first', 'error'); return; }

  const blockRegex = /(\d+)[.)]\s*([\s\S]*?)\s*A[.)]\s*([\s\S]*?)\s*B[.)]\s*([\s\S]*?)\s*C[.)]\s*([\s\S]*?)\s*D[.)]\s*([\s\S]*?)\s*Answer\s*:\s*([A-D])\b/gi;
  const valid = [], errors = [];
  let match, count = 0, lastIndex = 0;
  while ((match = blockRegex.exec(text)) !== null) {
    count++;
    const [, num, q, a, b, c, d, ans] = match;
    const question = q.trim();
    if (!question || !a.trim() || !b.trim() || !c.trim() || !d.trim()) {
      errors.push(`Question ${num}: missing question text or an option`);
    } else {
      valid.push({ question, optionA: a.trim(), optionB: b.trim(), optionC: c.trim(), optionD: d.trim(), correctAnswer: ans.toUpperCase() });
    }
    lastIndex = blockRegex.lastIndex;
  }
  if (!count) {
    errors.push('Could not find any questions in that format — check each question is numbered, has A–D options, and ends with an "Answer: X" line.');
  }

  bulkRows = valid;
  bulkPreviewId = 'paste-preview';
  renderBulkPreview(valid, errors, 'paste-preview');
}

function renderBulkPreview(valid, errors, containerId) {
  const area = document.getElementById(containerId);
  if (!valid.length && !errors.length) { area.innerHTML = ''; return; }

  const errorHtml = errors.length ? `
    <div style="background:var(--danger-lt);border:1px solid #f0b8b8;border-radius:var(--r-md);padding:var(--sp-3) var(--sp-4);margin-bottom:var(--sp-4)">
      <div style="font-weight:600;color:var(--danger);font-size:.85rem;margin-bottom:6px">${errors.length} issue${errors.length === 1 ? '' : 's'} found:</div>
      <div style="font-size:.8rem;color:var(--danger);line-height:1.7">${errors.map(e => LMS.esc(e)).join('<br/>')}</div>
    </div>` : '';

  // Show the actual text of the marked-correct option, not just its letter —
  // a bare letter is easy to get wrong; seeing "B — 4" lets a teacher
  // actually verify each answer before anything is uploaded.
  const optionText = r => ({ A: r.optionA, B: r.optionB, C: r.optionC, D: r.optionD }[r.correctAnswer] || '');
  const previewRows = valid.map((r, i) => `
    <div class="breakdown-row">
      <div class="breakdown-qnum">${i + 1}</div>
      <div class="breakdown-text">${LMS.esc(r.question.slice(0, 70))}${r.question.length > 70 ? '…' : ''}</div>
      <div class="breakdown-badge"><span class="badge badge-green">✓ ${r.correctAnswer} — ${LMS.esc(optionText(r).slice(0, 24))}</span></div>
    </div>`).join('');

  area.innerHTML = `
    ${errorHtml}
    ${valid.length ? `
      <p style="font-size:.8rem;color:var(--ink-muted);margin-bottom:var(--sp-3)">
        Check the marked answer for each question below before uploading.
      </p>
      <div class="report-body" style="border-radius:var(--r-lg);border:1px solid var(--border);margin-bottom:var(--sp-4);max-height:360px;overflow-y:auto">
        ${previewRows}
      </div>
      <button class="btn btn-gold btn-md" onclick="submitBulkQuestions()" id="bulk-submit-btn" style="width:100%;justify-content:center">
        Upload ${valid.length} question${valid.length === 1 ? '' : 's'} →
      </button>
      <div id="bulk-progress" style="margin-top:var(--sp-3)"></div>
    ` : ''}`;
}

async function submitBulkQuestions() {
  if (!bulkRows.length) return;
  const btn = document.getElementById('bulk-submit-btn');
  const progress = document.getElementById('bulk-progress');
  btn.disabled = true;

  let done = 0, failed = 0;
  const failReasons = [];
  for (let i = 0; i < bulkRows.length; i++) {
    const r = bulkRows[i];
    btn.textContent = `Uploading ${i + 1} of ${bulkRows.length}…`;
    progress.innerHTML = `<div class="progress-wrap"><div class="progress-bar" style="width:${Math.round((i / bulkRows.length) * 100)}%"></div></div>`;
    try {
      const res = await LMS.POST({
        action: 'addQuestion', questionId: `Q${Date.now()}_${i}`, question: r.question,
        optionA: r.optionA, optionB: r.optionB, optionC: r.optionC, optionD: r.optionD,
        correctAnswer: r.correctAnswer, subject: selectedSubject, forClass: selectedClass,
      });
      if (res?.success) done++;
      else { failed++; failReasons.push(`Row ${i + 1}: ${res?.error || 'unknown error'}`); }
    } catch {
      failed++; failReasons.push(`Row ${i + 1}: connection error`);
    }
  }

  progress.innerHTML = `<div class="progress-wrap"><div class="progress-bar" style="width:100%"></div></div>`;
  if (!subjectList.includes(selectedSubject)) { subjectList.push(selectedSubject); subjectList.sort(); }
  const cnt = document.getElementById('q-count');
  if (cnt) cnt.textContent = (parseInt(cnt.textContent) || 0) + done;

  btn.textContent = 'Upload complete';
  LMS.toast(failed ? `${done} uploaded, ${failed} failed` : `${done} questions uploaded!`, failed ? 'error' : 'success');
  const preview = document.getElementById(bulkPreviewId);
  if (failReasons.length && preview) {
    preview.innerHTML += `<div style="background:var(--danger-lt);border-radius:var(--r-md);padding:var(--sp-3) var(--sp-4);margin-top:var(--sp-3);font-size:.8rem;color:var(--danger);line-height:1.7">${failReasons.map(f => LMS.esc(f)).join('<br/>')}</div>`;
  }
  const fileInput = document.getElementById('bulk-csv-file');
  if (fileInput) fileInput.value = '';
}

/* ── Question bank (server already scopes this to "my questions" unless Admin) ── */
async function loadQuestions() {
  const list = document.getElementById('q-list');
  LMS.spin(list, 'Loading question bank…');
  try {
    const d = await LMS.GET('getQuestions');
    if (d?.error) {
      questions = [];
      list.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Could not load your questions</h3><p>${LMS.esc(d.error)} — try signing out and back in. If this keeps happening, your account may need to be re-created.</p></div>`;
      return;
    }
    questions = Array.isArray(d) ? d : [];
  } catch {
    questions = [];
    list.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Could not connect</h3><p>Check your internet connection and try refreshing.</p></div>`;
    return;
  }
  renderQList();
}

function renderQList() {
  const list = document.getElementById('q-list');
  document.getElementById('q-count').textContent = questions.length;
  if (questions.length === 0) {
    ['s-total', 's-subjects'].forEach(id => {
      const el = document.getElementById(id); if (el) el.textContent = '0';
    });
    list.innerHTML = myRole === 'Admin'
      ? `<div class="empty"><div class="empty-icon">📋</div><h3>No questions yet</h3><p>Questions will appear here once any teacher adds them.</p></div>`
      : `<div class="empty"><div class="empty-icon">📋</div><h3>No questions yet</h3><p>Add questions using the "Add Question" tab. If you've already added some and don't see them here, make sure you're signed in with the exact same account (name and PIN) you used when adding them — each teacher only sees their own questions.</p></div>`;
    return;
  }
  const subjects = [...new Set(questions.map(q => q['Subject']).filter(Boolean))].sort();
  const classes  = [...new Set(questions.map(q => q['Class']).filter(Boolean))].sort();
  document.getElementById('s-total').textContent    = questions.length;
  document.getElementById('s-subjects').textContent = subjects.length;

  const subjSel = document.getElementById('bank-subject-filter');
  const clsSel  = document.getElementById('bank-class-filter');
  const prevSubj = subjSel.value, prevCls = clsSel.value;
  subjSel.innerHTML = `<option value="">All subjects</option>` + subjects.map(s => `<option value="${LMS.esc(s)}">${LMS.esc(s)}</option>`).join('');
  clsSel.innerHTML  = `<option value="">All classes</option>` + classes.map(c => `<option value="${LMS.esc(c)}">${LMS.esc(c)}</option>`).join('') + `<option value="__general__">All classes (general)</option>`;
  if (subjects.includes(prevSubj)) subjSel.value = prevSubj;
  if (classes.includes(prevCls) || prevCls === '__general__') clsSel.value = prevCls;

  const subjFilter = subjSel.value;
  const clsFilter  = clsSel.value;
  const filtered = questions.filter(q => {
    if (subjFilter && q['Subject'] !== subjFilter) return false;
    if (clsFilter === '__general__' && q['Class']) return false;
    if (clsFilter && clsFilter !== '__general__' && q['Class'] !== clsFilter) return false;
    return true;
  });

  if (!filtered.length) {
    list.innerHTML = `<div class="empty"><div class="empty-icon">🔍</div><h3>No questions match that filter</h3><p>Try a different subject or class.</p></div>`;
    return;
  }

  list.innerHTML = filtered.map((q, i) => {
    const correct = String(q['Correct Answer'] || '').trim().toUpperCase();
    const subj    = LMS.esc(q['Subject'] || 'General');
    const cls     = LMS.esc(q['Class'] || '');
    const qId     = LMS.esc(String(q['Question ID']));
    const owner   = LMS.esc(q['Teacher'] || '');
    return `<div class="q-card">
      <div class="q-card-head">
        <div style="flex:1;min-width:0">
          <div class="q-num">Q${i + 1}</div>
          <div class="q-meta">
            <span class="badge badge-navy">${subj}</span>
            <span class="badge badge-muted">${cls || 'All classes'}</span>
            ${myRole === 'Admin' && owner ? `<span class="badge badge-gold">by ${owner}</span>` : ''}
          </div>
          <div class="q-text">${LMS.esc(q['Question'])}</div>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="delQuestion('${qId}',this)">Delete</button>
      </div>
      <div class="q-options">
        ${['A', 'B', 'C', 'D'].map(l =>
          `<div class="q-opt${correct === l ? ' is-correct' : ''}">${l}. ${LMS.esc(q['Option ' + l])}</div>`).join('')}
      </div>
    </div>`;
  }).join('');
}

async function delQuestion(qId, btn) {
  if (!confirm('Delete this question?')) return;
  btn.disabled = true; btn.textContent = '…';
  try {
    const r = await LMS.POST({ action: 'deleteQuestion', questionId: qId });
    if (r?.error === 'not_owner') { LMS.toast('You can only delete your own questions', 'error'); btn.disabled = false; btn.textContent = 'Delete'; return; }
    LMS.toast('Question deleted', 'success');
    await loadQuestions();
  } catch {
    LMS.toast('Delete failed', 'error');
    btn.disabled = false; btn.textContent = 'Delete';
  }
}

/* ── Exam results (server already scopes this to "my results" unless Admin) ── */
async function loadResults() {
  const area = document.getElementById('results-area');
  if (area) LMS.spin(area, 'Loading student results…');
  let answers = [], questions = [], loadError = '';
  try {
    const [aRes, qRes] = await Promise.all([LMS.GET('getAnswers'), LMS.GET('getQuestions')]);
    if (aRes?.error) loadError = aRes.error;
    else { answers = Array.isArray(aRes) ? aRes : []; questions = Array.isArray(qRes) ? qRes : []; }
  } catch { loadError = 'connection error'; }
  if (loadError && area) {
    area.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Could not load results</h3><p>${LMS.esc(loadError)} — try refreshing.</p></div>`;
    document.getElementById('r-count').textContent = '0';
    return;
  }
  const ids = new Set(answers.map(r => String(r['Student ID'])));
  document.getElementById('r-count').textContent = ids.size;
  if (!area) return;
  if (answers.length === 0) {
    area.innerHTML = `<div class="empty"><div class="empty-icon">📊</div><h3>No submissions yet</h3><p>No students have submitted any subject yet.</p></div>`;
    return;
  }

  // Each answer row only has a Question ID — cross-reference back to the
  // Questions sheet to know which subject it belongs to, since a student
  // now completes subjects independently rather than one blended exam.
  const qSubject = {};
  questions.forEach(q => { qSubject[String(q['Question ID'])] = q['Subject'] || 'General'; });

  const byKey = {}; // "studentId::subject" -> { name, sid, subject, total, correct, ts }
  answers.forEach(r => {
    const sid  = String(r['Student ID']).trim();
    const name = r['Student Name'] || 'Unknown';
    const subj = qSubject[String(r['Question ID'])] || 'Unknown subject';
    const key  = sid + '::' + subj;
    if (!byKey[key]) byKey[key] = { name, sid, subject: subj, total: 0, correct: 0, ts: '' };
    byKey[key].total++;
    if (r['Is Correct'] === 'TRUE' || r['Is Correct'] === true) byKey[key].correct++;
    byKey[key].ts = r['Timestamp'];
  });

  const entries = Object.values(byKey).sort((a, b) =>
    a.name.localeCompare(b.name) || a.subject.localeCompare(b.subject));
  const avgPct = entries.length ? Math.round(entries.reduce((a, s) => a + s.correct / s.total, 0) / entries.length * 100) : 0;
  const aCount = entries.filter(s => LMS.grade(Math.round(s.correct / s.total * 100)) === 'A').length;
  const rowsHtml = entries.map(s => {
    const pct = s.total ? Math.round(s.correct / s.total * 100) : 0;
    const g   = LMS.grade(pct);
    return `<div class="results-row">
      <div><div style="font-weight:600">${LMS.esc(s.name)}</div><div style="font-size:.78rem;color:var(--ink-faint)">ID: ${LMS.esc(s.sid)}</div></div>
      <div><span class="badge badge-navy">${LMS.esc(s.subject)}</span></div>
      <div style="color:var(--ink-muted)">${s.correct}/${s.total}</div>
      <div style="font-weight:700;color:var(--navy)">${pct}%</div>
      <div><span class="grade-pill g${g}">${g}</span></div>
      <div><button class="btn btn-ghost btn-sm" title="Delete this subject's attempt so the student can retake it"
        onclick="resetAttempt('${LMS.esc(s.sid)}','${LMS.esc(s.subject)}',this)">Reset</button></div>
    </div>`;
  }).join('');
  area.innerHTML = `
    <div class="stats-row" style="margin-bottom:var(--sp-5)">
      <div class="stat-card"><div class="stat-val">${ids.size}</div><div class="stat-lbl">Students</div></div>
      <div class="stat-card"><div class="stat-val">${entries.length}</div><div class="stat-lbl">Subject attempts</div></div>
      <div class="stat-card"><div class="stat-val">${avgPct}%</div><div class="stat-lbl">Average score</div></div>
      <div class="stat-card"><div class="stat-val">${aCount}</div><div class="stat-lbl">Grade A</div></div>
    </div>
    <div class="results-table">
      <div class="results-row hd"><div>Student</div><div>Subject</div><div>Score</div><div>Percent</div><div>Grade</div><div></div></div>
      ${rowsHtml}
    </div>`;
}

async function resetAttempt(sid, subject, btn) {
  if (!confirm(`Delete ${sid}'s ${subject} attempt so they can retake just that subject? This cannot be undone.`)) return;
  btn.disabled = true; btn.textContent = '…';
  try {
    const r = await LMS.POST({ action: 'clearSubmission', studentId: sid, subject });
    if (r?.error) throw new Error(r.error);
    LMS.toast(`${subject} attempt cleared — the student can retake it`, 'success');
    loadResults();
  } catch {
    LMS.toast('Could not clear the attempt', 'error');
    btn.disabled = false; btn.textContent = 'Reset';
  }
}

/* ════════════════════════════════════════════════════
   TEACHERS — Admin only. Every teacher's subjects and
   questions across the whole school, expandable per row.
   ════════════════════════════════════════════════════ */

let allStaffQuestions = []; // cached full question list (admin-scoped = everyone's)

async function loadStaffOverview() {
  const area = document.getElementById('staff-area');
  LMS.spin(area, 'Loading teacher overview…');
  try {
    const [staffRes, qRes] = await Promise.all([LMS.GET('getTeachers'), LMS.GET('getQuestions')]);
    if (staffRes?.error === 'admin_only') {
      area.innerHTML = `<div class="empty"><div class="empty-icon">🔒</div><h3>Admins only</h3><p>This page is only visible to Admin accounts.</p></div>`;
      return;
    }
    const staff = Array.isArray(staffRes) ? staffRes : [];
    allStaffQuestions = Array.isArray(qRes) ? qRes : [];
    if (!staff.length) {
      area.innerHTML = `<div class="empty"><div class="empty-icon">👥</div><h3>No staff accounts yet</h3><p>Staff will appear here once they sign up.</p></div>`;
      return;
    }

    const rowsHtml = staff.map((s, i) => {
      const mine = allStaffQuestions.filter(q => String(q['Teacher'] || '').trim() === s.name);
      const subjects = [...new Set(mine.map(q => q['Subject']).filter(Boolean))];
      return `
      <div class="staff-row" style="grid-template-columns:1.6fr 100px 100px 110px">
        <div>
          <div style="font-weight:600">${LMS.esc(s.name)} ${s.role === 'Admin' ? '<span class="role-badge admin">Admin</span>' : '<span class="role-badge">Teacher</span>'}</div>
          <div class="teacher-subjects">${subjects.length
            ? subjects.map(sub => `<span class="badge badge-gold">${LMS.esc(sub)}</span>`).join('')
            : '<span style="font-size:.78rem;color:var(--ink-faint)">No subjects yet</span>'}</div>
        </div>
        <div>${s.questionCount}</div>
        <div>${s.resultCount}</div>
        <div><button class="btn btn-ghost btn-sm" onclick="toggleTeacherQuestions(${i})" id="tq-toggle-${i}">${mine.length ? 'View questions' : 'No questions'}</button></div>
      </div>
      <div class="teacher-questions-panel" id="tq-panel-${i}" style="display:none"></div>`;
    }).join('');

    area.innerHTML = `
      <div class="stats-row" style="margin-bottom:var(--sp-5)">
        <div class="stat-card"><div class="stat-val">${staff.length}</div><div class="stat-lbl">Staff accounts</div></div>
        <div class="stat-card"><div class="stat-val">${staff.reduce((a, s) => a + s.questionCount, 0)}</div><div class="stat-lbl">Total questions</div></div>
        <div class="stat-card"><div class="stat-val">${staff.reduce((a, s) => a + s.resultCount, 0)}</div><div class="stat-lbl">Total results</div></div>
      </div>
      <div class="staff-table">
        <div class="staff-row hd" style="grid-template-columns:1.6fr 100px 100px 110px"><div>Teacher</div><div>Questions</div><div>Results</div><div></div></div>
        ${rowsHtml}
      </div>`;
    window.__staffList = staff;
  } catch {
    area.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Could not load</h3><p>Check your connection and try again.</p></div>`;
  }
}

function toggleTeacherQuestions(i) {
  const panel = document.getElementById(`tq-panel-${i}`);
  const btn   = document.getElementById(`tq-toggle-${i}`);
  const staff = window.__staffList || [];
  const name  = staff[i]?.name;
  const mine  = allStaffQuestions.filter(q => String(q['Teacher'] || '').trim() === name);
  if (!mine.length) return;

  const isOpen = panel.style.display !== 'none';
  if (isOpen) { panel.style.display = 'none'; btn.textContent = 'View questions'; return; }

  panel.innerHTML = mine.map((q, qi) => {
    const correct = String(q['Correct Answer'] || '').trim().toUpperCase();
    const qId = LMS.esc(String(q['Question ID']));
    const cls = LMS.esc(q['Class'] || '');
    return `<div class="q-card" style="margin-bottom:var(--sp-3)">
      <div class="q-card-head">
        <div style="flex:1;min-width:0">
          <div class="q-num">Q${qi + 1}</div>
          <div class="q-meta">
            <span class="badge badge-navy">${LMS.esc(q['Subject'] || 'General')}</span>
            <span class="badge badge-muted">${cls || 'All classes'}</span>
          </div>
          <div class="q-text">${LMS.esc(q['Question'])}</div>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="delQuestion('${qId}',this)">Delete</button>
      </div>
      <div class="q-options">
        ${['A', 'B', 'C', 'D'].map(l =>
          `<div class="q-opt${correct === l ? ' is-correct' : ''}">${l}. ${LMS.esc(q['Option ' + l])}</div>`).join('')}
      </div>
    </div>`;
  }).join('');
  panel.style.display = 'block';
  btn.textContent = 'Hide questions';
}

/* ════════════════════════════════════════════════════
   STUDENTS — Admin only. Every registered student, their
   class, and whether they've taken the exam yet.
   ════════════════════════════════════════════════════ */

let allStudents = [];

async function loadStudentsOverview() {
  const area = document.getElementById('students-area');
  LMS.spin(area, 'Loading students…');
  try {
    const [studentsRes, answersRes] = await Promise.all([LMS.GET('getStudents'), LMS.GET('getAnswers')]);
    allStudents = Array.isArray(studentsRes) ? studentsRes : [];
    const answers = Array.isArray(answersRes) ? answersRes : [];
    const submitted = new Set(answers.map(a => String(a['Student ID']).trim()));
    allStudents.forEach(s => { s.__submitted = submitted.has(String(s['Student ID']).trim()); });

    const filterSel = document.getElementById('students-class-filter');
    const classes = [...new Set(allStudents.map(s => s['Class']).filter(Boolean))].sort();
    const prevFilter = filterSel.value;
    filterSel.innerHTML = `<option value="">All classes</option>` +
      classes.map(c => `<option value="${LMS.esc(c)}">${LMS.esc(c)}</option>`).join('');
    if (classes.includes(prevFilter)) filterSel.value = prevFilter;

    const teacherSel = document.getElementById('students-teacher-filter');
    const registrars = [...new Set(allStudents.map(s => s['Registered By']).filter(Boolean))].sort();
    const prevTeacherFilter = teacherSel.value;
    teacherSel.innerHTML = `<option value="">All staff</option>` +
      registrars.map(t => `<option value="${LMS.esc(t)}">${LMS.esc(t)}</option>`).join('');
    if (registrars.includes(prevTeacherFilter)) teacherSel.value = prevTeacherFilter;

    renderStudentsOverview();
  } catch {
    area.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Could not load</h3><p>Check your connection and try again.</p></div>`;
  }
}

function renderStudentsOverview() {
  const area = document.getElementById('students-area');
  const classFilter   = document.getElementById('students-class-filter').value;
  const teacherFilter = document.getElementById('students-teacher-filter').value;
  let list = allStudents;
  if (classFilter)   list = list.filter(s => s['Class'] === classFilter);
  if (teacherFilter) list = list.filter(s => s['Registered By'] === teacherFilter);

  if (!list.length) {
    area.innerHTML = `<div class="empty"><div class="empty-icon">🎓</div><h3>No students found</h3><p>${classFilter || teacherFilter ? 'No students match that filter.' : 'Students will appear here once staff add them.'}</p></div>`;
    return;
  }
  const submittedCount = list.filter(s => s.__submitted).length;
  const rowsHtml = list.map(s => {
    const sid = LMS.esc(String(s['Student ID']));
    const regBy = s['Registered By'] ? LMS.esc(s['Registered By']) : '<span style="color:var(--ink-faint)">—</span>';
    return `<div class="students-row">
      <div><div style="font-weight:600">${LMS.esc(s['Name'] || '(no name)')}</div><div style="font-size:.78rem;color:var(--ink-faint)">ID: ${sid}</div></div>
      <div>${LMS.esc(s['Class'] || '—')}</div>
      <div style="font-size:.85rem">${regBy}</div>
      <div>${s.__submitted ? '<span class="status-pill done">✓ Submitted</span>' : '<span class="status-pill pending">Not yet</span>'}</div>
      <div><button class="btn btn-ghost btn-sm" onclick="adminViewReport('${sid}')">Report →</button></div>
    </div>`;
  }).join('');

  area.innerHTML = `
    <div class="stats-row" style="margin-bottom:var(--sp-5)">
      <div class="stat-card"><div class="stat-val">${list.length}</div><div class="stat-lbl">${classFilter || teacherFilter ? 'Matching students' : 'Total students'}</div></div>
      <div class="stat-card"><div class="stat-val">${submittedCount}</div><div class="stat-lbl">Exam submitted</div></div>
      <div class="stat-card"><div class="stat-val">${list.length - submittedCount}</div><div class="stat-lbl">Not yet submitted</div></div>
    </div>
    <div class="students-table">
      <div class="students-row hd"><div>Student</div><div>Class</div><div>Registered by</div><div>Exam</div><div></div></div>
      ${rowsHtml}
    </div>`;
}

function adminViewReport(sid) {
  tNav('report');
  document.getElementById('rc-lookup-id').value = sid;
  loadReportCardFor();
}

/* ════════════════════════════════════════════════════
   ADD STUDENT — staff creates a student's login; there
   is no public self-signup. The password is shown once
   right after creation so it can be handed to the student.
   ════════════════════════════════════════════════════ */

function resetAddStudentForm() {
  ['as-name', 'as-id', 'as-pass', 'as-pass2'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('as-class').value = '';
  document.getElementById('addstudent-result').innerHTML = '';
}

async function createStudentAccount() {
  const name  = document.getElementById('as-name').value.trim();
  const id    = document.getElementById('as-id').value.trim();
  const cls   = document.getElementById('as-class').value;
  const pass  = document.getElementById('as-pass').value;
  const pass2 = document.getElementById('as-pass2').value;
  if (!name)  { LMS.toast('Enter the student\u2019s full name', 'error'); return; }
  if (!id)    { LMS.toast('Enter a student ID', 'error'); return; }
  if (!cls)   { LMS.toast('Select a class', 'error'); return; }
  if (pass.length < 4) { LMS.toast('Password must be at least 4 characters', 'error'); return; }
  if (pass !== pass2)  { LMS.toast("Passwords don't match", 'error'); return; }

  const btn = document.getElementById('addstudent-btn');
  btn.disabled = true; btn.textContent = 'Creating…';
  try {
    const res = await LMS.POST({ action: 'createStudentAccount', name, studentId: id, studentClass: cls, password: pass });
    if (res?.error === 'id_taken') {
      LMS.toast('That student ID is already registered', 'error');
    } else if (res?.error) {
      LMS.toast(res.error, 'error');
    } else {
      LMS.toast('Student account created!', 'success');
      document.getElementById('addstudent-result').innerHTML = `
        <div class="card" style="border-top:3px solid var(--gold)">
          <h3 style="color:var(--navy);margin-bottom:var(--sp-3)">Give these details to the student</h3>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:.9rem">
            <div><strong>Name:</strong> ${LMS.esc(name)}</div>
            <div><strong>Student ID:</strong> ${LMS.esc(id)}</div>
            <div><strong>Class:</strong> ${LMS.esc(cls)}</div>
            <div><strong>Password:</strong> ${LMS.esc(pass)}</div>
          </div>
          <p style="font-size:.8rem;color:var(--ink-muted);margin-top:var(--sp-4)">
            This is the only time the password is shown — it's stored securely and can't be
            looked up again. Write it down or share it with the student now.
          </p>
        </div>`;
      resetAddStudentFields();
    }
  } catch {
    LMS.toast('Could not connect — check your internet and try again', 'error');
  }
  btn.disabled = false; btn.textContent = 'Create student account';
}

function resetAddStudentFields() {
  ['as-name', 'as-id', 'as-pass', 'as-pass2'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('as-class').value = '';
}

/* ════════════════════════════════════════════════════
   REPORT CARD ENTRY — matches the printed report format.
   Positions, class averages, highest/lowest and weighted
   scores are computed automatically from all students'
   scores, so staff only enter this student's marks.
   ════════════════════════════════════════════════════ */

const SUBJECTS_LIST = [
  'Cultural and Creative Arts', 'Number Work', 'Civic Education',
  'Basic Science', 'Health Habits', 'Letter Work', 'P.H.E',
  'Social Habits', 'CRS',
];

const AFFECTIVE_TRAITS = [
  'Punctuality', 'Mental Alertness', 'Behaviour', 'Reliability',
  'Attentiveness', 'Respect', 'Neatness', 'Politeness', 'Honesty',
  'Relationship With Staff', 'Relationship With Students',
  'Attitude to School', 'Self Control',
  'Spirit of Teamwork', 'Initiatives', 'Organizational Ability',
];

const PSYCHOMOTOR_SKILLS = [
  'Handwriting', 'Reading', 'Verbal Fluency Diction',
  'Musical Skills', 'Creative Arts', 'Physical Education', 'General Reasoning',
];

let rcPassport = ''; // optional staff-side passport upload
let reportSubjects = [];   // current subject rows on the form (defaults + real exam subjects + any added manually)
let examScoresCache = {};  // { Subject: {score, total} } for whichever student ID is currently entered
let removedReportSubjects = new Set(); // subjects the teacher explicitly excluded — never saved even if scores are entered

function ratingSelect(id, selected) {
  const opts = [
    ['', '—'], ['5', '5 – Excellent'], ['4', '4 – High'],
    ['3', '3 – Acceptable'], ['2', '2 – Minimal'], ['1', '1 – No regard'],
  ];
  const sel = selected !== undefined && selected !== null ? String(selected) : '';
  return `<select class="rc-select" id="${id}">${
    opts.map(([val, label]) => `<option value="${val}"${val === sel ? ' selected' : ''}>${label}</option>`).join('')
  }</select>`;
}

let currentReportStudentId = ''; // the student ID currently loaded on the Report Card page

function resetReportCardPage() {
  document.getElementById('rc-lookup-id').value = '';
  document.getElementById('report-form-area').innerHTML = '';
  document.getElementById('rc-preview-area').innerHTML = '';
  currentReportStudentId = '';
}

/* Loads a student's report card: fetches their current data, builds the
   editable form pre-filled with whatever's already saved (or auto-derived
   from their exam results), and shows the live printed preview below it —
   one lookup instead of separate "enter" and "view" pages. */
async function loadReportCardFor(prefillId) {
  const sid = prefillId || document.getElementById('rc-lookup-id').value.trim();
  if (!sid) { LMS.toast('Enter a Student ID or Reg No', 'error'); return; }
  document.getElementById('rc-lookup-id').value = sid;

  const formArea = document.getElementById('report-form-area');
  const previewArea = document.getElementById('rc-preview-area');
  LMS.spin(formArea, 'Loading report card…');
  previewArea.innerHTML = '';

  let report;
  try {
    report = await LMS.GET('getReport', { studentId: sid });
    if (report?.error) throw new Error(report.error);
  } catch {
    formArea.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Could not load</h3><p>Check your connection and try again.</p></div>`;
    return;
  }
  if (!report.student) {
    formArea.innerHTML = `<div class="empty"><div class="empty-icon">📋</div>
      <h3>No student found</h3>
      <p>No account for "<strong>${LMS.esc(sid)}</strong>". Check the ID, or create their account first under "Add Student".</p></div>`;
    return;
  }

  currentReportStudentId = String(report.student['Student ID'] || sid).trim();
  rcPassport = '';
  removedReportSubjects = new Set();

  // Subject list: defaults + real exam subjects + anything already on this report
  let examSubjectNames = [];
  try {
    const res = await LMS.GET('getSubjects');
    examSubjectNames = Array.isArray(res) ? res : [];
  } catch { /* fall back to defaults + whatever's already on the report */ }
  reportSubjects = [...SUBJECTS_LIST];
  examSubjectNames.forEach(s => { if (!reportSubjects.includes(s)) reportSubjects.push(s); });
  (report.subjects || []).forEach(s => { if (!reportSubjects.includes(s.subject)) reportSubjects.push(s.subject); });

  try {
    const raw = await LMS.GET('getStudentExamScores', { studentId: currentReportStudentId });
    examScoresCache = (raw && !raw.error) ? raw : {};
  } catch { examScoresCache = {}; }

  renderReportEditForm(report);
  renderReportPreview(report);
}

function renderReportPreview(report) {
  const previewArea = document.getElementById('rc-preview-area');
  previewArea.innerHTML = `<div class="rc-section-title" style="max-width:900px;margin-left:auto;margin-right:auto">Preview</div>`;
  LMS.renderReportCard(previewArea, report);
}

function renderReportEditForm(report) {
  const s = report.student || {};
  const v = (val) => LMS.esc(val === undefined || val === null ? '' : String(val));
  const traitRating = (category, name) => {
    const t = (report.traits || []).find(x => x['Category'] === category && x['Trait'] === name);
    return t ? String(t['Rating'] || '') : '';
  };

  const traitTable = (items, prefix, category) => items.map((t, i) => `
    <tr>
      <td style="padding:6px 8px;font-size:.85rem;text-align:left">${t}</td>
      <td>${ratingSelect(prefix + '-' + i, traitRating(category, t))}</td>
    </tr>`).join('');

  const affHalf = Math.ceil(AFFECTIVE_TRAITS.length / 2);
  const hasPassport = s['Passport'] && String(s['Passport']).startsWith('data:image/');

  document.getElementById('report-form-area').innerHTML = `
  <div class="form-card" style="max-width:900px">

    <div class="rc-section-title" style="margin-top:0">Student Information</div>
    <div style="display:flex;align-items:center;gap:var(--sp-3);margin-bottom:var(--sp-4)">
      <span style="font-size:.8rem;color:var(--ink-muted)">Student ID</span>
      <span class="badge badge-navy" style="font-size:.85rem">${v(currentReportStudentId)}</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:var(--sp-4);margin-bottom:var(--sp-5)">
      <div class="form-group"><label>Student Full Name</label><input type="text" id="rc-name" value="${v(s['Name'])}" placeholder="e.g. ALALADE AYOMIDE"></div>
      <div class="form-group"><label>Reg. No</label><input type="text" id="rc-regno" value="${v(s['Reg No'])}" placeholder="e.g. 7230/1245822"></div>
      <div class="form-group"><label>Class</label><input type="text" id="rc-class" value="${v(s['Class'])}" placeholder="e.g. Nursery 2"></div>
      <div class="form-group"><label>Session</label><input type="text" id="rc-session" value="${v(s['Session'])}" placeholder="e.g. 2025/2026/Term2"></div>
      <div class="form-group"><label>Term</label>
        <select id="rc-term">
          <option${s['Term'] === '1st' ? ' selected' : ''}>1st</option>
          <option${!s['Term'] || s['Term'] === '2nd' ? ' selected' : ''}>2nd</option>
          <option${s['Term'] === '3rd' ? ' selected' : ''}>3rd</option>
        </select>
      </div>
      <div class="form-group"><label>Age</label><input type="text" id="rc-age" value="${v(s['Age'])}" placeholder="e.g. 8yrs"></div>
      <div class="form-group"><label>Gender</label>
        <select id="rc-gender">
          <option value="M"${s['Gender'] === 'M' ? ' selected' : ''}>Male</option>
          <option value="F"${s['Gender'] === 'F' ? ' selected' : ''}>Female</option>
        </select>
      </div>
      <div class="form-group"><label>Next Term Begins</label><input type="text" id="rc-nextterm" value="${v(s['Next Term'])}" placeholder="e.g. 04-May-2026"></div>
      <div class="form-group"><label>Term Ended</label><input type="text" id="rc-termended" value="${v(s['Term Ended'])}" placeholder="e.g. 02-Apr-2026"></div>
      <div class="form-group"><label>Days School Opened</label><input type="number" id="rc-daysopened" value="${v(s['Days Opened'])}" placeholder="e.g. 124"></div>
      <div class="form-group"><label>Days Present</label><input type="number" id="rc-dayspresent" value="${v(s['Days Present'])}" placeholder="e.g. 124"></div>
      <div class="form-group"><label>Days Absent</label><input type="number" id="rc-daysabsent" value="${v(s['Days Absent'])}" placeholder="e.g. 0"></div>
      <div class="form-group"><label>Passport photo (optional)</label>
        ${hasPassport ? `<div class="passport-frame" style="width:60px;height:72px;margin:0 0 6px"><img src="${s['Passport']}" alt="Current passport"/></div>` : ''}
        <input type="file" id="rc-passport" accept="image/*" onchange="rcPassportPick(this)">
        <span style="font-size:.75rem;color:var(--ink-faint)">Students can also upload their own from their portal</span>
      </div>
    </div>

    <div class="rc-section-title">Subject Scores</div>
    <p style="font-size:.8rem;color:var(--ink-muted);margin-bottom:var(--sp-3)">
      Test 1 and Test 2 are entered by you. The <strong>Exam</strong> column fills in automatically
      from this student's real exam results wherever you haven't entered one yourself — you can
      still edit any value. Totals, grades, positions, and class averages are calculated
      automatically from every student's saved scores.
    </p>
    <div style="overflow-x:auto">
      <table class="rc-table">
        <thead><tr>
          <th style="text-align:left;min-width:180px">Subject</th>
          <th>Test 1 (/20)</th><th>Test 2 (/20)</th><th>Exam (/60)</th>
        </tr></thead>
        <tbody id="rc-subject-tbody"></tbody>
      </table>
    </div>
    <div style="display:flex;gap:var(--sp-3);align-items:center;margin-bottom:var(--sp-5)">
      <input type="text" id="rc-new-subject" placeholder="Add another subject…" style="max-width:260px" onkeydown="if(event.key==='Enter'){event.preventDefault();addReportSubject();}"/>
      <button class="btn btn-subtle btn-sm" onclick="addReportSubject()">+ Add subject</button>
    </div>

    <div class="rc-section-title">Affective Traits</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 var(--sp-6)">
      <table class="rc-table">
        <thead><tr><th style="text-align:left">Trait</th><th>Rating (1–5)</th></tr></thead>
        <tbody>${traitTable(AFFECTIVE_TRAITS.slice(0, affHalf), 'aff', 'Affective')}</tbody>
      </table>
      <table class="rc-table">
        <thead><tr><th style="text-align:left">Trait</th><th>Rating (1–5)</th></tr></thead>
        <tbody>${AFFECTIVE_TRAITS.slice(affHalf).map((t, i) => `
          <tr>
            <td style="padding:6px 8px;font-size:.85rem;text-align:left">${t}</td>
            <td>${ratingSelect('aff-' + (i + affHalf), traitRating('Affective', t))}</td>
          </tr>`).join('')}</tbody>
      </table>
    </div>

    <div class="rc-section-title">Psychomotor Skills</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 var(--sp-6)">
      <table class="rc-table">
        <thead><tr><th style="text-align:left">Skill</th><th>Rating (1–5)</th></tr></thead>
        <tbody>${traitTable(PSYCHOMOTOR_SKILLS.slice(0, 4), 'psy', 'Psychomotor')}</tbody>
      </table>
      <table class="rc-table">
        <thead><tr><th style="text-align:left">Skill</th><th>Rating (1–5)</th></tr></thead>
        <tbody>${PSYCHOMOTOR_SKILLS.slice(4).map((t, i) => `
          <tr>
            <td style="padding:6px 8px;font-size:.85rem;text-align:left">${t}</td>
            <td>${ratingSelect('psy-' + (i + 4), traitRating('Psychomotor', t))}</td>
          </tr>`).join('')}</tbody>
      </table>
    </div>

    <div class="rc-section-title">Remarks</div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:var(--sp-4);margin-bottom:var(--sp-5)">
      <div class="form-group"><label>Academic Adviser's Report</label><textarea id="rc-adviser" rows="2" placeholder="Optional">${v(s['Adviser Report'])}</textarea></div>
      <div class="form-group"><label>Form Master's Report</label><textarea id="rc-formmaster" rows="2" placeholder="e.g. Keep the good work up">${v(s['Form Master Report'])}</textarea></div>
      <div class="form-group"><label>Principal's Report</label><textarea id="rc-principal" rows="2" placeholder="Optional">${v(s['Principal Report'])}</textarea></div>
    </div>

    <div style="display:flex;justify-content:flex-end;gap:var(--sp-3)">
      <button class="btn btn-subtle btn-md" onclick="loadReportCardFor(currentReportStudentId)">Undo changes</button>
      <button class="btn btn-gold btn-md" onclick="saveReportCard()" id="save-rc-btn">Save changes</button>
    </div>
  </div>`;

  renderSubjectRows(report.subjects || []);
}

/* Renders every currently-known subject as a table row, pre-filled from
   this report's existing data (manual or auto-derived from exam results).
   Only called at load time — adding a subject afterward appends a single
   row instead, so nothing already typed elsewhere gets wiped out. */
function renderSubjectRows(existingSubjects) {
  const bySubject = {};
  existingSubjects.forEach(row => { bySubject[row.subject] = row; });
  const tbody = document.getElementById('rc-subject-tbody');
  tbody.innerHTML = reportSubjects.map((s, i) => subjectRowHtml(s, i, bySubject[s])).join('');
}

function subjectRowHtml(subject, i, prefill) {
  const t1 = prefill ? prefill.test1 : '';
  const t2 = prefill ? prefill.test2 : '';
  const ex = prefill ? prefill.exam : '';
  const isAuto = !!(prefill && prefill.source === 'exam');
  let hint = '';
  if (isAuto) {
    const raw = examScoresCache[subject];
    hint = raw ? `✓ From exam: ${raw.score}/${raw.total} correct` : '✓ From exam results';
  }
  return `<tr id="rc-subj-row-${i}"${isAuto ? ` data-auto-exam="${ex}"` : ''}>
    <td style="padding:6px 8px;font-size:.85rem;text-align:left">
      <span style="display:flex;align-items:center;gap:8px;justify-content:space-between">
        ${LMS.esc(subject)}
        <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 8px;font-size:.75rem"
          title="Remove this subject from the report card" onclick="removeReportSubject(${i})">✕</button>
      </span>
    </td>
    <td><input type="number" min="0" max="20" class="rc-input" id="t1-${i}" placeholder="0" value="${t1 || ''}"></td>
    <td><input type="number" min="0" max="20" class="rc-input" id="t2-${i}" placeholder="0" value="${t2 || ''}"></td>
    <td>
      <input type="number" min="0" max="60" class="rc-input" id="ex-${i}" placeholder="0" value="${ex || ''}">
      <div id="ex-hint-${i}" style="font-size:.68rem;color:var(--ok);margin-top:2px">${hint}</div>
    </td>
  </tr>`;
}

/* Excludes a subject from the report card entirely — hidden rather than
   removed from the DOM, so index-based field IDs for every other row stay
   valid. saveReportCard() skips anything in this set regardless of what's
   typed in its boxes. */
function removeReportSubject(i) {
  const row = document.getElementById(`rc-subj-row-${i}`);
  if (!row) return;
  removedReportSubjects.add(reportSubjects[i]);
  row.style.display = 'none';
}

/* Adds one new subject row without touching anything already entered
   elsewhere on the form. */
function addReportSubject() {
  const input = document.getElementById('rc-new-subject');
  const name = LMS.sanitizeText(input.value);
  if (!name) { LMS.toast('Type a subject name first', 'error'); return; }
  if (reportSubjects.some(s => s.toLowerCase() === name.toLowerCase())) {
    LMS.toast('That subject is already in the list', 'error'); return;
  }
  const i = reportSubjects.length;
  reportSubjects.push(name);
  document.getElementById('rc-subject-tbody').insertAdjacentHTML('beforeend', subjectRowHtml(name, i, null));
  input.value = '';
  const d = examScoresCache[name];
  if (d) {
    const autoVal = Math.round((d.score / d.total) * 60);
    document.getElementById(`ex-${i}`).value = autoVal;
    document.getElementById(`ex-hint-${i}`).textContent = `✓ From exam: ${d.score}/${d.total} correct`;
    document.getElementById(`rc-subj-row-${i}`).setAttribute('data-auto-exam', String(autoVal));
  }
}

async function rcPassportPick(input) {
  const file = input.files && input.files[0];
  if (!file) { rcPassport = ''; return; }
  try {
    rcPassport = await LMS.compressImage(file);
    LMS.toast('Photo ready — it will be saved with the report', 'success');
  } catch (err) {
    rcPassport = ''; input.value = '';
    LMS.toast(err.message, 'error');
  }
}

async function saveReportCard() {
  const sid = currentReportStudentId;
  if (!sid) { LMS.toast('Load a student first', 'error'); return; }
  if (!document.getElementById('rc-class').value.trim()) {
    LMS.toast('Enter the student\'s class — positions and averages are computed per class', 'error'); return;
  }

  const student = {
    'Student ID':   sid,
    'Name':         document.getElementById('rc-name').value.trim(),
    'Reg No':       document.getElementById('rc-regno').value.trim(),
    'Class':        document.getElementById('rc-class').value.trim(),
    'Session':      document.getElementById('rc-session').value.trim(),
    'Term':         document.getElementById('rc-term').value,
    'Age':          document.getElementById('rc-age').value.trim(),
    'Gender':       document.getElementById('rc-gender').value,
    'Next Term':    document.getElementById('rc-nextterm').value.trim(),
    'Term Ended':   document.getElementById('rc-termended').value.trim(),
    'Days Opened':  document.getElementById('rc-daysopened').value,
    'Days Present': document.getElementById('rc-dayspresent').value,
    'Days Absent':  document.getElementById('rc-daysabsent').value,
    'Adviser Report':     document.getElementById('rc-adviser').value.trim(),
    'Form Master Report': document.getElementById('rc-formmaster').value.trim(),
    'Principal Report':   document.getElementById('rc-principal').value.trim(),
  };
  if (rcPassport) student['Passport'] = rcPassport;
  // Note: 'Passport' and 'Password' are intentionally omitted when not
  // set here, so a student's own account/photo is preserved on save.

  const subjects = reportSubjects.map((name, i) => {
    const rowEl = document.getElementById(`rc-subj-row-${i}`);
    const t1El = document.getElementById(`t1-${i}`), t2El = document.getElementById(`t2-${i}`), exEl = document.getElementById(`ex-${i}`);
    const t1 = parseInt(t1El && t1El.value) || 0;
    const t2 = parseInt(t2El && t2El.value) || 0;
    const ex = parseInt(exEl && exEl.value) || 0;

    // A subject that only ever had an auto-filled Exam preview — never
    // touched by the teacher — stays a live preview instead of getting
    // permanently saved. Otherwise resetting the underlying exam attempt
    // later would have no saved score left to actually clear.
    const autoExamAttr = rowEl ? rowEl.getAttribute('data-auto-exam') : null;
    if (autoExamAttr !== null && t1 === 0 && t2 === 0 && ex === parseInt(autoExamAttr)) {
      return null;
    }
    return { 'Student ID': sid, 'Subject': name, 'Test1': t1, 'Test2': t2, 'Exam': ex, 'Total': t1 + t2 + ex };
  }).filter(s => s && s['Total'] > 0 && !removedReportSubjects.has(s['Subject']));

  const traits = [
    ...AFFECTIVE_TRAITS.map((name, i) => ({
      'Student ID': sid, 'Category': 'Affective', 'Trait': name,
      'Rating': document.getElementById(`aff-${i}`).value,
    })),
    ...PSYCHOMOTOR_SKILLS.map((name, i) => ({
      'Student ID': sid, 'Category': 'Psychomotor', 'Trait': name,
      'Rating': document.getElementById(`psy-${i}`).value,
    })),
  ].filter(t => t['Rating'] !== '');

  const btn = document.getElementById('save-rc-btn');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const r = await LMS.POST({ action: 'saveReport', studentId: sid, student, subjects, traits });
    if (r?.error) throw new Error(r.error);
    LMS.toast('Report card saved!', 'success');
    await loadReportCardFor(sid); // refresh both the form and the preview from the server
  } catch (err) {
    LMS.toast(err.message || 'Save failed — check your connection', 'error');
    btn.disabled = false; btn.textContent = 'Save changes';
  }
}
