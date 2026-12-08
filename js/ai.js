/**
 * Eduassistant AI Client & Smart Rule-Based Fallback Engine
 * 1. Serializes live student/teacher JSON context.
 * 2. Calls Vercel /api/assist endpoint (using server GEMINI_API_KEY).
 * 3. Optional user-supplied localStorage Gemini API key override if server key unavailable.
 * 4. Built-in rule-based Smart Analyzer fallback when offline or unconfigured.
 */

(function (global) {
  'use strict';

  const DIRECT_GEMINI_URL =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent';

  function serializeContext(state, currentUser, focusStudentId, focusDivision) {
    const D = global.EduAssistData;

    if (currentUser.role === 'teacher') {
      const targetDiv = focusDivision || 'CE';
      const targetStuId =
        focusStudentId || D.getStudentsByDivision(targetDiv)[0]?.id || D.STUDENTS[0].id;

      const divisionSummaries = D.DIVISIONS.map((div) => {
        const stus = D.getStudentsByDivision(div);
        const acad = stus.map((s) => ({
          id: s.id,
          name: s.name,
          ...D.computeStudentAcademics(state, s.id),
          attendance: D.computeStudentAttendance(state, s.id)
        }));
        const avgCgpa =
          Math.round((acad.reduce((a, b) => a + b.cgpa, 0) / acad.length) * 100) / 100;
        const avgAtt =
          Math.round((acad.reduce((a, b) => a + b.attendance.overallPct, 0) / acad.length) * 10) / 10;
        return { division: div, avgCgpa, avgAttendancePct: avgAtt, students: acad };
      });

      return {
        role: 'teacher',
        teacher: D.TEACHER,
        focusedDivision: targetDiv,
        focusedStudentId: targetStuId,
        teacherSchedule: state.schedules.teacher,
        divisionSchedules: state.schedules.divisions,
        divisionSummaries,
        pendingAssignmentsCount: state.assignments.filter((a) =>
          Object.values(a.studentStatus).some((st) => st.status === 'pending')
        ).length
      };
    }

    const stuId = currentUser.id;
    const stu = D.getStudentById(stuId);
    const academics = D.computeStudentAcademics(state, stuId);
    const attendance = D.computeStudentAttendance(state, stuId);
    const assignments = D.computeStudentAssignmentsSummary(state, stuId);
    const achievements = state.achievements.filter((a) => a.studentId === stuId);

    return {
      role: 'student',
      student: stu,
      academics,
      attendance: {
        overallPct: attendance.overallPct,
        totalClasses: attendance.totalClasses,
        presentCount: attendance.presentCount,
        absentCount: attendance.absentCount,
        subjects: Object.values(attendance.bySubject).map((s) => ({
          subjectId: s.subjectId,
          subjectName: s.subjectName,
          present: s.present,
          absent: s.absent,
          total: s.total,
          pct: s.pct
        }))
      },
      schedule: state.schedules.divisions[stu.division],
      customBlocks: state.studentCustomSchedule[stuId] || [],
      assignments: {
        total: assignments.total,
        submittedChecked: assignments.submittedChecked,
        submittedUnchecked: assignments.submittedUnchecked,
        pendingCount: assignments.pendingCount,
        overdueCount: assignments.overdueCount,
        urgentPending: assignments.items
          .filter((i) => i.stuState.status === 'pending')
          .map((i) => ({
            title: i.title,
            subject: D.getSubjectMeta(i.subjectId).name,
            dueAt: i.dueAt,
            isOverdue: i.isOverdue
          }))
      },
      achievements
    };
  }

  // --- Built-in Rule-Based Smart Analyzer ---

  const STUDY_BANK = {
    math: {
      topics: ['Eigenvalues & Cayley-Hamilton Theorem', 'Fourier Series Half-Range Expansions', 'Partial Differential Equations'],
      resources: 'Focus on standard step-by-step matrix reduction drills and 10 solved Fourier numericals/day.',
      quiz: [
        'Q1 (UT Level): Find the eigenvalues of A = [[4, 1], [2, 3]] and verify Cayley-Hamilton theorem.',
        'Q2 (SEM Level): Expand f(x) = x^2 in (-π, π) as a Fourier series and deduce sum(1/n^2) = π^2/6.',
        'Q3 (Quick Check): What is the trace and determinant relation to eigenvalues of an n×n matrix?'
      ]
    },
    ee: {
      topics: ['Thevenin & Norton Equivalents', 'AC RLC Series Resonance & Q-Factor', 'Three-Phase Star-Delta Power'],
      resources: 'Practice KVL/KCL sign conventions on 2-loop networks before moving to phasor diagrams.',
      quiz: [
        'Q1 (UT Level): A series RLC circuit has R=10Ω, L=0.1H, C=100µF. Calculate resonant frequency and bandwidth.',
        'Q2 (SEM Level): Find Thevenin voltage Vth and Rth across load resistor RL in a 2-source bridge circuit.',
        'Q3 (Quick Check): At resonance in a series RLC circuit, what is the phase angle between V and I?'
      ]
    },
    ep: {
      topics: ['Thin-Film Interference & Newton Rings', 'Fraunhofer Diffraction Grating', 'Laser Pumping & Fiber Optics'],
      resources: 'Memorize path-difference conditions (2µt cos r) and solve 5 numericals per optics chapter.',
      quiz: [
        'Q1 (UT Level): In Newton rings, diameter of 10th dark ring is 0.50 cm with λ=5893Å. Find radius of curvature R.',
        'Q2 (SEM Level): Compare spontaneous vs stimulated emission and derive Einstein A & B relation.',
        'Q3 (Quick Check): Why is the central spot in Newton rings dark in reflected light?'
      ]
    },
    clang: {
      topics: ['Pointers & Pointer Arithmetic', 'Dynamic Memory (malloc/calloc/free)', 'Recursion & Struct File I/O'],
      resources: 'Dry-run pointer memory diagrams by hand and implement linked list + file I/O from scratch.',
      quiz: [
        'Q1 (UT Level): Trace output of int a[]={10,20,30}; int *p=a; printf("%d %d", *p++, *(p+1));',
        'Q2 (SEM Level): Write a C function using recursion and dynamic allocation to reverse a singly linked list.',
        'Q3 (Quick Check): What happens if you dereference a dangling pointer after calling free(ptr)?'
      ]
    },
    eg: {
      topics: ['First-Angle Orthographic Projections', 'Projection of Solids & Section Planes', 'Isometric Scale Construction'],
      resources: 'Standardize XY reference line alignment and double-check hidden dashed lines before darkening.',
      quiz: [
        'Q1 (UT Level): Differentiate first-angle vs third-angle projection symbol and quadrant placement.',
        'Q2 (SEM Level): Draw orthographic front, top, and left-hand side views of a stepped L-bracket.',
        'Q3 (Quick Check): What is the exact ratio of isometric length to true length?'
      ]
    }
  };

  function analyzeAttendance(prompt, context) {
    if (context.role === 'teacher') {
      const div = context.divisionSummaries.find((d) => d.division === context.focusedDivision) || context.divisionSummaries[0];
      const atRisk = div.students.filter((s) => s.attendance.overallPct < 75);
      return [
        `### Attendance Diagnostic — ${div.division} Division`,
        `- **Division Average Attendance:** ${div.avgAttendancePct}%`,
        atRisk.length
          ? `- **At-Risk Students (< 75%):** ${atRisk.map((s) => `${s.name} (${s.attendance.overallPct}%)`).join(', ')}`
          : `- **All students in ${div.division}** are currently at or above the 75% requirement.`,
        `- **Action Plan:** Prioritize marking today's unmarked (red) sessions and alert at-risk students before UT/SEM eligibility lock.`
      ].join('\n');
    }

    const att = context.attendance;
    const matchTarget = prompt.match(/(\d{2,3})\s*%/);
    const targetPct = matchTarget ? Math.min(95, Math.max(50, Number(matchTarget[1]))) : 75;
    const target = targetPct / 100;

    const matchLeave = prompt.match(/(\d+)\s*(?:day|days|class|classes|leave)/i);
    const desiredSkip = matchLeave ? Number(matchLeave[1]) : null;

    const P = att.presentCount;
    const T = att.totalClasses;

    let statusLine = '';
    if (att.overallPct < targetPct) {
      const needed = Math.ceil((target * T - P) / (1 - target));
      statusLine = `- **Classes Needed for ${targetPct}%:** You must attend the next **${Math.max(1, needed)} consecutive classes** without missing any (bringing you to ${P + needed}/${T + needed} = ${Math.round(((P + needed) / (T + needed)) * 1000) / 10}%).`;
    } else {
      const safeSkips = Math.floor((P - target * T) / target);
      statusLine = `- **Safe Leave Buffer (${targetPct}% rule):** You are safely above ${targetPct}%! You can miss up to **${Math.max(0, safeSkips)} classes** and still remain ≥ ${targetPct}%.`;
    }

    const riskySubjects = [...att.subjects].sort((a, b) => a.pct - b.pct);
    const safestSubjects = [...att.subjects].sort((a, b) => b.pct - a.pct);

    const lines = [
      `### Attendance Strategy for ${context.student.name} (${att.overallPct}%)`,
      `- **Current Standing:** ${P} Present / ${att.absentCount} Absent out of ${T} total lectures.`,
      statusLine,
      `- **Highest-Risk Subject:** **${riskySubjects[0].subjectName}** (${riskySubjects[0].pct}% — ${riskySubjects[0].present}/${riskySubjects[0].total}). Do NOT miss this lecture.`,
      `- **Safest Buffer Subject:** **${safestSubjects[0].subjectName}** (${safestSubjects[0].pct}% — ${safestSubjects[0].present}/${safestSubjects[0].total}).`
    ];

    if (desiredSkip && desiredSkip > 0) {
      const afterSkipPct = Math.round((P / (T + desiredSkip)) * 1000) / 10;
      lines.push(
        `- **Leave Impact (${desiredSkip} classes):** Skipping ${desiredSkip} upcoming classes drops overall attendance to **${afterSkipPct}%**.`
      );
      if (afterSkipPct < targetPct) {
        const recoverAfter = Math.ceil((target * (T + desiredSkip) - P) / (1 - target));
        lines.push(
          `  - *Smart Leave Tip:* If you take that leave, choose days weighted toward **${safestSubjects[0].subjectName}**, then attend **${recoverAfter} straight classes** afterward to recover ${targetPct}%.`
        );
      } else {
        lines.push(
          `  - *Smart Leave Tip:* Take leave on days without **${riskySubjects[0].subjectName}** labs/lectures to keep every individual subject healthy.`
        );
      }
    } else {
      lines.push(
        `- **Smart Leave Guidance:** Avoid taking full consecutive days off when **${riskySubjects[0].subjectName}** or **${riskySubjects[1].subjectName}** are scheduled in the morning slots.`
      );
    }

    return lines.join('\n');
  }

  function analyzePerformance(prompt, context) {
    if (context.role === 'teacher') {
      const div = context.divisionSummaries.find((d) => d.division === context.focusedDivision) || context.divisionSummaries[0];
      const sorted = [...div.students].sort((a, b) => a.cgpa - b.cgpa);
      const weakest = sorted[0];
      const weakSubj = [...weakest.subjects].sort((a, b) => a.pct - b.pct)[0];
      return [
        `### Performance Analysis — ${div.division} Division`,
        `- **Division Average CGPA:** ${div.avgCgpa} / 10`,
        `- **Priority Student:** **${weakest.name}** (CGPA ${weakest.cgpa}, SGPA ${weakest.sgpa}) — lowest in **${weakSubj.subjectName}** (${weakSubj.pct}%).`,
        `- **Recommended Remediation:** Schedule a targeted doubt-clearing session in **${weakSubj.subjectName}** covering ${STUDY_BANK[weakSubj.subjectId].topics[0]}.`
      ].join('\n');
    }

    const ac = context.academics;
    const sortedSubj = [...ac.subjects].sort((a, b) => a.pct - b.pct);
    const weak1 = sortedSubj[0];
    const weak2 = sortedSubj[1];
    const bank1 = STUDY_BANK[weak1.subjectId];
    const bank2 = STUDY_BANK[weak2.subjectId];

    // Find lowest single exam in weak1
    const examEntries = Object.entries(weak1.exams || {}).map(([k, v]) => {
      const max = k.startsWith('SEM') ? 50 : 25;
      return { id: k, score: v, max, pct: (v / max) * 100 };
    });
    examEntries.sort((a, b) => a.pct - b.pct);
    const worstExam = examEntries[0];

    return [
      `### Academic & Exam Diagnostic for ${context.student.name}`,
      `- **CGPA:** ${ac.cgpa} | **Current SGPA (SEM2):** ${ac.sgpa} (SEM1: ${ac.sgpaSem1}) | **Passed:** ${ac.passedCount}/5 Subjects`,
      `- **#1 Priority Subject:** **${weak1.subjectName}** (${weak1.pct}% overall — lowest paper: ${worstExam.id} with ${worstExam.score}/${worstExam.max}). Work needed: **${weak1.workNeeded}%**.`,
      `- **#2 Focus Subject:** **${weak2.subjectName}** (${weak2.pct}% overall). Work needed: **${weak2.workNeeded}%**.`,
      ``,
      `#### Targeted Study Material & Action Plan`,
      `- **${weak1.subjectName}:** Master *${bank1.topics.join(', ')}*. ${bank1.resources}`,
      `- **${weak2.subjectName}:** Review *${bank2.topics[0]}* and *${bank2.topics[1]}*. ${bank2.resources}`,
      ``,
      `#### Mock Test & Practice Questions (${weak1.subjectName})`,
      ...bank1.quiz.map((q) => `- ${q}`)
    ].join('\n');
  }

  function analyzeSchedule(prompt, context) {
    const D = global.EduAssistData;

    if (context.role === 'teacher') {
      const div = context.focusedDivision || 'CE';
      const tSched = context.teacherSchedule;
      const dSched = context.divisionSchedules[div];
      const matches = [];

      D.DAYS.forEach((day) => {
        (tSched[day] || []).forEach((tSlot, idx) => {
          const dSlot = dSched[day]?.[idx];
          if (!dSlot) return;
          const teacherFree = /free|office/i.test(tSlot.label);
          const studentFree = /free|self study|library/i.test(dSlot.label);
          if (studentFree && teacherFree) {
            matches.push({ day, time: tSlot.time, studentSlot: dSlot.label, priority: 1 });
          } else if (studentFree) {
            matches.push({ day, time: tSlot.time, studentSlot: dSlot.label, priority: 2 });
          }
        });
      });

      const best = matches.filter((m) => m.priority === 1).slice(0, 4);
      const secondary = matches.filter((m) => m.priority === 2).slice(0, 3);

      return [
        `### Smart Extra-Class Slot Finder (${div} Division — Student-First Priority)`,
        best.length
          ? `**Optimal Mutual Free Slots (Both ${div} Students & Teacher Available):**`
          : `**Student-First Free Slots in ${div}:**`,
        ...(best.length ? best : secondary).map(
          (m) => `- **${m.day} (${m.time}):** ${div} currently has *${m.studentSlot}* (${m.priority === 1 ? 'Teacher is Free — Zero Conflict!' : 'Requires swapping teacher slot'})`
        ),
        `- **Recommendation:** Pick **${(best[0] || secondary[0] || { day: 'Sat', time: '13:30 - 14:30' }).day} ${(best[0] || secondary[0] || { time: '13:30 - 14:30' }).time}** to host the extra class without disrupting core lectures or Break.`
      ].join('\n');
    }

    const sched = context.schedule;
    const sortedSubj = [...context.academics.subjects].sort((a, b) => a.pct - b.pct);
    const weak1 = sortedSubj[0];
    const weak2 = sortedSubj[1];
    const weak3 = sortedSubj[2];

    const openSlots = [];
    D.DAYS.forEach((day) => {
      (sched[day] || []).forEach((slot) => {
        if (/self study|library|free/i.test(slot.label)) {
          openSlots.push(`${day} ${slot.time} (${slot.label})`);
        }
      });
    });

    const activityMatch = prompt.match(/(?:fit|add|schedule|manage|include)\s+([a-zA-Z0-9\s]{3,30})/i);
    const customActivity = activityMatch ? activityMatch[1].trim() : null;

    const lines = [
      `### Adaptive Weekly Study Planner for ${context.student.name}`,
      `- **Performance Alignment:** Prioritizing **${weak1.subjectName}** (${weak1.pct}%), **${weak2.subjectName}** (${weak2.pct}%), and **${weak3.subjectName}** (${weak3.pct}%).`,
      `- **Recommended Timetable Allocation:**`,
      `  - **${openSlots[0] || 'Mon 14:30 - 15:30'}:** Deep problem-solving in **${weak1.subjectName}** (50 min Pomodoro + 10 min recall).`,
      `  - **${openSlots[1] || 'Tue 14:30 - 15:30'}:** Concept review & past UT papers for **${weak2.subjectName}**.`,
      `  - **${openSlots[2] || 'Wed 12:30 - 13:30'}:** Library reference session for **${weak1.subjectName}** & pending assignments.`,
      `  - **${openSlots[3] || 'Thu 14:30 - 15:30'}:** Practice drills for **${weak3.subjectName}**.`
    ];

    if (customActivity) {
      lines.push(
        `- **Activity Integration ("${customActivity}"):** Best slot is **${openSlots[openSlots.length - 1] || 'Sat 13:30 - 14:30'}** or **${openSlots[openSlots.length - 2] || 'Sat 14:30 - 15:30'}** so your core weekday recovery blocks stay intact. Use the **Customize** button above to add it with a reminder timer!`
      );
    } else {
      lines.push(
        `- **Tip:** Click **Customize** in Schedule to convert any *Self Study / Free* slot into a timed study block with live countdown reminders.`
      );
    }

    return lines.join('\n');
  }

  function analyzeAchievements(prompt, context) {
    if (context.role === 'teacher') {
      return [
        `### Career & CV Guidance (Faculty View)`,
        `- Encourage students to pair every **Competition / Hackathon** certificate with measurable outcomes (rank, team size, tools used).`,
        `- Select any student profile and use **Need an Assist?** to generate personalized CV bullet points for their portfolio.`
      ].join('\n');
    }

    const items = context.achievements || [];
    if (!items.length) {
      return `### CV & Portfolio Builder\n- You haven't uploaded any certificates yet. Add your workshops, hackathons, or academic awards in **Achievements**, and I will convert them into ATS-ready resume bullets!`;
    }

    const bullets = items.map((a) => {
      return `- **${a.title}** (*${a.issuer}, ${a.date}*)\n  - *CV Bullet:* "Earned **${a.title}** (${a.category}) issued by ${a.issuer}; ${a.description.replace(/\.$/, '')}, demonstrating applied technical execution."`;
    });

    return [
      `### ATS Resume & CV Ready Bullets for ${context.student.name}`,
      `**Suggested Resume Section: Honors, Certifications & Extracurriculars**`,
      ...bullets,
      ``,
      `**LinkedIn / Portfolio Summary Tip:**`,
      `- Group technical awards (**${items[0].category}**) under *Projects & Achievements* and mention concrete skills (C programming, circuit analysis, CAD) in your headline.`
    ].join('\n');
  }

  function analyzeGeneral(prompt, context) {
    if (context.role === 'teacher') {
      const div = context.divisionSummaries.find((d) => d.division === context.focusedDivision) || context.divisionSummaries[0];
      return [
        `### Faculty Academic Overview (${div.division})`,
        `- **Division Avg CGPA:** ${div.avgCgpa} | **Avg Attendance:** ${div.avgAttendancePct}%`,
        `- **Open Pending Student Submissions:** ${context.pendingAssignmentsCount} across all divisions.`,
        `- Ask me to: *find free extra-class slots*, *identify at-risk students*, or *summarize division marks*.`
      ].join('\n');
    }

    const urgent = (context.assignments?.urgentPending || []).slice(0, 3);
    const weak = [...context.academics.subjects].sort((a, b) => a.pct - b.pct)[0];
    return [
      `### Adaptive Workload Briefing — ${context.student.name}`,
      `- **Attendance:** ${context.attendance.overallPct}% (${context.attendance.overallPct >= 75 ? 'Safe' : 'Below 75% Target — Attend next classes'})`,
      `- **Academic Focus:** CGPA **${context.academics.cgpa}** — Highest improvement impact in **${weak.subjectName}** (${weak.pct}%).`,
      `- **Urgent Pending Assignments (${context.assignments.pendingCount} total, ${context.assignments.overdueCount} overdue):**`,
      ...(urgent.length
        ? urgent.map((u) => `  - **${u.title}** (${u.subject}) — ${u.isOverdue ? 'OVERDUE' : 'Due ' + new Date(u.dueAt).toLocaleString()}`)
        : ['  - All assignments submitted!']),
      `- **Recommended Next Action:** Complete overdue work first, then dedicate today's Self Study block to **${weak.subjectName}**.`
    ].join('\n');
  }

  function runLocalAnalyzer(tab, prompt, context) {
    const lower = (prompt || '').toLowerCase();
    let effectiveTab = tab;
    if (tab === 'assistant') {
      if (/attend|leave|bunk|75%|absent|present/.test(lower)) effectiveTab = 'attendance';
      else if (/cgpa|sgpa|mark|exam|score|weak|quiz|mock|study|ut1|sem/.test(lower)) effectiveTab = 'performance';
      else if (/sched|timetable|slot|extra class|planner|gym|club|time/.test(lower)) effectiveTab = 'schedule';
      else if (/cert|award|cv|resume|achiev|linkedin/.test(lower)) effectiveTab = 'achievements';
    }

    switch (effectiveTab) {
      case 'attendance':
        return analyzeAttendance(prompt, context);
      case 'performance':
        return analyzePerformance(prompt, context);
      case 'schedule':
        return analyzeSchedule(prompt, context);
      case 'achievements':
        return analyzeAchievements(prompt, context);
      default:
        return analyzeGeneral(prompt, context);
    }
  }

  async function callDirectGemini(overrideKey, prompt, tab, role, context) {
    const userMessage = `Active Role: ${role}\nSection: ${tab}\nLive Academic Context JSON:\n${JSON.stringify(context)}\n\nUser Prompt: ${prompt}`;
    const res = await fetch(DIRECT_GEMINI_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': overrideKey
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: userMessage }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 1024 }
      })
    });
    if (!res.ok) throw new Error(`Gemini direct error (${res.status})`);
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    if (!reply) throw new Error('Empty Gemini response');
    return { reply, source: 'gemini-local-key', model: 'gemini-3.8-flash' };
  }

  async function askEduassistant({ prompt, tab, state, currentUser, focusStudentId, focusDivision }) {
    const context = serializeContext(state, currentUser, focusStudentId, focusDivision);

    // 1. Try Vercel Serverless Endpoint /api/assist (only when served over HTTP/HTTPS)
    if (global.location && /^https?:/.test(global.location.protocol)) {
      try {
        const resp = await fetch('/api/assist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            tab,
            role: currentUser.role,
            context
          })
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.reply) {
            return {
              reply: data.reply,
              source: data.source || 'gemini-server',
              model: data.model || 'gemini-3.8-flash'
            };
          }
        }
      } catch {
        // Fall through to optional backup key or built-in smart analyzer
      }
    }

    // 2. Check optional backup Gemini key saved in localStorage
    const overrideKey = global.EduAssistData.getGeminiOverrideKey();
    if (overrideKey) {
      try {
        return await callDirectGemini(overrideKey, prompt, tab, currentUser.role, context);
      } catch {
        // Fall back to rule-based smart analyzer
      }
    }

    // 3. Automatic Smart Rule-Based Analyzer Fallback
    return {
      reply: runLocalAnalyzer(tab, prompt, context),
      source: 'smart-analyzer-fallback',
      model: 'Eduassist Local Engine'
    };
  }

  global.EduAssistAI = {
    serializeContext,
    askEduassistant,
    runLocalAnalyzer
  };
})(window);
