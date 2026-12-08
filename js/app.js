/**
 * Eduassist Application Controller
 * Handles Auth, Navigation, Live Notifications (24h/12h/1h + Schedule + Timers),
 * and all 6 interactive views for both Student and Teacher roles.
 */

(function (global) {
  'use strict';

  const D = global.EduAssistData;
  const C = global.EduAssistCharts;
  const AI = global.EduAssistAI;

  const SESSION_STORAGE_KEY = 'eduassist_tab_session_v1';

  function loadTabSession() {
    try {
      const raw = global.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.role && parsed.id ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveTabSession(user) {
    try {
      if (user) {
        global.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
      } else {
        global.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }

  let state = D.loadState();
  state.currentUser = loadTabSession();

  // Ephemeral UI State
  let ui = {
    loginRole: 'student',
    activeTab: 'attendance',
    teacherDivision: 'ALL', // 'ALL' | 'CE' | 'ECE' | 'Mech'
    teacherStudentId: '10001',
    attChartMode: 'weekly', // 'weekly' | 'monthly'
    attSubjectFilter: 'ALL',
    perfSubjectId: 'math',
    asgSubjectFilter: 'ALL',
    schedView: 'TEACHER', // 'TEACHER' | 'CE' | 'ECE' | 'Mech'
    achProfileId: '10001',
    drawerOpen: false,
    drawerTab: 'attendance',
    drawerMessages: [],
    aiChatMessages: []
  };

  // --- Utilities ---

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatRelativeDue(iso) {
    const diffMs = new Date(iso).getTime() - Date.now();
    const absH = Math.abs(diffMs) / 3600000;
    if (diffMs < 0) {
      return absH >= 24 ? `Overdue by ${Math.floor(absH / 24)}d ${Math.round(absH % 24)}h` : `Overdue by ${Math.max(1, Math.round(absH))}h`;
    }
    if (absH < 1) return `Due in ${Math.max(1, Math.round(diffMs / 60000))}m`;
    if (absH < 24) return `Due in ${Math.round(absH * 10) / 10}h`;
    return `Due in ${Math.floor(absH / 24)}d ${Math.round(absH % 24)}h`;
  }

  function formatCountdown(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function renderMarkdownLite(text) {
    const cleanText = AI && typeof AI.sanitizeLatexToUnicode === 'function'
      ? AI.sanitizeLatexToUnicode(String(text || ''))
      : String(text || '');
    const lines = cleanText.split('\n');
    let html = '';
    let inList = false;
    let inCode = false;
    let codeBuf = [];

    const inlineFmt = (s) =>
      esc(s)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/`(.+?)`/g, '<code>$1</code>');

    lines.forEach((raw) => {
      const line = raw.trimEnd();
      if (line.trim().startsWith('```')) {
        if (inList) { html += '</ul>'; inList = false; }
        if (!inCode) {
          inCode = true;
          codeBuf = [];
        } else {
          inCode = false;
          html += `<pre class="ai-code"><code>${esc(codeBuf.join('\n'))}</code></pre>`;
        }
        return;
      }
      if (inCode) {
        codeBuf.push(raw);
        return;
      }
      if (line.startsWith('#### ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h4>${inlineFmt(line.slice(5))}</h4>`;
      } else if (line.startsWith('### ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h3>${inlineFmt(line.slice(4))}</h3>`;
      } else if (/^\s*[-*]\s+/.test(line)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${inlineFmt(line.replace(/^\s*[-*]\s+/, ''))}</li>`;
      } else if (line.trim() === '') {
        if (inList) { html += '</ul>'; inList = false; }
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<p>${inlineFmt(line)}</p>`;
      }
    });
    if (inCode && codeBuf.length) {
      html += `<pre class="ai-code"><code>${esc(codeBuf.join('\n'))}</code></pre>`;
    }
    if (inList) html += '</ul>';
    return `<div class="ai-md">${html}</div>`;
  }

  // --- Notifications & Toasts (Black Theme, White Text) ---

  function showToast(title, message, tone = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast-item toast-${tone}`;
    el.innerHTML = `<div class="toast-title">${esc(title)}</div><div class="toast-body">${esc(message)}</div>`;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 4800);
  }

  function pushNotification({ targetRole, targetId, title, message, type = 'info', toast = true }) {
    const notif = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetRole, // 'student' | 'teacher' | 'division' | 'all'
      targetId, // studentId | division | '101' | 'all'
      title,
      message,
      type,
      createdAt: new Date().toISOString(),
      read: false
    };
    state.notifications.unshift(notif);
    if (state.notifications.length > 60) state.notifications.length = 60;
    D.saveState(state);

    if (toast && isNotificationForCurrentUser(notif)) {
      showToast(title, message, type);
    }
    renderNotificationsBadge();
  }

  function isNotificationForCurrentUser(n) {
    if (!state.currentUser) return false;
    if (n.targetRole === 'all') return true;
    if (state.currentUser.role === 'teacher') {
      return n.targetRole === 'teacher' && (n.targetId === state.currentUser.id || n.targetId === 'all');
    }
    const stu = D.getStudentById(state.currentUser.id);
    if (!stu) return false;
    if (n.targetRole === 'student' && n.targetId === stu.id) return true;
    if (n.targetRole === 'division' && n.targetId === stu.division) return true;
    return false;
  }

  function getUserNotifications() {
    return state.notifications.filter(isNotificationForCurrentUser);
  }

  function renderNotificationsBadge() {
    const list = getUserNotifications();
    const unread = list.filter((n) => !n.read).length;
    const badge = document.getElementById('notif-count');
    if (badge) {
      badge.textContent = String(unread);
      badge.classList.toggle('hidden', unread === 0);
    }
    const listEl = document.getElementById('notif-list');
    if (listEl) {
      if (!list.length) {
        listEl.innerHTML = `<div class="notif-item"><div class="notif-item-msg">No notifications yet.</div></div>`;
      } else {
        listEl.innerHTML = list
          .map(
            (n) => `
          <div class="notif-item ${n.read ? '' : 'unread'}">
            <div class="notif-item-title">${esc(n.title)}</div>
            <div class="notif-item-msg">${esc(n.message)}</div>
            <div class="notif-item-time">${formatDateTime(n.createdAt)}</div>
          </div>`
          )
          .join('');
      }
    }
  }

  /**
   * Automatic 24h, 12h, and 1h due-date alert checker + Student personal timer checker
   */
  function runBackgroundChecks() {
    if (!state.currentUser) return;
    let changed = false;
    const now = Date.now();

    // 1. Check Assignment 24h / 12h / 1h automatic alerts
    state.assignments.forEach((asg) => {
      const dueMs = new Date(asg.dueAt).getTime();
      const hoursLeft = (dueMs - now) / 3600000;
      if (hoursLeft <= 24) {
        Object.entries(asg.studentStatus).forEach(([stuId, st]) => {
          if (st.status !== 'pending') return;
          if (!st.autoAlertsSent) st.autoAlertsSent = { h24: false, h12: false, h1: false };

          const subj = D.getSubjectMeta(asg.subjectId).name;
          if (hoursLeft <= 24 && !st.autoAlertsSent.h24) {
            st.autoAlertsSent.h24 = true;
            changed = true;
            pushNotification({
              targetRole: 'student',
              targetId: stuId,
              title: `24h Due Alert: ${subj}`,
              message: `"${asg.title}" is due within 24 hours (${formatRelativeDue(asg.dueAt)}).`,
              type: 'danger',
              toast: state.currentUser.id === stuId
            });
          }
          if (hoursLeft <= 12 && !st.autoAlertsSent.h12) {
            st.autoAlertsSent.h12 = true;
            changed = true;
            pushNotification({
              targetRole: 'student',
              targetId: stuId,
              title: `12h Due Alert: ${subj}`,
              message: `"${asg.title}" is due in ≤12 hours (${formatRelativeDue(asg.dueAt)}).`,
              type: 'danger',
              toast: state.currentUser.id === stuId
            });
          }
          if (hoursLeft <= 1 && !st.autoAlertsSent.h1) {
            st.autoAlertsSent.h1 = true;
            changed = true;
            pushNotification({
              targetRole: 'student',
              targetId: stuId,
              title: `Final 1h Alert: ${subj}`,
              message: `Urgent: "${asg.title}" deadline is within 1 hour or overdue!`,
              type: 'danger',
              toast: state.currentUser.id === stuId
            });
          }
        });
      }
    });

    // 2. Check Student Custom Schedule Timers
    if (state.currentUser.role === 'student') {
      const blocks = state.studentCustomSchedule[state.currentUser.id] || [];
      blocks.forEach((b) => {
        if (b.timerRunning && b.timerEndAt && now >= b.timerEndAt) {
          b.timerRunning = false;
          b.timerEndAt = null;
          b.remainingMs = 0;
          changed = true;
          pushNotification({
            targetRole: 'student',
            targetId: state.currentUser.id,
            title: `Schedule Timer Done`,
            message: `Your custom block "${b.title}" (${b.day} ${b.time}) has completed!`,
            type: 'success',
            toast: true
          });
        }
      });
    }

    if (changed) {
      D.saveState(state);
      renderNotificationsBadge();
      if (ui.activeTab === 'schedule' || ui.activeTab === 'assignments') {
        renderActiveTab();
      }
    }
  }

  // --- Modal Helpers (with focus management) ---
  let lastFocusedEl = null;

  function openModal(title, bodyHtml, onMount) {
    lastFocusedEl = document.activeElement;
    document.getElementById('modal-title').textContent = title;
    const body = document.getElementById('modal-body');
    body.innerHTML = bodyHtml;
    document.getElementById('modal-backdrop').classList.remove('hidden');
    if (typeof onMount === 'function') onMount(body);
    const firstInput = body.querySelector('input, select, textarea, button') || document.getElementById('modal-close-btn');
    if (firstInput && typeof firstInput.focus === 'function') firstInput.focus();
  }

  function closeModal() {
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop.classList.contains('hidden')) return;
    backdrop.classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
      lastFocusedEl = null;
    }
  }

  // --- Auth & Shell ---

  function initLoginView() {
    const roleBtns = document.querySelectorAll('.role-btn');
    const idInput = document.getElementById('login-id-input');
    const idLabel = document.getElementById('login-id-label');
    const errEl = document.getElementById('login-error');
    const chipsEl = document.getElementById('demo-chips');

    function setRole(role) {
      ui.loginRole = role;
      roleBtns.forEach((b) => {
        const active = b.dataset.role === role;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      errEl.classList.add('hidden');
      if (role === 'student') {
        idLabel.textContent = 'Enter 5-Digit Student ID';
        idInput.maxLength = 5;
        idInput.placeholder = 'e.g. 10001';
      } else {
        idLabel.textContent = 'Enter 3-Digit Teacher ID';
        idInput.maxLength = 3;
        idInput.placeholder = 'e.g. 101';
      }
      idInput.value = '';
    }

    roleBtns.forEach((btn) => {
      btn.addEventListener('click', () => setRole(btn.dataset.role));
    });

    // Render quick demo chips
    const chipsHtml = [
      `<button type="button" class="demo-chip" data-role="teacher" data-id="${D.TEACHER.id}">
        <strong>Teacher ID: ${D.TEACHER.id}</strong>
        <span>${esc(D.TEACHER.name)} (All Divisions)</span>
      </button>`,
      ...D.STUDENTS.map(
        (s) => `
      <button type="button" class="demo-chip" data-role="student" data-id="${s.id}">
        <strong>Student ID: ${s.id} (${s.division})</strong>
        <span>${esc(s.name)} — ${esc(s.profileTag)}</span>
      </button>`
      )
    ].join('');
    chipsEl.innerHTML = chipsHtml;

    chipsEl.querySelectorAll('.demo-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        setRole(chip.dataset.role);
        idInput.value = chip.dataset.id;
        performLogin(chip.dataset.role, chip.dataset.id);
      });
    });

    document.getElementById('login-form').addEventListener('submit', (e) => {
      e.preventDefault();
      performLogin(ui.loginRole, idInput.value.trim());
    });
  }

  function performLogin(role, id) {
    const errEl = document.getElementById('login-error');
    errEl.classList.add('hidden');

    // Reload latest shared campus data from localStorage while keeping per-tab session in sessionStorage
    state = D.loadState();

    if (role === 'student') {
      if (!/^\d{5}$/.test(id)) {
        errEl.textContent = 'Student login must be a valid 5-digit ID (e.g. 10001, 10002, 20001...).';
        errEl.classList.remove('hidden');
        return;
      }
      const stu = D.getStudentById(id);
      if (!stu) {
        errEl.textContent = `Student ID "${id}" not found. Pick one of the demo 5-digit IDs below.`;
        errEl.classList.remove('hidden');
        return;
      }
      state.currentUser = { role: 'student', id: stu.id };
      ui.achProfileId = stu.id;
    } else {
      if (!/^\d{3}$/.test(id)) {
        errEl.textContent = 'Teacher login must be a valid 3-digit ID (use 101 for demo).';
        errEl.classList.remove('hidden');
        return;
      }
      if (id !== D.TEACHER.id) {
        errEl.textContent = `Teacher ID "${id}" not found. Use 3-digit ID 101.`;
        errEl.classList.remove('hidden');
        return;
      }
      state.currentUser = { role: 'teacher', id: D.TEACHER.id };
      ui.teacherDivision = 'ALL';
      ui.teacherStudentId = D.STUDENTS[0].id;
      ui.schedView = 'TEACHER';
    }

    saveTabSession(state.currentUser);
    enterApp();
  }

  function enterApp() {
    document.getElementById('login-view').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    renderSidebarUser();
    renderTeacherScopeBar();
    renderNotificationsBadge();
    runBackgroundChecks();
    setActiveTab(ui.activeTab || 'attendance');
  }

  function logout() {
    state.currentUser = null;
    saveTabSession(null);
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('assist-drawer').classList.add('hidden');
    document.getElementById('login-view').classList.remove('hidden');
  }

  function renderSidebarUser() {
    const card = document.getElementById('sidebar-user-card');
    const u = state.currentUser;
    if (!u) return;

    if (u.role === 'teacher') {
      card.innerHTML = `
        <div class="u-name">${esc(D.TEACHER.name)}</div>
        <div class="u-meta">Faculty ID: ${D.TEACHER.id}</div>
        <span class="role-pill">TEACHER • CE / ECE / MECH</span>
      `;
    } else {
      const stu = D.getStudentById(u.id);
      card.innerHTML = `
        <div class="u-name">${esc(stu.name)}</div>
        <div class="u-meta">Student ID: ${stu.id} • Div ${stu.division}</div>
        <span class="role-pill">STUDENT • ${esc(stu.profileTag)}</span>
      `;
    }
  }

  function renderTeacherScopeBar() {
    const bar = document.getElementById('teacher-scope-bar');
    const divSel = document.getElementById('scope-division');
    const stuSel = document.getElementById('scope-student');

    if (state.currentUser?.role !== 'teacher') {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    divSel.value = ui.teacherDivision;

    const students = D.getStudentsByDivision(ui.teacherDivision);
    if (!students.some((s) => s.id === ui.teacherStudentId)) {
      ui.teacherStudentId = students[0].id;
    }

    stuSel.innerHTML = students
      .map((s) => `<option value="${s.id}">${s.division} — ${esc(s.name)} (${s.id})</option>`)
      .join('');
    stuSel.value = ui.teacherStudentId;
    stuSel.classList.toggle('hidden', ui.teacherDivision === 'ALL');
  }

  function getFocusedStudentId() {
    if (state.currentUser.role === 'student') return state.currentUser.id;
    return ui.teacherStudentId;
  }

  function setActiveTab(tab) {
    ui.activeTab = tab;
    document.querySelectorAll('.nav-item').forEach((n) => {
      const isCurrent = n.dataset.tab === tab;
      n.classList.toggle('active', isCurrent);
      if (isCurrent) n.setAttribute('aria-current', 'page');
      else n.removeAttribute('aria-current');
    });
    document.querySelector('.sidebar')?.classList.remove('open');
    document.getElementById('mobile-menu-btn')?.setAttribute('aria-expanded', 'false');

    const titles = {
      attendance: ['Attendance Tracker', 'Real-time lecture attendance, subject pies & weekly/monthly analytics'],
      performance: ['Academic Performance', 'CGPA / SGPA gradient telemetry, UT1–SEM2 scores & study focus graph'],
      assignments: ['Assignments Hub', 'Submitted (checked/unchecked) & pending workload with auto-alerts'],
      schedule: ['Weekly Schedule', 'Official division & faculty timetable with personal study timers'],
      achievements: ['Achievements & Certificates', 'Verified student certificates, awards & portfolio builder'],
      assistant: ['AI Eduassistant', 'Context-aware Gemini AI & smart rule-based academic strategist']
    };

    const [t, sub] = titles[tab] || titles.attendance;
    document.getElementById('page-title').textContent = t;
    document.getElementById('page-subtitle').textContent = sub;

    renderActiveTab();
  }

  function renderActiveTab() {
    const root = document.getElementById('main-content');
    if (!root || !state.currentUser) return;

    switch (ui.activeTab) {
      case 'attendance':
        renderAttendanceTab(root);
        break;
      case 'performance':
        renderPerformanceTab(root);
        break;
      case 'assignments':
        renderAssignmentsTab(root);
        break;
      case 'schedule':
        renderScheduleTab(root);
        break;
      case 'achievements':
        renderAchievementsTab(root);
        break;
      case 'assistant':
        renderAssistantTab(root);
        break;
    }
  }

  // =========================================================================
  // TAB 1: ATTENDANCE
  // =========================================================================

  function buildAttendanceSeries(att, mode) {
    const allSessions = Object.values(att.bySubject).flatMap((s) => s.sessions);
    if (mode === 'weekly') {
      // Group into 4 weekly buckets (Week 1..Week 4)
      const now = Date.now();
      const buckets = [
        { label: 'Wk 1', subLabel: '21-28d', present: 0, total: 0 },
        { label: 'Wk 2', subLabel: '14-20d', present: 0, total: 0 },
        { label: 'Wk 3', subLabel: '7-13d', present: 0, total: 0 },
        { label: 'Wk 4', subLabel: 'Last 7d', present: 0, total: 0 }
      ];
      allSessions.forEach((sess) => {
        const daysAgo = Math.floor((now - new Date(sess.date).getTime()) / 86400000);
        const idx = daysAgo >= 21 ? 0 : daysAgo >= 14 ? 1 : daysAgo >= 7 ? 2 : 3;
        buckets[idx].total += 1;
        if (sess.marked) buckets[idx].present += 1;
      });
      return buckets.map((b) => {
        const pct = b.total > 0 ? Math.round((b.present / b.total) * 100) : 0;
        return {
          label: b.label,
          subLabel: `${b.present}/${b.total}`,
          value: pct,
          color: pct >= 75 ? '#22c55e' : pct >= 60 ? '#f59e0b' : '#ef4444'
        };
      });
    }

    // Monthly view: group by Subject / Month summary
    return D.SUBJECTS.map((subj) => {
      const b = att.bySubject[subj.id];
      const pct = Math.round(b.pct);
      return {
        label: subj.short,
        subLabel: `${b.present}/${b.total}`,
        value: pct,
        color: pct >= 75 ? '#22c55e' : pct >= 60 ? '#f59e0b' : '#ef4444'
      };
    });
  }

  function renderAttendanceTab(root) {
    const isTeacher = state.currentUser.role === 'teacher';
    const stuId = getFocusedStudentId();
    const stu = D.getStudentById(stuId);
    const att = D.computeStudentAttendance(state, stuId);

    // Teacher Overview Banner when "All Divisions" is selected
    let overviewHtml = '';
    if (isTeacher && ui.teacherDivision === 'ALL') {
      overviewHtml = `
        <div class="card">
          <div class="card-header">
            <h3>All Divisions Attendance Overview (CE, ECE, Mech)</h3>
            <span class="badge badge-purple">Click any student to mark / unmark</span>
          </div>
          <div class="grid-3">
            ${D.DIVISIONS.map((div) => {
              const stus = D.getStudentsByDivision(div);
              const rows = stus.map((s) => {
                const sa = D.computeStudentAttendance(state, s.id);
                const cls = sa.overallPct >= 75 ? 'badge-green' : 'badge-red';
                return `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border-subtle);">
                    <div>
                      <strong>${esc(s.name)}</strong>
                      <div style="font-size:11.5px;color:var(--text-secondary)">${sa.presentCount}/${sa.totalClasses} present</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;">
                      <span class="badge ${cls}">${sa.overallPct}%</span>
                      <button type="button" class="btn btn-xs btn-ghost js-focus-stu" data-div="${div}" data-id="${s.id}">Manage</button>
                    </div>
                  </div>
                `;
              }).join('');
              return `
                <div class="kpi-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <strong>Division ${div}</strong>
                    <button type="button" class="btn btn-xs btn-primary js-focus-div" data-div="${div}">Open ${div}</button>
                  </div>
                  ${rows}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    const overallColor = att.overallPct >= 75 ? '#22c55e' : '#ef4444';
    const filteredSubjects =
      ui.attSubjectFilter === 'ALL'
        ? D.SUBJECTS
        : D.SUBJECTS.filter((s) => s.id === ui.attSubjectFilter);

    root.innerHTML = `
      <div class="section-header-bar">
        <div>
          <span class="badge badge-purple">${isTeacher ? `Inspecting: ${esc(stu.name)} (${stu.division})` : `${esc(stu.name)} • Division ${stu.division}`}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${isTeacher ? `<button type="button" class="btn btn-primary btn-sm" id="add-att-session-btn">+ Log Lecture Session</button>` : ''}
          <button type="button" class="btn btn-assist btn-sm js-need-assist" data-tab="attendance">✦ Need an Assist?</button>
        </div>
      </div>

      ${overviewHtml}

      <div class="kpi-grid" aria-live="polite" aria-label="Attendance summary metrics">
        <div class="kpi-card">
          <div class="kpi-label">Overall Attendance</div>
          <div class="kpi-value" style="color:${overallColor}">${att.overallPct}%</div>
          <div class="kpi-sub">${att.overallPct >= 75 ? 'Meets 75% eligibility' : 'Below 75% threshold'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Classes Present</div>
          <div class="kpi-value" style="color:var(--green-bright)">${att.presentCount}</div>
          <div class="kpi-sub">Marked Green by Faculty</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Classes Absent / Unmarked</div>
          <div class="kpi-value" style="color:var(--red-bright)">${att.absentCount}</div>
          <div class="kpi-sub">Red Unmarked Sessions</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Lectures Held</div>
          <div class="kpi-value">${att.totalClasses}</div>
          <div class="kpi-sub">Across 5 Core Subjects</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3>${ui.attChartMode === 'weekly' ? 'Weekly Attendance Trend' : 'Monthly Subject Attendance'}</h3>
            <div class="pill-group" role="group" aria-label="Attendance chart timeframe">
              <button type="button" class="pill-btn ${ui.attChartMode === 'weekly' ? 'active' : ''}" data-att-mode="weekly" aria-pressed="${ui.attChartMode === 'weekly'}">Weekly</button>
              <button type="button" class="pill-btn ${ui.attChartMode === 'monthly' ? 'active' : ''}" data-att-mode="monthly" aria-pressed="${ui.attChartMode === 'monthly'}">Monthly</button>
            </div>
          </div>
          <div id="att-bar-chart"></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3>Subject Pie Breakdown</h3>
            <span class="badge badge-green">Green = Present</span>
          </div>
          <div class="grid-5" style="grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));">
            ${D.SUBJECTS.map((subj) => `<div class="kpi-card" style="padding:10px;text-align:center;"><div style="font-weight:700;font-size:12px;margin-bottom:6px;">${esc(subj.name)}</div><div id="att-pie-${subj.id}"></div></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Lecture-by-Lecture Attendance Log</h3>
          <div class="pill-group" role="group" aria-label="Filter attendance log by subject">
            <button type="button" class="pill-btn ${ui.attSubjectFilter === 'ALL' ? 'active' : ''}" data-att-subj="ALL" aria-pressed="${ui.attSubjectFilter === 'ALL'}">All</button>
            ${D.SUBJECTS.map((s) => `<button type="button" class="pill-btn ${ui.attSubjectFilter === s.id ? 'active' : ''}" data-att-subj="${s.id}" aria-pressed="${ui.attSubjectFilter === s.id}" aria-label="Filter by ${esc(s.name)}">${esc(s.short)}</button>`).join('')}
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Subject</th>
                <th>Lecture / Topic</th>
                <th>Date &amp; Slot</th>
                <th>Status ${isTeacher ? '(Tap to Mark / Unmark)' : ''}</th>
                <th>Marked Date &amp; Time</th>
              </tr>
            </thead>
            <tbody>
              ${filteredSubjects
                .flatMap((subj) =>
                  att.bySubject[subj.id].sessions.map((sess) => ({ ...sess, subjectName: subj.name }))
                )
                .sort((a, b) => (a.date < b.date ? 1 : -1))
                .map((row) => {
                  const statusBtn = isTeacher
                    ? `<button type="button" class="att-toggle-btn ${row.marked ? 'is-marked' : 'is-unmarked'} js-toggle-att" data-session="${row.sessionId}" data-student="${stuId}" aria-pressed="${row.marked}" aria-label="${esc(row.subjectName)} ${esc(row.topic)}: ${row.marked ? 'Marked Present, click to unmark' : 'Unmarked Absent, click to mark present'}">
                        ${row.marked ? '✔ Marked (Present)' : '✖ Unmarked (Absent)'}
                       </button>`
                    : `<span class="badge ${row.marked ? 'badge-green' : 'badge-red'}">
                        ${row.marked ? '✔ Present' : '✖ Absent / Unmarked'}
                       </span>`;
                  return `
                    <tr>
                      <td><strong>${esc(row.subjectName)}</strong></td>
                      <td>${esc(row.topic)}</td>
                      <td>${esc(row.date)} <span style="color:var(--text-muted)">(${esc(row.slot)})</span></td>
                      <td>${statusBtn}</td>
                      <td style="color:var(--text-secondary)">${row.marked ? formatDateTime(row.markedAt) : 'Not marked'}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Render Bar Graph
    C.renderBarChart(document.getElementById('att-bar-chart'), buildAttendanceSeries(att, ui.attChartMode), {
      threshold: 75,
      unit: '%',
      title: 'Attendance Bar Chart'
    });

    // Render 5 Subject Pie Charts
    D.SUBJECTS.forEach((subj) => {
      const b = att.bySubject[subj.id];
      C.renderPieChart(
        document.getElementById(`att-pie-${subj.id}`),
        [
          { label: 'Present', value: b.present, color: '#22c55e' },
          { label: 'Absent', value: b.absent, color: '#ef4444' }
        ],
        {
          size: 92,
          thickness: 14,
          compact: true,
          centerLabel: `${Math.round(b.pct)}%`,
          centerColor: b.pct >= 75 ? '#4ade80' : '#f87171'
        }
      );
    });

    // Bind events
    root.querySelectorAll('[data-att-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.attChartMode = btn.dataset.attMode;
        renderAttendanceTab(root);
      });
    });

    root.querySelectorAll('[data-att-subj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.attSubjectFilter = btn.dataset.attSubj;
        renderAttendanceTab(root);
      });
    });

    root.querySelectorAll('.js-focus-div').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.teacherDivision = btn.dataset.div;
        renderTeacherScopeBar();
        renderAttendanceTab(root);
      });
    });

    root.querySelectorAll('.js-focus-stu').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.teacherDivision = btn.dataset.div;
        ui.teacherStudentId = btn.dataset.id;
        renderTeacherScopeBar();
        renderAttendanceTab(root);
      });
    });

    root.querySelectorAll('.js-toggle-att').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sess = state.attendanceSessions.find((s) => s.id === btn.dataset.session);
        if (!sess) return;
        const cur = sess.records[btn.dataset.student] || { marked: false, markedAt: null };
        const nextMarked = !cur.marked;
        sess.records[btn.dataset.student] = {
          marked: nextMarked,
          markedAt: nextMarked ? new Date().toISOString() : null
        };
        D.saveState(state);
        showToast(
          nextMarked ? 'Attendance Marked' : 'Attendance Unmarked',
          `${D.getStudentById(btn.dataset.student).name} — ${sess.topic} set to ${nextMarked ? 'Present (Green)' : 'Unmarked (Red)'}.`,
          nextMarked ? 'success' : 'danger'
        );
        renderAttendanceTab(root);
      });
    });

    const addSessBtn = document.getElementById('add-att-session-btn');
    if (addSessBtn) {
      addSessBtn.addEventListener('click', () => {
        const defaultDiv = ui.teacherDivision === 'ALL' ? stu.division : ui.teacherDivision;
        openModal(
          'Log New Lecture Session',
          `
          <form id="new-att-form" class="form-stack">
            <div class="form-field">
              <label>Division</label>
              <select name="division">
                ${D.DIVISIONS.map((d) => `<option value="${d}" ${d === defaultDiv ? 'selected' : ''}>${d}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Subject</label>
              <select name="subjectId">
                ${D.SUBJECTS.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Lecture Topic</label>
              <input type="text" name="topic" required placeholder="e.g. Laplace Transform Lecture" />
            </div>
            <div class="form-field">
              <label>Time Slot</label>
              <select name="slot">
                ${D.TIME_SLOTS.map((t) => `<option value="${t}">${t}</option>`).join('')}
              </select>
            </div>
            <button type="submit" class="btn btn-primary">Create Unmarked Session (Red)</button>
          </form>
        `,
          (body) => {
            body.querySelector('#new-att-form').addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const div = fd.get('division');
              const records = {};
              D.getStudentsByDivision(div).forEach((s) => {
                records[s.id] = { marked: false, markedAt: null };
              });
              state.attendanceSessions.unshift({
                id: `att-${div}-${Date.now()}`,
                division: div,
                subjectId: fd.get('subjectId'),
                topic: fd.get('topic'),
                date: new Date().toISOString().slice(0, 10),
                slot: fd.get('slot'),
                records
              });
              D.saveState(state);
              ui.teacherDivision = div;
              renderTeacherScopeBar();
              closeModal();
              showToast('Session Created', `New unmarked session logged for ${div}. Tap student buttons to mark present.`, 'info');
              renderAttendanceTab(root);
            });
          }
        );
      });
    }

    bindAssistButtons(root);
  }

  // =========================================================================
  // TAB 2: PERFORMANCE
  // =========================================================================

  function renderPerformanceTab(root) {
    const isTeacher = state.currentUser.role === 'teacher';
    const stuId = getFocusedStudentId();
    const stu = D.getStudentById(stuId);
    const ac = D.computeStudentAcademics(state, stuId);

    const cgpaGrad = D.getGradeGradientCss(ac.cgpa);
    const sgpaGrad = D.getGradeGradientCss(ac.sgpa);
    const sem1Grad = D.getGradeGradientCss(ac.sgpaSem1);

    let divisionOverviewHtml = '';
    if (isTeacher && ui.teacherDivision === 'ALL') {
      divisionOverviewHtml = `
        <div class="card">
          <div class="card-header">
            <h3>All Divisions Performance Matrix (CE, ECE, Mech)</h3>
            <span class="badge badge-purple">Bright Green → Red CGPA Gradient</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Division</th>
                  <th>Student</th>
                  <th>CGPA</th>
                  <th>SGPA (SEM2)</th>
                  <th>Passed Subjects</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${D.STUDENTS.map((s) => {
                  const sa = D.computeStudentAcademics(state, s.id);
                  return `
                    <tr>
                      <td><span class="badge badge-purple">${s.division}</span></td>
                      <td><strong>${esc(s.name)}</strong> <span style="color:var(--text-muted)">(${s.id})</span></td>
                      <td><span class="gpa-pill" style="background:${D.getGradeGradientCss(sa.cgpa)}">${sa.cgpa.toFixed(2)}</span></td>
                      <td><span class="gpa-pill" style="background:${D.getGradeGradientCss(sa.sgpa)}">${sa.sgpa.toFixed(2)}</span></td>
                      <td><span class="badge ${sa.passedCount === 5 ? 'badge-green' : 'badge-red'}">${sa.passedCount} / 5</span></td>
                      <td><button type="button" class="btn btn-xs btn-primary js-perf-focus" data-div="${s.division}" data-id="${s.id}">Inspect &amp; Edit</button></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    const activeSubj = ac.subjects.find((s) => s.subjectId === ui.perfSubjectId) || ac.subjects[0];

    root.innerHTML = `
      <div class="section-header-bar">
        <div>
          <span class="badge badge-purple">${isTeacher ? `Editing / Viewing: ${esc(stu.name)} (${stu.division})` : `${esc(stu.name)} • Division ${stu.division}`}</span>
        </div>
        <button type="button" class="btn btn-assist btn-sm js-need-assist" data-tab="performance">✦ Need an Assist?</button>
      </div>

      ${divisionOverviewHtml}

      <div class="kpi-grid" aria-live="polite" aria-label="Attendance summary metrics">
        <div class="kpi-card">
          <div class="kpi-label">Cumulative GPA (CGPA)</div>
          <div class="kpi-value"><span class="gpa-pill" style="background:${cgpaGrad};font-size:22px;padding:6px 16px;">${ac.cgpa.toFixed(2)} / 10</span></div>
          <div class="kpi-sub">Overall across UT1–SEM2</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Current SGPA (SEM 2)</div>
          <div class="kpi-value"><span class="gpa-pill" style="background:${sgpaGrad};font-size:22px;padding:6px 16px;">${ac.sgpa.toFixed(2)} / 10</span></div>
          <div class="kpi-sub">UT3 + UT4 + SEM2</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Previous SGPA (SEM 1)</div>
          <div class="kpi-value"><span class="gpa-pill" style="background:${sem1Grad};font-size:20px;padding:5px 14px;">${ac.sgpaSem1.toFixed(2)} / 10</span></div>
          <div class="kpi-sub">UT1 + UT2 + SEM1</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Subject Pass Status</div>
          <div class="kpi-value" style="color:${ac.passedCount === 5 ? 'var(--green-bright)' : 'var(--red-bright)'}">${ac.passedCount} / 5</div>
          <div class="kpi-sub">${ac.failedCount === 0 ? 'All subjects passing (≥40%)' : `${ac.failedCount} subject(s) need urgent recovery`}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Work Needed per Subject (Improvement Priority Graph)</h3>
          <span style="font-size:12px;color:var(--text-secondary)">Higher bar = more study effort required</span>
        </div>
        <div id="perf-work-chart"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Subjects (Click any subject to inspect UT1–SEM2 marks)</h3>
        </div>
        <div class="grid-5">
          ${ac.subjects
            .map((s) => {
              const selected = s.subjectId === activeSubj.subjectId;
              return `
                <div class="subject-card ${selected ? 'selected' : ''}" data-perf-subj="${s.subjectId}" role="button" tabindex="0" aria-pressed="${selected}" aria-label="Inspect ${esc(s.subjectName)} marks (${s.pct}%)">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <strong>${esc(s.subjectName)}</strong>
                    <span class="badge ${s.passed ? 'badge-green' : 'badge-red'}">${s.passed ? 'PASS' : 'FAIL'}</span>
                  </div>
                  <div style="font-size:22px;font-weight:800;color:${D.getGradeColor(s.gradePoint)}">${s.pct}%</div>
                  <div style="font-size:11.5px;color:var(--text-secondary);margin-top:4px;">Total: ${s.totalScored} / ${s.totalMax}</div>
                  <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">Work Needed: ${s.workNeeded}%</div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>${esc(activeSubj.subjectName)} — Exam Breakdown (UT = 25 Marks, SEM = 50 Marks)</h3>
          ${isTeacher ? `<span class="badge badge-purple">Faculty Edit Enabled</span>` : `<span class="badge badge-purple">Read-Only View</span>`}
        </div>
        <form id="marks-edit-form">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Semester</th>
                  <th>Max Marks</th>
                  <th>Obtained Marks</th>
                  <th>Percentage</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${D.EXAMS.map((ex) => {
                  const val = Number(activeSubj.exams[ex.id] ?? 0);
                  const pct = Math.round((val / ex.maxMarks) * 100);
                  const pass = pct >= 40;
                  return `
                    <tr>
                      <td><strong>${ex.name}</strong></td>
                      <td>Semester ${ex.sem}</td>
                      <td>${ex.maxMarks}</td>
                      <td>
                        ${
                          isTeacher
                            ? `<input type="number" min="0" max="${ex.maxMarks}" step="1" name="${ex.id}" value="${val}" aria-label="${esc(activeSubj.subjectName)} ${ex.name} marks out of ${ex.maxMarks}" style="width:90px;padding:6px 8px;" />`
                            : `<strong>${val}</strong>`
                        }
                      </td>
                      <td style="font-weight:700;color:${pass ? '#4ade80' : '#f87171'}">${pct}%</td>
                      <td><span class="badge ${pass ? 'badge-green' : 'badge-red'}">${pass ? 'Pass' : 'Below 40%'}</span></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
          ${
            isTeacher
              ? `<div style="margin-top:14px;display:flex;justify-content:flex-end;">
                  <button type="submit" class="btn btn-primary">Save Updated Marks &amp; Recalculate GPA</button>
                 </div>`
              : ''
          }
        </form>
      </div>
    `;

    // Render Work Needed Bar Chart
    C.renderBarChart(
      document.getElementById('perf-work-chart'),
      ac.subjects.map((s) => ({
        label: D.getSubjectMeta(s.subjectId).short,
        subLabel: `${s.pct}% score`,
        value: s.workNeeded,
        color: D.getWorkNeededColor(s.workNeeded)
      })),
      { unit: '%', title: 'Work Needed per Subject' }
    );

    root.querySelectorAll('[data-perf-subj]').forEach((el) => {
      const selectSubject = () => {
        ui.perfSubjectId = el.dataset.perfSubj;
        renderPerformanceTab(root);
      };
      el.addEventListener('click', selectSubject);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectSubject();
        }
      });
    });

    root.querySelectorAll('.js-perf-focus').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.teacherDivision = btn.dataset.div;
        ui.teacherStudentId = btn.dataset.id;
        renderTeacherScopeBar();
        renderPerformanceTab(root);
      });
    });

    const editForm = document.getElementById('marks-edit-form');
    if (editForm && isTeacher) {
      editForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(editForm);
        const targetMarks = state.marks[stuId][activeSubj.subjectId];
        D.EXAMS.forEach((ex) => {
          const raw = Number(fd.get(ex.id));
          const clamped = Math.max(0, Math.min(ex.maxMarks, Number.isNaN(raw) ? 0 : Math.round(raw)));
          targetMarks[ex.id] = clamped;
        });
        D.saveState(state);
        showToast('Marks Updated', `Saved ${activeSubj.subjectName} scores for ${stu.name}. CGPA & charts updated.`, 'success');
        renderPerformanceTab(root);
      });
    }

    bindAssistButtons(root);
  }

  // =========================================================================
  // TAB 3: ASSIGNMENTS
  // =========================================================================

  function renderAssignmentsTab(root) {
    const isTeacher = state.currentUser.role === 'teacher';
    const stuId = getFocusedStudentId();
    const stu = D.getStudentById(stuId);
    const summary = D.computeStudentAssignmentsSummary(state, stuId);

    let overviewHtml = '';
    if (isTeacher && ui.teacherDivision === 'ALL') {
      overviewHtml = `
        <div class="card">
          <div class="card-header">
            <h3>Division-Wise Assignment Status Overview</h3>
            <span class="badge badge-purple">Select a student to check submissions or send reminders</span>
          </div>
          <div class="grid-3">
            ${D.DIVISIONS.map((div) => {
              const stus = D.getStudentsByDivision(div);
              return `
                <div class="kpi-card">
                  <strong style="display:block;margin-bottom:8px;">Division ${div}</strong>
                  ${stus
                    .map((s) => {
                      const sm = D.computeStudentAssignmentsSummary(state, s.id);
                      return `
                        <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border-subtle);">
                          <div>
                            <strong>${esc(s.name)}</strong>
                            <div style="font-size:11px;color:var(--text-secondary)">Checked: ${sm.submittedChecked} • Unchecked: ${sm.submittedUnchecked} • Pending: ${sm.pendingCount}</div>
                          </div>
                          <button type="button" class="btn btn-xs btn-ghost js-asg-focus" data-div="${div}" data-id="${s.id}">Open</button>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    const filteredItems =
      ui.asgSubjectFilter === 'ALL'
        ? summary.items
        : summary.items.filter((i) => i.subjectId === ui.asgSubjectFilter);

    const submittedItems = filteredItems.filter((i) => i.stuState.status === 'submitted');
    const pendingItems = filteredItems.filter((i) => i.stuState.status === 'pending');

    root.innerHTML = `
      <div class="section-header-bar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="badge badge-purple">${isTeacher ? `Inspecting: ${esc(stu.name)} (${stu.division})` : `${esc(stu.name)} • Division ${stu.division}`}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${isTeacher ? `<button type="button" class="btn btn-primary btn-sm" id="create-asg-btn">+ Create Assignment</button>` : ''}
          <button type="button" class="btn btn-assist btn-sm js-need-assist" data-tab="assistant">✦ Workload Assist</button>
        </div>
      </div>

      ${overviewHtml}

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3>Submitted vs Pending Breakdown</h3>
            <span class="badge badge-purple">${summary.total} Total Tasks</span>
          </div>
          <div id="asg-pie-chart"></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3>Filter by Subject</h3>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn btn-sm ${ui.asgSubjectFilter === 'ALL' ? 'btn-primary' : 'btn-ghost'}" data-asg-subj="ALL">All Subjects (${summary.total})</button>
            ${D.SUBJECTS.map((s) => {
              const cnt = summary.items.filter((i) => i.subjectId === s.id).length;
              return `<button type="button" class="btn btn-sm ${ui.asgSubjectFilter === s.id ? 'btn-primary' : 'btn-ghost'}" data-asg-subj="${s.id}">${esc(s.name)} (${cnt})</button>`;
            }).join('')}
          </div>
          <div style="margin-top:14px;font-size:12px;color:var(--text-secondary);">
            Auto-alerts notify students at <strong>24h</strong>, <strong>12h</strong>, and <strong>1h</strong> before due dates. Teacher manual reminders unlock once the 1h alert window is reached.
          </div>
        </div>
      </div>

      <div class="grid-2">
        <!-- SUBMITTED CATEGORY -->
        <div class="card">
          <div class="card-header">
            <h3>Submitted (${submittedItems.length})</h3>
            <div style="display:flex;gap:6px;">
              <span class="badge badge-green">Checked: ${submittedItems.filter((i) => i.stuState.checked).length}</span>
              <span class="badge badge-red">Unchecked: ${submittedItems.filter((i) => !i.stuState.checked).length}</span>
            </div>
          </div>
          <div class="form-stack">
            ${
              submittedItems.length === 0
                ? `<p style="color:var(--text-muted)">No submitted assignments in this filter.</p>`
                : submittedItems
                    .map((item) => {
                      const checked = item.stuState.checked;
                      const subjName = D.getSubjectMeta(item.subjectId).name;
                      return `
                        <div class="asg-card ${checked ? 'is-checked' : ''}">
                          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                            <div>
                              <span class="badge badge-purple">${esc(subjName)}</span>
                              <strong style="display:block;margin-top:5px;">${esc(item.title)}</strong>
                            </div>
                            <span class="badge ${checked ? 'badge-green' : 'badge-red'}">${checked ? '✔ Checked' : '✖ Unchecked'}</span>
                          </div>
                          <p style="font-size:12.5px;color:var(--text-secondary);">${esc(item.description)}</p>
                          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--text-muted);flex-wrap:wrap;gap:6px;">
                            <span>Submitted: ${formatDateTime(item.stuState.submittedAt)}</span>
                            ${
                              isTeacher
                                ? `<button type="button" class="btn btn-xs ${checked ? 'btn-danger' : 'btn-success'} js-toggle-check" data-asg="${item.id}" data-stu="${stuId}" aria-pressed="${checked}" aria-label="${esc(item.title)}: ${checked ? 'Marked checked, click to mark unchecked' : 'Unchecked, click to mark checked'}">
                                    ${checked ? 'Mark Unchecked' : 'Mark Checked'}
                                   </button>`
                                : `<span>${checked ? 'Evaluated by Faculty' : 'Awaiting Faculty Check'}</span>`
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>

        <!-- PENDING CATEGORY -->
        <div class="card">
          <div class="card-header">
            <h3>Pending (${pendingItems.length})</h3>
            <span class="badge badge-red">Overdue: ${pendingItems.filter((i) => i.isOverdue).length}</span>
          </div>
          <div class="form-stack">
            ${
              pendingItems.length === 0
                ? `<p style="color:var(--text-muted)">All assignments submitted!</p>`
                : pendingItems
                    .map((item) => {
                      const subjName = D.getSubjectMeta(item.subjectId).name;
                      const msLeft = new Date(item.dueAt).getTime() - Date.now();
                      const canManualRemind = msLeft <= 3600 * 1000; // unlocks after 1h auto-alert window
                      const selfDone = Boolean(item.stuState.studentSelfDone);

                      return `
                        <div class="asg-card ${item.isOverdue ? 'is-overdue' : ''}">
                          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                            <div>
                              <span class="badge badge-purple">${esc(subjName)}</span>
                              <strong style="display:block;margin-top:5px;">${esc(item.title)}</strong>
                            </div>
                            <span class="badge ${item.isOverdue ? 'badge-red' : 'badge-amber'}">${formatRelativeDue(item.dueAt)}</span>
                          </div>
                          <p style="font-size:12.5px;color:var(--text-secondary);">${esc(item.description)}</p>
                          <div style="font-size:11.5px;color:var(--text-muted);">
                            Due: ${formatDateTime(item.dueAt)}
                          </div>
                          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:4px;">
                            ${
                              isTeacher
                                ? `<button type="button" class="btn btn-xs ${canManualRemind ? 'btn-danger' : 'btn-ghost'} js-manual-remind"
                                     data-asg="${item.id}" data-stu="${stuId}" ${canManualRemind ? '' : 'disabled'}
                                     aria-label="${canManualRemind ? `Send manual reminder for ${esc(item.title)}` : `Manual reminder locked for ${esc(item.title)}`}"
                                     title="${canManualRemind ? 'Send manual reminder to student' : 'Auto-alerts (24h/12h/1h) handle reminders before the 1h mark'}">
                                     ${canManualRemind ? '🔔 Send Manual Reminder' : '🔒 Auto-Alerts Active (>1h left)'}
                                   </button>`
                                : `<button type="button" class="btn btn-xs ${selfDone ? 'btn-success' : 'btn-ghost'} js-self-toggle" data-asg="${item.id}" data-stu="${stuId}" aria-pressed="${selfDone}" aria-label="${esc(item.title)}: ${selfDone ? 'Self-marked complete' : 'Mark complete privately'}">
                                     ${selfDone ? '✔ Self-Marked Complete (Private)' : '○ Mark Complete (Private)'}
                                   </button>`
                            }
                            ${
                              !isTeacher
                                ? `<span style="font-size:11px;color:var(--text-muted)">Not visible to teacher</span>`
                                : item.stuState.lastTeacherReminderAt
                                  ? `<span style="font-size:11px;color:var(--amber-bright)">Reminded ${formatDateTime(item.stuState.lastTeacherReminderAt)}</span>`
                                  : ''
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    C.renderPieChart(
      document.getElementById('asg-pie-chart'),
      [
        { label: 'Submitted & Checked', value: summary.submittedChecked, color: '#22c55e' },
        { label: 'Submitted (Unchecked)', value: summary.submittedUnchecked, color: '#f59e0b' },
        { label: 'Pending / Overdue', value: summary.pendingCount, color: '#ef4444' }
      ],
      {
        size: 138,
        thickness: 22,
        centerLabel: `${summary.submittedTotal}/${summary.total}`,
        centerSub: 'Submitted'
      }
    );

    root.querySelectorAll('[data-asg-subj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.asgSubjectFilter = btn.dataset.asgSubj;
        renderAssignmentsTab(root);
      });
    });

    root.querySelectorAll('.js-asg-focus').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.teacherDivision = btn.dataset.div;
        ui.teacherStudentId = btn.dataset.id;
        renderTeacherScopeBar();
        renderAssignmentsTab(root);
      });
    });

    root.querySelectorAll('.js-toggle-check').forEach((btn) => {
      btn.addEventListener('click', () => {
        const asg = state.assignments.find((a) => a.id === btn.dataset.asg);
        if (!asg) return;
        const st = asg.studentStatus[btn.dataset.stu];
        st.checked = !st.checked;
        D.saveState(state);
        showToast(
          st.checked ? 'Assignment Checked' : 'Marked Unchecked',
          `"${asg.title}" for ${stu.name} is now ${st.checked ? 'Checked (Green)' : 'Unchecked (Red)'}.`,
          st.checked ? 'success' : 'danger'
        );
        renderAssignmentsTab(root);
      });
    });

    root.querySelectorAll('.js-self-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const asg = state.assignments.find((a) => a.id === btn.dataset.asg);
        if (!asg) return;
        const st = asg.studentStatus[btn.dataset.stu];
        st.studentSelfDone = !st.studentSelfDone;
        D.saveState(state);
        renderAssignmentsTab(root);
      });
    });

    root.querySelectorAll('.js-manual-remind').forEach((btn) => {
      btn.addEventListener('click', () => {
        const asg = state.assignments.find((a) => a.id === btn.dataset.asg);
        if (!asg) return;
        const st = asg.studentStatus[btn.dataset.stu];
        st.lastTeacherReminderAt = new Date().toISOString();
        D.saveState(state);
        pushNotification({
          targetRole: 'student',
          targetId: btn.dataset.stu,
          title: `Faculty Reminder: ${D.getSubjectMeta(asg.subjectId).name}`,
          message: `Prof. Kulkarni reminded you to submit "${asg.title}" (${formatRelativeDue(asg.dueAt)}).`,
          type: 'danger',
          toast: false
        });
        showToast('Reminder Sent', `Manual reminder pushed to ${stu.name}'s notification feed.`, 'success');
        renderAssignmentsTab(root);
      });
    });

    const createBtn = document.getElementById('create-asg-btn');
    if (createBtn) {
      createBtn.addEventListener('click', () => {
        const defaultDue = new Date(Date.now() + 26 * 3600000).toISOString().slice(0, 16);
        openModal(
          'Create New Assignment',
          `
          <form id="create-asg-form" class="form-stack">
            <div class="form-field">
              <label>Division</label>
              <select name="division">
                <option value="ALL">All Divisions (CE, ECE, Mech)</option>
                ${D.DIVISIONS.map((d) => `<option value="${d}" ${d === stu.division ? 'selected' : ''}>${d}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Subject</label>
              <select name="subjectId">
                ${D.SUBJECTS.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Assignment Title</label>
              <input type="text" name="title" required placeholder="e.g. Differential Equations Practice Sheet" />
            </div>
            <div class="form-field">
              <label>Description</label>
              <textarea name="description" rows="3" required placeholder="Instructions & submission expectations..."></textarea>
            </div>
            <div class="form-field">
              <label>Due Date &amp; Time</label>
              <input type="datetime-local" name="dueAt" value="${defaultDue}" required />
            </div>
            <button type="submit" class="btn btn-primary">Publish Assignment</button>
          </form>
        `,
          (body) => {
            body.querySelector('#create-asg-form').addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const divChoice = fd.get('division');
              const divs = divChoice === 'ALL' ? D.DIVISIONS : [divChoice];
              const dueIso = new Date(fd.get('dueAt')).toISOString();

              divs.forEach((div) => {
                const studentStatus = {};
                D.getStudentsByDivision(div).forEach((s) => {
                  studentStatus[s.id] = {
                    status: 'pending',
                    checked: false,
                    submittedAt: null,
                    studentSelfDone: false,
                    autoAlertsSent: { h24: false, h12: false, h1: false },
                    lastTeacherReminderAt: null
                  };
                });
                state.assignments.unshift({
                  id: `asg-${div}-${Date.now()}`,
                  division: div,
                  subjectId: fd.get('subjectId'),
                  title: fd.get('title'),
                  description: fd.get('description'),
                  dueAt: dueIso,
                  createdAt: new Date().toISOString(),
                  createdBy: D.TEACHER.id,
                  studentStatus
                });
                pushNotification({
                  targetRole: 'division',
                  targetId: div,
                  title: `New Assignment: ${D.getSubjectMeta(fd.get('subjectId')).name}`,
                  message: `"${fd.get('title')}" assigned to ${div} (Due ${formatDateTime(dueIso)}).`,
                  type: 'info',
                  toast: false
                });
              });

              D.saveState(state);
              runBackgroundChecks();
              closeModal();
              showToast('Assignment Published', `"${fd.get('title')}" assigned to ${divChoice}.`, 'success');
              renderAssignmentsTab(root);
            });
          }
        );
      });
    }

    bindAssistButtons(root);
  }

  // =========================================================================
  // TAB 4: SCHEDULE
  // =========================================================================

  function renderScheduleTab(root) {
    const isTeacher = state.currentUser.role === 'teacher';
    const stuId = getFocusedStudentId();
    const stu = D.getStudentById(stuId);

    // Determine which timetable grid to display
    let activeGridKey = isTeacher ? ui.schedView : stu.division;
    if (isTeacher && ui.teacherDivision !== 'ALL' && ui.schedView === 'TEACHER') {
      // Keep user's explicit schedView pill
    }

    const grid =
      activeGridKey === 'TEACHER'
        ? state.schedules.teacher
        : state.schedules.divisions[activeGridKey] || state.schedules.divisions.CE;

    const customBlocks = !isTeacher ? state.studentCustomSchedule[stuId] || [] : [];

    root.innerHTML = `
      <div class="section-header-bar">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${
            isTeacher
              ? `<div class="pill-group">
                  <button type="button" class="pill-btn ${activeGridKey === 'TEACHER' ? 'active' : ''}" data-sched-view="TEACHER">My Schedule (101)</button>
                  ${D.DIVISIONS.map((d) => `<button type="button" class="pill-btn ${activeGridKey === d ? 'active' : ''}" data-sched-view="${d}">Div ${d} (Editable)</button>`).join('')}
                 </div>`
              : `<span class="badge badge-purple">Official Weekly Schedule — Division ${stu.division}</span>`
          }
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${!isTeacher ? `<button type="button" class="btn btn-primary btn-sm" id="customize-sched-btn">✎ Customize &amp; Add Timer</button>` : ''}
          <button type="button" class="btn btn-assist btn-sm js-need-assist" data-tab="schedule">✦ Need an Assist?</button>
        </div>
      </div>

      ${
        isTeacher && activeGridKey !== 'TEACHER'
          ? `<div style="font-size:12.5px;color:var(--purple-400);">Tip: Click any class cell in <strong>Division ${activeGridKey}</strong> to change the subject (Substitution / Extra Class) — students in ${activeGridKey} are notified immediately.</div>`
          : ''
      }

      <div class="card">
        <div class="card-header">
          <h3>${activeGridKey === 'TEACHER' ? `${esc(D.TEACHER.name)} — Weekly Lectures` : `Division ${activeGridKey} Weekly Timetable`}</h3>
          <span class="badge badge-purple">Mon – Sat</span>
        </div>
        <div class="table-wrap">
          <table class="timetable-grid">
            <thead>
              <tr>
                <th>Time Slot</th>
                ${D.DAYS.map((day) => `<th>${day}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${D.TIME_SLOTS.map((time, slotIdx) => {
                const cells = D.DAYS.map((day) => {
                  const cell = grid[day][slotIdx];
                  const isBreak = /break/i.test(cell.label);
                  const isFree = /free|self study|library|office/i.test(cell.label);
                  const editable = isTeacher && activeGridKey !== 'TEACHER' && !isBreak;
                  return `
                    <td class="${isBreak ? 'tt-cell-break' : isFree ? 'tt-cell-free' : ''} ${editable ? 'tt-cell-editable js-edit-slot' : ''}"
                        data-div="${activeGridKey}" data-day="${day}" data-idx="${slotIdx}"
                        ${editable ? `role="button" tabindex="0" aria-label="Edit ${activeGridKey} ${day} ${time} slot: ${esc(cell.label)}"` : ''}>
                      <div class="tt-label">${esc(cell.label)}</div>
                      ${cell.note ? `<div class="tt-note">${esc(cell.note)}</div>` : ''}
                    </td>
                  `;
                }).join('');
                return `<tr><td class="tt-time-col">${time}</td>${cells}</tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      ${
        !isTeacher
          ? `
        <div class="card">
          <div class="card-header">
            <h3>My Private Study Customizations &amp; Timers</h3>
            <span class="badge badge-purple">Private — Not Monitored by Faculty</span>
          </div>
          <div class="form-stack" id="custom-blocks-list">
            ${
              customBlocks.length === 0
                ? `<p style="color:var(--text-muted)">No custom study points added yet. Click <strong>Customize &amp; Add Timer</strong> above to organize your self-study or activities.</p>`
                : customBlocks
                    .map((b) => {
                      const remMs = b.timerRunning && b.timerEndAt ? Math.max(0, b.timerEndAt - Date.now()) : b.remainingMs ?? b.durationMinutes * 60000;
                      return `
                        <div class="custom-block-card">
                          <div>
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                              <span class="badge badge-purple">${esc(b.day)} • ${esc(b.time)}</span>
                              <strong>${esc(b.title)}</strong>
                            </div>
                            ${b.notes ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:4px;">${esc(b.notes)}</div>` : ''}
                          </div>
                          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <span class="timer-readout" data-timer-id="${b.id}">${formatCountdown(remMs)}</span>
                            <button type="button" class="btn btn-xs ${b.timerRunning ? 'btn-danger' : 'btn-success'} js-timer-toggle" data-id="${b.id}" aria-pressed="${Boolean(b.timerRunning)}" aria-label="${b.timerRunning ? 'Pause timer' : 'Start timer'} for ${esc(b.title)}">
                              ${b.timerRunning ? 'Pause' : 'Start Timer'}
                            </button>
                            <button type="button" class="btn btn-xs btn-ghost js-timer-reset" data-id="${b.id}" aria-label="Reset timer for ${esc(b.title)}">Reset</button>
                            <button type="button" class="btn btn-xs btn-outline-danger js-block-del" data-id="${b.id}" aria-label="Delete custom schedule block ${esc(b.title)}">✕</button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      `
          : ''
      }
    `;

    root.querySelectorAll('[data-sched-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.schedView = btn.dataset.schedView;
        renderScheduleTab(root);
      });
    });

    root.querySelectorAll('.js-edit-slot').forEach((cellEl) => {
      const openSlotEditor = () => {
        const div = cellEl.dataset.div;
        const day = cellEl.dataset.day;
        const idx = Number(cellEl.dataset.idx);
        const slot = state.schedules.divisions[div][day][idx];
        const choices = [...D.SUBJECTS.map((s) => s.name), 'Library', 'Self Study', 'Free / Club'];

        openModal(
          `Update ${div} Timetable (${day} • ${slot.time})`,
          `
          <form id="edit-slot-form" class="form-stack">
            <div class="form-field">
              <label for="slot-label-select">Subject / Activity</label>
              <select id="slot-label-select" name="label">
                ${choices.map((c) => `<option value="${esc(c)}" ${c === slot.label ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label for="slot-note-input">Change Note / Reason (Sent to ${div} Students)</label>
              <input id="slot-note-input" type="text" name="note" value="${esc(slot.note)}" placeholder="e.g. Substitution, Extra Class, Lab Prep..." required />
            </div>
            <button type="submit" class="btn btn-primary">Apply &amp; Notify ${div} Students</button>
          </form>
        `,
          (body) => {
            body.querySelector('#edit-slot-form').addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const newLabel = fd.get('label');
              const note = fd.get('note').trim();
              slot.label = newLabel;
              slot.note = note;
              D.saveState(state);

              pushNotification({
                targetRole: 'division',
                targetId: div,
                title: `Schedule Change (${div} • ${day} ${slot.time})`,
                message: `Updated to "${newLabel}" — ${note}`,
                type: 'info',
                toast: false
              });
              closeModal();
              showToast('Timetable Updated', `${div} (${day} ${slot.time}) changed to ${newLabel}. Students notified!`, 'success');
              renderScheduleTab(root);
            });
          }
        );
      };

      cellEl.addEventListener('click', openSlotEditor);
      cellEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openSlotEditor();
        }
      });
    });

    const custBtn = document.getElementById('customize-sched-btn');
    if (custBtn) {
      custBtn.addEventListener('click', () => {
        openModal(
          'Customize Personal Schedule & Reminder Timer',
          `
          <form id="custom-block-form" class="form-stack">
            <div class="form-field">
              <label>Day</label>
              <select name="day">${D.DAYS.map((d) => `<option value="${d}">${d}</option>`).join('')}</select>
            </div>
            <div class="form-field">
              <label>Time Slot</label>
              <select name="time">${D.TIME_SLOTS.map((t) => `<option value="${t}">${t}</option>`).join('')}</select>
            </div>
            <div class="form-field">
              <label>Study Point / Activity Title</label>
              <input type="text" name="title" required placeholder="e.g. Solve Mathematics Eigenvalue Sheet" />
            </div>
            <div class="form-field">
              <label>Notes (Optional)</label>
              <input type="text" name="notes" placeholder="Chapter 2 + formula revision" />
            </div>
            <div class="form-field">
              <label>Reminder Timer Duration (Minutes)</label>
              <input type="number" name="durationMinutes" min="1" max="180" value="25" required />
            </div>
            <button type="submit" class="btn btn-primary">Save Private Schedule Block</button>
          </form>
        `,
          (body) => {
            body.querySelector('#custom-block-form').addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const mins = Math.max(1, Number(fd.get('durationMinutes')) || 25);
              if (!state.studentCustomSchedule[stuId]) state.studentCustomSchedule[stuId] = [];
              state.studentCustomSchedule[stuId].unshift({
                id: `blk-${Date.now()}`,
                day: fd.get('day'),
                time: fd.get('time'),
                title: fd.get('title'),
                notes: fd.get('notes'),
                durationMinutes: mins,
                remainingMs: mins * 60000,
                timerRunning: false,
                timerEndAt: null
              });
              D.saveState(state);
              closeModal();
              showToast('Custom Block Added', 'Private schedule point & timer ready.', 'success');
              renderScheduleTab(root);
            });
          }
        );
      });
    }

    // Student timer controls
    root.querySelectorAll('.js-timer-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const list = state.studentCustomSchedule[stuId] || [];
        const b = list.find((x) => x.id === btn.dataset.id);
        if (!b) return;
        if (b.timerRunning) {
          b.remainingMs = Math.max(0, b.timerEndAt - Date.now());
          b.timerRunning = false;
          b.timerEndAt = null;
        } else {
          const rem = b.remainingMs > 0 ? b.remainingMs : b.durationMinutes * 60000;
          b.timerRunning = true;
          b.timerEndAt = Date.now() + rem;
        }
        D.saveState(state);
        renderScheduleTab(root);
      });
    });

    root.querySelectorAll('.js-timer-reset').forEach((btn) => {
      btn.addEventListener('click', () => {
        const list = state.studentCustomSchedule[stuId] || [];
        const b = list.find((x) => x.id === btn.dataset.id);
        if (!b) return;
        b.timerRunning = false;
        b.timerEndAt = null;
        b.remainingMs = b.durationMinutes * 60000;
        D.saveState(state);
        renderScheduleTab(root);
      });
    });

    root.querySelectorAll('.js-block-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.studentCustomSchedule[stuId] = (state.studentCustomSchedule[stuId] || []).filter((x) => x.id !== btn.dataset.id);
        D.saveState(state);
        renderScheduleTab(root);
      });
    });

    bindAssistButtons(root);
  }

  // =========================================================================
  // TAB 5: ACHIEVEMENTS (Certificates & Awards)
  // =========================================================================

  function compressImageFile(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxW = 540;
          const scale = img.width > maxW ? maxW / img.width : 1;
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        };
        img.onerror = () => resolve('');
        img.src = reader.result;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }

  function renderAchievementsTab(root) {
    const isTeacher = state.currentUser.role === 'teacher';
    const profileId = isTeacher ? ui.achProfileId || getFocusedStudentId() : ui.achProfileId || state.currentUser.id;
    const profileStu = D.getStudentById(profileId) || D.STUDENTS[0];
    const items = state.achievements.filter((a) => a.studentId === profileStu.id);

    const canUploadToCurrentProfile = isTeacher || profileStu.id === state.currentUser.id;

    root.innerHTML = `
      <div class="section-header-bar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <label for="ach-profile-select" style="font-size:12px;color:var(--text-secondary);">Viewing Profile:</label>
          <select id="ach-profile-select" aria-label="Select student achievements profile">
            ${D.STUDENTS.map((s) => `<option value="${s.id}" ${s.id === profileStu.id ? 'selected' : ''}>${s.division} — ${esc(s.name)} (${s.id})</option>`).join('')}
          </select>
          ${!isTeacher && profileStu.id !== state.currentUser.id ? `<span class="badge badge-purple">Peer Profile (View Only)</span>` : ''}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${canUploadToCurrentProfile ? `<button type="button" class="btn btn-primary btn-sm" id="add-ach-btn">+ Upload Certificate / Award</button>` : ''}
          <button type="button" class="btn btn-assist btn-sm js-need-assist" data-tab="achievements">✦ Need an Assist?</button>
        </div>
      </div>

      <div class="grid-3">
        ${
          items.length === 0
            ? `<div class="card"><p style="color:var(--text-muted)">No certificates uploaded on ${esc(profileStu.name)}'s profile yet.</p></div>`
            : items
                .map((ach) => {
                  // Permission rules:
                  // Teacher: can edit/remove ONLY uploadedBy === 'teacher'
                  // Student: can edit/remove BOTH student and teacher uploads ONLY on their own profile
                  const canModify = isTeacher
                    ? ach.uploadedBy === 'teacher'
                    : profileStu.id === state.currentUser.id;

                  return `
                    <div class="ach-card">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                        <span class="badge badge-purple">${esc(ach.category)}</span>
                        <span class="badge ${ach.uploadedBy === 'teacher' ? 'badge-green' : 'badge-amber'}">
                          ${ach.uploadedBy === 'teacher' ? 'Faculty Verified Upload' : 'Student Upload'}
                        </span>
                      </div>
                      ${ach.imageDataUrl ? `<img src="${ach.imageDataUrl}" alt="${esc(ach.title)}" class="ach-preview-img" />` : ''}
                      <div>
                        <strong style="font-size:15px;">${esc(ach.title)}</strong>
                        <div style="font-size:12px;color:var(--purple-400);margin-top:2px;">${esc(ach.issuer)} • ${esc(ach.date)}</div>
                      </div>
                      <p style="font-size:12.5px;color:var(--text-secondary);flex:1;">${esc(ach.description)}</p>
                      <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--border-subtle);">
                        ${
                          canModify
                            ? `<div style="display:flex;gap:6px;">
                                <button type="button" class="btn btn-xs btn-ghost js-ach-edit" data-id="${ach.id}" aria-label="Edit certificate ${esc(ach.title)}">Edit</button>
                                <button type="button" class="btn btn-xs btn-outline-danger js-ach-del" data-id="${ach.id}" aria-label="Remove certificate ${esc(ach.title)}">Remove</button>
                               </div>`
                            : `<span style="font-size:11px;color:var(--text-muted);">${isTeacher ? 'Locked (Student Upload)' : 'View Only'}</span>`
                        }
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    `;

    document.getElementById('ach-profile-select').addEventListener('change', (e) => {
      ui.achProfileId = e.target.value;
      renderAchievementsTab(root);
    });

    const addBtn = document.getElementById('add-ach-btn');
    if (addBtn) {
      addBtn.addEventListener('click', () => openAchievementModal(null, profileStu.id, root));
    }

    root.querySelectorAll('.js-ach-edit').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ach = state.achievements.find((a) => a.id === btn.dataset.id);
        if (ach) openAchievementModal(ach, ach.studentId, root);
      });
    });

    root.querySelectorAll('.js-ach-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.achievements = state.achievements.filter((a) => a.id !== btn.dataset.id);
        D.saveState(state);
        showToast('Achievement Removed', 'Certificate entry removed from profile.', 'info');
        renderAchievementsTab(root);
      });
    });

    bindAssistButtons(root);
  }

  function openAchievementModal(existing, defaultStudentId, root) {
    const isTeacher = state.currentUser.role === 'teacher';
    const categories = ['Hackathon', 'Academic Award', 'Competition', 'Workshop', 'Seminar', 'Certification'];
    openModal(
      existing ? 'Edit Certificate / Award' : 'Upload Certificate / Award',
      `
      <form id="ach-form" class="form-stack">
        ${
          isTeacher && !existing
            ? `<div class="form-field">
                <label>Student Profile</label>
                <select name="studentId">
                  ${D.STUDENTS.map((s) => `<option value="${s.id}" ${s.id === defaultStudentId ? 'selected' : ''}>${s.division} — ${esc(s.name)}</option>`).join('')}
                </select>
               </div>`
            : `<input type="hidden" name="studentId" value="${existing ? existing.studentId : defaultStudentId}" />`
        }
        <div class="form-field">
          <label>Certificate / Award Title</label>
          <input type="text" name="title" required value="${esc(existing?.title || '')}" placeholder="e.g. National Robotics Hackathon Winner" />
        </div>
        <div class="form-field">
          <label>Category</label>
          <select name="category">
            ${categories.map((c) => `<option value="${c}" ${c === existing?.category ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Issuing Organization</label>
          <input type="text" name="issuer" required value="${esc(existing?.issuer || '')}" placeholder="e.g. IEEE / College Innovation Cell" />
        </div>
        <div class="form-field">
          <label>Award Date</label>
          <input type="date" name="date" required value="${existing?.date || new Date().toISOString().slice(0, 10)}" />
        </div>
        <div class="form-field">
          <label>Description &amp; Impact</label>
          <textarea name="description" rows="3" required placeholder="Describe what you built or earned...">${esc(existing?.description || '')}</textarea>
        </div>
        <div class="form-field">
          <label>Certificate Image (Optional)</label>
          <input type="file" name="imageFile" accept="image/*" />
        </div>
        <button type="submit" class="btn btn-primary">${existing ? 'Save Changes' : 'Upload Certificate'}</button>
      </form>
    `,
      (body) => {
        body.querySelector('#ach-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const file = e.target.imageFile.files[0];
          let imageDataUrl = existing?.imageDataUrl || '';
          if (file) {
            imageDataUrl = await compressImageFile(file);
          }

          if (existing) {
            existing.title = fd.get('title');
            existing.category = fd.get('category');
            existing.issuer = fd.get('issuer');
            existing.date = fd.get('date');
            existing.description = fd.get('description');
            existing.imageDataUrl = imageDataUrl;
          } else {
            const targetStuId = fd.get('studentId');
            state.achievements.unshift({
              id: `ach-${Date.now()}`,
              studentId: targetStuId,
              title: fd.get('title'),
              category: fd.get('category'),
              issuer: fd.get('issuer'),
              date: fd.get('date'),
              description: fd.get('description'),
              uploadedBy: isTeacher ? 'teacher' : 'student',
              imageDataUrl
            });
            ui.achProfileId = targetStuId;
          }

          D.saveState(state);
          closeModal();
          showToast('Achievement Saved', 'Profile updated with certificate details.', 'success');
          renderAchievementsTab(root);
        });
      }
    );
  }

  // =========================================================================
  // TAB 6: AI EDUASSISTANT + SLIDE-OVER "NEED AN ASSIST?" DRAWER
  // =========================================================================

  const DEFAULT_TAB_PROMPTS = {
    attendance: 'Analyze my attendance, calculate exact classes needed to reach 75%, and advise the smartest way to take 2 days leave without dropping below target.',
    performance: 'Analyze my CGPA, SGPA, and UT1–SEM2 scores. Identify my weakest subjects, recommend study material, and give me practice mock test questions.',
    schedule: 'Analyze my weekly timetable alongside my weak subjects and generate an adaptive self-study planner. Also tell me where I can fit extra activities.',
    achievements: 'Convert my uploaded certificates and awards into strong ATS resume / CV bullet points and LinkedIn highlights.',
    assistant: 'Prioritize my entire academic workload right now across attendance, exam performance, assignments, and schedule.'
  };

  function bindAssistButtons(root) {
    root.querySelectorAll('.js-need-assist').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab || 'assistant';
        openAssistDrawer(tab);
      });
    });
  }

  function renderChatMessages(container, messages, loadingText) {
    if (!container) return;
    container.innerHTML = messages
      .map((m) => {
        if (m.loading) {
          return `<div class="chat-msg ai">${esc(loadingText)}</div>`;
        }
        if (m.role === 'user') {
          return `<div class="chat-msg user">${esc(m.text)}</div>`;
        }
        return `
          <div class="chat-msg ai">
            ${renderMarkdownLite(m.text)}
            <span class="chat-source-tag">${esc(m.model || 'Eduassist')} • ${esc(m.source || 'local')}</span>
          </div>
        `;
      })
      .join('');
    container.scrollTop = container.scrollHeight;
  }

  async function openAssistDrawer(tab) {
    ui.drawerOpen = true;
    ui.drawerTab = tab;
    const drawer = document.getElementById('assist-drawer');
    drawer.classList.remove('hidden');
    document.getElementById('drawer-context-badge').textContent = `${tab.toUpperCase()} CONTEXT LIVE`;
    document.getElementById('drawer-input')?.focus();

    let prompt = DEFAULT_TAB_PROMPTS[tab] || DEFAULT_TAB_PROMPTS.assistant;
    if (state.currentUser.role === 'teacher' && tab === 'schedule') {
      prompt = `Analyze my faculty schedule (101) and ${ui.teacherDivision === 'ALL' ? 'CE' : ui.teacherDivision} students' schedule, prioritizing students' free slots first, to suggest the best extra-class times.`;
    }

    ui.drawerMessages = [{ role: 'user', text: prompt }, { role: 'ai', loading: true }];
    renderDrawerMessages();

    const res = await AI.askEduassistant({
      prompt,
      tab,
      history: [],
      state,
      currentUser: state.currentUser,
      focusStudentId: getFocusedStudentId(),
      focusDivision: ui.teacherDivision === 'ALL' ? 'CE' : ui.teacherDivision
    });

    ui.drawerMessages[ui.drawerMessages.length - 1] = {
      role: 'ai',
      text: res.reply,
      source: res.source,
      model: res.model,
      error: res.error || ''
    };
    if (res.error) {
      showToast('/api/assist Error', res.error, 'danger');
    }
    renderDrawerMessages();
  }

  function renderDrawerMessages() {
    renderChatMessages(
      document.getElementById('drawer-messages'),
      ui.drawerMessages,
      'Analyzing live academic telemetry...'
    );
  }

  function renderAssistantTab(root) {
    const isTeacher = state.currentUser.role === 'teacher';
    const hasOverrideKey = Boolean(D.getGeminiOverrideKey());

    if (ui.aiChatMessages.length === 0) {
      ui.aiChatMessages.push({
        role: 'ai',
        isWelcome: true,
        text: isTeacher
          ? `Hello **${D.TEACHER.name}**! I have live access to CE, ECE, and Mech attendance, UT1–SEM2 marks, timetables, and assignments. Pick a quick prompt below or ask anything.`
          : `Hi **${D.getStudentById(state.currentUser.id).name}**! I'm **Eduassistant**, synced with your live attendance, CGPA/SGPA, timetable, assignments, and certificates. How can I help you optimize today?`,
        model: 'Eduassist Ready',
        source: hasOverrideKey ? 'Local Gemini Key Ready' : '/api/assist + Smart Fallback'
      });
    }

    const quickPrompts = isTeacher
      ? [
          { label: 'Find Extra Class Slots (Student-First)', tab: 'schedule', prompt: 'Compare my schedule and CE division timetable to recommend free slots for an extra class, prioritizing student availability.' },
          { label: 'Identify At-Risk Students', tab: 'performance', prompt: 'Analyze all 3 divisions and list students at risk in CGPA or attendance with remediation steps.' },
          { label: 'Division Attendance Summary', tab: 'attendance', prompt: 'Summarize division attendance health and suggest immediate follow-ups.' }
        ]
      : [
          { label: 'Attendance & Leave Plan', tab: 'attendance', prompt: DEFAULT_TAB_PROMPTS.attendance },
          { label: 'Weak Subject Study & Mock Quiz', tab: 'performance', prompt: DEFAULT_TAB_PROMPTS.performance },
          { label: 'Adaptive Study Timetable', tab: 'schedule', prompt: DEFAULT_TAB_PROMPTS.schedule },
          { label: 'Generate CV Bullets', tab: 'achievements', prompt: DEFAULT_TAB_PROMPTS.achievements },
          { label: 'Prioritize Today’s Workload', tab: 'assistant', prompt: DEFAULT_TAB_PROMPTS.assistant }
        ];

    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Quick Academic Intelligence Prompts</h3>
          <span class="badge badge-purple">${hasOverrideKey ? 'Gemini Key Override Active' : 'Server /api/assist + Built-in Analyzer'}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${quickPrompts
            .map(
              (q, idx) =>
                `<button type="button" class="btn btn-assist btn-sm js-ai-quick" data-idx="${idx}">${esc(q.label)}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="card" style="display:flex;flex-direction:column;min-height:430px;">
        <div class="card-header">
          <h3>Eduassistant Conversation</h3>
          <button type="button" class="btn btn-xs btn-ghost" id="ai-clear-chat">Clear Chat</button>
        </div>
        <div id="ai-chat-feed" aria-live="polite" aria-label="Eduassistant conversation history" style="flex:1;overflow-y:auto;max-height:420px;display:flex;flex-direction:column;gap:12px;padding-right:4px;"></div>
        <form id="ai-main-form" style="display:flex;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle);">
          <label for="ai-main-input" class="sr-only">Ask Eduassistant a question</label>
          <input type="text" id="ai-main-input" aria-label="Ask Eduassistant a question" style="flex:1;" placeholder="Ask about attendance %, weak subjects, mock tests, schedule, or CV bullets..." required />
          <button type="submit" class="btn btn-primary" aria-label="Send message">Send</button>
        </form>
      </div>
    `;

    const feedEl = document.getElementById('ai-chat-feed');
    function paintFeed() {
      renderChatMessages(feedEl, ui.aiChatMessages, 'Thinking with live academic JSON context...');
    }
    paintFeed();

    async function sendMainPrompt(promptText, tabHint = 'assistant') {
      const priorHistory = ui.aiChatMessages.slice();
      ui.aiChatMessages.push({ role: 'user', text: promptText });
      ui.aiChatMessages.push({ role: 'ai', loading: true });
      paintFeed();

      const res = await AI.askEduassistant({
        prompt: promptText,
        tab: tabHint,
        history: priorHistory,
        state,
        currentUser: state.currentUser,
        focusStudentId: getFocusedStudentId(),
        focusDivision: ui.teacherDivision === 'ALL' ? 'CE' : ui.teacherDivision
      });

      ui.aiChatMessages[ui.aiChatMessages.length - 1] = {
        role: 'ai',
        text: res.reply,
        model: res.model,
        source: res.source,
        error: res.error || ''
      };
      if (res.error) {
        showToast('/api/assist Error', res.error, 'danger');
      }
      paintFeed();
    }

    root.querySelectorAll('.js-ai-quick').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = quickPrompts[Number(btn.dataset.idx)];
        if (q) sendMainPrompt(q.prompt, q.tab);
      });
    });

    document.getElementById('ai-clear-chat').addEventListener('click', () => {
      ui.aiChatMessages = [];
      renderAssistantTab(root);
    });

    document.getElementById('ai-main-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('ai-main-input');
      const txt = inp.value.trim();
      if (!txt) return;
      inp.value = '';
      sendMainPrompt(txt, 'assistant');
    });
  }

  // =========================================================================
  // GLOBAL SHELL WIRE-UP
  // =========================================================================

  function initGlobalEvents() {
    // Sidebar nav
    document.querySelectorAll('.nav-item').forEach((item) => {
      item.addEventListener('click', () => setActiveTab(item.dataset.tab));
    });

    // Mobile drawer menu
    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    mobileMenuBtn.addEventListener('click', () => {
      const isOpen = document.querySelector('.sidebar').classList.toggle('open');
      mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
    });

    // Teacher scope controls
    document.getElementById('scope-division').addEventListener('change', (e) => {
      ui.teacherDivision = e.target.value;
      renderTeacherScopeBar();
      renderActiveTab();
    });
    document.getElementById('scope-student').addEventListener('change', (e) => {
      ui.teacherStudentId = e.target.value;
      renderActiveTab();
    });

    // Notification dropdown
    const bellBtn = document.getElementById('notif-bell-btn');
    const dropdown = document.getElementById('notif-dropdown');
    bellBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = dropdown.classList.toggle('hidden');
      bellBtn.setAttribute('aria-expanded', String(!isHidden));
      renderNotificationsBadge();
    });
    document.addEventListener('click', (e) => {
      if (!dropdown.contains(e.target) && e.target !== bellBtn) {
        dropdown.classList.add('hidden');
        bellBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeModal();
        dropdown.classList.add('hidden');
        bellBtn.setAttribute('aria-expanded', 'false');
        if (ui.drawerOpen) {
          ui.drawerOpen = false;
          document.getElementById('assist-drawer').classList.add('hidden');
        }
      }
    });

    document.getElementById('notif-read-all').addEventListener('click', () => {
      state.notifications.forEach((n) => {
        if (isNotificationForCurrentUser(n)) n.read = true;
      });
      D.saveState(state);
      renderNotificationsBadge();
    });

    document.getElementById('notif-clear-all').addEventListener('click', () => {
      state.notifications = state.notifications.filter((n) => !isNotificationForCurrentUser(n));
      D.saveState(state);
      renderNotificationsBadge();
    });

    // Slide-over Drawer
    document.getElementById('close-drawer-btn').addEventListener('click', () => {
      ui.drawerOpen = false;
      document.getElementById('assist-drawer').classList.add('hidden');
    });

    document.getElementById('drawer-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = document.getElementById('drawer-input');
      const txt = inp.value.trim();
      if (!txt) return;
      inp.value = '';
      const priorHistory = ui.drawerMessages.slice();
      ui.drawerMessages.push({ role: 'user', text: txt });
      ui.drawerMessages.push({ role: 'ai', loading: true });
      renderDrawerMessages();

      const res = await AI.askEduassistant({
        prompt: txt,
        tab: ui.drawerTab,
        history: priorHistory,
        state,
        currentUser: state.currentUser,
        focusStudentId: getFocusedStudentId(),
        focusDivision: ui.teacherDivision === 'ALL' ? 'CE' : ui.teacherDivision
      });

      ui.drawerMessages[ui.drawerMessages.length - 1] = {
        role: 'ai',
        text: res.reply,
        source: res.source,
        model: res.model,
        error: res.error || ''
      };
      if (res.error) {
        showToast('/api/assist Error', res.error, 'danger');
      }
      renderDrawerMessages();
    });

    // Modal close
    document.getElementById('modal-close-btn').addEventListener('click', closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    // Settings / Optional Gemini Key Modal
    document.getElementById('open-settings-btn').addEventListener('click', () => {
      const existingKey = D.getGeminiOverrideKey();
      openModal(
        'AI Integration & Browser Key Override',
        `
        <form id="settings-form" class="form-stack">
          <p style="font-size:12.5px;color:var(--text-secondary);">
            By default, Eduassist calls <code>/api/assist</code> on Vercel (which securely reads <code>process.env.GEMINI_API_KEY</code>) and falls back automatically to the built-in Smart Analyzer if offline or unconfigured.
          </p>
          <div class="form-field">
            <label>Optional Backup Gemini API Key (Saved ONLY in Browser localStorage)</label>
            <input type="password" name="apiKey" value="${esc(existingKey)}" placeholder="AIza... (optional)" autocomplete="off" />
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-ghost" id="clear-api-key-btn">Clear Saved Key</button>
            <button type="submit" class="btn btn-primary">Save Key</button>
          </div>
        </form>
      `,
        (body) => {
          body.querySelector('#clear-api-key-btn').addEventListener('click', () => {
            D.setGeminiOverrideKey('');
            closeModal();
            showToast('Key Cleared', 'Using /api/assist or built-in Smart Analyzer.', 'info');
            renderActiveTab();
          });
          body.querySelector('#settings-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const val = new FormData(e.target).get('apiKey');
            D.setGeminiOverrideKey(val);
            closeModal();
            showToast('Settings Saved', val ? 'Backup Gemini key saved in localStorage.' : 'Key cleared.', 'success');
            renderActiveTab();
          });
        }
      );
    });

    // Reset Demo Data
    document.getElementById('reset-demo-btn').addEventListener('click', () => {
      const curUser = loadTabSession();
      state = D.resetState();
      state.currentUser = curUser;
      ui.aiChatMessages = [];
      showToast('Demo Reset', 'All sample data restored to initial state.', 'info');
      runBackgroundChecks();
      renderActiveTab();
    });

    // Cross-tab synchronization: reload shared localStorage data while preserving per-tab sessionStorage login
    global.addEventListener('storage', (e) => {
      if (e.key && e.key !== 'eduassist_state_v1') return;
      const tabUser = loadTabSession();
      const prevNotifIds = new Set((state.notifications || []).map((n) => n.id));
      state = D.loadState();
      state.currentUser = tabUser;

      if (!state.currentUser) return;

      // Surface any brand-new notifications created in another tab (e.g., Teacher -> Student)
      const incomingNotifs = (state.notifications || []).filter(
        (n) => !prevNotifIds.has(n.id) && !n.read && isNotificationForCurrentUser(n)
      );
      incomingNotifs.slice(0, 3).forEach((n) => {
        showToast(n.title, n.message, n.type || 'info');
      });

      renderNotificationsBadge();
      renderTeacherScopeBar();
      renderActiveTab();
    });

    // Logout
    document.getElementById('logout-btn').addEventListener('click', logout);

    // Live 1-second timer readout updater + 15-second background due-date check
    setInterval(() => {
      if (!state.currentUser) return;
      if (state.currentUser.role === 'student' && ui.activeTab === 'schedule') {
        const blocks = state.studentCustomSchedule[state.currentUser.id] || [];
        let expiredAny = false;
        blocks.forEach((b) => {
          if (b.timerRunning && b.timerEndAt) {
            const rem = b.timerEndAt - Date.now();
            const el = document.querySelector(`[data-timer-id="${b.id}"]`);
            if (el) el.textContent = formatCountdown(rem);
            if (rem <= 0) expiredAny = true;
          }
        });
        if (expiredAny) runBackgroundChecks();
      }
    }, 1000);

    setInterval(runBackgroundChecks, 15000);
  }

  // Boot
  document.addEventListener('DOMContentLoaded', () => {
    initLoginView();
    initGlobalEvents();
    if (state.currentUser) {
      if (state.currentUser.role === 'student') {
        ui.achProfileId = state.currentUser.id;
      }
      enterApp();
    }
  });
})(window);
