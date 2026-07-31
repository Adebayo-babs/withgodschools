/**
 * WITH GOD Schools — LMS Backend (v4)
 * Google Apps Script Web App
 *
 * Sheet tabs required (see setup guide for exact headers):
 *   Questions — exam questions (with correct answers + owning teacher)
 *   Answers   — graded student submissions
 *   Students  — student accounts (Password) + bio data, remarks, passport
 *   Subjects  — subject scores per student
 *   Traits    — affective / psychomotor ratings per student
 *   Teachers  — staff accounts, created by self-signup: Teacher Name | PIN | Role
 *
 * Access model:
 *   - Student profiles are created by staff (createStudentAccount) — there
 *     is no public self-signup. A teacher or admin sets a student's ID,
 *     class, and initial password, then hands those details to the
 *     student, who signs in (studentLogin) with them independently.
 *   - Staff self-register (teacherSignup) with a name + PIN they choose.
 *     Registering as "Admin" requires ADMIN_SETUP_CODE below — change
 *     this before you deploy, and only share it with the person(s) who
 *     should have full access. Everyone else registers as "Teacher".
 *   - Teachers only see and manage THEIR OWN questions and the exam
 *     results tied to those questions. Admins see and manage everything,
 *     including a staff overview of every teacher's activity.
 *   - Passwords and PINs are one-way hashed before being stored — nobody
 *     reading the spreadsheet, including you, can see the plain values.
 */

var ADMIN_SETUP_CODE = 'WGS-ADMIN-2026'; // change this before deploying!

/* Strips invisible Unicode formatting characters — most notably
   right-to-left override marks — that can silently ride along from
   copy-pasted Word/PDF/CSV content. They render text mirrored/scrambled
   even though the characters are technically still "there". The client
   already does this, but it's cheap insurance against anything calling
   the API directly. */
function sanitizeText(s) {
  return String(s || '').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').trim();
}

function hashSecret(s) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return raw.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

/* ══════════════ Entry points ══════════════ */

function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var a  = e.parameter.action;

    /* Public actions — no account needed to check these */
    if (a === 'getExam')   return json(getExam(ss, e.parameter.studentId));
    if (a === 'getReport') return json(buildReport(ss, e.parameter.studentId));

    /* Staff actions — personal PIN required */
    if (a === 'auth') {
      var t0 = auth(ss, e.parameter.pin);
      return json(t0 ? { success: true, name: t0.name, role: t0.role } : { error: 'invalid_pin' });
    }
    var t = auth(ss, e.parameter.pin);
    if (!t) return json({ error: 'invalid_pin' });

    if (a === 'getQuestions') {
      var all = rows(ss, 'Questions');
      if (t.admin) return json(all);
      return json(all.filter(function (q) {
        return String(q['Teacher'] || '').trim() === t.name;
      }));
    }

    if (a === 'getAnswers') {
      var answers = rows(ss, 'Answers');
      if (t.admin) return json(answers);
      // Teachers only see results for questions they own
      var mine = {};
      rows(ss, 'Questions').forEach(function (q) {
        if (String(q['Teacher'] || '').trim() === t.name) mine[String(q['Question ID'])] = true;
      });
      return json(answers.filter(function (r) { return mine[String(r['Question ID'])]; }));
    }

    if (a === 'getStudents') return json(rows(ss, 'Students'));

    if (a === 'getStudentExamScores') return json(getStudentExamScores(ss, e.parameter.studentId));

    if (a === 'getSubjects') {
      // School-wide list, not scoped to one teacher — keeps subject names
      // consistent across staff instead of every teacher typing their own.
      var seen = {};
      rows(ss, 'Questions').forEach(function (q) {
        var s = String(q['Subject'] || '').trim();
        if (s) seen[s] = true;
      });
      return json(Object.keys(seen).sort());
    }

    if (a === 'getTeachers') {
      if (!t.admin) return json({ error: 'admin_only' });
      return json(getTeachers(ss));
    }

    return json({ error: 'Unknown action' });
  } catch (err) { return json({ error: err.message }); }
}

function doPost(e) {
  try {
    var ss   = SpreadsheetApp.getActiveSpreadsheet();
    var body = JSON.parse(e.postData.contents);
    var a    = body.action;

    /* ── Public actions — no account needed yet ── */
    if (a === 'studentLogin')   return json(studentLogin(ss, body));
    if (a === 'teacherSignup')  return json(teacherSignup(ss, body));
    if (a === 'submitAnswers')  return json(submitAnswers(ss, body));
    if (a === 'uploadPassport') return json(uploadPassport(ss, body));

    /* ── Staff actions (personal PIN required) ── */
    var t = auth(ss, body.pin);
    if (!t) return json({ error: 'invalid_pin' });

    // Only staff can create a student profile — there is no public
    // student self-signup. studentSignup() below is reused as-is; it
    // doesn't care who calls it, only that it's now gated by auth().
    if (a === 'createStudentAccount') return json(studentSignup(ss, body, t.name));

    if (a === 'addQuestion') {
      mustSheet(ss, 'Questions').appendRow([
        body.questionId, sanitizeText(body.question),
        sanitizeText(body.optionA), sanitizeText(body.optionB), sanitizeText(body.optionC), sanitizeText(body.optionD),
        String(body.correctAnswer || '').trim().toUpperCase(),
        sanitizeText(body.subject), body.forClass || '', new Date().toISOString(),
        t.name  // owning teacher — set by the server, not the client
      ]);
      return json({ success: true });
    }

    if (a === 'deleteQuestion') {
      var sheet   = mustSheet(ss, 'Questions');
      var data    = sheet.getDataRange().getValues();
      var headers = data[0];
      var ownIdx  = headers.indexOf('Teacher');
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) === String(body.questionId)) {
          if (!t.admin && ownIdx >= 0 && String(data[i][ownIdx]).trim() !== t.name) {
            return json({ error: 'not_owner' });
          }
          sheet.deleteRow(i + 1);
          return json({ success: true });
        }
      }
      return json({ success: true });
    }

    if (a === 'clearSubmission') {
      var sh = mustSheet(ss, 'Answers');
      var d  = sh.getDataRange().getValues();
      var targetSid = String(body.studentId || '').trim();
      var targetSubject = String(body.subject || '').trim();
      // Build Question ID -> Subject so a reset can target just one subject,
      // leaving the student's other completed subjects untouched.
      var qSubjectMap = {};
      if (targetSubject) {
        rows(ss, 'Questions').forEach(function (q) {
          qSubjectMap[String(q['Question ID'])] = String(q['Subject'] || '').trim();
        });
      }
      for (var j = d.length - 1; j >= 1; j--) {
        if (String(d[j][1]).trim() !== targetSid) continue;
        if (targetSubject && qSubjectMap[String(d[j][2])] !== targetSubject) continue;
        sh.deleteRow(j + 1);
      }
      return json({ success: true });
    }

    if (a === 'saveReport') {
      if (body.student && body.student['Name']) body.student['Name'] = sanitizeText(body.student['Name']);
      (body.subjects || []).forEach(function (s) { if (s['Subject']) s['Subject'] = sanitizeText(s['Subject']); });
      upsertRow(ss, 'Students', 'Student ID', body.student);
      replaceStudentRows(ss, 'Subjects', 'Student ID', body.studentId, body.subjects);
      replaceStudentRows(ss, 'Traits',   'Student ID', body.studentId, body.traits);
      return json({ success: true });
    }

    return json({ error: 'Unknown action' });
  } catch (err) { return json({ error: err.message }); }
}

/* ══════════════ Accounts: signup & login ══════════════ */

function studentSignup(ss, body, createdBy) {
  var sid  = String(body.studentId || '').trim();
  var name = String(body.name || '').trim();
  var pass = String(body.password || '');
  var cls  = String(body.studentClass || '').trim();
  if (!sid || !name || !pass || !cls) return { error: 'Fill in your name, student ID, class and password' };
  if (pass.length < 4) return { error: 'Password must be at least 4 characters' };

  var sheet   = mustSheet(ss, 'Students');
  var data    = sheet.getDataRange().getValues();
  var headers = data[0];
  var idIdx    = headers.indexOf('Student ID');
  var passIdx  = headers.indexOf('Password');
  var nameIdx  = headers.indexOf('Name');
  var classIdx = headers.indexOf('Class');
  var byIdx    = headers.indexOf('Registered By');
  if (passIdx < 0) return { error: "The Students tab has no 'Password' column — see setup guide" };

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][idIdx]).trim() === sid) {
      if (data[i][passIdx]) return { error: 'id_taken' };
      // A staff member already created this row (e.g. via report card entry) —
      // let the student claim it by setting their password now. Don't
      // overwrite Class if staff already set it on an official record.
      sheet.getRange(i + 1, passIdx + 1).setValue(hashSecret(pass));
      if (!data[i][nameIdx]) sheet.getRange(i + 1, nameIdx + 1).setValue(name);
      if (classIdx >= 0 && !data[i][classIdx]) sheet.getRange(i + 1, classIdx + 1).setValue(cls);
      if (byIdx >= 0 && !data[i][byIdx] && createdBy) sheet.getRange(i + 1, byIdx + 1).setValue(createdBy);
      return { success: true };
    }
  }
  var row = headers.map(function (h) {
    if (h === 'Student ID')     return sid;
    if (h === 'Name')           return name;
    if (h === 'Password')       return hashSecret(pass);
    if (h === 'Class')          return cls;
    if (h === 'Registered By')  return createdBy || '';
    return '';
  });
  sheet.appendRow(row);
  return { success: true };
}

function studentLogin(ss, body) {
  var sid  = String(body.studentId || '').trim();
  var pass = String(body.password || '');
  if (!sid || !pass) return { error: 'Enter your student ID and password' };
  var me = rows(ss, 'Students').find(function (r) {
    return String(r['Student ID']).trim() === sid;
  });
  if (!me || !me['Password']) return { error: 'not_registered' };
  if (String(me['Password']).trim() !== hashSecret(pass)) return { error: 'wrong_password' };
  return { success: true, name: me['Name'], studentClass: me['Class'] || '' };
}

function teacherSignup(ss, body) {
  var name = String(body.name || '').trim();
  var pin  = String(body.pin || '');
  var role = String(body.role || 'Teacher').trim();
  if (role !== 'Admin') role = 'Teacher';
  if (!name || !pin) return { error: 'Enter your name and choose a PIN' };
  if (pin.length < 4) return { error: 'PIN must be at least 4 characters' };
  if (role === 'Admin' && String(body.adminCode || '').trim() !== ADMIN_SETUP_CODE) {
    return { error: 'invalid_admin_code' };
  }

  var existing  = rows(ss, 'Teachers');
  var nameLower = name.toLowerCase();
  if (existing.some(function (r) { return String(r['Teacher Name']).trim().toLowerCase() === nameLower; })) {
    return { error: 'name_taken' };
  }
  var pinHash = hashSecret(pin);
  if (existing.some(function (r) { return String(r['PIN']).trim() === pinHash; })) {
    return { error: 'pin_taken' };
  }
  mustSheet(ss, 'Teachers').appendRow([name, pinHash, role]);
  return { success: true, role: role };
}

function auth(ss, pin) {
  pin = String(pin || '').trim();
  if (!pin) return null;
  var hash = hashSecret(pin);
  var row = rows(ss, 'Teachers').find(function (r) { return String(r['PIN']).trim() === hash; });
  if (!row) return null;
  var role = String(row['Role'] || 'Teacher').trim();
  return {
    name:  String(row['Teacher Name'] || '').trim(),
    role:  role,
    admin: role.toLowerCase() === 'admin'
  };
}

/* Admin-only overview of every teacher's activity */
function getTeachers(ss) {
  var staff     = rows(ss, 'Teachers');
  var questions = rows(ss, 'Questions');
  var answers   = rows(ss, 'Answers');
  var qOwner = {};
  questions.forEach(function (q) { qOwner[String(q['Question ID'])] = String(q['Teacher'] || '').trim(); });
  return staff.map(function (s) {
    var tn = String(s['Teacher Name'] || '').trim();
    return {
      name: tn,
      role: s['Role'],
      questionCount: questions.filter(function (q) { return String(q['Teacher'] || '').trim() === tn; }).length,
      resultCount:   answers.filter(function (a) { return qOwner[String(a['Question ID'])] === tn; }).length
    };
  });
}

/* ══════════════ Exam (server-side grading) ══════════════ */

/* A question with a blank Class is treated as general — visible to every
   class. Otherwise it's only eligible for students in that exact class.
   Falls back to the full question bank if the student or their class
   can't be determined, rather than silently showing nothing. */
function eligibleQuestions(ss, studentId) {
  var all = rows(ss, 'Questions');
  var sid = String(studentId || '').trim();
  if (!sid) return all;
  var student = rows(ss, 'Students').find(function (r) {
    return String(r['Student ID']).trim() === sid;
  });
  var cls = student ? String(student['Class'] || '').trim() : '';
  if (!cls) return all;
  return all.filter(function (q) {
    var qc = String(q['Class'] || '').trim();
    return !qc || qc === cls;
  });
}

/* Which subjects (from a question list) this student has already
   submitted — derived from Answers by cross-referencing each answered
   Question ID back to its Subject. No extra column needed. */
function submittedSubjectsForStudent(sid, eligible, answers) {
  var qSubject = {};
  eligible.forEach(function (q) { qSubject[String(q['Question ID'])] = String(q['Subject'] || '').trim(); });
  var done = {};
  answers.forEach(function (r) {
    if (String(r['Student ID']).trim() !== sid) return;
    var subj = qSubject[String(r['Question ID'])];
    if (subj) done[subj] = true;
  });
  return done;
}

function getExam(ss, studentId) {
  var eligible = eligibleQuestions(ss, studentId);
  var sid = String(studentId || '').trim();
  var answers = sid ? rows(ss, 'Answers') : [];
  var submittedMap = sid ? submittedSubjectsForStudent(sid, eligible, answers) : {};

  // Strip the Correct Answer, Teacher, and Class columns — students never see them
  var qs = eligible.map(function (q) {
    return {
      'Question ID': q['Question ID'], 'Question': q['Question'],
      'Option A': q['Option A'], 'Option B': q['Option B'],
      'Option C': q['Option C'], 'Option D': q['Option D'],
      'Subject': q['Subject']
    };
  });

  var counts = {};
  eligible.forEach(function (q) {
    var s = String(q['Subject'] || '').trim() || 'General';
    counts[s] = (counts[s] || 0) + 1;
  });
  var subjects = Object.keys(counts).sort().map(function (s) {
    return { subject: s, count: counts[s], submitted: !!submittedMap[s] };
  });

  return { questions: qs, subjects: subjects };
}

function submitAnswers(ss, body) {
  var sid     = String(body.studentId || '').trim();
  var name    = String(body.name || '').trim();
  var subject = String(body.subject || '').trim();
  if (!sid) return { error: 'Missing student ID' };
  if (!subject) return { error: 'Missing subject' };

  // Grade only against this subject's class-eligible questions — never
  // the whole school's question bank, and never other subjects.
  var qs = eligibleQuestions(ss, sid).filter(function (q) {
    return String(q['Subject'] || '').trim() === subject;
  });
  if (!qs.length) return { error: 'No questions available for that subject' };

  // Block retakes — one submission per student PER SUBJECT, not per
  // student overall, since a student now completes subjects separately.
  var qidSet = {};
  qs.forEach(function (q) { qidSet[String(q['Question ID'])] = true; });
  var already = rows(ss, 'Answers').some(function (r) {
    return String(r['Student ID']).trim() === sid && qidSet[String(r['Question ID'])];
  });
  if (already) return { error: 'already_submitted' };

  var ts = new Date().toISOString();
  var given = body.answers || {};       // { questionId: 'A' | 'B' | 'C' | 'D' }
  var out = [], breakdown = [], correct = 0;

  qs.forEach(function (q) {
    var qid   = String(q['Question ID']);
    var right = String(q['Correct Answer'] || '').trim().toUpperCase();
    var ans   = String(given[qid] || '').trim().toUpperCase();
    var ok    = ans !== '' && ans === right;
    if (ok) correct++;
    out.push([name, sid, qid, ans, right, ok ? 'TRUE' : 'FALSE', ts]);
    breakdown.push({ questionId: qid, question: q['Question'], given: ans, correct: right, ok: ok });
  });

  var sheet = mustSheet(ss, 'Answers');
  sheet.getRange(sheet.getLastRow() + 1, 1, out.length, 7).setValues(out);

  return { success: true, subject: subject, score: correct, total: qs.length, breakdown: breakdown };
}

/* Aggregates a student's real exam results by subject — used to auto-fill
   the Exam score on their report card instead of retyping it. Visible to
   any authenticated staff member (not scoped to one teacher), since
   entering a report card already spans every subject regardless of who
   set up each subject's exam. */
function getStudentExamScores(ss, studentId) {
  var sid = String(studentId || '').trim();
  if (!sid) return {};
  var qSubject = {};
  rows(ss, 'Questions').forEach(function (q) {
    qSubject[String(q['Question ID'])] = String(q['Subject'] || '').trim();
  });
  var bySubject = {};
  rows(ss, 'Answers').forEach(function (r) {
    if (String(r['Student ID']).trim() !== sid) return;
    var subj = qSubject[String(r['Question ID'])];
    if (!subj) return;
    if (!bySubject[subj]) bySubject[subj] = { score: 0, total: 0 };
    bySubject[subj].total++;
    if (r['Is Correct'] === 'TRUE' || r['Is Correct'] === true) bySubject[subj].score++;
  });
  return bySubject;
}

/* ══════════════ Passport upload ══════════════ */

function uploadPassport(ss, body) {
  var sid = String(body.studentId || '').trim();
  var img = String(body.image || '');
  if (!sid) return { error: 'Missing student ID' };
  if (!img) return { error: 'No image received' };
  if (img.length > 48000) return { error: 'Image too large — please try a smaller photo' };
  if (img.indexOf('data:image/') !== 0) return { error: 'Invalid image data' };

  var sheet   = mustSheet(ss, 'Students');
  var data    = sheet.getDataRange().getValues();
  var headers = data[0];
  var idIdx   = headers.indexOf('Student ID');
  var pIdx    = headers.indexOf('Passport');
  if (pIdx < 0) return { error: "The Students tab has no 'Passport' column — see setup guide" };

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][idIdx]).trim() === sid) {
      sheet.getRange(i + 1, pIdx + 1).setValue(img);
      return { success: true };
    }
  }
  // Student has no row yet — create a minimal one so the photo isn't lost
  var row = headers.map(function (h) {
    if (h === 'Student ID') return sid;
    if (h === 'Name')       return String(body.name || '');
    if (h === 'Passport')   return img;
    return '';
  });
  sheet.appendRow(row);
  return { success: true };
}

/* ══════════════ Report card (all statistics computed here) ══════════════ */

function buildReport(ss, studentId) {
  var sid = String(studentId || '').trim();
  if (!sid) return { error: 'Missing student ID' };

  var students = rows(ss, 'Students');
  var me = students.find(function (r) {
    return String(r['Student ID']).trim() === sid || String(r['Reg No']).trim() === sid;
  }) || null;
  if (me) sid = String(me['Student ID']).trim();

  var manualSubjects = rows(ss, 'Subjects');
  var traits = rows(ss, 'Traits').filter(function (r) {
    return String(r['Student ID']).trim() === sid;
  });

  if (!me) return { student: null, subjects: [], traits: traits, summary: null };

  var cls = String(me['Class'] || '').trim();
  var classIds = students.filter(function (r) {
    return String(r['Class'] || '').trim() === cls;
  }).map(function (r) { return String(r['Student ID']).trim(); });

  // Real exam results, so a subject a student has actually completed shows
  // up on their report card even before staff manually enters anything for
  // it. A manual Subjects-sheet entry always wins if one exists — this only
  // fills the gap, it never overrides a staff-entered score.
  var qSubject = {};
  rows(ss, 'Questions').forEach(function (q) {
    qSubject[String(q['Question ID'])] = String(q['Subject'] || '').trim();
  });
  var examBySid = {}; // { studentId: { subject: {score, total} } }
  rows(ss, 'Answers').forEach(function (r) {
    var id = String(r['Student ID']).trim();
    var subj = qSubject[String(r['Question ID'])];
    if (!subj) return;
    if (!examBySid[id]) examBySid[id] = {};
    if (!examBySid[id][subj]) examBySid[id][subj] = { score: 0, total: 0 };
    examBySid[id][subj].total++;
    if (r['Is Correct'] === 'TRUE' || r['Is Correct'] === true) examBySid[id][subj].score++;
  });

  function mergedSubjectsFor(id) {
    var manual = manualSubjects.filter(function (r) { return String(r['Student ID']).trim() === id; });
    var haveManual = {};
    manual.forEach(function (r) { haveManual[String(r['Subject']).trim()] = true; });
    var merged = manual.slice();
    var exam = examBySid[id] || {};
    Object.keys(exam).forEach(function (subj) {
      if (haveManual[subj]) return; // a manual entry already covers this subject
      var d = exam[subj];
      var examScaled = d.total ? Math.round((d.score / d.total) * 60) : 0;
      merged.push({ 'Student ID': id, 'Subject': subj, 'Test1': 0, 'Test2': 0, 'Exam': examScaled, 'Total': examScaled, '__source': 'exam' });
    });
    return merged;
  }

  var classSubjects = [];
  classIds.forEach(function (id) {
    classSubjects = classSubjects.concat(mergedSubjectsFor(id));
  });
  var mine = mergedSubjectsFor(sid);

  /* Per-subject statistics computed across classmates */
  var subjects = mine.map(function (row) {
    var total = num(row['Test1']) + num(row['Test2']) + num(row['Exam']);
    var peers = classSubjects.filter(function (r) {
      return String(r['Subject']).trim() === String(row['Subject']).trim();
    }).map(function (r) {
      return num(r['Test1']) + num(r['Test2']) + num(r['Exam']);
    }).sort(function (a, b) { return b - a; });

    return {
      subject:  row['Subject'],
      test1:    num(row['Test1']),
      test2:    num(row['Test2']),
      exam:     num(row['Exam']),
      total:    total,
      position: peers.indexOf(total) + 1,
      classAvg: round1(avg(peers)),
      weighted: round1(median(peers)),
      highest:  peers.length ? peers[0] : total,
      lowest:   peers.length ? peers[peers.length - 1] : total,
      source:   row['__source'] === 'exam' ? 'exam' : 'manual'
    };
  });

  /* Overall class standing */
  var totals = {}, counts = {};
  classSubjects.forEach(function (r) {
    var id = String(r['Student ID']).trim();
    totals[id] = (totals[id] || 0) + num(r['Test1']) + num(r['Test2']) + num(r['Exam']);
    counts[id] = (counts[id] || 0) + 1;
  });
  var averages = Object.keys(totals).map(function (id) {
    return { id: id, avg: totals[id] / (counts[id] || 1) };
  });
  var myAvgObj  = averages.find(function (x) { return x.id === sid; });
  var myAvg     = myAvgObj ? myAvgObj.avg : 0;
  var sorted    = averages.map(function (x) { return x.avg; }).sort(function (a, b) { return b - a; });

  var summary = {
    overallTotal: totals[sid] || 0,
    average:      round1(myAvg),
    position:     sorted.indexOf(myAvg) + 1,
    classCount:   classIds.length,
    classAvg:     round1(avg(sorted)),
    highestAvg:   sorted.length ? round1(sorted[0]) : 0,
    lowestAvg:    sorted.length ? round1(sorted[sorted.length - 1]) : 0,
    performance:  remark(gradeOf(myAvg))
  };

  return { student: me, subjects: subjects, traits: traits, summary: summary };
}

/* ══════════════ Grading (matches printed report card scale) ══════════════ */

function gradeOf(t) {
  if (t >= 70) return 'A';
  if (t >= 60) return 'B';
  if (t >= 50) return 'C';
  if (t >= 40) return 'D';
  if (t >= 30) return 'E';
  return 'F';
}
function remark(g) {
  return { A:'Excellent', B:'Very good', C:'Good', D:'Pass', E:'Poor', F:'Fail' }[g] || '';
}

/* ══════════════ Helpers ══════════════ */

function mustSheet(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error("Missing sheet tab: '" + name + "' — see the setup guide");
  return sheet;
}

function rows(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  var headers = data[0];
  return data.slice(1).map(function (row) {
    var obj = {};
    headers.forEach(function (h, i) { obj[h] = row[i]; });
    return obj;
  });
}

function upsertRow(ss, sheetName, keyCol, obj) {
  var sheet   = mustSheet(ss, sheetName);
  var data    = sheet.getDataRange().getValues();
  var headers = data[0];
  var keyIdx  = headers.indexOf(keyCol);
  var keyVal  = String(obj[keyCol]).trim();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][keyIdx]).trim() === keyVal) {
      var merged = headers.map(function (h, c) {
        // Keep existing values (e.g. Passport) when the update doesn't include them
        return obj[h] !== undefined && obj[h] !== null ? obj[h] : data[i][c];
      });
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([merged]);
      return;
    }
  }
  sheet.appendRow(headers.map(function (h) {
    return obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
  }));
}

function replaceStudentRows(ss, sheetName, keyCol, studentId, newRows) {
  var sheet   = mustSheet(ss, sheetName);
  var data    = sheet.getDataRange().getValues();
  var headers = data[0];
  var keyIdx  = headers.indexOf(keyCol);
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][keyIdx]).trim() === String(studentId).trim()) sheet.deleteRow(i + 1);
  }
  if (!newRows || !newRows.length) return;
  var out = newRows.map(function (obj) {
    return headers.map(function (h) {
      return obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
    });
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, out.length, headers.length).setValues(out);
}

function num(v)      { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
function avg(arr)    { return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : 0; }
function median(arr) {
  if (!arr.length) return 0;
  var s = arr.slice().sort(function (a, b) { return a - b; });
  var m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function round1(n)   { return Math.round(n * 10) / 10; }

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
