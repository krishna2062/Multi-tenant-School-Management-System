# UI DESIGN REFERENCE — Shree Bordwar School Management System (DAD)

**Reference URL:** `https://shreebordwar.velocitydigital.com.np/`  
**Verification Note:** Login screen tokens and PWA overlay tokens are **Verified** directly from live CSS/JS. Authenticated dashboard layout, sidebar, cards, and table styles remain **Unverified** until screenshots are supplied.

---

## 1. Verified Design Tokens (Extracted from Live Login & PWA Shell)

### Color Palette (`:root` variables from live site)
| Token | Hex Value | Observed Usage | Status |
| :--- | :--- | :--- | :--- |
| `--navy` | `#0a3b54` | Login left pane background, PWA `theme_color` & `background_color` | **Verified** |
| `--navy-light` | `#0f4b6b` | Secondary navy tone defined in `:root` | **Verified** |
| `--accent` | `#3b82f6` | Login primary button, header divider bar, focus outline, PWA bell/pill background | **Verified** |
| `--accent-hover` | `#2563eb` | Login button hover, parent menu link highlight (`#2563eb`) | **Verified** |
| `--input-bg` | `#1e293b` | Dark slate input background on navy login pane | **Verified** |
| `--input-border` | `#334155` | Input border on login pane | **Verified** |
| `--text-muted` | `#94a3b8` | Muted helper text and input icons | **Verified** |
| Page Canvas | `#f1f5f9` | Body background on desktop (`#eef2f6` on mobile) | **Verified** |
| `--error-bg` / `--error-text` | `#fee2e2` / `#991b1b` | Error alert banner (`border: #fecaca`) | **Verified** |
| `--warning-bg` / `--warning-text` | `#fef3c7` / `#92400e` | Warning alert banner (`border: #fde68a`) | **Verified** |
| Offline Banner | `#475569` | Fixed top offline notice bar (`#fff` text) | **Verified** |

### Typography, Radii & Shadows (Verified on Login)
- **Font Stack (Reference Login):** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif` *(Note: For dashboard UI readability and crisp tabular figures, we will pair clean geometric sans with `tabular-nums` / monospace metrics once dashboard typography is confirmed).*
- **Icon Library:** Font Awesome 6 Free (`pwa.js`, login) / Lucide React (planned React implementation — confirm icon mapping).
- **Card Radius:** `24px` on login wrapper; `12px` on inputs, buttons, alerts, and PWA notices drawer.
- **Shadow:** `0 25px 40px -12px rgba(0, 0, 0, 0.25)` on login wrapper; `0 10px 30px rgba(0, 0, 0, 0.25)` on notices drawer.

### Login Layout Geometry (Verified)
- Desktop split card: `max-width: 1100px`, `min-height: 580px`, left pane `flex: 1 1 45%`, right slider pane `flex: 1.2 1 55%`.
- Tablet (`<= 992px`): vertical stack (`max-width: 580px`), slider moved above (`order: -1`, `height: 220px`).
- Mobile (`<= 768px`): slider hidden (`display: none`), single card `max-width: 420px`, `border-radius: 28px`.

---

## 2. Unverified Dashboard Design Specifications (Pending Screenshots)

The following measurements and styles must be verified from Admin/Portal screenshots before finalizing the dashboard layout:

| Component | Details Needed | Status |
| :--- | :--- | :--- |
| **Sidebar** | Width (`240px` vs `260px`), background (`#0a3b54` navy vs white/slate), active item highlight, submenu indentation, collapse toggle | **Unverified** |
| **Top Header** | Height, background, breadcrumbs, school switcher/academic year indicator, profile dropdown, notification trigger | **Unverified** |
| **KPI Cards** | Grid columns (3 or 4), icon style, font sizes, border vs shadow | **Unverified** |
| **Data Tables** | Row density, zebra striping vs hairline borders, header background, inline action buttons vs action dropdowns | **Unverified** |
| **Modals & Forms** | Modal widths, two-column vs single-column field layout, validation placement | **Unverified** |
| **Charts** | Chart types (bar, line, doughnut), library/color series | **Unverified** |
