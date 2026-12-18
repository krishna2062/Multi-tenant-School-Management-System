# IMPLEMENTATION ROADMAP — Shree Bordwar School Management System (DAD)

**Current Phase:** Stage A Complete -> **Stage B (Requirement Approval & Reference Verification)**

---

## Stage A — Research & Audit (Completed for Public Surface)
- Inspected `https://shreebordwar.velocitydigital.com.np/`, `/pwa/manifest.json`, `/pwa/js/pwa.js`, and `/robots.txt`.
- Verified DAD Login design tokens, responsive behavior, PWA notice/bell mechanics, and `/HRMS/StudentPortalNew.php` parent/student portal route.
- Documented all authenticated Admin & Role surfaces honestly as `Unverified`.

## Stage B — Requirement Approval & Reference Verification (Current Gate)
Before database provisioning or application coding:
1. Obtain screenshots/recordings of authenticated Admin Dashboard, Sidebar menus, and role portals (Teacher, HR, Parent, Student, Accountant) from the user to move `Unverified` items to `Verified`.
2. Confirm runtime stack decision:
   - **Workspace Runtime:** This AI Studio environment runs **React + Vite + TypeScript + Express + PostgreSQL (Cloud SQL + Drizzle ORM)** on port `3000` (the prompt also references ASP.NET Core .NET 8; confirm whether to build and run the live application in this workspace using TypeScript/Express/PostgreSQL).
3. Approve the Role Permission Matrix (`ROLE_ANALYSIS.md`) and PostgreSQL Schema (`DATABASE_REQUIREMENTS.md`).

## Stage C — Database & Auth Foundation
- Provision Cloud SQL PostgreSQL instance (after explicit user consent) + Drizzle schema (`src/db/schema.ts`).
- Implement secure role-based authentication (`scrypt`/`bcrypt` password hashing, JWT/bearer or HttpOnly session + refresh token rotation, server-side RBAC middleware, first-run admin setup).

## Stage D — Reference-Matched Login & Admin Dashboard UI
- Implement exact DAD Login screen matching verified CSS/layout.
- Implement Admin Layout, Sidebar, Header, and Dashboard matching verified Admin screenshots.
- Connect all Admin KPIs and activity summaries to live PostgreSQL queries with clean empty states.

## Stage E — Core Operational Modules
- Academic Structure (Years, Terms, Classes, Sections, Subjects, Timetables)
- Student & Parent Management + Relationship Linking
- HR & Employee Management (Departments, Designations, Staff Attendance, Leave Approvals)
- Daily/Subject Attendance Management
- Examinations, Marks Entry & Result Publishing
- Fee Structures, Invoices, Payments, Receipts, Income & Expenses
- Notices, Documents & Audit Logs

## Stage F — Role-Specific Dashboards & Isolation
- Independent Student, Teacher, HR, Parent, and Accountant layouts, sidebars, dashboards, and strict server-side data scoping.

## Stage G — Verification & QA
- Automated & manual verification across auth, RBAC cross-role isolation, duplicate attendance prevention, financial math, marks validation, reload persistence, and responsive breakpoints.
