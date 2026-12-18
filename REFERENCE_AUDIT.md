# REFERENCE AUDIT — Shree Bordwar School Management System (DAD)

**Reference URL:** `https://shreebordwar.velocitydigital.com.np/`  
**Audit Date:** 2026-12-17  
**Audit Method:** Direct HTTP/HTML/asset inspection of publicly reachable endpoints (`/`, `/pwa/manifest.json`, `/pwa/js/pwa.js`, `/robots.txt`). Authenticated pages behind PHP session login (`PHPSESSID`) were **not** accessed because no authorized credentials were provided.

---

## 1. Executive Summary of Verified Findings

The live reference site at `https://shreebordwar.velocitydigital.com.np/` runs a PHP web application branded as **DAD (Digital Administration Desk)**, built around an `/HRMS/` application directory and a PWA shell (`/pwa/`).

| Area | Observable Finding | Status |
| :--- | :--- | :--- |
| **Platform Identity** | Title: `DAD Login · Digital Administration Desk`; PHP session cookie (`PHPSESSID`); `/login.php` entry point; `/HRMS/` module directory | **Verified** |
| **Displayed Branding** | Login page displays `"Digital Administration Desk"` badge, `"Nightangel Higher Secondary School"` heading, and `HRMS/images/logo.png`; `/pwa/manifest.json` displays `"Gyan Jyoti English Boarding School"` / `"Parent portal"` | **Verified** |
| **Login Page (`/` / `/login.php`)** | Split-pane desktop layout (45% dark navy `#0a3b54` login pane + 55% Unsplash photo slider pane); responsive stacked tablet (`<=992px`) and card-only mobile (`<=768px`) layouts | **Verified** |
| **Login Form Fields** | `username` text input (`placeholder="Enter Username"`, `fa-user` icon), `password` password input (`placeholder="Enter Password"`, `fa-lock` icon), `Login` submit button (`name="btnLogin"`), plus PWA-injected `"Keep me signed in on this device"` checkbox (`dad_keep=1` 30-day cookie) | **Verified** |
| **Login Missing Controls** | No password visibility toggle, no "Forgot Password" link, no self-registration link on the login page | **Verified** (`Not Available in Reference` on login UI) |
| **Portal Routes (from `pwa.js`)** | `/login.php` (Login), `/HRMS/StudentPortalNew.php` (Parent/Student portal), staff portals (Admin, Teacher) | **Partially Verified** (routes/comments observed in `pwa.js`; page contents behind auth) |
| **Notification & PWA Mechanics** | Service worker `/sw.js`, `"Get the app"` install prompt/QR dialog (`/pwa/app.html`), offline status banner, staff floating circular bell (`#dad-bell`) with `Notices` panel, parent dropdown `"Turn on alerts"` item | **Verified** (via `pwa.js`) |
| **Authenticated Admin Dashboard** | Layout, sidebar navigation, stat cards, charts, tables, CRUD workflows | **Unverified** (behind authentication) |
| **Authenticated Role Portals** | Teacher, Student, HR, Parent (`/HRMS/StudentPortalNew.php`), Accountant screens and permissions | **Unverified** (behind authentication) |

---

## 2. Login System Audit (Detailed)

### Verified UI & Behavior
- **Document Title:** `DAD Login · Digital Administration Desk`
- **Layout Structure:**
  - Outer `.page-wrapper`: `max-width: 1100px`, `min-height: 580px`, `border-radius: 24px`, `box-shadow: 0 25px 40px -12px rgba(0, 0, 0, 0.25)`, white container on `#f1f5f9` page background.
  - Left `.login-pane` (`flex: 1 1 45%`, background `#0a3b54`): centered header with `.company-logo` (`72x72px` circular wrapper holding `70x50px` logo image), `.admin-badge` (`Digital Administration Desk`), `.company-title` (`Nightangel Higher Secondary School`), `50px x 3px` `#3b82f6` divider, subtitle `"Enter your account details below."`, and form `#LoginForm`.
  - Right `.slider-pane` (`flex: 1.2 1 55%`, `#0b1c2b`): 3 rotating full-cover slides switching every 5000ms, subtle gradient scrim on left edge. Hidden on `<= 768px`.
- **Form Controls:**
  - `username` (`type="text"`, `required`, `autocomplete="off"` on form)
  - `password` (`type="password"`, `required`)
  - `#dad-keep` checkbox (`"Keep me signed in on this device"`), pre-checked on standalone PWA or coarse pointer devices, persisted in cookie `dad_keep=1` (`max-age=2592000`).
  - Submit button `.login-btns` (`#3b82f6`, hover `#2563eb`, label `"Login"`).
- **Error / Alert Styling Observed in CSS:**
  - `.alert-danger` (`#fee2e2` bg, `#991b1b` text, `#fecaca` border)
  - `.alert-warning` (`#fef3c7` bg, `#92400e` text, `#fde68a` border)
- **Unverified Login Behaviors:**
  - Exact server-side invalid credential error copy.
  - Role-based post-login redirect URLs (aside from `/HRMS/StudentPortalNew.php` for parents/students).
  - Session expiration timeout duration (beyond 30-day `DAD_KEEP_DAYS` hint in `pwa.js`).
  - Exact logout endpoint URL (`#logoutbt` or `a[href*="logout"]` referenced in `pwa.js`).

---

## 3. Requests Required to Complete Full Verification

Because authenticated pages cannot be inspected without authorized credentials, please provide screenshots or screen recordings of the live reference system for:
1. **Admin Dashboard** (full viewport showing top bar, sidebar with all menus expanded, KPI cards, charts, tables, and footer).
2. **Each Sidebar Module & Submenu** (Student, Teacher/HR, Academic/Class/Subject, Attendance, Exams/Results, Fees/Accounts, Notices, Settings, Reports).
3. **Role-Specific Portals** (Student/Parent at `/HRMS/StudentPortalNew.php`, Teacher, HR, Accountant).
4. **Representative Create/Edit Modal or Form & Data Table** (showing exact columns, filters, search, pagination, and export buttons).
