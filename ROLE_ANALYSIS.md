# ROLE ANALYSIS & PERMISSION MATRIX — Shree Bordwar School Management System (DAD)

**Reference URL:** `https://shreebordwar.velocitydigital.com.np/`  
**Verification Note:** Only the existence of Admin, Teacher, and Parent/Student portal paths is **Partially Verified** from `/pwa/js/pwa.js`. Granular permissions, separate HR/Accountant logins, and exact UI capabilities per role remain **Unverified** pending authenticated reference access or screenshots.

---

## 1. Role Discovery Status

| Role | Reference Evidence | Status |
| :--- | :--- | :--- |
| **Admin** | Referenced in `pwa.js` (`"admin/teacher ko bell ma notices"`, `"admin, teacher"`); login title `"Digital Administration Desk"` | **Partially Verified** |
| **Teacher** | Referenced in `pwa.js` (`"admin, teacher"`) | **Partially Verified** |
| **Parent** | Referenced in `/pwa/manifest.json` (`"description": "Parent portal"`) and `pwa.js` (`path === '/HRMS/StudentPortalNew.php'`, `"parent menu ko Turn on alerts"`) | **Partially Verified** |
| **Student** | Portal filename `/HRMS/StudentPortalNew.php` suggests Student/Parent portal (possibly shared or student-centric) | **Partially Verified** |
| **HR** | `/HRMS/` base directory exists (`HRMS/images/logo.png`, `/HRMS/StudentPortalNew.php`); dedicated HR role dashboard not yet directly observed | **Unverified** |
| **Accountant** | Requested in project scope; presence as a distinct role vs Admin sub-permission in the reference is not yet observed | **Unverified** |
| **Other Roles** | E.g., Principal, Receptionist, Librarian, Hostel/Transport Admin | **Unverified** |

---

## 2. Proposed Role Permission Matrix (Pending Verification & Approval)

*Legend: **V** = Verified in Reference, **PV** = Partially Verified, **U** = Unverified / Proposed Scope Extension*

| Module / Capability | Admin (`U`) | Teacher (`PV`) | HR (`U`) | Accountant (`U`) | Student (`PV`) | Parent (`PV`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Role-Specific Dashboard** | Full School Overview | Assigned Classes & Schedule | Staff & Leave Overview | Financial Overview | Personal Academic Overview | Linked Children Overview |
| **User & Role Management** | Create / Read / Update / Delete | None | None | None | None | None |
| **School & Academic Settings** | Full CRUD | Read (Calendar/Terms) | Read | Read | Read | Read |
| **Student Records & Admissions** | Full CRUD + Archive/Transfer | Read (Assigned Classes) | None | Read (Fee Billing Info) | Read (Own Profile Only) | Read (Linked Children Only) |
| **Parent Records & Linking** | Full CRUD | Read (Assigned Students' Guardians) | None | Read (Billing Contact) | Read (Own Guardians) | Read / Update Contact (Own) |
| **Employee / Staff Profiles** | Full CRUD | Read (Own Profile) | Full CRUD (Non-Admin Staff) | Read (Payroll/Staff Ref) | None | None |
| **Departments & Designations** | Full CRUD | Read | Full CRUD | None | None | None |
| **Classes, Sections & Subjects** | Full CRUD | Read (Assigned) | None | None | Read (Own Class/Subjects) | Read (Linked Child's) |
| **Timetable** | Full CRUD | Read (Own/Assigned Classes) | None | None | Read (Own Class) | Read (Linked Child's) |
| **Student Attendance** | Full CRUD + Reports | Create / Update (Assigned Classes) | None | None | Read (Own History) | Read (Linked Child's) |
| **Staff Attendance** | Full CRUD + Reports | Read (Own) | Full CRUD + Reports | Read (Payroll Input) | None | None |
| **Leave Requests & Approvals** | Approve All | Submit Own / Review Student | Submit Own / Approve Staff | Submit Own | Submit Own | Submit for Linked Child |
| **Exams & Grading Rules** | Full CRUD + Publish | Read Assigned Exams | None | None | Read Schedule | Read Child Schedule |
| **Marks Entry & Results** | Full CRUD + Approve/Publish | Create / Update (Assigned Subjects) | None | None | Read (Published Only) | Read (Published Only) |
| **Assignments / Homework / Materials** | Full CRUD | Full CRUD (Assigned Subjects) | None | None | Read + Submit Assignment | Read (Linked Child's) |
| **Fee Categories & Structures** | Full CRUD | None | None | Full CRUD | Read (Own Applicable) | Read (Child Applicable) |
| **Invoices, Payments & Receipts** | Full CRUD + Audit | None | None | Full CRUD + Reconciliation | Read (Own Invoices/Receipts) | Read (Linked Child's) |
| **Discounts & Scholarships** | Full CRUD | None | None | Create / Update (Within Policy) | Read (Own) | Read (Linked Child's) |
| **Expenses & Income Ledger** | Full CRUD + Reports | None | None | Full CRUD + Reports | None | None |
| **Notices & Announcements** | Create / Publish All | Create (Assigned Class) / Read | Create (Staff Notices) / Read | Read | Read | Read |
| **Audit Logs** | Read Only | None | None | Read (Financial Audit Only) | None | None |

---

## 3. Security & Data Isolation Rules (Mandatory)

1. **Backend Enforcement:** Every endpoint enforces authentication (`401`) and role/permission + ownership checks (`403`) on the server.
2. **Teacher Scoping:** Teachers can only read students, mark attendance, enter marks, and post homework for their assigned `(class_id, section_id, subject_id)` records.
3. **Student Scoping:** Students can only query records where `student_id === authenticatedStudentId`.
4. **Parent Scoping:** Parents can only query records where `student_id IN verifiedLinkedChildren(authenticatedParentId)`.
5. **HR Isolation:** HR cannot access student fee invoices, school income/expense ledgers, or system admin role controls.
6. **Accountant Isolation:** Accountants cannot alter exam marks, student academic grades, or admin/user role assignments.
