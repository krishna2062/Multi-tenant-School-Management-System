# ROLE PERMISSION MATRIX — Digital Administration Desk (DAD)

**Reference:** `https://shreebordwar.velocitydigital.com.np/`  
**Status:** Stage B Deliverable — Pending Gate 2/3 Approval  
**Enforcement Rule:** All permissions are enforced server-side in ASP.NET Core 8 (`[Authorize]` policies + resource-ownership checks in Application services). Frontend route guards and sidebar visibility mirror these permissions but are never treated as security boundaries.

---

## 1. Roles Overview

| Role Code | Role Name | Reference Status | Data Scope Boundary |
| :--- | :--- | :--- | :--- |
| `admin` | **Administrator** | Partially Verified (`pwa.js` mentions admin) | Full school scope across all modules |
| `teacher` | **Teacher** | Partially Verified (`pwa.js` mentions teacher) | Strictly assigned `(AcademicSession, Class, Section, Subject)` records + own HR profile/leave |
| `student` | **Student** | Partially Verified (`/HRMS/StudentPortalNew.php`) | Strictly `StudentId == CurrentUser.StudentId` |
| `parent` | **Parent / Guardian** | Partially Verified (`manifest.json` + `/HRMS/StudentPortalNew.php`) | Strictly `StudentId IN StudentParents(CurrentUser.ParentId)` |
| `hr` | **HR Manager** | Unverified (Role requested; `/HRMS/` directory verified) | Staff, departments, staff attendance, leaves, payroll coordination (no student grades/fees/system role editing) |
| `accountant` | **Accountant** | Unverified (Role requested) | Fee structures, invoices, payments, receipts, discounts, expenses, financial reports (no exam marks or user role management) |

---

## 2. Granular Permission Matrix

Legend: **CRUD** (Create/Read/Update/Delete), **C** Create, **R** Read, **U** Update, **D** Delete, **Scoped** (Restricted to own/assigned/linked records), **Approve** (Status transition authority), **—** Denied (`403 Forbidden`).

| Domain / Permission Code | `admin` | `teacher` | `student` | `parent` | `hr` | `accountant` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **System & Users** | | | | | | |
| `users.manage` | CRUD | — | — | — | — | — |
| `roles.manage` | CRUD | — | — | — | — | — |
| `settings.manage` | R / U | — | — | — | — | — |
| `audit.read` | R | — | — | — | — | R (Finance Only) |
| **School & Academics** | | | | | | |
| `sessions.manage` | CRUD | R | R | R | R | R |
| `classes.manage` | CRUD | R (Assigned) | R (Own) | R (Linked) | — | R |
| `subjects.manage` | CRUD | R (Assigned) | R (Own) | R (Linked) | — | — |
| `timetable.manage` | CRUD | R (Assigned) | R (Own) | R (Linked) | — | — |
| **Students & Parents** | | | | | | |
| `student.read` | R | R (Assigned Class) | R (Self) | R (Linked Child) | — | R (Billing Info) |
| `student.create` | C | — | — | — | — | — |
| `student.update` | U | — | — | — | — | — |
| `student.delete` | D (Soft) | — | — | — | — | — |
| `parent.manage` | CRUD | R (Assigned Class) | R (Own) | R / U (Self Contact) | — | R (Billing Contact) |
| **Attendance** | | | | | | |
| `attendance.read` | R | R (Assigned Class) | R (Self) | R (Linked Child) | — | — |
| `attendance.create` | C | C (Assigned Class) | — | — | — | — |
| `attendance.update` | U | U (Assigned Class) | — | — | — | — |
| **Examinations & Results** | | | | | | |
| `exam.manage` | CRUD | R (Assigned) | R (Schedule) | R (Schedule) | — | — |
| `marks.enter` | CRU | CRU (Assigned Subject) | — | — | — | — |
| `results.publish` | Approve | — | — | — | — | — |
| `results.read` | R | R (Assigned Class) | R (Published Self) | R (Published Child) | — | — |
| **Learning (Homework & Assignments)** | | | | | | |
| `homework.manage` | CRUD | CRUD (Assigned Subject) | R (Own Class) | R (Linked Child) | — | — |
| `assignment.submit` | R | R / Grade (Assigned) | C / R (Self) | R (Linked Child) | — | — |
| **Finance & Fees** | | | | | | |
| `fees.structure.manage` | CRUD | — | R (Applicable) | R (Applicable) | — | CRUD |
| `fees.read` | R | — | R (Self) | R (Linked Child) | — | R |
| `fees.collect` | C / R | — | — | — | — | C / R |
| `fees.refund` | Approve / Adjust | — | — | — | — | C (Audited) |
| `expenses.manage` | CRUD | — | — | — | — | CRUD |
| **HR & Payroll** | | | | | | |
| `hr.manage` | CRUD | R (Self Profile) | — | — | CRUD (Staff) | R (Payroll Ref) |
| `employee.attendance` | CRUD | R (Self) | — | — | CRUD | R |
| `leave.request` | C / R | C / R (Self) | C / R (Self) | C / R (Linked Child) | C / R (Self) | C / R (Self) |
| `leave.approve` | Approve All | Approve (Assigned Student) | — | — | Approve (Staff) | — |
| `payroll.manage` | CRUD | R (Self Payslip) | — | — | Coordinate / Draft | Approve / Disburse |
| **Communication & Reports** | | | | | | |
| `notices.manage` | CRUD | C (Class Scope) / R | R | R | C (Staff Scope) / R | R |
| `events.manage` | CRUD | R | R | R | R | R |
| `reports.view` | All Reports | Academic (Assigned) | Personal Summary | Child Summary | HR Reports | Financial Reports |

---

## 3. Navigation Allocation Summary

- **Admin Sidebar:** Dashboard, Students, Parents, Teachers, HR & Staff, Academic Setup (Sessions, Classes, Sections, Subjects, Class-Subjects), Attendance, Timetable, Homework & Assignments, Examinations & Results, Finance (Fee Structures, Invoices, Collection, Expenses, Receipts), Leaves, Notices & Events, Reports, Users & Roles, School Settings, Profile.
- **Teacher Sidebar:** Dashboard, My Classes & Subjects, Student Directory, Attendance Entry & History, Class Routine, Homework & Assignments, Exam Marks Entry, Student Performance, Leave Requests, Notices, Profile.
- **Student Sidebar:** Dashboard, My Profile, Class & Subjects, Attendance History, Class Routine, Homework & Assignments, Exam Schedule, Results & Marks, Fee Status, Notices & Events, Leave Requests, Account Settings.
- **Parent Sidebar:** Dashboard (Child Selector), Linked Children, Child Academic & Routine, Attendance Overview, Homework, Results & Marks, Fee & Payment History, Leave Requests, Notices & Events, Profile.
- **HR Sidebar:** Dashboard, Staff Directory, Departments, Employee Attendance, Leave Types & Approvals, Employee Documents, Payroll Coordination, HR Reports, Notices, Profile.
- **Accountant Sidebar:** Dashboard, Fee Structures, Student Fee Records, Collect Payment, Payment History & Receipts, Pending Dues, Discounts, Expense Management, Financial Reports, Profile.
