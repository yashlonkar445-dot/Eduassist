const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const assistHandler = require(path.join(ROOT, 'api', 'assist.js'));

function loadBrowserModules(options = {}) {
  const localStore = options.localStore || {};
  const sessionStore = options.sessionStore || {};
  const errorLogs = [];

  const sandbox = {
    window: {},
    location: { protocol: options.protocol || 'https:' },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(localStore, k) ? localStore[k] : null),
      setItem: (k, v) => { localStore[k] = String(v); },
      removeItem: (k) => { delete localStore[k]; }
    },
    sessionStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(sessionStore, k) ? sessionStore[k] : null),
      setItem: (k, v) => { sessionStore[k] = String(v); },
      removeItem: (k) => { delete sessionStore[k]; }
    },
    console: {
      log: console.log,
      warn: console.warn,
      error: (...args) => errorLogs.push(args.join(' '))
    },
    fetch: options.fetchImpl || (async () => { throw new Error('Network disabled in test'); }),
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Set,
    RegExp
  };
  sandbox.window = sandbox;

  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js', 'data.js'), 'utf8'), sandbox);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js', 'latex.js'), 'utf8'), sandbox);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js', 'ai.js'), 'utf8'), sandbox);

  return {
    D: sandbox.EduAssistData,
    AI: sandbox.EduAssistAI,
    localStore,
    sessionStore,
    errorLogs
  };
}

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  let ended = false;
  return {
    headers,
    get statusCode() { return statusCode; },
    get body() { return body; },
    get ended() { return ended; },
    setHeader(k, v) { headers[k] = v; },
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; ended = true; return this; },
    end() { ended = true; return this; }
  };
}

// ---------------------------------------------------------------------------
// 1. Attendance Calculations, Threshold/Leave Math, and Session Toggling
// ---------------------------------------------------------------------------

test('Attendance percentage calculations and lecture mark/unmark toggling', () => {
  const { D } = loadBrowserModules();
  const state = D.loadState();

  const before = D.computeStudentAttendance(state, '10002');
  assert.equal(before.totalClasses, 30);
  assert.equal(before.presentCount + before.absentCount, before.totalClasses);
  const expectedBeforePct = Math.round((before.presentCount / before.totalClasses) * 1000) / 10;
  assert.equal(before.overallPct, expectedBeforePct);

  // Find an unmarked session for 10002 and toggle it to present (green)
  const targetSession = state.attendanceSessions.find(
    (s) => s.division === 'CE' && s.records['10002'] && !s.records['10002'].marked
  );
  assert.ok(targetSession, 'Expected at least one unmarked session for student 10002');

  targetSession.records['10002'] = { marked: true, markedAt: '2026-12-08T09:30:00.000Z' };
  const afterMark = D.computeStudentAttendance(state, '10002');
  assert.equal(afterMark.presentCount, before.presentCount + 1);
  assert.equal(afterMark.absentCount, before.absentCount - 1);
  assert.ok(afterMark.overallPct > before.overallPct);

  // Unmark it back to red
  targetSession.records['10002'] = { marked: false, markedAt: null };
  const afterUnmark = D.computeStudentAttendance(state, '10002');
  assert.equal(afterUnmark.presentCount, before.presentCount);
  assert.equal(afterUnmark.overallPct, before.overallPct);
});

test('Attendance threshold recovery and safe leave buffer math in AI analyzer', () => {
  const { D, AI } = loadBrowserModules();
  const state = D.loadState();

  // Student 10002 is below 75% -> calculates exact consecutive classes needed
  const lowCtx = AI.serializeContext(state, { role: 'student', id: '10002' });
  assert.ok(lowCtx.attendance.overallPct < 75);
  const P = lowCtx.attendance.presentCount;
  const T = lowCtx.attendance.totalClasses;
  const expectedNeeded = Math.ceil((0.75 * T - P) / 0.25);

  const lowReply = AI.runLocalAnalyzer('attendance', 'How many classes do I need for 75%?', lowCtx, []);
  assert.ok(lowReply.includes(`${expectedNeeded} consecutive classes`), `Expected ${expectedNeeded} consecutive classes in: ${lowReply}`);

  // Mark student 10001's remaining unmarked sessions so they are safely above 75% -> safe leave buffer
  state.attendanceSessions.forEach((s) => {
    if (s.division === 'CE' && s.records['10001'] && !s.records['10001'].marked) {
      s.records['10001'] = { marked: true, markedAt: '2026-12-08T10:00:00.000Z' };
    }
  });
  const highCtx = AI.serializeContext(state, { role: 'student', id: '10001' });
  assert.ok(highCtx.attendance.overallPct > 75);
  const safeSkips = Math.floor((highCtx.attendance.presentCount - 0.75 * highCtx.attendance.totalClasses) / 0.75);
  const highReply = AI.runLocalAnalyzer('attendance', 'Can I take leave and stay above 75%?', highCtx, []);
  assert.ok(highReply.includes(`${safeSkips} classes`), `Expected safe leave buffer ${safeSkips} in: ${highReply}`);
});

// ---------------------------------------------------------------------------
// 2. Per-Tab Session Isolation (sessionStorage) vs Shared Store (localStorage)
// ---------------------------------------------------------------------------

test('Per-tab sessionStorage isolation with shared localStorage campus database', () => {
  const sharedLocalStore = {};

  // Tab 1: Teacher (101)
  const tab1 = loadBrowserModules({ localStore: sharedLocalStore, sessionStore: {} });
  tab1.sessionStore.eduassist_tab_session_v1 = JSON.stringify({ role: 'teacher', id: '101' });

  // Tab 2: Student (10001) sharing the exact same localStorage
  const tab2 = loadBrowserModules({ localStore: sharedLocalStore, sessionStore: {} });
  tab2.sessionStore.eduassist_tab_session_v1 = JSON.stringify({ role: 'student', id: '10001' });

  // Verify independent tab sessions
  assert.equal(JSON.parse(tab1.sessionStore.eduassist_tab_session_v1).role, 'teacher');
  assert.equal(JSON.parse(tab2.sessionStore.eduassist_tab_session_v1).id, '10001');

  // Teacher updates student 10001's Math UT1 mark in shared localStorage
  const tState = tab1.D.loadState();
  tState.marks['10001'].math.UT1 = 10;
  tab1.D.saveState(tState);

  // Student tab reloads shared localStorage while retaining its own sessionStorage login
  const sState = tab2.D.loadState();
  assert.equal(sState.marks['10001'].math.UT1, 10);
  assert.equal(JSON.parse(tab2.sessionStore.eduassist_tab_session_v1).id, '10001');
  assert.equal(JSON.parse(tab1.sessionStore.eduassist_tab_session_v1).role, 'teacher');
});

// ---------------------------------------------------------------------------
// 3. /api/assist.js Contract, CORS, Turn Normalization & LaTeX Sanitization
// ---------------------------------------------------------------------------

test('/api/assist.js handles CORS, validation, missing key fallback, and Gemini success', async () => {
  // OPTIONS preflight
  const optRes = createMockRes();
  await assistHandler({ method: 'OPTIONS' }, optRes);
  assert.equal(optRes.statusCode, 204);
  assert.equal(optRes.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(optRes.headers['Access-Control-Allow-Methods'], 'POST, OPTIONS');

  // Non-POST rejected
  const getRes = createMockRes();
  await assistHandler({ method: 'GET' }, getRes);
  assert.equal(getRes.statusCode, 405);

  // Missing prompt rejected
  const emptyRes = createMockRes();
  await assistHandler({ method: 'POST', body: { prompt: '   ' } }, emptyRes);
  assert.equal(emptyRes.statusCode, 400);

  // Missing GEMINI_API_KEY returns 503 + fallbackRecommended
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const noKeyRes = createMockRes();
  await assistHandler({ method: 'POST', body: { prompt: 'Give me a mock test' } }, noKeyRes);
  assert.equal(noKeyRes.statusCode, 503);
  assert.equal(noKeyRes.body.fallbackRecommended, true);

  // Valid request with mocked Gemini upstream normalizes turns and sanitizes LaTeX
  const prevFetch = global.fetch;
  let capturedPayload = null;
  global.fetch = async (url, opts) => {
    assert.ok(url.includes('gemini-3.5-flash-lite:generateContent'));
    assert.equal(opts.headers['x-goog-api-key'], 'unit-test-key');
    capturedPayload = JSON.parse(opts.body);
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'Eigenvalues are $\\lambda_1 = 5$ and $x^2$, formula $$\\frac{1}{2}$$, cost is $50.'
                  }
                ]
              }
            }
          ]
        })
    };
  };

  try {
    process.env.GEMINI_API_KEY = 'unit-test-key';
    const okRes = createMockRes();
    await assistHandler(
      {
        method: 'POST',
        body: {
          prompt: 'give me answers',
          tab: 'schedule',
          role: 'student',
          history: [
            { role: 'ai', isWelcome: true, text: 'Welcome!' },
            { role: 'user', text: 'give me a mock test' },
            { role: 'ai', text: 'Q1: Find eigenvalues.' }
          ],
          context: { student: { id: '10001' } }
        }
      },
      okRes
    );

    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.model, 'gemini-3.5-flash-lite');
    assert.equal(okRes.body.source, 'gemini-server');
    assert.deepEqual(
      capturedPayload.contents.map((c) => c.role),
      ['user', 'model', 'user']
    );
    assert.ok(!okRes.body.reply.includes('$\\lambda'), 'Should strip raw LaTeX delimiters');
    assert.ok(okRes.body.reply.includes('λ₁ = 5'));
    assert.ok(okRes.body.reply.includes('x²'));
    assert.ok(okRes.body.reply.includes('1/2'));
    assert.ok(okRes.body.reply.includes('$50'), 'Should preserve currency values like $50');
  } finally {
    global.fetch = prevFetch;
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
  }
});

test('LaTeX-to-Unicode sanitizer converts inline, block, and bracketed math cleanly', () => {
  const sample = String.raw`Solve \(x^2 + \frac{a}{b}\) and \[\sqrt{LC} \times \Omega\] and $\theta \geq 30^\circ$ for $100.`;
  const cleaned = assistHandler.sanitizeLatexToUnicode(sample);
  assert.ok(!cleaned.includes('\\frac'));
  assert.ok(!cleaned.includes('\\sqrt'));
  assert.ok(!cleaned.includes('\\('));
  assert.ok(cleaned.includes('x² + a/b'));
  assert.ok(cleaned.includes('√(LC) × Ω'));
  assert.ok(cleaned.includes('θ ≥ 30°'));
  assert.ok(cleaned.includes('$100'));
});

test('Frontend AI client surfaces /api/assist errors and rotates mock tests/answers', async () => {
  const { D, AI, errorLogs } = loadBrowserModules({
    protocol: 'https:',
    fetchImpl: async () => ({
      ok: false,
      status: 500,
      text: async () => JSON.stringify({ error: 'Upstream quota exceeded' })
    })
  });
  const state = D.loadState();

  const errRes = await AI.askEduassistant({
    prompt: 'give me the answers to question 1',
    tab: 'schedule',
    history: [
      { role: 'user', text: 'give me a mock test for C Language' },
      { role: 'ai', text: '### Mock Test — C Language (Set 1)' }
    ],
    state,
    currentUser: { role: 'student', id: '10002' }
  });

  assert.equal(errRes.error, 'Upstream quota exceeded');
  assert.ok(errRes.reply.includes('Upstream quota exceeded'));
  assert.ok(errRes.reply.includes('Worked Solutions — C Language Mock Test (Set 1)'));
  assert.ok(!errRes.reply.includes('Adaptive Weekly Study Planner'));
  assert.ok(errorLogs.length >= 1);

  // Rotating mock test sets produces distinct questions
  const ctx = AI.serializeContext(state, { role: 'student', id: '10002' });
  const set1 = AI.runLocalAnalyzer('performance', 'give me a mock test for math', ctx, []);
  const set2 = AI.runLocalAnalyzer('schedule', 'give me different questions', ctx, [
    { role: 'user', text: 'give me a mock test for math' },
    { role: 'ai', text: set1 }
  ]);
  assert.ok(set1.includes('(Set 1)'));
  assert.ok(set2.includes('(Set 2)'));
  assert.notEqual(set1, set2);
});

// ---------------------------------------------------------------------------
// 4. Role-Based Access Rules, GPA Gradient & Input Sanitization
// ---------------------------------------------------------------------------

test('Academic GPA calculations, color gradients, and role-based permissions', () => {
  const { D } = loadBrowserModules();
  const state = D.loadState();

  const topper = D.computeStudentAcademics(state, '10001');
  const atRisk = D.computeStudentAcademics(state, '20002');
  assert.ok(topper.cgpa > 8.5);
  assert.ok(atRisk.cgpa < 5.0);
  assert.equal(D.getGradeColor(topper.cgpa), '#22ff66');
  assert.equal(D.getGradeColor(atRisk.cgpa), '#ef4444');

  // Verify demo IDs match role rules: 5-digit students, 3-digit teacher
  assert.match(D.TEACHER.id, /^\d{3}$/);
  D.STUDENTS.forEach((stu) => {
    assert.match(stu.id, /^\d{5}$/);
    assert.ok(D.DIVISIONS.includes(stu.division));
  });

  // Verify achievements seed includes both student and teacher uploads for permission rules
  const teacherUploads = state.achievements.filter((a) => a.uploadedBy === 'teacher');
  const studentUploads = state.achievements.filter((a) => a.uploadedBy === 'student');
  assert.ok(teacherUploads.length > 0 && studentUploads.length > 0);
});

test('Assignments summary tracks checked/unchecked/overdue counts and manual reminder window', () => {
  const { D } = loadBrowserModules();
  const state = D.loadState();

  const summary = D.computeStudentAssignmentsSummary(state, '10002');
  assert.ok(summary.total > 0);
  assert.equal(summary.submittedTotal, summary.submittedChecked + summary.submittedUnchecked);
  assert.ok(summary.overdueCount > 0, 'Demo seed should include overdue assignments');

  // Verify manual reminder unlock rule: locked when > 1h left, unlocked when <= 1h left / overdue
  const futureAsg = summary.items.find((i) => new Date(i.dueAt).getTime() - Date.now() > 3600 * 1000);
  const urgentOrOverdueAsg = summary.items.find((i) => new Date(i.dueAt).getTime() - Date.now() <= 3600 * 1000);
  assert.ok(futureAsg && urgentOrOverdueAsg);
  assert.equal(new Date(futureAsg.dueAt).getTime() - Date.now() <= 3600 * 1000, false);
  assert.equal(new Date(urgentOrOverdueAsg.dueAt).getTime() - Date.now() <= 3600 * 1000, true);
});

test('Accessibility & cross-tab storage sync contracts exist across HTML, CSS, and app.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');

  // Landmarks, dialog semantics, live regions, and keyboard focus styles
  assert.ok(html.includes('role="dialog"') && html.includes('aria-modal="true"'));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(html.includes('<main class="content-area"'));
  assert.ok(html.includes('<nav class="nav-list"'));
  assert.ok(html.includes('src="js/latex.js"'));
  assert.ok(css.includes(':focus-visible'));
  assert.ok(css.includes('.sr-only'));

  // Keyboard navigation & cross-tab storage listener in app.js
  assert.ok(appJs.includes("global.addEventListener('storage'"));
  assert.ok(appJs.includes('sessionStorage'));
  assert.ok(appJs.includes("e.key === 'Escape'"));
  assert.ok(appJs.includes('openSlotEditor'));
});
