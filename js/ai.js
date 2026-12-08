/**
 * Eduassistant AI Client & Context-Aware Multi-Turn Analyzer
 * 1. Serializes live student/teacher JSON context + conversation history.
 * 2. Calls Vercel /api/assist endpoint (using server process.env.GEMINI_API_KEY).
 * 3. Optional user-supplied localStorage Gemini API key override if server key unavailable.
 * 4. Built-in multi-turn Smart Analyzer fallback with rotating mock tests & worked solutions.
 */

(function (global) {
  'use strict';

  const DIRECT_GEMINI_URL =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';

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

  // --- Rich Multi-Set Study & Mock Test Bank (with Worked Solutions) ---

  const STUDY_BANK = {
    math: {
      name: 'Mathematics',
      topics: ['Eigenvalues & Cayley-Hamilton Theorem', 'Fourier Series Half-Range Expansions', 'Partial Differential Equations'],
      resources: 'Practice step-by-step matrix reduction drills and 10 solved Fourier numericals/day.',
      sets: [
        [
          {
            q: 'Q1 (UT Level): Find the eigenvalues of A = [[4, 1], [2, 3]] and verify the trace-sum property.',
            a: 'Characteristic equation: det(A - λI) = (4 - λ)(3 - λ) - 2 = λ² - 7λ + 10 = (λ - 5)(λ - 2) = 0. Eigenvalues: **λ₁ = 5, λ₂ = 2**. Trace(A) = 4 + 3 = 7 = 5 + 2, and det(A) = 12 - 2 = 10 = 5 × 2.'
          },
          {
            q: 'Q2 (SEM Level): Expand f(x) = x² in (-π, π) as a Fourier series and deduce Σ(1/n²) = π²/6.',
            a: 'Since x² is even, bₙ = 0. a₀ = (2/π)∫₀^π x² dx = 2π²/3, so a₀/2 = π²/3. Integrating by parts gives aₙ = 4(-1)ⁿ/n². Thus x² = π²/3 + 4Σ [(-1)ⁿ cos(nx)]/n². Setting x = π gives π² = π²/3 + 4Σ(1/n²) ⇒ **Σ(1/n²) = π²/6**.'
          },
          {
            q: 'Q3 (Quick Check): If a 3×3 matrix has eigenvalues 2, -1, and 4, what are its trace and determinant?',
            a: 'Trace = sum of eigenvalues = 2 + (-1) + 4 = **5**. Determinant = product of eigenvalues = 2 × (-1) × 4 = **-8**.'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): State Cayley-Hamilton theorem and use it to express A² for A = [[1, 2], [3, 4]].',
            a: 'Every square matrix satisfies its own characteristic equation. For A = [[1,2],[3,4]], char. eq. is λ² - 5λ - 2 = 0 ⇒ **A² = 5A + 2I** = [[7, 10], [15, 22]].'
          },
          {
            q: 'Q2 (SEM Level): Find the half-range sine series for f(x) = x on (0, π).',
            a: 'bₙ = (2/π)∫₀^π x sin(nx) dx = (2/π)[-x cos(nx)/n + sin(nx)/n²]₀^π = **2(-1)ⁿ⁺¹ / n**. Series: f(x) = 2[sin(x) - sin(2x)/2 + sin(3x)/3 - ...].'
          },
          {
            q: 'Q3 (Quick Check): Solve the PDE ∂²z/∂x∂y = 0 by direct integration.',
            a: 'Integrating w.r.t. y gives ∂z/∂x = f(x). Integrating w.r.t. x gives **z(x, y) = F(x) + G(y)**, where F and G are arbitrary functions.'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): Check whether the vectors v₁=(1,2,3), v₂=(2,4,6), v₃=(0,1,1) are linearly independent.',
            a: 'Since v₂ = 2v₁, the determinant of the matrix formed by v₁, v₂, v₃ is 0. Therefore they are **linearly dependent** (rank = 2).'
          },
          {
            q: 'Q2 (SEM Level): Find the Laplace transform of f(t) = e⁻³ᵗ cos(4t).',
            a: 'Using L{cos(at)} = s/(s²+a²) and first shifting theorem (s → s + 3): **L{e⁻³ᵗ cos(4t)} = (s + 3) / ((s + 3)² + 16)**.'
          },
          {
            q: 'Q3 (Quick Check): What is the rank of a 4×4 identity matrix?',
            a: 'All 4 rows/columns are linearly independent and det(I₄) = 1 ≠ 0, so rank = **4**.'
          }
        ]
      ]
    },
    ee: {
      name: 'Electrical Eng',
      topics: ['Thevenin & Norton Equivalents', 'AC RLC Series Resonance & Q-Factor', 'Three-Phase Star-Delta Power'],
      resources: 'Practice KVL/KCL sign conventions on 2-loop networks before moving to phasor diagrams.',
      sets: [
        [
          {
            q: 'Q1 (UT Level): A series RLC circuit has R = 10Ω, L = 0.1H, C = 100µF. Calculate resonant frequency (Hz) and Q-factor.',
            a: 'f₀ = 1 / (2π√(LC)) = 1 / (2π√(0.1 × 10⁻⁴)) = 1 / (2π × 10⁻²) ≈ **50.33 Hz**. Q = (1/R)√(L/C) = (1/10)√(0.1 / 10⁻⁴) = 0.1 × √1000 ≈ **3.16**.'
          },
          {
            q: 'Q2 (SEM Level): A 20V source feeds a 4Ω and 6Ω resistor divider. Find Vth and Rth across the 6Ω load terminals.',
            a: 'Open-circuit voltage across 6Ω: Vth = 20 × (6 / (4 + 6)) = **12 V**. Shorting 20V source puts 4Ω in parallel with 6Ω: Rth = (4 × 6) / (4 + 6) = **2.4 Ω**.'
          },
          {
            q: 'Q3 (Quick Check): At resonance in a series RLC circuit, what is the phase angle between V and I?',
            a: 'XL = XC, so net reactance X = 0 and impedance Z = R (purely resistive). Phase angle = **0°** (power factor = 1).'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): Convert a balanced Delta load of ZΔ = 12∠30° Ω per phase into an equivalent Star load.',
            a: 'For balanced loads, ZY = ZΔ / 3 = (12∠30°) / 3 = **4∠30° Ω** per phase.'
          },
          {
            q: 'Q2 (SEM Level): In a single-phase AC circuit, V = 230V (rms), I = 5A (rms) lagging by 60°. Find active power P and reactive power Q.',
            a: 'P = VI cosφ = 230 × 5 × cos(60°) = **575 W**. Q = VI sinφ = 230 × 5 × sin(60°) ≈ **995.9 VAR**.'
          },
          {
            q: 'Q3 (Quick Check): State the condition for maximum power transfer from a DC source with internal resistance Rth to load RL.',
            a: 'Maximum power transfers when **RL = Rth**, giving Pmax = Vth² / (4 Rth) at 50% efficiency.'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): A transformer has N₁ = 500 turns, N₂ = 100 turns, and V₁ = 220V. Find V₂ assuming an ideal transformer.',
            a: 'V₂ / V₁ = N₂ / N₁ ⇒ V₂ = 220 × (100 / 500) = **44 V**.'
          },
          {
            q: 'Q2 (SEM Level): Find the Norton current IN for a network with Vth = 18V and Rth = 6Ω.',
            a: 'IN = Vth / Rth = 18 / 6 = **3 A** in parallel with RN = Rth = **6 Ω**.'
          },
          {
            q: 'Q3 (Quick Check): Why is the core of a power transformer laminated?',
            a: 'Laminations break eddy-current paths and increase resistance, minimizing **eddy-current core losses**.'
          }
        ]
      ]
    },
    ep: {
      name: 'Eng Physics',
      topics: ['Thin-Film Interference & Newton Rings', 'Fraunhofer Diffraction Grating', 'Laser Pumping & Fiber Optics'],
      resources: 'Memorize path-difference conditions (2µt cos r) and solve 5 numericals per optics chapter.',
      sets: [
        [
          {
            q: 'Q1 (UT Level): In Newton rings, diameter of the 10th dark ring is 0.50 cm with λ = 5893 Å. Find radius of curvature R.',
            a: 'Dₙ² = 4nλR ⇒ R = D₁₀² / (4 × 10 × λ) = (0.50 × 10⁻²)² / (40 × 5.893 × 10⁻⁷) = 2.5×10⁻⁵ / 2.3572×10⁻⁵ ≈ **1.06 m**.'
          },
          {
            q: 'Q2 (SEM Level): Distinguish spontaneous vs stimulated emission and write the population inversion condition.',
            a: 'Spontaneous emission occurs randomly without external photon (incoherent). Stimulated emission is triggered by an incoming photon of hν = E₂ - E₁, producing an identical coherent, in-phase photon. Population inversion requires **N₂ > N₁** (achieved by pumping into a metastable state).'
          },
          {
            q: 'Q3 (Quick Check): Why is the central spot in Newton rings dark in reflected light?',
            a: 'At the point of contact t = 0, geometric path difference is 0, while reflection at the denser lower glass plate introduces a **λ/2 (π phase)** shift, causing destructive interference.'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): An optical fiber has core refractive index n₁ = 1.48 and cladding n₂ = 1.45. Find its Numerical Aperture (NA).',
            a: 'NA = √(n₁² - n₂²) = √(1.48² - 1.45²) = √(2.1904 - 2.1025) = √0.0879 ≈ **0.296**.'
          },
          {
            q: 'Q2 (SEM Level): A diffraction grating has 5000 lines/cm. Calculate the maximum order observable for λ = 6000 Å.',
            a: 'Grating element d = 1/5000 cm = 2 × 10⁻⁶ m. Maximum sinθ = 1 ⇒ nmax = d / λ = (2 × 10⁻⁶) / (6 × 10⁻⁷) = 3.33 ⇒ **nmax = 3**.'
          },
          {
            q: 'Q3 (Quick Check): What is the de Broglie wavelength of an electron accelerated through 100 V?',
            a: 'λ ≈ 12.27 / √V Å = 12.27 / √100 = **1.227 Å**.'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): Calculate the minimum thickness of a soap film (µ = 1.33) for constructive interference in reflected light of λ = 5320 Å at normal incidence.',
            a: 'For bright fringe in reflected light: 2µt = (2n - 1)λ/2. Minimum (n = 1): t = λ / (4µ) = 5320 Å / (4 × 1.33) = **1000 Å (100 nm)**.'
          },
          {
            q: 'Q2 (SEM Level): Explain why a 3-level laser (Ruby) needs higher pumping power than a 4-level laser (He-Ne).',
            a: 'In a 3-level laser, the lower laser level is the ground state, so >50% of atoms must be excited to achieve N₂ > N₁. In a 4-level laser, the lower laser level is an unpopulated excited state above ground, making population inversion much easier.'
          },
          {
            q: 'Q3 (Quick Check): What phenomenon allows light to stay confined inside an optical fiber core?',
            a: '**Total Internal Reflection (TIR)** occurring when n₁ > n₂ and incidence angle exceeds the critical angle θc.'
          }
        ]
      ]
    },
    clang: {
      name: 'C Language',
      topics: ['Pointers & Pointer Arithmetic', 'Dynamic Memory (malloc/calloc/free)', 'Recursion & Struct File I/O'],
      resources: 'Dry-run pointer memory diagrams by hand and implement linked list + file I/O from scratch.',
      sets: [
        [
          {
            q: 'Q1 (UT Level): Trace output of: int a[] = {10, 20, 30}; int *p = a; printf("%d %d", *p++, *(p+1)); (left-to-right)',
            a: 'Initially p points to a[0]=10. `*p++` evaluates to **10** and advances p to a[1]=20. Then `*(p+1)` reads a[2] = **30** (note: in standard C, argument evaluation order is unspecified, so avoid side effects on same pointer in one call!).'
          },
          {
            q: 'Q2 (SEM Level): Write a C function to reverse a singly linked list iteratively using three pointers.',
            a: '```c\nstruct Node* reverse(struct Node* head) {\n  struct Node *prev = NULL, *curr = head, *next = NULL;\n  while (curr != NULL) {\n    next = curr->next;\n    curr->next = prev;\n    prev = curr;\n    curr = next;\n  }\n  return prev;\n}\n```'
          },
          {
            q: 'Q3 (Quick Check): What happens if you dereference a pointer after calling free(ptr) without setting ptr = NULL?',
            a: 'It becomes a **dangling pointer** and dereferencing it causes **undefined behavior** (memory corruption or segmentation fault).'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): What is the key difference between malloc(n * sizeof(int)) and calloc(n, sizeof(int))?',
            a: '`malloc` allocates uninitialized memory (contains garbage values), whereas `calloc` allocates memory and **zero-initializes all bytes to 0**.'
          },
          {
            q: 'Q2 (SEM Level): Write a recursive C function to compute the GCD of two integers using Euclid’s algorithm.',
            a: '```c\nint gcd(int a, int b) {\n  return (b == 0) ? a : gcd(b, a % b);\n}\n```'
          },
          {
            q: 'Q3 (Quick Check): What is the difference between `struct` and `union` memory size in C?',
            a: 'A `struct` allocates separate memory equal to at least the sum of all members (+ padding), while a `union` shares memory equal to the size of its **largest member**.'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): Trace the output of: `int x = 5; printf("%d %d", x++, ++x);` — why is this dangerous in C?',
            a: 'Modifying `x` twice without a sequence point between function arguments invokes **Undefined Behavior (UB)** in C—compilers may output `5 7`, `6 7`, or another order.'
          },
          {
            q: 'Q2 (SEM Level): How do you dynamically allocate a 2D matrix of size R×C in C and free it cleanly?',
            a: 'Allocate `int **m = malloc(R * sizeof(int*));`, then loop `m[i] = malloc(C * sizeof(int));`. To free: first `free(m[i])` for each row `0..R-1`, then `free(m);`.'
          },
          {
            q: 'Q3 (Quick Check): Which mode in `fopen("data.bin", mode)` opens a binary file for appending?',
            a: '`ab` (or `ab+` for binary read and append).'
          }
        ]
      ]
    },
    eg: {
      name: 'Eng Graphics',
      topics: ['First-Angle Orthographic Projections', 'Projection of Solids & Section Planes', 'Isometric Scale Construction'],
      resources: 'Standardize XY reference line alignment and double-check hidden dashed lines before darkening.',
      sets: [
        [
          {
            q: 'Q1 (UT Level): Differentiate first-angle vs third-angle projection view placement relative to Front View (FV).',
            a: 'In **First-Angle** (ISO/Indian standard): Top View is drawn **below** FV, and Left-Hand Side View is drawn on the **right** of FV. In **Third-Angle**: Top View is **above** FV, and Left-Hand Side View is on the **left**.'
          },
          {
            q: 'Q2 (SEM Level): A square prism (base 30mm, axis 60mm) rests on HP with axis inclined at 45° to HP. Outline the two-stage projection steps.',
            a: 'Stage 1: Assume prism resting upright on HP (axis ⊥ HP) -> draw true square Top View and rectangular Front View. Stage 2: Tilt the Front View rectangle so axis makes 45° with XY, then project downward from new FV corners and horizontally from Stage-1 TV to obtain the final Top View.'
          },
          {
            q: 'Q3 (Quick Check): What is the exact ratio of isometric length to true length?',
            a: 'Isometric length / True length = **√2 / √3 ≈ 0.8165** (about 81.6%).'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): When a point P lies 25 mm above HP and 35 mm in front of VP, where do its Front View p′ and Top View p appear relative to XY?',
            a: 'Point P is in the 1st Quadrant: **p′ lies 25 mm above XY**, and **p lies 35 mm below XY**.'
          },
          {
            q: 'Q2 (SEM Level): What true shape is obtained when a right circular cone is cut by a section plane parallel to one of its end generators?',
            a: 'Cutting a cone parallel to a generator produces a **Parabola** (parallel to base = Circle; inclined to axis < generator angle = Ellipse; steeper than generator = Hyperbola).'
          },
          {
            q: 'Q3 (Quick Check): At what angles are the isometric axes drawn from the horizontal reference line?',
            a: 'The two horizontal isometric axes are drawn at **30°** on either side of the horizontal, and the vertical axis is at **90°** (120° apart from each other).'
          }
        ],
        [
          {
            q: 'Q1 (UT Level): Which line type in engineering drawing represents hidden edges vs center/axis lines?',
            a: 'Hidden edges use **short dashed thin lines**, while center/axis lines use **long-dash short-dash (chain) thin lines**.'
          },
          {
            q: 'Q2 (SEM Level): How do you construct an isometric view of a circle of diameter 50 mm on a vertical plane?',
            a: 'Enclose the circle in a 50×50 isometric rhombus (vertical at 90° and 30°), then apply the **four-center method** joining opposite obtuse corners to midpoints of opposite sides to draw 4 tangent circular arcs.'
          },
          {
            q: 'Q3 (Quick Check): What is the Representative Fraction (RF) when 1 cm on a drawing represents 2 meters in reality?',
            a: 'RF = 1 cm / 200 cm = **1 / 200** (1:200).'
          }
        ]
      ]
    }
  };

  function detectSubjectFromText(text) {
    const t = (text || '').toLowerCase();
    if (/math|calculus|matrix|matrices|eigen|fourier|laplace|pde/.test(t)) return 'math';
    if (/electrical|\bee\b|thevenin|norton|rlc|circuit|phasor|transformer/.test(t)) return 'ee';
    if (/physics|\bep\b|optics|newton ring|laser|quantum|fiber|diffraction/.test(t)) return 'ep';
    if (/c lang|c programming|\bc\b|pointer|malloc|calloc|linked list|recursion|struct/.test(t)) return 'clang';
    if (/graphic|\beg\b|orthographic|isometric|projection|cad|first-angle|cone/.test(t)) return 'eg';
    return null;
  }

  function findLastMockTestInHistory(history) {
    if (!Array.isArray(history)) return null;
    for (let i = history.length - 1; i >= 0; i--) {
      const m = history[i];
      if (!m || m.role !== 'ai' || !m.text) continue;
      // Match marker "[Set X]" or subject name in mock test header
      const tagMatch = m.text.match(/Mock Test — ([^(\n]+)\(Set (\d+)\)/i);
      if (tagMatch) {
        const subjId = detectSubjectFromText(tagMatch[1]) || 'math';
        const setIdx = Math.max(0, (Number(tagMatch[2]) || 1) - 1) % 3;
        return { subjId, setIdx };
      }
      // Fallback detection if older mock test heading appears
      if (/mock test|practice questions/i.test(m.text)) {
        const subjId = detectSubjectFromText(m.text) || 'math';
        return { subjId, setIdx: 0 };
      }
    }
    return null;
  }

  function formatMockTest(subjId, setIdx, noteLine = '') {
    const bank = STUDY_BANK[subjId] || STUDY_BANK.math;
    const set = bank.sets[setIdx % bank.sets.length];
    return [
      `### Mock Test — ${bank.name} (Set ${setIdx + 1})`,
      noteLine ? `${noteLine}` : `*Tailored practice set covering ${bank.topics.join(', ')}.*`,
      ``,
      ...set.map((item) => `- **${item.q}**`),
      ``,
      `Reply **"give me the answers"** for step-by-step solutions to Set ${setIdx + 1}, or **"different questions"** for Set ${((setIdx + 1) % bank.sets.length) + 1}!`
    ].join('\n');
  }

  function formatMockAnswers(subjId, setIdx) {
    const bank = STUDY_BANK[subjId] || STUDY_BANK.math;
    const set = bank.sets[setIdx % bank.sets.length];
    return [
      `### Worked Solutions — ${bank.name} Mock Test (Set ${setIdx + 1})`,
      ...set.map((item, idx) => `#### ${idx + 1}. ${item.q.replace(/^Q\d+\s*\([^)]+\):\s*/i, '')}\n- **Answer:** ${item.a}`),
      ``,
      `Want another round? Ask **"give me a different mock test for ${bank.name}"**!`
    ].join('\n\n');
  }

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

  function analyzePerformance(prompt, context, history = []) {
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

    const lower = (prompt || '').toLowerCase();
    const ac = context.academics;
    const sortedSubj = [...ac.subjects].sort((a, b) => a.pct - b.pct);
    const weak1 = sortedSubj[0];
    const weak2 = sortedSubj[1];
    const requestedSubj = detectSubjectFromText(prompt);
    const lastMock = findLastMockTestInHistory(history);

    // 1. User asked for ANSWERS / SOLUTIONS to mock test
    if (/\b(answer|answers|solution|solutions|solve|explain|key)\b/i.test(lower)) {
      const targetSubj = requestedSubj || lastMock?.subjId || weak1.subjectId;
      const targetSet = lastMock && (!requestedSubj || requestedSubj === lastMock.subjId) ? lastMock.setIdx : 0;
      return formatMockAnswers(targetSubj, targetSet);
    }

    // 2. User specifically asked for a NEW / DIFFERENT / SPECIFIC mock test or quiz
    if (/\b(mock|quiz|test|question|questions|practice)\b/i.test(lower) && !/cgpa|sgpa|diagnos|analyze my/i.test(lower)) {
      const targetSubj = requestedSubj || lastMock?.subjId || weak1.subjectId;
      const wantsDifferent = /different|another|new|more|next|change|fresh/i.test(lower);
      let setIdx = 0;
      if (lastMock) {
        if (wantsDifferent || lastMock.subjId === targetSubj) {
          setIdx = (lastMock.setIdx + 1) % 3;
        }
      }
      const subjStats = ac.subjects.find((s) => s.subjectId === targetSubj);
      const note = subjStats
        ? `Focused on **${subjStats.subjectName}** (Your current score: **${subjStats.pct}%**, Work needed: **${subjStats.workNeeded}%**).`
        : '';
      return formatMockTest(targetSubj, setIdx, note);
    }

    // 3. Full Performance Diagnostic + Study Material + Set 1 Mock Test
    const targetSubj = requestedSubj || weak1.subjectId;
    const bank1 = STUDY_BANK[targetSubj];
    const bank2 = STUDY_BANK[weak2.subjectId];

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
      `- **${bank1.name}:** Master *${bank1.topics.join(', ')}*. ${bank1.resources}`,
      `- **${bank2.name}:** Review *${bank2.topics[0]}* and *${bank2.topics[1]}*. ${bank2.resources}`,
      ``,
      formatMockTest(targetSubj, 0)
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
        `- **Activity Integration ("${customActivity}"):** Best slot is **${openSlots[openSlots.length - 1] || 'Sat 13:30 - 14:30'}** or **${openSlots[openSlots.length - 2] || 'Sat 14:30 - 15:30'}** so your core weekday recovery blocks stay intact. Use **Customize** in Schedule to add it with a reminder timer!`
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
      `- Group technical awards (**${items[0].category}**) under *Projects & Achievements* and mention concrete skills in your headline.`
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

  function analyzeResources(prompt, context, history = []) {
    const requested = detectSubjectFromText(prompt);
    const lastMock = findLastMockTestInHistory(history);
    const ac = context.academics;
    const weakest = ac ? [...ac.subjects].sort((a, b) => a.pct - b.pct)[0].subjectId : 'math';
    const subjId = requested || lastMock?.subjId || weakest;
    const bank = STUDY_BANK[subjId] || STUDY_BANK.math;

    return [
      `### Study Resources & Topic Guide — ${bank.name}`,
      `- **Key Exam Topics:** ${bank.topics.join(' • ')}`,
      `- **Recommended Approach:** ${bank.resources}`,
      `- **Practice Tip:** Ask *"give me a mock test for ${bank.name}"* or *"give me the answers"* to test yourself on these exact concepts.`
    ].join('\n');
  }

  function runLocalAnalyzer(tab, prompt, context, history = []) {
    const lower = (prompt || '').toLowerCase();
    const isFollowUp =
      Array.isArray(history) && history.some((m) => m && !m.isWelcome && m.role === 'user');

    // Follow-up turns MUST NOT silently default to attendance/schedule templates unless explicitly asked
    let effectiveTab = isFollowUp ? 'followup' : tab;

    if (/\b(answer|answers|solution|solutions|solve|explain|key)\b/.test(lower)) {
      effectiveTab = 'performance';
    } else if (/\b(mock|quiz|test|question|questions|practice)\b/.test(lower)) {
      effectiveTab = 'performance';
    } else if (/\b(video|videos|book|books|resource|resources|youtube|notes|tutorial|syllabus|topic|topics)\b/.test(lower)) {
      effectiveTab = 'resources';
    } else if (/\b(attend|attendance|leave|bunk|75%|absent|present)\b/.test(lower)) {
      effectiveTab = 'attendance';
    } else if (/\b(sched|schedule|timetable|slot|extra class|planner|gym|club)\b/.test(lower)) {
      effectiveTab = 'schedule';
    } else if (/\b(cert|certificate|award|cv|resume|achiev|achievements|linkedin)\b/.test(lower)) {
      effectiveTab = 'achievements';
    } else if (/\b(cgpa|sgpa|mark|marks|exam|score|scores|weak|study|ut1|ut2|ut3|ut4|sem1|sem2)\b/.test(lower) || detectSubjectFromText(prompt)) {
      effectiveTab = 'performance';
    }

    switch (effectiveTab) {
      case 'attendance':
        return analyzeAttendance(prompt, context);
      case 'performance':
        return analyzePerformance(prompt, context, history);
      case 'resources':
        return analyzeResources(prompt, context, history);
      case 'schedule':
        return analyzeSchedule(prompt, context);
      case 'achievements':
        return analyzeAchievements(prompt, context);
      case 'followup': {
        const lastMock = findLastMockTestInHistory(history);
        if (lastMock && /what|how|why|more|detail|help|hint/i.test(lower)) {
          return formatMockAnswers(lastMock.subjId, lastMock.setIdx);
        }
        return analyzeGeneral(prompt, context);
      }
      default:
        return analyzeGeneral(prompt, context);
    }
  }

  function buildNormalizedGeminiContents(history, prompt, context) {
    const rawTurns = [];
    (Array.isArray(history) ? history : []).slice(-12).forEach((m) => {
      if (!m || m.loading || m.isWelcome) return;
      const text = String(m.text || m.content || '').trim();
      if (!text) return;
      const role = m.role === 'ai' || m.role === 'assistant' || m.role === 'model' ? 'model' : 'user';
      rawTurns.push({ role, text });
    });

    while (rawTurns.length > 0 && rawTurns[0].role === 'model') {
      rawTurns.shift();
    }

    const last = rawTurns[rawTurns.length - 1];
    if (!last || last.role !== 'user' || last.text !== prompt) {
      rawTurns.push({ role: 'user', text: prompt });
    }

    const merged = [];
    rawTurns.forEach((turn) => {
      const prev = merged[merged.length - 1];
      if (prev && prev.role === turn.role) {
        prev.text = `${prev.text}\n\n${turn.text}`;
      } else {
        merged.push({ role: turn.role, text: turn.text });
      }
    });

    const contextHeader = `[Live Academic Context JSON]\n${JSON.stringify(context)}\n\n`;
    if (merged.length > 0) {
      merged[0].text = `${contextHeader}${merged[0].text}`;
    }

    return merged.map((t) => ({ role: t.role, parts: [{ text: t.text }] }));
  }

  function sanitizeLatexToUnicode(input) {
    if (global.EduAssistLatex && typeof global.EduAssistLatex.sanitizeLatexToUnicode === 'function') {
      return global.EduAssistLatex.sanitizeLatexToUnicode(input);
    }
    return typeof input === 'string' ? input : '';
  }

  async function callDirectGemini(overrideKey, prompt, tab, role, context, history = []) {
    const systemInstruction = [
      `You are Eduassistant, an adaptive academic mentor inside Eduassist (Role: ${role}, Tab: ${tab}).`,
      `1. If the user asks for answers or solutions to previous mock test questions, solve those EXACT questions from the conversation history step-by-step.`,
      `2. If the user asks for different/new questions, generate fresh non-repeating questions.`,
      `3. Only discuss attendance or schedule when explicitly asked.`,
      `4. NEVER output raw LaTeX ($...$, \\frac, \\sqrt). Always use plain Unicode math and units (λ₁, x², π, Ω, µF, →).`
    ].join('\n');

    const contents = buildNormalizedGeminiContents(history, prompt, context);

    const res = await fetch(DIRECT_GEMINI_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': overrideKey
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: { temperature: 0.65, maxOutputTokens: 1400 }
      })
    });
    const rawText = await res.text();
    let data = {};
    try { data = JSON.parse(rawText); } catch { data = {}; }
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini direct error (${res.status})`);
    }
    const rawReply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    if (!rawReply) throw new Error('Empty Gemini response');
    return { reply: sanitizeLatexToUnicode(rawReply), source: 'gemini-local-key', model: 'gemini-3.5-flash-lite' };
  }

  async function askEduassistant({ prompt, tab, history = [], state, currentUser, focusStudentId, focusDivision }) {
    const context = serializeContext(state, currentUser, focusStudentId, focusDivision);
    const cleanHistory = (Array.isArray(history) ? history : [])
      .filter((m) => m && !m.loading && !m.isWelcome && (m.text || m.content))
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text || m.content }));

    let serverError = '';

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
            history: cleanHistory,
            context
          })
        });
        const rawText = await resp.text();
        let data = {};
        try { data = JSON.parse(rawText); } catch { data = {}; }

        const actualReply = data?.reply || data?.text;
        if (resp.ok && actualReply) {
          return {
            reply: sanitizeLatexToUnicode(actualReply),
            source: data.source || 'gemini-server',
            model: data.model || 'gemini-3.5-flash-lite'
          };
        }
        serverError = data?.error || `HTTP ${resp.status}${rawText ? `: ${rawText.slice(0, 140)}` : ''}`;
        console.error('[Eduassist /api/assist error]', resp.status, serverError, data);
      } catch (err) {
        serverError = err?.message || 'Network error calling /api/assist';
        console.error('[Eduassist /api/assist fetch failed]', err);
      }
    }

    // 2. Check optional backup Gemini key saved in localStorage
    const overrideKey = global.EduAssistData.getGeminiOverrideKey();
    if (overrideKey) {
      try {
        return await callDirectGemini(overrideKey, prompt, tab, currentUser.role, context, cleanHistory);
      } catch (err) {
        serverError = `${serverError ? serverError + ' | ' : ''}${err?.message || 'Local key error'}`;
        console.error('[Eduassist direct Gemini error]', err);
      }
    }

    // 3. Surface real error message cleanly (if /api/assist failed) + smart follow-up Q&A fallback
    const fallbackBody = runLocalAnalyzer(tab, prompt, context, cleanHistory);
    if (serverError) {
      return {
        reply: `**⚠️ /api/assist Error:** ${serverError}\n\n---\n\n${fallbackBody}`,
        source: 'error-with-fallback',
        model: 'Eduassist Local Fallback',
        error: serverError
      };
    }

    return {
      reply: fallbackBody,
      source: 'Offline Smart Analyzer',
      model: 'Eduassist Local Engine'
    };
  }

  global.EduAssistAI = {
    serializeContext,
    askEduassistant,
    runLocalAnalyzer,
    sanitizeLatexToUnicode
  };
})(window);
