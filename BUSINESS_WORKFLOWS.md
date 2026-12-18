# BUSINESS WORKFLOWS — Shree Bordwar School Management System (DAD)

**Verification Status:** Login & PWA Notice workflows are **Verified**/**Partially Verified**; internal academic, HR, attendance, exam, and fee workflows are **Unverified** against the live system and documented below as proposed standard workflows pending reference verification.

---

## 1. Verified / Partially Verified Workflows

### WF-01: User Login & Session Persistence (`Verified` UI / `Unverified` Backend Redirects)
1. User visits `/` (`/login.php`).
2. Enters `username` and `password` (and optionally checks `"Keep me signed in on this device"`).
3. Submits `#LoginForm` (`POST`).
4. Server validates credentials:
   - On failure: returns `.alert-danger` or `.alert-warning` above form.
   - On success: establishes authenticated session and redirects to the role-appropriate portal (e.g., `/HRMS/StudentPortalNew.php` for Parent/Student; Admin/Teacher portal for staff).
5. If session expires while viewing notices, the Notices drawer shows `"Your session has ended"` with a `"Sign in"` action redirecting to `/login.php`.

### WF-02: School Notices & Alert Subscription (`Partially Verified` via `pwa.js`)
1. Staff portals display the bottom-right bell (`#dad-bell`); Parent/Student portal places `"Turn on alerts"` inside the user dropdown menu.
2. Opening Notices fetches recent notices and stores the highest seen `id` in `localStorage` (`dad-seen-notice`) to clear unread badges.
3. Offline/error states fall back gracefully with cached list + `"Try again"` action.

---

## 2. Proposed Core Workflows (Status: `Unverified` — Pending Reference Confirmation)

### WF-03: Student Admission & Parent Linking
1. Admin opens **Add Student** form -> enters personal details, admission number (unique), academic year, class, section, and optional documents.
2. Admin links an existing Parent record or creates a new Parent account in the same transaction (`student_parents` with relationship type e.g. Father/Mother/Guardian).
3. System creates student user account (optional/configurable) + enrollment record in an atomic DB transaction.
4. Supports subsequent **Class Transfer / Section Change**, **Promotion**, and **Deactivate / Archive** (soft delete preserving historical marks/invoices).

### WF-04: Daily / Subject-Wise Attendance
1. Teacher (assigned classes only) or Admin selects `Academic Year + Class + Section + Date (+ Session/Subject)`.
2. System checks if attendance already exists for `(student_id, date, session_type, subject_id)`:
   - Prevents duplicate inserts via unique database constraint + UI edit mode.
   - Loads existing statuses if editing authorized records.
3. Saves batch attendance (`Present`, `Absent`, `Late`, `Excused`, `Half-Day`) inside a transaction.
4. Student and Parent dashboards immediately reflect updated attendance percentages.

### WF-05: Examination, Marks Entry & Result Publishing
1. Admin creates an Exam (`Exam Name`, `Academic Year`, `Term`, `Start/End Date`) and assigns `ExamSubjects` (`subject_id`, `max_marks`, `pass_marks`, `exam_date`, `room`).
2. Teacher enters marks for their assigned `(class, section, subject)`. Backend validates `0 <= marks_obtained <= max_marks` (or `is_absent`).
3. Admin reviews marks, calculates totals/percentages/grades/rank using configured grading scale, and explicitly clicks **Publish Results**.
4. Students and Parents can **only** view results once `exam.status === 'published'`.

### WF-06: Fee Billing, Collection & Corrections
1. Accountant/Admin defines `FeeCategories` (Tuition, Transport, Exam, Lab, Admission) and `FeeStructures` per `(academic_year, class_id, frequency)`.
2. System generates `StudentInvoices` (individually or batch by class) with optional `Discounts / Scholarships` applied.
3. Accountant records `Payments` (Cash, Bank Transfer, Cheque, Online) -> server wraps payment insert + invoice `paid_amount` / `status` (`Unpaid`, `Partial`, `Paid`) update in an atomic transaction -> generates sequential `receipt_number`.
4. Corrections/voids create an audit log and reversal/adjustment entry rather than silently overwriting historical money records.

### WF-07: HR Onboarding & Leave Approvals
1. HR/Admin creates `Departments` and `Designations`, then registers `Employees` (linking `Teachers` where applicable so there is zero duplicate person data).
2. Staff Attendance is tracked daily by HR/Admin.
3. Staff submit `LeaveRequests` -> HR/Admin approves or rejects with remarks -> audit logged.
4. Students/Parents submit student `LeaveRequests` -> Assigned Class Teacher or Admin approves or rejects.
