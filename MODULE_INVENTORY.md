# MODULE INVENTORY — Shree Bordwar School Management System (DAD)

**Reference URL:** `https://shreebordwar.velocitydigital.com.np/`  
**Purpose:** Track every module across the reference audit and proposed target architecture with explicit verification status.

---

## 1. Reference-Observed Elements

| ID | Module / Feature | Reference Evidence | Status |
| :--- | :--- | :--- | :--- |
| M-01 | **Authentication & Login (`/` / `/login.php`)** | Split-pane DAD Login (`username`, `password`, `Keep me signed in on this device`) | **Verified** |
| M-02 | **PWA & Offline Support (`/pwa/`, `/sw.js`)** | Manifest (`Gyan Jyoti English Boarding School`), offline banner, install QR/prompt (`"Get the app"`) | **Verified** |
| M-03 | **Notices & Alert Subscription (`pwa.js`)** | Staff bell (`#dad-bell`) with `Notices` list; Parent portal `"Turn on alerts"` menu item | **Verified** (UI shell in `pwa.js`) |
| M-04 | **Parent / Student Portal (`/HRMS/StudentPortalNew.php`)** | Route and dropdown menu structure observed in `pwa.js` | **Partially Verified** |
| M-05 | **HRMS Base System (`/HRMS/`)** | Directory confirmed via `HRMS/images/logo.png` and `/HRMS/StudentPortalNew.php` | **Partially Verified** |

---

## 2. Functional Modules Pending Reference Verification

All items below are currently **Unverified** against the live reference UI because they lie behind authentication. They will be updated to **Verified** or **Not Available in Reference** (or marked as **Proposed Extension**) once reference screenshots/recordings are provided.

| ID | Module | Proposed Sub-Features | Status |
| :--- | :--- | :--- | :--- |
| M-06 | **Admin Dashboard** | Real-time KPI summary cards, attendance & fee charts, recent admissions, quick actions, notices | **Unverified** |
| M-07 | **Student Management** | Admission registration, admission number generation, class/section placement, parent linking, document uploads, profile editing, transfer, archive/deactivate, history | **Unverified** |
| M-08 | **Parent Management** | Guardian profiles, multi-child linking (`student_parents`), relationship verification, child switcher | **Unverified** |
| M-09 | **Teacher & Academic Assignment** | Teacher profiles, class teacher assignment, subject-teacher mapping (`teacher_assignments`) | **Unverified** |
| M-10 | **HR & Staff Management** | Employee onboarding, departments, designations, joining dates, staff attendance, leave requests & approvals, HR reports, payroll (if in reference) | **Unverified** |
| M-11 | **Academic Configuration** | Academic years, terms/semesters, classes/grades, sections, subjects, timetables | **Unverified** |
| M-12 | **Attendance Management** | Daily student attendance, subject-wise attendance (optional), duplicate-entry prevention (`student + date + session`), monthly registers, reports | **Unverified** |
| M-13 | **Examination & Results** | Exam creation, exam subject schedules, grading scales, marks entry & validation, result calculation, approval & publishing, mark-sheet export | **Unverified** |
| M-14 | **Assignments, Homework & Study Materials** | Teacher posting by class/subject, file/link materials, student submission tracking | **Unverified** |
| M-15 | **Fees, Billing & Accounting** | Fee categories, fee structures per class, invoice generation, payment collection, printable receipts, outstanding dues, discounts/scholarships, payment correction audit trail | **Unverified** |
| M-16 | **Income, Expenses & Financial Reports** | Expense vouchers, non-fee income records, daily collection report, monthly financial summary, reconciliation | **Unverified** |
| M-17 | **Leave Management** | Student leave requests (Student/Parent -> Teacher/Admin) and Staff leave requests (Teacher/HR/Accountant -> HR/Admin) | **Unverified** |
| M-18 | **Communication & Announcements** | School-wide notices, role-targeted announcements, teacher-parent messaging (if in reference) | **Unverified** |
| M-19 | **User, Role & System Settings** | User account provisioning, role/permission management, school profile/logo settings, audit logs | **Unverified** |
| M-20 | **Library Information** | Book catalog / issued books (Student role scope — verify whether present in reference) | **Unverified** |

---

## 3. Data Operations Standard (Across All Modules)
- **CRUD:** Real PostgreSQL persistence; zero fake/mock records.
- **Search & Filter:** Server-side / parameterized querying + pagination.
- **Export:** CSV/PDF/Print views (invoices, receipts, attendance registers, mark sheets, financial reports).
- **Feedback:** Success toasts fire *only* after confirmed HTTP 2xx backend responses.
