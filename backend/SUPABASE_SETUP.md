# ASP.NET Core 8 + Supabase PostgreSQL Setup Guide

## 1. Architecture Summary
- **Backend Project:** `/backend/SchoolManagement.sln` (`.NET 8`, EF Core 8 + `Npgsql.EntityFrameworkCore.PostgreSQL`, JWT Bearer + HTTP-only Refresh Token rotation, BCrypt password hashing, Swagger/OpenAPI).
- **Hierarchical Credential Flow:**
  1. **Super Admin (`superadmin`)** registers schools and issues each **School Admin (`admin`)** username & password via `POST /api/v1/superadmin/schools` or `POST /api/v1/superadmin/school-admins`.
  2. **School Admin (`admin`)** issues logins scoped to their `SchoolId` for **Teachers**, **Students**, **Parents**, **HR**, and **Accountants** via `POST /api/v1/users`, `POST /api/v1/students`, `POST /api/v1/parents`, and `POST /api/v1/hr/employees`.

## 2. Applying Migrations to Supabase
Because the `.NET 8 SDK` is not installed inside this preview container, run these commands in a `.NET 8` environment (or share your Supabase direct connection string when ready to apply migrations):

### Option A — Automatic EF Core Migration on Startup (Recommended)
1. Set your Supabase direct PostgreSQL connection string (`Npgsql` format) in environment variables (never commit secrets):
   ```bash
   export ConnectionStrings__DefaultConnection="Host=db.<PROJECT_REF>.supabase.co;Port=5432;Database=postgres;Username=postgres;Password=<PASSWORD>;Ssl Mode=Require;Trust Server Certificate=true"
   export Jwt__SigningKey="<MIN_32_CHAR_RANDOM_SECRET>"
   export SeedSuperAdmin__Username="superadmin"
   export SeedSuperAdmin__Password="<STRONG_PASSWORD>"
   export SeedSuperAdmin__Email="admin@yourdomain.com"
   ```
2. Run the API (which executes `await db.Database.MigrateAsync()` automatically on startup):
   ```bash
   cd backend
   dotnet restore
   dotnet run --project src/SchoolManagement.API --urls http://localhost:5000
   ```

### Option B — CLI Migration (`dotnet ef`)
```bash
cd backend
dotnet ef database update --project src/SchoolManagement.Infrastructure --startup-project src/SchoolManagement.API
```

### Option C — Direct SQL in Supabase SQL Editor
Run `/backend/migrations/supabase_initial_migration.sql` directly inside the Supabase SQL Editor.
