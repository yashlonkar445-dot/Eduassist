/**
 * Eduassist Data Store, Seed Generator, & Academic Calculations
 * Persists all state to browser localStorage with zero external DB required.
 */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'eduassist_state_v1';
  const GEMINI_KEY_STORAGE = 'eduassist_gemini_api_key';

  const SUBJECTS = [
    { id: 'math', name: 'Mathematics', short: 'MATH', color: '#a855f7' },
    { id: 'ee', name: 'Electrical Eng', short: 'EE', color: '#8b5cf6' },
    { id: 'ep', name: 'Eng Physics', short: 'EP', color: '#c084fc' },
    { id: 'clang', name: 'C Language', short: 'C-LANG', color: '#7c3aed' },
    { id: 'eg', name: 'Eng Graphics', short: 'EG', color: '#6366f1' }
  ];

  const EXAMS = [
    { id: 'UT1', name: 'UT 1', maxMarks: 25, sem: 1 },
    { id: 'UT2', name: 'UT 2', maxMarks: 25, sem: 1 },
    { id: 'SEM1', name: 'SEM 1', maxMarks: 50, sem: 1 },
    { id: 'UT3', name: 'UT 3', maxMarks: 25, sem: 2 },
    { id: 'UT4', name: 'UT 4', maxMarks: 25, sem: 2 },
    { id: 'SEM2', name: 'SEM 2', maxMarks: 50, sem: 2 }
  ];

  const DIVISIONS = ['CE', 'ECE', 'Mech'];
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const TIME_SLOTS = [
    '09:00 - 10:00',
    '10:00 - 11:00',
    '11:00 - 11:30',
    '11:30 - 12:30',
    '12:30 - 13:30',
    '13:30 - 14:30',
    '14:30 - 15:30'
  ];

  const TEACHER = {
    id: '101',
    name: 'Prof. Rajesh Kulkarni',
    role: 'teacher',
    department: 'First Year Engineering (CE / ECE / Mech)'
  };

  const STUDENTS = [
    { id: '10001', name: 'Aarav Mehta', division: 'CE', profileTag: 'Topper' },
    { id: '10002', name: 'Priya Nair', division: 'CE', profileTag: 'Needs Support' },
    { id: '20001', name: 'Rohan Verma', division: 'ECE', profileTag: 'Average' },
    { id: '20002', name: 'Sneha Iyer', division: 'ECE', profileTag: 'At-Risk' },
    { id: '30001', name: 'Kabir Sharma', division: 'Mech', profileTag: 'Above Average' },
    { id: '30002', name: 'Ananya Deshmukh', division: 'Mech', profileTag: 'Passing / Mixed' }
  ];

  function hoursFromNow(hours) {
    return new Date(Date.now() + hours * 3600 * 1000).toISOString();
  }

  function daysAgoIso(days, hour = 10, minute = 15) {
    const d = new Date(Date.now() - days * 86400 * 1000);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  }

  function createSeedMarks() {
    // Realistic varied scores: UT max 25, SEM max 50
    return {
      '10001': {
        // Aarav Mehta (CE) - Topper (~9.2 CGPA)
        math: { UT1: 24, UT2: 23, SEM1: 47, UT3: 24, UT4: 25, SEM2: 48 },
        ee: { UT1: 22, UT2: 21, SEM1: 44, UT3: 23, UT4: 22, SEM2: 45 },
        ep: { UT1: 23, UT2: 24, SEM1: 45, UT3: 22, UT4: 24, SEM2: 46 },
        clang: { UT1: 25, UT2: 24, SEM1: 48, UT3: 25, UT4: 24, SEM2: 49 },
        eg: { UT1: 21, UT2: 22, SEM1: 42, UT3: 23, UT4: 22, SEM2: 44 }
      },
      '10002': {
        // Priya Nair (CE) - Struggling in Math & EE (~5.1 CGPA)
        math: { UT1: 8, UT2: 7, SEM1: 16, UT3: 9, UT4: 8, SEM2: 17 },
        ee: { UT1: 9, UT2: 10, SEM1: 18, UT3: 8, UT4: 9, SEM2: 19 },
        ep: { UT1: 14, UT2: 13, SEM1: 27, UT3: 15, UT4: 14, SEM2: 28 },
        clang: { UT1: 16, UT2: 17, SEM1: 31, UT3: 15, UT4: 16, SEM2: 32 },
        eg: { UT1: 15, UT2: 14, SEM1: 29, UT3: 16, UT4: 15, SEM2: 30 }
      },
      '20001': {
        // Rohan Verma (ECE) - Average (~7.3 CGPA)
        math: { UT1: 17, UT2: 18, SEM1: 34, UT3: 16, UT4: 18, SEM2: 35 },
        ee: { UT1: 19, UT2: 18, SEM1: 37, UT3: 20, UT4: 19, SEM2: 38 },
        ep: { UT1: 15, UT2: 16, SEM1: 31, UT3: 16, UT4: 15, SEM2: 32 },
        clang: { UT1: 20, UT2: 19, SEM1: 39, UT3: 21, UT4: 20, SEM2: 40 },
        eg: { UT1: 16, UT2: 15, SEM1: 30, UT3: 17, UT4: 16, SEM2: 31 }
      },
      '20002': {
        // Sneha Iyer (ECE) - Failing in EP & C Language (~4.5 CGPA)
        math: { UT1: 11, UT2: 12, SEM1: 23, UT3: 12, UT4: 11, SEM2: 22 },
        ee: { UT1: 12, UT2: 11, SEM1: 22, UT3: 10, UT4: 12, SEM2: 24 },
        ep: { UT1: 6, UT2: 7, SEM1: 14, UT3: 8, UT4: 7, SEM2: 15 },
        clang: { UT1: 7, UT2: 6, SEM1: 13, UT3: 8, UT4: 9, SEM2: 16 },
        eg: { UT1: 14, UT2: 13, SEM1: 26, UT3: 13, UT4: 14, SEM2: 27 }
      },
      '30001': {
        // Kabir Sharma (Mech) - Above Average (~8.4 CGPA)
        math: { UT1: 20, UT2: 21, SEM1: 41, UT3: 22, UT4: 21, SEM2: 42 },
        ee: { UT1: 18, UT2: 19, SEM1: 36, UT3: 19, UT4: 20, SEM2: 38 },
        ep: { UT1: 21, UT2: 20, SEM1: 42, UT3: 22, UT4: 21, SEM2: 43 },
        clang: { UT1: 19, UT2: 18, SEM1: 38, UT3: 20, UT4: 19, SEM2: 39 },
        eg: { UT1: 24, UT2: 23, SEM1: 46, UT3: 24, UT4: 24, SEM2: 47 }
      },
      '30002': {
        // Ananya Deshmukh (Mech) - Passing / Mixed (~6.3 CGPA)
        math: { UT1: 14, UT2: 13, SEM1: 26, UT3: 15, UT4: 14, SEM2: 28 },
        ee: { UT1: 12, UT2: 13, SEM1: 24, UT3: 11, UT4: 12, SEM2: 23 },
        ep: { UT1: 15, UT2: 16, SEM1: 31, UT3: 14, UT4: 15, SEM2: 30 },
        clang: { UT1: 13, UT2: 12, SEM1: 25, UT3: 14, UT4: 13, SEM2: 27 },
        eg: { UT1: 19, UT2: 18, SEM1: 37, UT3: 20, UT4: 19, SEM2: 38 }
      }
    };
  }

  function createSeedAttendance() {
    // 6 sessions per subject (30 sessions per student across recent weeks + today)
    // Student rates: 10001 (~90%), 10002 (~60%), 20001 (~77%), 20002 (~53%), 30001 (~87%), 30002 (~70%)
    const patterns = {
      '10001': [true, true, true, true, true, false],
      '10002': [true, false, true, false, true, false],
      '20001': [true, true, false, true, true, false],
      '20002': [false, true, false, true, false, false],
      '30001': [true, true, true, true, false, true],
      '30002': [true, false, true, true, false, false]
    };

    const sessions = [];
    const dayOffsets = [26, 20, 14, 8, 3, 0]; // spans ~4 weeks for weekly & monthly charts

    DIVISIONS.forEach((div, divIdx) => {
      SUBJECTS.forEach((subj, subjIdx) => {
        dayOffsets.forEach((ago, sIdx) => {
          const sessionId = `att-${div}-${subj.id}-${sIdx + 1}`;
          const dateObj = new Date(Date.now() - ago * 86400 * 1000);
          const dateStr = dateObj.toISOString().slice(0, 10);
          const hour = 9 + ((subjIdx + divIdx) % 5);
          const records = {};

          STUDENTS.filter((s) => s.division === div).forEach((stu) => {
            // Make today's session (ago === 0) unmarked by default for live demo tapping!
            if (ago === 0 && sIdx === 5) {
              records[stu.id] = { marked: false, markedAt: null };
            } else {
              const pat = patterns[stu.id];
              const isPresent = pat[(sIdx + subjIdx) % pat.length];
              records[stu.id] = {
                marked: isPresent,
                markedAt: isPresent ? daysAgoIso(ago, hour, 45) : null
              };
            }
          });

          sessions.push({
            id: sessionId,
            division: div,
            subjectId: subj.id,
            topic: `${subj.name} — Lecture ${sIdx + 1}`,
            date: dateStr,
            slot: TIME_SLOTS[(subjIdx + sIdx) % 2 === 0 ? subjIdx % 5 : (subjIdx + 1) % 6],
            records
          });
        });
      });
    });

    return sessions;
  }

  function createSeedSchedules() {
    // Complete weekly schedules (Mon-Sat x 7 time slots) for CE, ECE, Mech, and Teacher (101)
    const ce = {
      Mon: ['Mathematics', 'Electrical Eng', 'Break', 'C Language', 'Eng Physics', 'Library', 'Self Study'],
      Tue: ['Eng Physics', 'Mathematics', 'Break', 'Eng Graphics', 'Electrical Eng', 'C Language', 'Self Study'],
      Wed: ['C Language', 'Eng Graphics', 'Break', 'Mathematics', 'Library', 'Electrical Eng', 'Self Study'],
      Thu: ['Electrical Eng', 'Eng Physics', 'Break', 'C Language', 'Mathematics', 'Eng Graphics', 'Library'],
      Fri: ['Mathematics', 'C Language', 'Break', 'Eng Physics', 'Eng Graphics', 'Self Study', 'Electrical Eng'],
      Sat: ['Eng Graphics', 'Self Study', 'Break', 'Mathematics', 'Library', 'Free / Club', 'Free / Club']
    };

    const ece = {
      Mon: ['Electrical Eng', 'Eng Physics', 'Break', 'Mathematics', 'C Language', 'Self Study', 'Library'],
      Tue: ['C Language', 'Electrical Eng', 'Break', 'Mathematics', 'Eng Graphics', 'Library', 'Self Study'],
      Wed: ['Eng Physics', 'Mathematics', 'Break', 'Electrical Eng', 'C Language', 'Eng Graphics', 'Self Study'],
      Thu: ['Mathematics', 'C Language', 'Break', 'Eng Graphics', 'Library', 'Eng Physics', 'Electrical Eng'],
      Fri: ['Eng Graphics', 'Eng Physics', 'Break', 'Electrical Eng', 'Mathematics', 'C Language', 'Self Study'],
      Sat: ['Library', 'Mathematics', 'Break', 'Self Study', 'Electrical Eng', 'Free / Club', 'Free / Club']
    };

    const mech = {
      Mon: ['Eng Graphics', 'Mathematics', 'Break', 'Eng Physics', 'Library', 'Electrical Eng', 'Self Study'],
      Tue: ['Mathematics', 'Eng Graphics', 'Break', 'C Language', 'Eng Physics', 'Self Study', 'Electrical Eng'],
      Wed: ['Electrical Eng', 'Eng Physics', 'Break', 'Eng Graphics', 'Mathematics', 'Library', 'C Language'],
      Thu: ['C Language', 'Mathematics', 'Break', 'Electrical Eng', 'Eng Graphics', 'Self Study', 'Library'],
      Fri: ['Eng Physics', 'Electrical Eng', 'Break', 'Mathematics', 'C Language', 'Eng Graphics', 'Self Study'],
      Sat: ['Self Study', 'Eng Graphics', 'Break', 'Library', 'Eng Physics', 'Free / Club', 'Free / Club']
    };

    // Teacher (101) schedule derived without overlaps so free slots exist cleanly
    const teacher = {
      Mon: ['CE: Mathematics', 'ECE: Eng Physics', 'Break', 'CE: C Language', 'ECE: C Language', 'Free Slot', 'Mech: Self Study Review'],
      Tue: ['CE: Eng Physics', 'ECE: Electrical Eng', 'Break', 'Mech: C Language', 'CE: Electrical Eng', 'Free Slot', 'Office Hours'],
      Wed: ['ECE: Eng Physics', 'CE: Eng Graphics', 'Break', 'Mech: Eng Graphics', 'Free Slot', 'CE: Electrical Eng', 'Mech: C Language'],
      Thu: ['CE: Electrical Eng', 'Mech: Mathematics', 'Break', 'ECE: Eng Graphics', 'CE: Mathematics', 'Free Slot', 'ECE: Electrical Eng'],
      Fri: ['ECE: Eng Graphics', 'Mech: Electrical Eng', 'Break', 'CE: Eng Physics', 'Mech: C Language', 'Free Slot', 'CE: Electrical Eng'],
      Sat: ['CE: Eng Graphics', 'ECE: Mathematics', 'Break', 'Free Slot', 'Mech: Eng Physics', 'Office Hours', 'Free Slot']
    };

    const mapGrid = (raw) => {
      const out = {};
      DAYS.forEach((day) => {
        out[day] = TIME_SLOTS.map((time, idx) => ({
          slotIndex: idx,
          time,
          label: raw[day][idx],
          note: ''
        }));
      });
      return out;
    };

    return {
      divisions: {
        CE: mapGrid(ce),
        ECE: mapGrid(ece),
        Mech: mapGrid(mech)
      },
      teacher: mapGrid(teacher)
    };
  }

  function createSeedAssignments() {
    // 2-3 assignments per subject across all 3 divisions, varied due dates & statuses
    const templates = [
      {
        subjectId: 'math',
        title: 'Matrices & Eigenvalues Problem Set',
        description: 'Solve problems 1–15 from Module 2 on Cayley-Hamilton theorem and diagonalization.',
        dueHours: -18 // overdue -> teacher can manually remind
      },
      {
        subjectId: 'math',
        title: 'Fourier Series Convergence Lab',
        description: 'Submit derivations for half-range sine and cosine expansions.',
        dueHours: 10 // triggers 24h and 12h auto alert!
      },
      {
        subjectId: 'ee',
        title: 'Thevenin & Norton Circuit Analysis',
        description: 'Complete nodal and mesh calculations for the 5 benchmark DC networks.',
        dueHours: 20 // triggers 24h auto alert
      },
      {
        subjectId: 'ee',
        title: 'AC Phasor & Resonance Worksheet',
        description: 'Plot RLC series resonance curves and compute Q-factor.',
        dueHours: 52
      },
      {
        subjectId: 'ep',
        title: 'Interference & Thin Film Numericals',
        description: 'Newton rings & wedge-shaped film thickness derivations with 6 numericals.',
        dueHours: -6 // overdue
      },
      {
        subjectId: 'ep',
        title: 'Quantum Tunneling & Laser Optics Brief',
        description: 'Explain Ruby vs He-Ne laser pumping mechanisms with energy diagrams.',
        dueHours: 0.75 // < 1h -> triggers 24h, 12h, 1h alerts!
      },
      {
        subjectId: 'clang',
        title: 'Pointers & Dynamic Memory Allocation',
        description: 'Write C programs implementing linked list insert/delete using malloc and free.',
        dueHours: 36
      },
      {
        subjectId: 'clang',
        title: 'Recursion & File Handling Mini-Project',
        description: 'Create a student record CLI using structs and binary file I/O in C.',
        dueHours: -30 // overdue
      },
      {
        subjectId: 'clang',
        title: '2D Arrays & Matrix Multiplication',
        description: 'Implement modular functions in C for transpose and sparse check.',
        dueHours: 72
      },
      {
        subjectId: 'eg',
        title: 'Orthographic Projections Sheet #3',
        description: 'Draw front, top, and side views in first-angle projection.',
        dueHours: 8 // triggers 24h & 12h alerts
      },
      {
        subjectId: 'eg',
        title: 'Isometric View of Machine Bracket',
        description: 'Construct isometric scale drawing with hidden line conventions.',
        dueHours: 96
      }
    ];

    const assignments = [];
    DIVISIONS.forEach((div) => {
      const divStudents = STUDENTS.filter((s) => s.division === div);
      templates.forEach((tpl, idx) => {
        const studentStatus = {};
        divStudents.forEach((stu, sIdx) => {
          // Create rich mix of submitted+checked, submitted+unchecked, pending, overdue
          const isTopStudent = stu.id === '10001' || stu.id === '30001';
          let status = 'pending';
          let checked = false;
          let submittedAt = null;

          if (isTopStudent && idx % 3 !== 2) {
            status = 'submitted';
            checked = idx % 2 === 0;
            submittedAt = daysAgoIso(1, 16, 20);
          } else if (!isTopStudent && idx % 4 === 0) {
            status = 'submitted';
            checked = sIdx === 0 && idx === 0;
            submittedAt = daysAgoIso(2, 11, 10);
          } else if (idx === 10) {
            status = 'submitted';
            checked = false;
            submittedAt = daysAgoIso(0, 8, 15);
          }

          studentStatus[stu.id] = {
            status,
            checked,
            submittedAt,
            studentSelfDone: false, // private student checklist flag (not visible to teacher)
            autoAlertsSent: { h24: false, h12: false, h1: false },
            lastTeacherReminderAt: null
          };
        });

        assignments.push({
          id: `asg-${div}-${idx + 1}`,
          division: div,
          subjectId: tpl.subjectId,
          title: tpl.title,
          description: tpl.description,
          dueAt: hoursFromNow(tpl.dueHours),
          createdAt: daysAgoIso(4, 9, 0),
          createdBy: TEACHER.id,
          studentStatus
        });
      });
    });

    return assignments;
  }

  function createSeedAchievements() {
    return [
      {
        id: 'ach-1',
        studentId: '10001',
        title: 'Smart Campus Hackathon — 1st Place',
        category: 'Hackathon',
        issuer: 'IEEE Student Chapter',
        date: '2026-10-14',
        description: 'Built an embedded C energy monitor prototype using microcontroller telemetry.',
        uploadedBy: 'student',
        imageDataUrl: ''
      },
      {
        id: 'ach-2',
        studentId: '10001',
        title: 'Academic Excellence Merit Citation',
        category: 'Academic Award',
        issuer: 'Department of First Year Engineering',
        date: '2026-11-02',
        description: 'Awarded for securing top rank in CE division in SEM 1 assessments.',
        uploadedBy: 'teacher',
        imageDataUrl: ''
      },
      {
        id: 'ach-3',
        studentId: '10002',
        title: 'Circuit Debugging Workshop Completion',
        category: 'Workshop',
        issuer: 'Robotics & Electronics Club',
        date: '2026-09-22',
        description: 'Completed 12-hour hands-on breadboard and multimeter diagnostics bootcamp.',
        uploadedBy: 'student',
        imageDataUrl: ''
      },
      {
        id: 'ach-4',
        studentId: '20001',
        title: 'National C Coding Sprint — Top 10%',
        category: 'Competition',
        issuer: 'CodeCraft Intercollegiate',
        date: '2026-10-28',
        description: 'Ranked among top 10% participants solving pointer & memory challenges.',
        uploadedBy: 'teacher',
        imageDataUrl: ''
      },
      {
        id: 'ach-5',
        studentId: '20002',
        title: 'Laser Optics Seminar Poster Presenter',
        category: 'Seminar',
        issuer: 'Physics Society',
        date: '2026-11-12',
        description: 'Presented visual poster on fiber-optic signal attenuation.',
        uploadedBy: 'student',
        imageDataUrl: ''
      },
      {
        id: 'ach-6',
        studentId: '30001',
        title: 'CAD & Engineering Graphics Design Winner',
        category: 'Competition',
        issuer: 'MechDesign Guild',
        date: '2026-10-19',
        description: 'First prize in isometric assembly drafting under 60-minute constraint.',
        uploadedBy: 'teacher',
        imageDataUrl: ''
      },
      {
        id: 'ach-7',
        studentId: '30002',
        title: 'Green Energy Ideathon Finalist',
        category: 'Ideathon',
        issuer: 'Campus Innovation Cell',
        date: '2026-11-08',
        description: 'Designed solar thermal collector concept for hostel water heating.',
        uploadedBy: 'student',
        imageDataUrl: ''
      }
    ];
  }

  function createInitialState() {
    return {
      version: 1,
      currentUser: null, // { role: 'student'|'teacher', id: '10001'|'101' }
      marks: createSeedMarks(),
      attendanceSessions: createSeedAttendance(),
      schedules: createSeedSchedules(),
      studentCustomSchedule: {}, // { [studentId]: [ { id, day, time, title, notes, durationMinutes, timerEndAt, timerRunning } ] }
      assignments: createSeedAssignments(),
      achievements: createSeedAchievements(),
      notifications: [
        {
          id: 'notif-welcome',
          targetRole: 'all',
          targetId: 'all',
          title: 'Welcome to Eduassist',
          message: 'Live academic telemetry, attendance tracking, and Gemini-powered AI guidance are ready.',
          type: 'info',
          createdAt: new Date().toISOString(),
          read: false
        }
      ]
    };
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = createInitialState();
        saveState(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.marks || !parsed.attendanceSessions) {
        const fresh = createInitialState();
        saveState(fresh);
        return fresh;
      }
      return parsed;
    } catch (e) {
      const fresh = createInitialState();
      saveState(fresh);
      return fresh;
    }
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('localStorage quota warning:', e);
    }
  }

  function resetState() {
    const fresh = createInitialState();
    saveState(fresh);
    return fresh;
  }

  // --- Academic Calculations ---

  function getStudentById(id) {
    return STUDENTS.find((s) => s.id === id) || null;
  }

  function getStudentsByDivision(division) {
    if (!division || division === 'ALL') return STUDENTS;
    return STUDENTS.filter((s) => s.division === division);
  }

  function getSubjectMeta(subjectId) {
    return SUBJECTS.find((s) => s.id === subjectId) || SUBJECTS[0];
  }

  function computeSubjectPerformance(state, studentId, subjectId) {
    const stuMarks = state.marks[studentId]?.[subjectId] || {};
    let totalScored = 0;
    let totalMax = 0;
    let sem1Scored = 0;
    let sem1Max = 0;
    let sem2Scored = 0;
    let sem2Max = 0;

    EXAMS.forEach((exam) => {
      const val = Number(stuMarks[exam.id] ?? 0);
      totalScored += val;
      totalMax += exam.maxMarks;
      if (exam.sem === 1) {
        sem1Scored += val;
        sem1Max += exam.maxMarks;
      } else {
        sem2Scored += val;
        sem2Max += exam.maxMarks;
      }
    });

    const pct = totalMax > 0 ? (totalScored / totalMax) * 100 : 0;
    const sem1Pct = sem1Max > 0 ? (sem1Scored / sem1Max) * 100 : 0;
    const sem2Pct = sem2Max > 0 ? (sem2Scored / sem2Max) * 100 : 0;
    const passed = pct >= 40;
    // "Work needed" metric (0 to 100%): higher if percentage is low
    const workNeeded = Math.max(0, Math.min(100, Math.round(100 - pct)));

    return {
      subjectId,
      subjectName: getSubjectMeta(subjectId).name,
      totalScored,
      totalMax,
      pct: Math.round(pct * 10) / 10,
      sem1Pct: Math.round(sem1Pct * 10) / 10,
      sem2Pct: Math.round(sem2Pct * 10) / 10,
      gradePoint: Math.round((pct / 10) * 100) / 100,
      passed,
      workNeeded,
      exams: stuMarks
    };
  }

  function computeStudentAcademics(state, studentId) {
    const subjects = SUBJECTS.map((s) => computeSubjectPerformance(state, studentId, s.id));
    const avgPct = subjects.reduce((acc, s) => acc + s.pct, 0) / subjects.length;
    const sem1Avg = subjects.reduce((acc, s) => acc + s.sem1Pct, 0) / subjects.length;
    const sem2Avg = subjects.reduce((acc, s) => acc + s.sem2Pct, 0) / subjects.length;

    const cgpa = Math.round((avgPct / 10) * 100) / 100;
    const sgpaSem1 = Math.round((sem1Avg / 10) * 100) / 100;
    const sgpa = Math.round((sem2Avg / 10) * 100) / 100; // current active SGPA (SEM2)
    const passedCount = subjects.filter((s) => s.passed).length;

    return {
      cgpa,
      sgpa,
      sgpaSem1,
      avgPct: Math.round(avgPct * 10) / 10,
      passedCount,
      failedCount: subjects.length - passedCount,
      subjects
    };
  }

  function computeStudentAttendance(state, studentId) {
    const stu = getStudentById(studentId);
    if (!stu) return null;

    const divSessions = state.attendanceSessions.filter((s) => s.division === stu.division);
    let totalClasses = 0;
    let presentCount = 0;

    const bySubject = {};
    SUBJECTS.forEach((s) => {
      bySubject[s.id] = {
        subjectId: s.id,
        subjectName: s.name,
        total: 0,
        present: 0,
        absent: 0,
        pct: 0,
        sessions: []
      };
    });

    divSessions.forEach((session) => {
      const rec = session.records[studentId] || { marked: false, markedAt: null };
      const subjBucket = bySubject[session.subjectId];
      if (!subjBucket) return;

      totalClasses += 1;
      subjBucket.total += 1;
      if (rec.marked) {
        presentCount += 1;
        subjBucket.present += 1;
      } else {
        subjBucket.absent += 1;
      }

      subjBucket.sessions.push({
        sessionId: session.id,
        topic: session.topic,
        date: session.date,
        slot: session.slot,
        marked: Boolean(rec.marked),
        markedAt: rec.markedAt
      });
    });

    Object.values(bySubject).forEach((b) => {
      b.pct = b.total > 0 ? Math.round((b.present / b.total) * 1000) / 10 : 0;
      b.sessions.sort((a, b2) => (a.date < b2.date ? 1 : -1));
    });

    const absentCount = totalClasses - presentCount;
    const overallPct = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 1000) / 10 : 0;

    return {
      studentId,
      division: stu.division,
      totalClasses,
      presentCount,
      absentCount,
      overallPct,
      bySubject
    };
  }

  function computeStudentAssignmentsSummary(state, studentId) {
    const stu = getStudentById(studentId);
    if (!stu) return null;

    const divAsgs = state.assignments.filter((a) => a.division === stu.division);
    let submittedChecked = 0;
    let submittedUnchecked = 0;
    let pendingCount = 0;
    let overdueCount = 0;
    const now = Date.now();

    const items = divAsgs.map((a) => {
      const st = a.studentStatus[studentId] || {
        status: 'pending',
        checked: false,
        submittedAt: null,
        studentSelfDone: false,
        autoAlertsSent: { h24: false, h12: false, h1: false },
        lastTeacherReminderAt: null
      };
      const isOverdue = st.status === 'pending' && new Date(a.dueAt).getTime() < now;
      if (st.status === 'submitted') {
        if (st.checked) submittedChecked += 1;
        else submittedUnchecked += 1;
      } else {
        pendingCount += 1;
        if (isOverdue) overdueCount += 1;
      }
      return {
        ...a,
        stuState: st,
        isOverdue
      };
    });

    return {
      total: items.length,
      submittedTotal: submittedChecked + submittedUnchecked,
      submittedChecked,
      submittedUnchecked,
      pendingCount,
      overdueCount,
      items
    };
  }

  /**
   * Continuous color gradient from Red -> Amber -> Bright Green
   * for CGPA / SGPA (0..10 scale) or percentage (0..100 scale)
   */
  function getGradeColor(gpa10) {
    const clamped = Math.max(0, Math.min(10, Number(gpa10) || 0));
    if (clamped >= 8.5) return '#22ff66'; // very bright green
    if (clamped >= 7.5) return '#4ade80'; // bright green
    if (clamped >= 6.5) return '#a3e635'; // yellow-green
    if (clamped >= 5.5) return '#facc15'; // amber-yellow
    if (clamped >= 4.5) return '#fb923c'; // orange
    return '#ef4444'; // red
  }

  function getGradeGradientCss(gpa10) {
    const clamped = Math.max(0, Math.min(10, Number(gpa10) || 0));
    if (clamped >= 8.5) return 'linear-gradient(135deg, #22ff66, #10b981)';
    if (clamped >= 7.0) return 'linear-gradient(135deg, #4ade80, #a3e635)';
    if (clamped >= 5.5) return 'linear-gradient(135deg, #facc15, #fb923c)';
    return 'linear-gradient(135deg, #f87171, #dc2626)';
  }

  function getWorkNeededColor(workPct) {
    if (workPct >= 55) return '#ef4444'; // high work needed -> red
    if (workPct >= 35) return '#f59e0b'; // moderate -> amber
    return '#22c55e'; // low work needed -> green
  }

  function getGeminiOverrideKey() {
    try {
      return global.localStorage.getItem(GEMINI_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  }

  function setGeminiOverrideKey(key) {
    try {
      if (key && key.trim()) {
        global.localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
      } else {
        global.localStorage.removeItem(GEMINI_KEY_STORAGE);
      }
    } catch {
      // ignore
    }
  }

  global.EduAssistData = {
    SUBJECTS,
    EXAMS,
    DIVISIONS,
    DAYS,
    TIME_SLOTS,
    TEACHER,
    STUDENTS,
    loadState,
    saveState,
    resetState,
    getStudentById,
    getStudentsByDivision,
    getSubjectMeta,
    computeSubjectPerformance,
    computeStudentAcademics,
    computeStudentAttendance,
    computeStudentAssignmentsSummary,
    getGradeColor,
    getGradeGradientCss,
    getWorkNeededColor,
    getGeminiOverrideKey,
    setGeminiOverrideKey
  };
})(window);
