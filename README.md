# SmartField — Enterprise Field Service Management System (FSMS)

A full-stack, responsive Field Service Management System for managing field service engineers providing **Software (SW)**, **Hardware (HW)**, and **Combined (SW + HW)** support across multiple client sites.

## Architecture & Tech Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide Icons, SheetJS (`xlsx`), jsPDF + AutoTable
- **Backend & Database**:
  - **Local Full-Stack Server (Out-of-the-Box)**: Node.js Express API (`server/index.mjs`) + SQLite (`node:sqlite`, `server/data/fsms.sqlite`) with PBKDF2/scrypt password hashing, HMAC-SHA256 JWT auth, role-based access control, multipart file uploads (`server/uploads/`), and audit logging.
  - **Production Supabase / PostgreSQL**: Complete SQL migrations and RLS policies in `supabase/migrations/001_schema.sql` and `002_rls.sql`.

## Quick Start (Local)
```bash
npm install
npm run dev
```
This starts:
- **Web App**: http://localhost:5173
- **API Server**: http://localhost:4000

### Demo Accounts (All 3 Roles)
| Role | Email | Password |
|---|---|---|
| **Administrator** | `admin@fsms.io` | `Admin123!` |
| **Field Service Manager** | `manager@fsms.io` | `Manager123!` |
| **Field Service Engineer** | `alex.r@fsms.io` | `Engineer123!` |

> Note: Demo records are clearly badged with **Demo**. Administrators can clear all demo records via **Admin & Audit → Clear Demo Data**.

## Production Deployment (Supabase + Vercel/Netlify)
1. Create a Supabase project and run `supabase/migrations/001_schema.sql` and `supabase/migrations/002_rls.sql` in the SQL Editor.
2. Create an initial Admin user in Supabase Auth, then insert their profile row into `public.profiles` with `role = 'admin'`.
3. Copy `.env.example` to `.env` and populate `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Deploy the Vite frontend (`npm run build`, output `dist/`) to Vercel or Netlify with the environment variables configured.

## Database Backup & Recovery Strategy
- **Local SQLite**: Schedule daily snapshots of `server/data/fsms.sqlite` and `server/uploads/` using `sqlite3` `.backup` or Node `node:sqlite` `backup()`.
- **Supabase / PostgreSQL**: Enable Point-in-Time Recovery (PITR) and automated daily backups in Supabase Project Settings.
