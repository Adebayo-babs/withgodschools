/* =====================================================
   WITH GOD Schools — Student Portal Logic (v3)
   Students now create their own account (Student ID +
   password) before signing in. Correct answers never
   reach the browser before submission — grading happens
   on the server.
   ===================================================== */

let sName = '', sId = '', sClass = '', allQuestions = [], subjectsStatus = [], questions = [], answers = {}, currentSubject = '';

(function init() {
  if (LMS.API_URL) LMS.setApi(LMS.API_URL);
  const savedId = LMS.store.get('lms_student_id');
  if (savedId) document.getElementById('si-id').value = savedId;
})();

async function studentLogin() {
  const id   = document.getElementById('si-id').value.trim();
  const pass = document.getElementById('si-pass').value;
  if (!id)   { LMS.toast('Enter your student ID', 'error'); return; }
  if (!pass) { LMS.toast('Enter your password', 'error'); return; }

  const btn = document.getElementById('login-btn');
  btn.disabled = true; btn.textContent = 'Signing in…';
  try {
    const res = await LMS.POST({ action: 'studentLogin', studentId: id, password: pass });
    if (res?.error === 'not_registered') {
      LMS.toast('No account with that ID — ask your teacher to create one for you', 'error');
    } else if (res?.error === 'wrong_password') {
      LMS.toast('Wrong password', 'error');
    } else if (res?.error) {
      LMS.toast(res.error, 'error');
    } else {
      sName = res.name || id; sId = id; sClass = res.studentClass || '';
      LMS.store.set('lms_student_id', id);
      const exam = await LMS.GET('getExam', { studentId: id });
      allQuestions   = Array.isArray(exam?.questions) ? exam.questions : [];
      subjectsStatus = Array.isArray(exam?.subjects) ? exam.subjects : [];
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
  document.getElementById('s-avatar').textContent       = sName.charAt(0).toUpperCase();
  document.getElementById('s-name-display').textContent = sName;
  document.getElementById('s-id-display').textContent   = sId;
  const classEl = document.getElementById('s-class-display');
  if (sClass) { classEl.querySelector('span').textContent = sClass; classEl.style.display = 'inline'; }
  else { classEl.style.display = 'none'; }
  document.getElementById('conn-dot').className         = 'dot dot-green';
  document.getElementById('conn-label').textContent     = 'Connected';
  document.getElementById('exam-greeting').textContent  = `Hello, ${sName.split(' ')[0]}!`;
  renderExamLobby();
}

function sLogout() { LMS.store.del('lms_student_id'); window.location.reload(); }

function sNav(page) {
  LMS.showPage('page-' + page);
  LMS.setActive('nav-' + page);
  if (page === 'report')   loadReport();
  if (page === 'passport') loadPassportPage();
}

/* ── Exam lobby: choose which subject to take ── */
function renderExamLobby() {
  const card = document.getElementById('exam-info-card');
  if (subjectsStatus.length === 0) {
    card.innerHTML = `<div style="text-align:center;padding:var(--sp-5)">
      <div style="font-size:2rem;opacity:.3;margin-bottom:var(--sp-3)">📋</div>
      <h3 style="color:var(--navy);margin-bottom:var(--sp-2)">No exam available yet</h3>
      <p style="font-size:.875rem">Your teacher hasn't uploaded questions yet. Check back later.</p>
    </div>`;
    return;
  }
  const done = subjectsStatus.filter(s => s.submitted).length;
  const rows = subjectsStatus.map(s => {
    if (s.submitted) {
      return `<div class="subject-pick-row done">
        <div class="subject-pick-name">${LMS.esc(s.subject)}</div>
        <div class="subject-pick-meta">${s.count} question${s.count === 1 ? '' : 's'}</div>
        <span class="status-pill done">✓ Submitted</span>
      </div>`;
    }
    return `<div class="subject-pick-row" onclick="chooseSubject('${LMS.esc(s.subject)}')">
      <div class="subject-pick-name">${LMS.esc(s.subject)}</div>
      <div class="subject-pick-meta">${s.count} question${s.count === 1 ? '' : 's'}</div>
      <button class="btn btn-gold btn-sm">Start →</button>
    </div>`;
  }).join('');

  card.innerHTML = `
    <div class="stats-row" style="margin-bottom:var(--sp-5)">
      <div class="stat-card"><div class="stat-val">${subjectsStatus.length}</div><div class="stat-lbl">Subjects</div></div>
      <div class="stat-card"><div class="stat-val">${done}</div><div class="stat-lbl">Completed</div></div>
      <div class="stat-card"><div class="stat-val">${subjectsStatus.length - done}</div><div class="stat-lbl">Remaining</div></div>
    </div>
    <div style="background:var(--gold-pale);border:1px solid var(--border-dark);border-radius:var(--r-md);padding:var(--sp-3) var(--sp-4);font-size:.82rem;color:var(--gold-dark);margin-bottom:var(--sp-5)">
      ✦ Pick a subject to begin. Each subject can only be submitted once, but you can do them in any order and come back later for the rest.
    </div>
    <div class="subject-pick-list">${rows}</div>`;
}

/* ── Exam ── */
function chooseSubject(subject) {
  currentSubject = subject;
  questions = allQuestions.filter(q => q['Subject'] === subject);
  answers = {};
  document.getElementById('exam-lobby').style.display = 'none';
  document.getElementById('exam-area').style.display  = 'block';
  document.getElementById('exam-result').style.display = 'none';
  document.getElementById('exam-taking').style.display = 'block';
  [document.getElementById('submit-btn'), document.getElementById('submit-btn-b')].forEach(b => {
    if (b) { b.disabled = false; b.textContent = 'Submit exam'; }
  });
  document.getElementById('exam-questions').innerHTML = questions.map((q, i) => {
    const opts = ['A', 'B', 'C', 'D'].map(l =>
      `<div class="answer-opt" id="ao-${i}-${l}" onclick="pick(${i},'${l}')">
         <div class="opt-circle">${l}</div>
         <div class="opt-label">${LMS.esc(q['Option ' + l])}</div>
       </div>`).join('');
    return `<div class="exam-q">
      <div class="exam-q-header">
        <span class="exam-q-num">Question ${i + 1} of ${questions.length}</span>
        <span class="exam-q-subject">${LMS.esc(subject)}</span>
      </div>
      <div class="exam-q-text">${LMS.esc(q['Question'])}</div>
      <div class="answer-opts">${opts}</div>
    </div>`;
  }).join('');
  updateProgress();
}

function backToSubjects() {
  currentSubject = '';
  document.getElementById('exam-area').style.display  = 'none';
  document.getElementById('exam-lobby').style.display = 'block';
  document.getElementById('exam-greeting').textContent = `Hello, ${sName.split(' ')[0]}!`;
  renderExamLobby();
}

function pick(idx, letter) {
  answers[idx] = letter;
  ['A', 'B', 'C', 'D'].forEach(l => {
    const el = document.getElementById(`ao-${idx}-${l}`);
    if (el) el.className = 'answer-opt' + (l === letter ? ' selected' : '');
  });
  updateProgress();
}

function updateProgress() {
  const total    = questions.length;
  const answered = Object.keys(answers).length;
  const pct      = total ? Math.round(answered / total * 100) : 0;
  document.getElementById('progress-bar').style.width        = pct + '%';
  document.getElementById('exam-progress-label').textContent = `${answered} of ${total} answered`;
  const left = total - answered;
  document.getElementById('exam-unanswered').textContent = left ? `${left} remaining` : 'All answered ✓';
}

async function submitExam() {
  const left = questions.length - Object.keys(answers).length;
  if (left > 0 && !confirm(`${left} unanswered question${left === 1 ? '' : 's'}. You can only submit ${currentSubject} ONCE. Submit anyway?`)) return;
  if (left === 0 && !confirm(`Submit ${currentSubject} now? You can only submit this subject once.`)) return;

  const btns = [document.getElementById('submit-btn'), document.getElementById('submit-btn-b')];
  btns.forEach(b => { if (b) { b.disabled = true; b.textContent = 'Submitting…'; } });

  const byQid = {};
  questions.forEach((q, i) => { if (answers[i]) byQid[String(q['Question ID'])] = answers[i]; });

  try {
    const res = await LMS.POST({ action: 'submitAnswers', studentId: sId, name: sName, subject: currentSubject, answers: byQid });
    if (res?.error === 'already_submitted') {
      LMS.toast(`You've already submitted ${currentSubject}`, 'error');
      const s = subjectsStatus.find(x => x.subject === currentSubject);
      if (s) s.submitted = true;
      backToSubjects();
      return;
    }
    if (res?.error) throw new Error(res.error);
    const s = subjectsStatus.find(x => x.subject === currentSubject);
    if (s) s.submitted = true;
    LMS.toast(`${currentSubject} submitted!`, 'success');
    showInlineResult(res);
  } catch {
    LMS.toast('Submission failed — check your connection and try again', 'error');
    btns.forEach(b => { if (b) { b.disabled = false; b.textContent = 'Submit exam'; } });
  }
}

function showInlineResult(res) {
  const pct = res.total ? Math.round(res.score / res.total * 100) : 0;
  const g   = LMS.grade(pct);
  const remaining = subjectsStatus.filter(s => !s.submitted).length;
  const breakdown = (res.breakdown || []).map((r, i) => {
    const text = LMS.esc(String(r.question || ''));
    return `<div class="breakdown-row">
      <div class="breakdown-qnum">Q${i + 1}</div>
      <div class="breakdown-text">${text.substring(0, 80)}${text.length > 80 ? '…' : ''}</div>
      <div class="breakdown-badge">${r.ok
        ? `<span class="badge badge-green">✓ ${LMS.esc(r.given)}</span>`
        : `<span class="badge badge-red">✗ ${LMS.esc(r.given || '—')} → ${LMS.esc(r.correct)}</span>`}</div>
    </div>`;
  }).join('');
  document.getElementById('exam-taking').style.display = 'none';
  const resultEl = document.getElementById('exam-result');
  resultEl.style.display = 'block';
  resultEl.innerHTML = `
    <div class="report-card-container">
      <div class="report-hero">
        <div class="report-hero-name">${LMS.esc(sName)} &nbsp;·&nbsp; ${LMS.esc(res.subject || currentSubject)}</div>
        <div class="report-pct"><span>%</span>${pct}</div>
        <div class="report-score-sub">${res.score} of ${res.total} correct</div>
        <div class="report-grade-badge">Grade ${g} &nbsp;—&nbsp; ${LMS.gradeMsg(g)}</div>
      </div>
      <div class="report-body">${breakdown}</div>
      <div style="text-align:center;margin-top:var(--sp-5);display:flex;gap:var(--sp-3);justify-content:center;flex-wrap:wrap">
        ${remaining > 0 ? `<button class="btn btn-gold btn-md" onclick="backToSubjects()">Choose another subject (${remaining} left) →</button>` : ''}
        <button class="btn btn-navy btn-md" onclick="sNav('report')">View full report card →</button>
      </div>
    </div>`;
}

/* ── Report card (shared renderer) ── */
async function loadReport() {
  const area = document.getElementById('report-area');
  LMS.spin(area, 'Loading your report card…');
  try {
    const res = await LMS.GET('getReport', { studentId: sId });
    if (res?.error) throw new Error(res.error);
    if (!res.student && !(res.subjects || []).length) {
      area.innerHTML = `<div class="empty"><div class="empty-icon">📋</div>
        <h3>No report card yet</h3>
        <p>Your teacher hasn't entered your report card. Check back after results are released.</p></div>`;
      return;
    }
    LMS.renderReportCard(area, res);
  } catch {
    area.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>
      <h3>Could not load your report card</h3><p>Check your connection and try again.</p></div>`;
  }
}

/* ── Passport upload ── */
let pendingPassport = '';

async function loadPassportPage() {
  const area = document.getElementById('passport-area');
  LMS.spin(area, 'Loading…');
  let current = '';
  try {
    const res = await LMS.GET('getReport', { studentId: sId });
    current = res?.student?.['Passport'] || '';
  } catch {}
  renderPassportPage(current);
}

function renderPassportPage(current) {
  const area = document.getElementById('passport-area');
  const hasPhoto = current && String(current).startsWith('data:image/');
  area.innerHTML = `
    <div class="form-card" style="max-width:460px">
      <div style="text-align:center;margin-bottom:var(--sp-5)">
        <div class="passport-frame" id="passport-preview">
          ${hasPhoto
            ? `<img src="${current}" alt="Your passport photo"/>`
            : `<div class="passport-placeholder">No photo yet</div>`}
        </div>
        <p style="font-size:.82rem;color:var(--ink-muted);margin-top:var(--sp-3)">
          This photo appears on your printed report card,<br/>so use a clear, recent passport photograph.
        </p>
      </div>
      <div class="form-group">
        <label>Choose a photo (JPG or PNG)</label>
        <input type="file" id="passport-file" accept="image/*" onchange="previewPassport(this)"/>
      </div>
      <button class="btn btn-gold btn-md" id="passport-save" onclick="savePassport()" disabled
        style="width:100%;justify-content:center;margin-top:var(--sp-3)">Upload passport</button>
    </div>`;
  pendingPassport = '';
}

async function previewPassport(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    pendingPassport = await LMS.compressImage(file);
    document.getElementById('passport-preview').innerHTML =
      `<img src="${pendingPassport}" alt="Preview of your passport photo"/>`;
    document.getElementById('passport-save').disabled = false;
  } catch (err) {
    LMS.toast(err.message, 'error');
    input.value = '';
  }
}

async function savePassport() {
  if (!pendingPassport) return;
  const btn = document.getElementById('passport-save');
  btn.disabled = true; btn.textContent = 'Uploading…';
  try {
    const res = await LMS.POST({ action: 'uploadPassport', studentId: sId, name: sName, image: pendingPassport });
    if (res?.error) throw new Error(res.error);
    LMS.toast('Passport uploaded — it will now appear on your report card', 'success');
    btn.textContent = 'Uploaded ✓';
  } catch (err) {
    LMS.toast(err.message || 'Upload failed — try again', 'error');
    btn.disabled = false; btn.textContent = 'Upload passport';
  }
}
