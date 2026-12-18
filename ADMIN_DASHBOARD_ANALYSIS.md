# ADMIN DASHBOARD ANALYSIS — Shree Bordwar School Management System (DAD)

**Reference URL:** `https://shreebordwar.velocitydigital.com.np/`  
**Verification Status:** Primarily **Unverified** (behind authentication), with limited structural signals **Partially Verified** from `/pwa/js/pwa.js`.

---

## 1. Observable Structural Signals (Verified / Partially Verified)

From inspection of `/pwa/js/pwa.js`:

| Element | Observation | Status |
| :--- | :--- | :--- |
| **Portal Architecture** | Admin and Teacher portals run outside `/HRMS/StudentPortalNew.php` and do **not** use the `.dropdown-menu` / `.custom-dropdown-menu` `#logoutbt` pattern used in the parent portal | **Partially Verified** |
| **Staff Notification Bell** | Admin/Teacher portals rely on `#dad-bell` floating circular button (`36x36px`, `#3b82f6`, bottom-right `14px`) opening a `320px`-wide `Notices` drawer with `"Turn on alerts"` toggle and notice list | **Verified** (PWA layer) |
| **SweetAlert2 Dialogs** | References `window.Swal` (`Swal.fire`), indicating SweetAlert2 is part of the authenticated frontend stack | **Partially Verified** |
| **Font Awesome 6 + Bootstrap-style classes** | Login loads Font Awesome 6.4.0; `pwa.js` checks `.dropdown-menu`, `.me-2`, `.text-danger`, indicating Bootstrap 5 + Font Awesome 6 conventions | **Partially Verified** |

---

## 2. Unverified Admin Dashboard Elements (Pending User Screenshots)

To clone the reference Admin Dashboard accurately without inventing a generic template, the following items are explicitly marked **Unverified** until screenshots or recordings are provided:

- **Overall Layout & Chrome:**
  - Sidebar width, background color, collapsed/expanded behavior, and mobile drawer trigger — **Unverified**
  - Top header bar height, school logo placement, academic year/session switcher, user profile menu, and logout button location — **Unverified**
  - Footer text/links — **Unverified**
- **Sidebar Menu Hierarchy:**
  - Exact menu labels, ordering, icons, and nested submenus — **Unverified**
- **Dashboard Summary Cards (KPIs):**
  - Card count, exact titles, metrics (e.g., Total Students, Staff/Teachers, Today's Attendance, Fee Collection/Dues), icons, and color scheme — **Unverified**
- **Charts & Visualizations:**
  - Presence and type of attendance/finance/enrollment charts — **Unverified**
- **Activity Feeds, Tables & Quick Actions:**
  - Recent admissions, recent fee payments, attendance summary widgets, upcoming exams, quick action shortcuts, and notice widgets — **Unverified**

---

## 3. Verification Checklist Before Stage C (Admin UI Build)

Before implementing the Admin Dashboard UI:
- [ ] Confirm sidebar menu structure and exact labels via Admin screenshots.
- [ ] Confirm top bar & profile/logout placement via Admin screenshots.
- [ ] Confirm KPI cards, charts, and table columns on the main dashboard screen.
- [ ] Confirm whether the reference uses Nepali/BS (Bikram Sambat) dates alongside Gregorian dates, and currency (`NPR` / `Rs.`).
