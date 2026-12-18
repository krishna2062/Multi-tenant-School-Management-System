# UI DESIGN SPECIFICATION — Digital Administration Desk (DAD)

**Reference:** `https://shreebordwar.velocitydigital.com.np/`  
**Status:** Stage B Deliverable — Pending Approval

---

## 1. Visual Language & Reference Grounding

### Verified from Live Reference
- **Brand Palette:**
  - Deep Navy: `#0a3b54` (Login pane, primary brand surface, dark sidebar anchor)
  - Navy Hover / Light: `#0f4b6b`
  - Primary Accent Blue: `#3b82f6` (Primary buttons, active focus, notification bell, divider bar)
  - Accent Hover: `#2563eb`
  - Dark Slate Input (Login): `#1e293b` with `#334155` border
  - Light Canvas: `#f1f5f9` (desktop workspace background)
  - Crisp Surface: `#ffffff` (cards, tables, modals, top header)
  - Semantic Alerts: Error `#fee2e2` / `#991b1b`; Warning `#fef3c7` / `#92400e`
- **Typography:** `Plus Jakarta Sans` / `DM Sans` for crisp academic admin prose + `JetBrains Mono` (`tabular-nums`) for all financial totals, admission IDs, attendance percentages, and marks tables.
- **Shape & Elevation:** `24px` radius on login showcase card; `12px` radius on dashboard cards, modals, and inputs; `8px` radius on buttons and table actions; single-level hairline border (`1px solid #e2e8f0`) or subtle elevation without nested bordered boxes.

### Unverified Assumptions (Clearly Marked & Adaptable)
Because authenticated pages on `https://shreebordwar.velocitydigital.com.np/` require login credentials, the following authenticated dashboard layout decisions are structured assumptions designed to match the verified `#0a3b54` / `#3b82f6` DAD visual identity and remain easily themeable when reference screenshots arrive:
- **Left Sidebar (`260px` expanded, `72px` collapsed):** `#0a3b54` deep navy sidebar with `#ffffff`/`#cbd5e1` items, `#3b82f6` active pill/highlight, collapsible on desktop, slide-over drawer on mobile (`<= 1024px`).
- **Top Header (`64px` height):** White surface with `1px solid #e2e8f0` bottom border, sidebar toggle, active Academic Session indicator, Breadcrumb + Page Title, Notification Bell drawer (mirroring `pwa.js` `Notices` panel), and User Profile dropdown (`Profile`, `Change Password`, `Logout`).
- **Dashboard Grid:** 4-column KPI summary row (with explicit empty/zero-record baseline state when no DB data exists), 2-column analytics charts (Recharts) + recent activity feed, and full-width data tables.

---

## 2. Reusable Component Library (`frontend/src/components/`)

| Component | Path | Responsibility |
| :--- | :--- | :--- |
| `DashboardLayout` | `layout/DashboardLayout.tsx` | Responsive shell combining Sidebar, Header, Breadcrumbs, main viewport, and Footer |
| `Sidebar` | `layout/Sidebar.tsx` | Role-filtered hierarchical menu with nested submenus and mobile drawer |
| `Header` | `layout/Header.tsx` | Top bar with session display, `NotificationPanel`, and `ProfileDropdown` |
| `Breadcrumbs` | `layout/Breadcrumbs.tsx` | Route-aware navigation trail |
| `NotificationPanel` | `layout/NotificationPanel.tsx` | Slide-down notice & alert drawer (mirrors DAD `Notices` UX) |
| `ProfileDropdown` | `layout/ProfileDropdown.tsx` | Current user info, role indicator, password change, logout |
| `StatCard` | `dashboard/StatCard.tsx` | KPI metric card with tabular numerals and empty/loading states |
| `AnalyticsChartCard` | `dashboard/AnalyticsChartCard.tsx` | Recharts wrapper with empty-data fallback |
| `DataTable` | `tables/DataTable.tsx` | Typed column config, server/client sort, row actions, mobile horizontal scroll |
| `SearchBar` | `tables/SearchBar.tsx` | Debounced search input |
| `FilterPanel` | `tables/FilterPanel.tsx` | Multi-select / date-range / class-section filter toolbar |
| `Pagination` | `tables/Pagination.tsx` | Page size selector + page controls + total record count |
| `FormField` / `SelectField` / `DatePicker` | `forms/` | React Hook Form + Zod integrated accessible controls |
| `FormModal` | `common/FormModal.tsx` | Accessible modal dialog for create/edit workflows |
| `ConfirmationDialog` | `common/ConfirmationDialog.tsx` | Destructive/financial confirmation modal (replaces `window.confirm`) |
| `StateViews` | `common/StateViews.tsx` | `LoadingState`, `EmptyState`, `ErrorState` with retry |

---

## 3. Screen-by-Screen UI Plan (Stage C Preview vs Stage F Live)

Every screen in Stage C uses a clean **API-ready service layer** with honest `"Pending backend database connection"` / empty baseline states (no fake student/payment records!).

1. **`/login` — DAD Login Screen** (`Verified` layout & styling): Split-pane navy `#0a3b54` + 3-slide photo panel, username/password validation (React Hook Form + Zod), `"Keep me signed in on this device"` checkbox, configurable `SchoolSettings` title/logo.
2. **`/admin/*` — Admin Portal:**
   - `/admin/dashboard` (KPIs, attendance & fee charts, recent activity, quick links — *Assumption layout pending reference screenshots*)
   - `/admin/students`, `/admin/parents`, `/admin/teachers`, `/admin/hr`, `/admin/academics` (sessions/classes/sections/subjects), `/admin/attendance`, `/admin/timetable`, `/admin/exams`, `/admin/homework`, `/admin/finance`, `/admin/notices`, `/admin/reports`, `/admin/users`, `/admin/settings`
3. **`/teacher/*` — Teacher Portal:** Dashboard, My Classes & Subjects, Students, Attendance Entry/History, Routine, Homework & Assignments, Exam Marks Entry, Performance, Leave Requests, Notices, Profile.
4. **`/student/*` — Student Portal:** Dashboard, Profile, Class & Subjects, Attendance, Routine, Homework & Assignments, Exam Schedule, Results, Fee Status, Notices, Leave Requests, Account Settings.
5. **`/parent/*` — Parent Portal:** Dashboard (with Linked Child Switcher), Linked Children, Academics & Routine, Attendance, Homework, Results, Fees & Payments, Leave Requests, Notices, Profile.
6. **`/hr/*` — HR Portal:** Dashboard, Staff Directory, Departments, Employee Attendance, Leave Approvals, Documents, Payroll Coordination, HR Reports, Notices, Profile.
7. **`/accountant/*` — Accountant Portal:** Dashboard, Fee Structures, Student Fees, Collect Payment, Payment History & Receipts, Pending Dues, Discounts, Expenses, Financial Reports, Profile.
