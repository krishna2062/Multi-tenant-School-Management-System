# STAGE B — Software Requirements & Architecture Specification

**Reference:** `https://shreebordwar.velocitydigital.com.np/`  
**Reference Platform:** Digital Administration Desk (DAD)  
**Document Status:** Stage B Complete — Ready for Gate Review & Milestone 1 Approval  
**Database Gate:** **ON HOLD** (No PostgreSQL provisioning, connection, or migrations authorized yet)

---

## 1. Confirmed Technology Stack

### Frontend (`frontend/` or workspace `src/`)
- React 19, TypeScript (strict mode), Vite
- Tailwind CSS
- React Router DOM
- Axios (centralized client with JWT Bearer + refresh token interceptor)
- React Hook Form + Zod validation
- Lucide React icons
- Recharts for analytics charts

### Backend (`backend/` — Genuine C# / ASP.NET Core 8)
- ASP.NET Core 8 Web API (`SchoolManagement.API`, `SchoolManagement.Application`, `SchoolManagement.Domain`, `SchoolManagement.Infrastructure`, `SchoolManagement.Tests`)
- Entity Framework Core 8 + Npgsql (`PostgreSQL`)
- Repository & Service architecture, DTO contracts, FluentValidation, Swagger/OpenAPI
- JWT Access Tokens + Refresh Token rotation & revocation + RBAC policies
- **Runtime Note:** The current AI Studio container does not include the `.NET 8 SDK`. Per project mandate, the backend will be authored as genuine, production-structured C# / ASP.NET Core 8 source files (never replaced with Express.js), clearly documented for external `.NET 8` runtime execution, while the React/Vite frontend runs live in preview with honest empty/pending-integration states until connected to the ASP.NET Core + PostgreSQL host.

---

## 2. Branding & Verification Guardrails

Three tenant signals exist in the public reference:
- Subdomain: `shreebordwar.velocitydigital.com.np`
- Login heading: `Nightangel Higher Secondary School`
- PWA manifest (`/pwa/manifest.json`): `Gyan Jyoti English Boarding School` (`Parent portal`)

All school name/logo/tagline values will be isolated inside `SchoolSettings` rather than hardcoded or merged, and all authenticated UI surfaces remain marked **Assumption (pending reference screenshots)** until verified.

---

## 3. Stage B Deliverables Index

- `REFERENCE_AUDIT.md` — Live public login & PWA inspection (`Verified` vs `Unverified`)
- `ADMIN_DASHBOARD_ANALYSIS.md` — Admin structural signals & pending verification items
- `STAGE_B_SPECIFICATION.md` — Master architecture & stack alignment (this document)
- `ROLE_PERMISSION_MATRIX.md` — 6-role granular RBAC matrix & sidebar scopes
- `DATABASE_ERD.md` — Normalized 45-entity PostgreSQL ERD, constraints, indexes & deferred migration plan
- `UI_DESIGN_SPECIFICATION.md` — DAD design system, reusable component catalog & screen-by-screen UI plan
- `MODULE_INVENTORY.md`, `BUSINESS_WORKFLOWS.md`, `IMPLEMENTATION_ROADMAP.md` — Supporting Stage A/B records
