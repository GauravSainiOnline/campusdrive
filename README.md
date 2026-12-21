# CampusDrive — Multi-Tenant SaaS File Vault

## 1. Project Overview

- **Project Name:** CampusDrive
- **Name:** [GAURAV SAINI]
- **University Roll Number:** 2500320100505
- **Problem Chosen:** Problem 3 — CampusDrive
- **Summary:** Multi-tenant SaaS file vault with cloud object storage, 15 MB quota, versioning, expiring links. *(14 words)*

---

## 2. System Parameters

All fixed hackathon system parameters are defined in a single configuration file: [`backend/config/parameters.js`](backend/config/parameters.js).

| Parameter | Value | Config Key |
| :--- | :--- | :--- |
| Quota per tenant | `15 MB` (`15728640` bytes) | `QUOTA_MB` / `QUOTA_BYTES` |
| Share-link expiry | `10 minutes` | `SHARE_LINK_EXPIRY_MINUTES` |
| Versions kept per file | `3` (oldest auto-deleted) | `MAX_VERSIONS` |
| Allowed file types | `PDF, PNG, JPG, DOCX` | `ALLOWED_EXTENSIONS` |

---

## 3. Technical Architecture

![CampusDrive Architecture Diagram](docs/architecture.png)

| Layer | Technology & Platform | Service Model | Why This Model & Choice |
| :--- | :--- | :--- | :--- |
| **Application (User-Facing)** | CampusDrive Web App | **SaaS** (Software as a Service) | Multiple ABES clubs and departments (tenants) share one deployed web application with logical data isolation, quotas, and self-service file management. |
| **Frontend (UI)** | React + Vite on **Vercel** | **PaaS** (Managed Static/Edge Hosting) | Zero-config CI/CD builds from GitHub, global CDN edge delivery, and HTTPS without managing web servers or OS patches. |
| **Backend (REST API)** | Node.js + Express on **Render** | **PaaS** (Platform as a Service) | Runs a stateless Express API without managing VMs or Linux servers (unlike IaaS), and avoids serverless 4.5 MB request body caps so 15 MB file uploads work through `POST /api/files`. |
| **Database** | PostgreSQL on **Supabase** | **PaaS / DBaaS** (Managed Database) | Stores tenants, users, file metadata, version history, expiring share tokens, and activity logs persistently across backend restarts. |
| **Object Storage** | **Supabase Storage** (Private Bucket) | **PaaS / Cloud Object Storage** | Stores actual file bytes durably outside Render's ephemeral local disk, ensuring zero data loss on redeploys/restarts. |

---

## 4. Proof of Zero Cost

- **Vercel (Hobby Plan):** Free tier for personal/non-commercial frontend hosting.
- **Render (Free Web Service):** Free tier (750 instance hours/month).
- **Supabase (Free Tier):** Free Postgres (500 MB) + Supabase Storage (1 GB).
- **GitHub (Free):** Public repository hosting.
- **Confirmation:** **No credit card or debit card was entered on any platform, and no paid or pay-as-you-go plan was started.**

---

## 5. Scaling to 800 Users

If all 800 ABES students open and upload/download files simultaneously:

1. **What Fails First:**
   - **Backend RAM & Event Loop on Render Free:** The free tier runs a **single instance** with ~512 MB RAM and shared CPU. Because `multer.memoryStorage()` temporarily holds uploaded files (up to 15 MB) in RAM while streaming them to Supabase Storage, ~30–40 concurrent 15 MB uploads would exhaust memory (`OOM`) and queue remaining HTTP requests.
   - **Database & Storage Bandwidth:** Free-tier Postgres connection limits and Supabase Storage egress/concurrency throttling would become the secondary bottleneck.
2. **How Elasticity Handles It:**
   - **Horizontal Auto-Scaling (Stateless Design):** Because the Express backend stores **zero state** in server memory or local disk (JWT auth + Supabase Postgres + Supabase Storage), an orchestrator can automatically spin up multiple backend instances behind a load balancer when CPU/RAM crosses a threshold, and scale down to zero/minimum when traffic drops.
   - **Direct-to-Object-Storage Presigned URLs:** Moving file transfer bytes to short-lived signed upload/download URLs offloads heavy binary traffic directly to Supabase Storage's CDN/object layer, leaving the backend API lightweight for metadata and authorization checks.
   - **Connection Pooling:** Enabling Supabase's pooled connection string (Supavisor/PgBouncer) handles hundreds of concurrent database queries safely.

---

## 6. Setup and API

### Running Locally

1. **Clone the repository:**
   ```bash
   git clone <YOUR_GITHUB_REPO_URL>
   cd campusdrive
   ```
2. **Configure Backend (`backend/.env`):**
   Copy `backend/.env.example` to `backend/.env` and fill in values for these variables:
   - `PORT`
   - `ROLL_NO`
   - `FRONTEND_URL`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_STORAGE_BUCKET`
   - `JWT_SECRET`
3. **Initialize Supabase:**
   - Create a **private** storage bucket named `campusdrive-files`.
   - Run `backend/supabase/schema.sql` in the Supabase SQL Editor.
4. **Start Backend:**
   ```bash
   cd backend
   npm install
   npm run dev
   ```
5. **Configure & Start Frontend (`frontend/.env`):**
   Copy `frontend/.env.example` to `frontend/.env` and set:
   - `VITE_API_URL` (e.g., `http://localhost:5000`)
   ```bash
   cd ../frontend
   npm install
   npm run dev
   ```

### REST API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Returns `{ roll_no, problem, commit }` |
| `POST` | `/api/auth/register-tenant` | Public | Creates a new tenant and registers creator as `owner` |
| `POST` | `/api/auth/join-tenant` | Public | Joins an existing tenant via invite code as `member` |
| `POST` | `/api/auth/login` | Public | Logs in and returns a Bearer JWT |
| `GET` | `/api/auth/me` | Bearer | Returns current user and tenant metadata |
| `GET` | `/api/files` | Bearer | Lists all files and versions belonging to the user's tenant |
| `POST` | `/api/files` | Bearer | Uploads a file (`PDF/PNG/JPG/DOCX`), enforces 15 MB quota, deduplicates via SHA-256, keeps max 3 versions |
| `GET` | `/api/files/:id/download` | Bearer | Downloads/previews (`?inline=1`) file from Supabase Storage (`403` if wrong tenant) |
| `POST` | `/api/files/:id/restore` | Bearer | Restores an older version (`{ versionId }`) as active |
| `POST` | `/api/files/:id/share` | Bearer | Creates a 10-minute expiring share link |
| `DELETE` | `/api/files/:id` | Bearer | Deletes file + all versions and frees quota immediately |
| `GET` | `/s/:token` | Public | Downloads shared file if active; returns `HTTP 410` after 10-minute expiry |
| `GET` | `/api/tenants/:id/usage` | Bearer | Returns quota, usage, deduplication savings, and activity/usage history (`403` if `:id` != user's tenant) |

---

## 7. Important Links

- **Live Demo (Frontend):** `[https://campusdrive-phi.vercel.app]`
- **Backend `/health` Endpoint:** `[https://campusdrive-llki.onrender.com/health]`
- **GitHub Repository:** `[https://github.com/GauravSainiOnline/campusdrive]`
- **Demo Video (2–3 min):** `[https://drive.google.com/drive/folders/11OoNrCHni9d5JNcxDlK6MjgUWaeGUyWa?usp=sharing]`

---

## 8. Declaration

I declare that this project is my own individual work completed within the 48-hour hackathon window, and I can explain every file and design decision in this repository.

- **AI Tools Used:** Antigravity AI coding assistant (used for architecture planning, code scaffolding, debugging, and test verification).
