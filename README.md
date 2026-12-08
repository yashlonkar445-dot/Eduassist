# Eduassist

**Chosen Vertical:** `Campus`  
**Live Application URL:** [https://eduassistfinalissima.vercel.app]

---

## Problem Statement

College students struggle to manage lectures, assignments, examinations, attendance eligibility, and self-study simultaneously. Most generic productivity applications only track isolated to-do items and fail to understand academic priorities—such as how a low Unit Test score, a looming assignment deadline, and a borderline 75% attendance record interact. Meanwhile, faculty need a unified way to monitor division-wide and individual student attendance, grades, submissions, and timetable adjustments without fragmented spreadsheets.

---

## Target Audience

1. **College Students (5-Digit Login ID):** Engineering students across divisions (`CE`, `ECE`, `Mech`) needing real-time attendance tracking, SGPA/CGPA diagnostics, assignment deadline alerts, adaptive study planning, and achievement/CV building.
2. **Faculty / Teachers (3-Digit Login ID):** Professors managing multiple divisions (`CE`, `ECE`, `Mech`) who need one-click attendance marking, UT/SEM grading, assignment verification, live timetable substitutions, and AI-assisted extra-class scheduling.

---

## Proposed Solution

**Eduassist** is a lightweight, black-and-purple SaaS academic command center that unifies **Attendance**, **Performance**, **Assignments**, **Schedule**, **Achievements**, and an integrated **AI Eduassistant** (`"Need an Assist?"`) into a single browser-based platform with persistent `localStorage` state and optional real-time Gemini AI via a zero-secret Vercel serverless endpoint (`/api/assist.js`).

---

## Approach & System Logic

1. **Dynamic Academic Telemetry (`js/data.js`):**
   - Computes subject percentages across 6 exams (`UT1`, `UT2`, `SEM1`, `UT3`, `UT4`, `SEM2` — 25 marks per UT, 50 marks per SEM), deriving `SEM1 SGPA`, `SEM2 SGPA`, `CGPA`, subject pass/fail status (`>= 40%`), and a **Work Needed** priority metric (`100 - score%`).
   - Applies a continuous color gradient from **bright green** (top scores) through amber to **red** (failing/at-risk scores).
   - Tracks lecture-by-lecture attendance with exact faculty mark timestamps (`markedAt`) and red/green toggle states.

2. **Visual Analytics Engine (`js/charts.js`):**
   - Zero-dependency SVG charts: per-subject **Attendance Pie Charts**, **Weekly/Monthly Attendance Bar Graph**, **Work Needed per Subject Bar Graph**, and **Submitted vs Pending Assignments Pie Chart**.

3. **Automated Alerts & Role-Scoped Privacy (`js/app.js`):**
   - **Due-Date Alert Engine:** Automatically triggers dark-theme notifications at **24h**, **12h**, and **1h** before assignment deadlines. Teacher manual reminders unlock once the 1h deadline window is reached.
   - **Privacy Boundaries:** Student self-completion toggles on pending assignments and student schedule customizations/countdown timers remain strictly private and cannot be monitored by faculty.
   - **Achievement Permissions:** Both students and teachers can browse all student profiles; faculty can edit/remove only teacher-uploaded certificates, while students can manage both their own and teacher-uploaded certificates on their own profile.

4. **Hybrid AI Architecture (`api/assist.js` + `js/ai.js`):**
   - Serializes the active user's live attendance, exam marks, CGPA/SGPA, timetable, assignments, and achievements as JSON context.
   - Calls `POST /api/assist` (which reads `process.env.GEMINI_API_KEY` server-side and invokes `gemini-3.5-flash-lite:generateContent`).
   - Supports an optional browser-only backup Gemini key saved exclusively in `localStorage`.
   - Automatically falls back to a built-in **Smart Rule-Based Analyzer** when offline or unconfigured (computing exact 75% attendance recovery math, leave buffers, weak-subject mock quizzes, student-first extra-class slot intersections, and ATS CV bullets).

---

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3 (Black & Purple SaaS design system), Modular JavaScript (ES6+, zero build bloat)
- **Data Visualization:** Custom lightweight SVG Pie & Bar charts (`js/charts.js`)
- **State Persistence:** Browser `localStorage` (`eduassist_state_v1`)
- **AI Backend:** Vercel Serverless Function (`api/assist.js`, Node.js `fetch` -> Google Gemini API `gemini-3.5-flash-lite`)
- **Deployment Target:** Vercel (Static + Serverless Functions)

---

## Main Features & Usage

### Demo Login Credentials

| Role | Login ID | Name | Division / Profile |
| :--- | :--- | :--- | :--- |
| **Teacher** | `101` | Prof. Rajesh Kulkarni | Faculty (CE, ECE, Mech) |
| **Student** | `10001` | Aarav Mehta | CE — Topper |
| **Student** | `10002` | Priya Nair | CE — Needs Support |
| **Student** | `20001` | Rohan Verma | ECE — Average |
| **Student** | `20002` | Sneha Iyer | ECE — At-Risk |
| **Student** | `30001` | Kabir Sharma | Mech — Above Average |
| **Student** | `30002` | Ananya Deshmukh | Mech — Passing / Mixed |

### Core Modules

1. **Attendance:** Teacher taps red unmarked sessions to mark present (green) with timestamp, or taps again to unmark; can log new sessions. Students view overall %, present/absent counts, per-subject pie charts, and weekly/monthly bar graphs.
2. **Performance:** Displays CGPA/SGPA gradient pills, "Work Needed" bar chart, and 5 clickable subjects (`Mathematics`, `Electrical Eng`, `Eng Physics`, `C Language`, `Eng Graphics`) revealing `UT1`–`SEM2` scores. Teacher can inspect all 3 divisions and edit marks live.
3. **Assignments:** Splits each subject into `Submitted` (`Checked` green / `Unchecked` red) and `Pending` (with pie chart). Teacher can create assignments, check/uncheck submissions, and send manual reminders after the 1h auto-alert window. Students can privately toggle personal completion on pending items.
4. **Schedule:** Full Mon–Sat timetables for `CE`, `ECE`, `Mech`, and Teacher `101`. Teacher edits to any division class immediately update students' timetables and push a dark-theme notification. Students can use **Customize** to add private study blocks with live countdown timers.
5. **Achievements:** Upload and view certificates/awards across student profiles with role-enforced edit/delete rules.
6. **AI Eduassistant (`"Need an Assist?"`):** Available via contextual drawer buttons inside Attendance, Performance, Schedule, and Achievements, plus a dedicated full chat tab.

---

## Local Setup Instructions

1. **Clone the repository:**
   ```bash
   git clone <your-repo-url>
   cd Eduassist
   ```

2. **Run locally (no build step required):**
   - Option A (Static preview — uses Smart Analyzer fallback or optional browser key):
     ```bash
     npx serve .
     ```
     Or open `index.html` directly in Chrome.
   - Option B (Full Vercel Serverless `/api/assist` + Gemini AI):
     1. Create `.env.local` (gitignored) containing:
        ```env
        GEMINI_API_KEY=your_gemini_api_key_here
        ```
     2. Run:
        ```bash
        npx vercel dev
        ```

3. **Deploy to Vercel:**
   - Push to GitHub and import into Vercel.
   - Set `GEMINI_API_KEY` in Vercel **Project Settings → Environment Variables**.

---

## Assumptions & Limitations

- **Demo Authentication:** Uses 5-digit student IDs and 3-digit teacher IDs without password/OAuth verification for fast classroom demonstration.
- **Browser Persistence:** Data changes persist in the user's browser `localStorage` rather than a centralized multi-device database; cross-role updates (e.g., Teacher marking attendance and Student viewing it) are demonstrated seamlessly within the same browser session via **Switch User / Logout**.
- **Notification Delivery:** Notifications (24h/12h/1h due alerts, timetable changes, manual reminders, schedule timers) render inside the app's dark-theme notification center and toast stack while the app is open.
- **AI Availability:** When deployed without `GEMINI_API_KEY`, Eduassistant automatically uses the built-in deterministic rule-based academic analyzer.
