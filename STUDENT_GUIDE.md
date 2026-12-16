# صدقتي (Sadaqati) — Student Guide & University Jury Presentation Manual

Welcome to the developer and presentation guide for **صدقتي (Sadaqati)**, a humanitarian Zakat and Sadaqah donation platform built to connect verified families and community causes with donors transparently.

This guide is written in simple, clear language so you can understand, modify, and confidently present every part of the project to a university evaluation jury.

---

## 1. Project Description

**صدقتي (Sadaqati)** solves a real trust problem in online charity:
- **Beneficiaries** (people in need) can confidentially submit an assistance request with their contact info, situation details, supporting documents, and payout account (CCP / Bank RIB). Their personal identity stays **private**.
- **Administrators** review requests, inspect verification attestations, approve or reject campaigns, record payout transfers, and monitor reports.
- **Donors** browse verified, anonymized campaigns (Elderly Support, Food Assistance, Education, Family Support, Medical Aid, etc.), choose a donation amount, and receive an official receipt.
- **Public Transparency Ledger** lets anyone inspect total funds collected, campaign progress charts, expense updates, and audit logs without exposing private beneficiary data.
- Supports **Arabic (RTL)**, **French**, and **English**, plus **Light/Dark mode**.

---

## 2. Technologies Used

| Technology | Simple Explanation | Why We Use It Here |
| --- | --- | --- |
| **React** | A JavaScript library for building interactive screens out of reusable components. | Builds pages, cards, forms, and dashboards without reloading the page. |
| **TypeScript / JavaScript** | JavaScript adds logic and interactivity; TypeScript adds safety checks for variable types. | Prevents typos and bugs before the website runs. |
| **Vite** | A fast build tool and local development server. | Bundles React files cleanly for browsers and Vercel. |
| **Tailwind CSS** | A CSS framework using short utility classes (`bg-white`, `rounded-2xl`, `p-6`). | Keeps the green (`#176B45`), white, and gold (`#D9A441`) design consistent and responsive. |
| **Express (`server.ts`)** | A lightweight Node.js backend web server. | Validates forms, protects private files, talks securely to Supabase, and enforces admin rules. |
| **Supabase** | An open-source backend platform built on PostgreSQL + Authentication. | Stores users, campaigns, requests, donations, and enforces Row Level Security (RLS). |
| **Vercel** | A cloud hosting platform for web apps and serverless APIs. | Hosts the frontend static build and runs Express routes through `api/index.ts`. |

---

## 3. Simplified Project Structure

```text
sadaqati/
├── api/
│   └── index.ts                  # Entry point for Vercel serverless backend functions
├── public/                       # Static assets & uploaded images
├── server/
│   ├── db.ts                     # Local SQLite database + seed data helpers for offline/dev fallback
│   ├── payments.ts               # Payment gateway status & simulated CIB checkout logic
│   └── payments.test.ts          # Unit tests for payment logic
├── supabase/
│   ├── migrations/               # SQL scripts creating tables, triggers, and RLS security policies
│   └── functions/                # Optional Supabase Edge Functions (admin management)
├── src/
│   ├── services/                 # Clean, single-purpose functions for talking to API & Supabase
│   │   ├── authService.ts        # Login, registration, logout, profile updates, password reset
│   │   ├── campaignService.ts    # Loading campaigns, payment gateways, creating donation pledges
│   │   ├── assistanceService.ts  # Uploading docs, submitting aid requests, loading dashboards
│   │   ├── adminService.ts       # Admin actions (approve/reject, transfers, CSV export, users)
│   │   └── campaignService.test.ts
│   ├── contexts/                 # Global React state shared across all pages
│   │   ├── AuthContext.tsx       # Holds currently logged-in user & auth token in memory
│   │   ├── SupabaseContext.tsx   # Connects browser to Supabase Auth & handles reset links
│   │   └── ThemeContext.tsx      # Light / Dark theme toggle
│   ├── pages/                    # One file per page URL (/discover, /login, /dashboard/admin, ...)
│   ├── components/               # Reusable UI pieces (Header, Footer, Case Card, Pledge Dialog...)
│   ├── lib/                      # Validation rules, Zakat math, RBAC permissions, helpers & tests
│   ├── data/                     # Baseline verified humanitarian campaigns & images
│   ├── i18n/                     # Translations for English, French, and Arabic (RTL)
│   ├── types/                    # TypeScript interfaces describing database records
│   ├── App.tsx                   # Main router connecting URLs to pages
│   └── main.tsx                  # Starts React inside index.html
├── server.ts                     # Express backend server (all /api/* routes)
├── package.json                  # Project scripts and installed packages
├── vercel.json                   # Tells Vercel how to route /api/* and React pages
└── STUDENT_GUIDE.md              # This documentation file
```

---

## 4. Role of Each Important File

- **`src/App.tsx`**: Maps every URL (like `/`, `/discover`, `/request-assistance`, `/login`, `/dashboard/admin`) to its page component inside `<Routes>`.
- **`src/contexts/AuthContext.tsx`**: Stores the current `user` and `token` in memory so every page knows if you are signed in as a donor, beneficiary, organizer, or admin.
- **`src/contexts/SupabaseContext.tsx`**: Initializes the browser Supabase client and watches for password-recovery or email-confirmation links.
- **`src/services/authService.ts`**: Contains clear functions for `loginUser`, `registerUser`, `restoreUserSession`, `sendPasswordResetEmail`, `saveNewPasswordFromRecovery`, `changeCurrentUserPassword`, and `logoutUser`.
- **`src/services/campaignService.ts`**: Contains `getDonationCases`, `getCampaignDetails`, `getTransparencyLedger`, `getPaymentGateways`, and `createDonationPledge`.
- **`src/services/assistanceService.ts`**: Contains `uploadSupportingDocument`, `submitAssistanceRequest`, `getDashboardSummary`, `markNotificationAsRead`, and `submitUserFeedback`.
- **`src/services/adminService.ts`**: Contains `approveAssistanceRequest`, `rejectAssistanceRequest`, `updateCampaignDecision`, `createBeneficiaryTransfer`, `downloadAdminCsvReport`, `updateUserAccount`, and `downloadPrivateDocument`.
- **`src/lib/validation.ts`**: Checks emails, passwords, donation amounts, Algerian wilayas, CCP/RIB numbers, and uploaded file sizes/types before saving.
- **`src/lib/admin-rbac.ts`**: Enforces Role-Based Access Control (who is `super_admin`, `admin`, `moderator`, and what permissions each role holds).
- **`server.ts`**: Express server handling `/api/*` requests, verifying JWT/session tokens, protecting private beneficiary files, and syncing with Supabase using `SUPABASE_SERVICE_ROLE_KEY`.

---

## 5. Database Tables & Security (Supabase PostgreSQL)

All database schema files are located in `supabase/migrations/`:

| Table Name | Purpose |
| --- | --- |
| `profiles` | Stores each user's role (`donor`, `beneficiary`, `organizer`, `super_admin`), full name, wilaya, country, and preferred language. |
| `admin_roles` | Lists authorized administrators, moderators, permissions, and marks the initial Platform Owner (`houssemmhr213@gmail.com`). |
| `admin_invitations` | Stores secure tokens when the Super Admin invites another administrator. |
| `beneficiary_cases` | Public, anonymized humanitarian campaigns (title, summary, target amount, collected amount, donors count, category, status). |
| `assistance_requests` | Confidential requests submitted by beneficiaries (contains private contact details, uploaded proof filename, and masked CCP/RIB). |
| `donation_pledges` | Records every donation/pledge made by donors with receipt number, payment method, and status. |
| `beneficiary_transfers` | Tracks simulated payout transfers sent from the platform to approved beneficiaries. |
| `campaign_updates` | Progress and expense reports posted by campaign organizers. |
| `fraud_reports` | Reports submitted by visitors if a campaign looks suspicious. |
| `notifications` | Alerts shown inside user dashboards (e.g., request received, verified, donation confirmed). |
| `audit_logs` | Permanent trail of important actions (request submitted, campaign verified, admin modified). |
| `feedback` | Ratings and suggestions submitted on `/feedback`. |

### Why Row Level Security (RLS) Matters
- Public visitors can read **only approved/active** `beneficiary_cases` and anonymized transparency totals.
- Private tables like `assistance_requests` (phone numbers, email, CCP/RIB) are **never** publicly readable from the browser.
- Only authenticated users can view their own data, and only verified admins can approve requests or view private files through the backend.
- `SUPABASE_SERVICE_ROLE_KEY` is **never** placed in `src/` frontend files — it stays strictly on the server (`server.ts` / `src/lib/supabase/server.ts`).

---

## 6. Authentication & Password Recovery Workflow

1. **Registration (`/register`)**:
   - Users can register only as `donor`, `beneficiary`, or `organizer` (admin self-registration is strictly blocked).
   - `authService.registerUser` calls `/api/auth/register` (or Supabase Auth fallback). A database trigger creates the matching `profiles` row automatically.
2. **Login (`/login`)**:
   - `authService.loginUser` verifies credentials via `/api/auth/login` (which sets a secure `HttpOnly` cookie and returns user info) or Supabase Auth.
   - `AuthContext` redirects the user to their dashboard (`/dashboard/donor`, `/dashboard/beneficiary`, `/dashboard/organizer`, or `/dashboard/admin`).
3. **Password Recovery (`/forgot-password` → `/reset-password`)**:
   - The user enters their email on `/forgot-password`.
   - `sendPasswordResetEmail` asks Supabase Auth to email a secure recovery link pointing to `/reset-password`.
   - Clicking the email link triggers `PASSWORD_RECOVERY` in `SupabaseContext`, shows the new-password form, updates the password via `saveNewPasswordFromRecovery`, and signs the recovery session out cleanly so the user logs in with the new password.
4. **Super Administrator Protection**:
   - Only the Platform Owner (`houssemmhr213@gmail.com`) holds `super_admin` privileges and can invite, edit permissions, or remove other administrators. Database triggers in `009_update_platform_owner_email.sql` prevent deleting or demoting the owner.

---

## 7. University Jury Questions & Simple Answers

### 1. What is React?
React is a library created by Meta for building user interfaces in JavaScript. Instead of reloading the whole web page on every click, React updates only the parts of the screen that changed (like updating a campaign progress bar right after a donation). We organize the site into small reusable pieces called **components** (such as `BeneficiaryCaseCard` or `SiteHeader`).

### 2. What is JavaScript (and TypeScript)?
JavaScript is the programming language that runs inside every web browser and powers interactivity (handling button clicks, validating forms, sending requests to the server). TypeScript is JavaScript with **type checks**—it makes sure a variable expecting a number (like a donation amount in DZD) never accidentally receives text.

### 3. What is Supabase?
Supabase is our cloud backend service built on top of a **PostgreSQL** database. It provides:
- Ready-to-use **Authentication** (signup, login, password reset emails),
- A **PostgreSQL database** for saving campaigns, requests, and donations,
- **Row Level Security (RLS)** rules that control who is allowed to read or write each row.

### 4. What is the purpose of the database?
Without a database, all campaigns, requests, and donations would disappear whenever the server restarts or the user refreshes the page. The database permanently stores user profiles, assistance requests, approved humanitarian cases, donation receipts, and audit logs so data stays synchronized across devices.

### 5. How does user registration work?
1. The student/visitor fills out the registration form on `/register` (name, email, password, role, wilaya).
2. `validateRegistrationForm` checks that all inputs are valid and blocks self-registration as an admin.
3. `registerUser` sends the form to `/api/auth/register` (or Supabase Auth).
4. Supabase stores the encrypted password in `auth.users`, and a SQL trigger automatically inserts the user's role and profile details into `public.profiles`.

### 6. How does the login system work?
1. The user enters their email and password on `/login`.
2. `loginUser` sends credentials to `/api/auth/login` (with Supabase Auth fallback).
3. Supabase verifies the hashed password and issues a secure JWT access token.
4. The backend looks up the user's profile and `admin_roles`, sets a secure `HttpOnly` cookie, and sends the user profile back to `AuthContext`, which redirects them to their role dashboard.

### 7. How does a beneficiary submit an assistance request?
1. On `/request-assistance`, the beneficiary completes a 4-step form: personal contact details, situation & amount, supporting document upload, and private CCP/RIB payout account.
2. Each step is checked by `validateAssistanceRequest` (valid phone, email, 5,000–10,000,000 DZD range, valid CCP/RIB).
3. `uploadSupportingDocument` uploads proof privately to `/api/uploads`.
4. `submitAssistanceRequest` sends the request to `POST /api/assistance-requests`, saves it with status `pending_review`, masks the CCP/RIB for display, and generates a tracking ticket (`REQ-2026-...`). Submitting a request does **not** auto-approve it—an admin must verify it first.

### 8. How does an administrator approve a request?
1. An authorized admin signs in and opens `/dashboard/admin`.
2. In the **Assistance Requests** tab, the admin reviews the request details and can click the attached supporting file to inspect its simulated verification attestation.
3. When the admin clicks **Verify / Approve**, `approveAssistanceRequest` calls `POST /api/admin/requests/:id/verify`.
4. The backend checks that the caller actually has the `approve_reject_requests` permission (never trusting the frontend alone), changes the status to `verified`, creates an anonymized public case in `beneficiary_cases` (removing private phone/email/CCP), records an audit log, and notifies the beneficiary.

### 9. How does the donation system work?
1. On `/discover` or `/donate/:id`, a donor selects a verified case and enters an amount (minimum 500 DZD) and payment method (`CIB Demo`, `Edahabia`, `BaridiMob`, or `Pledge Intent`).
2. `createDonationPledge` sends the contribution to `POST /api/pledges`.
3. Note: Real merchant gateways (`Edahabia`/`BaridiMob`) require merchant API keys before marking a payment as paid, while `CIB Demo` clearly displays a simulation banner (`DEMO_PAYMENT_NOTICE`).
4. The backend creates a row in `donation_pledges`, generates a unique receipt (`SDQ-RCP-...`), and updates `pledged_amount_dzd` and `donors_count` on the campaign.

### 10. How does the frontend communicate with the database?
The React frontend communicates in two safe ways:
1. **Through our Express API (`/api/...`)**: Service functions in `src/services/` use `fetch()` to call routes in `server.ts`. The server verifies the user's session, validates inputs, enforces permissions, and writes to Supabase using the server-only key.
2. **Through Supabase Client (`@supabase/supabase-js`)**: For public reads (like viewing verified campaigns) or authentication (`signIn`, `resetPasswordForEmail`), the browser uses the public `VITE_SUPABASE_ANON_KEY`, protected by PostgreSQL Row Level Security (RLS) policies.

---

## 8. How to Run the Project Locally

1. **Install Node.js 22+** and verify with `node -v`.
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Create `.env`** from `.env.example` and fill in your Supabase project credentials:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, never `VITE_`)
4. **Start the development server** (runs Express + Vite together on port `3000`):
   ```bash
   npm run dev
   ```
5. **Run automated tests & build checks**:
   ```bash
   npx --yes tsx --test server/payments.test.ts src/lib/*.test.ts src/services/*.test.ts
   npm run lint
   npm run build
   ```

---

## 9. How to Deploy to Vercel

1. Push the repository to GitHub and import it into **Vercel**.
2. Keep the existing **`vercel.json`** and **`api/index.ts`** files (they route `/api/*` requests to Express and serve the React Single Page Application for all other routes).
3. In Vercel **Project Settings → Environment Variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `VITE_SITE_URL` (your production URL, e.g. `https://sada9ati-h.vercel.app`)
4. In Supabase **Authentication → URL Configuration**, add your Vercel URL and `https://your-site.vercel.app/reset-password` to **Redirect URLs**.
5. Redeploy from Vercel so `VITE_*` variables are baked into the build.

---

## 10. Common Errors & How to Fix Them

| Problem | Cause | Solution |
| --- | --- | --- |
| **"Supabase is not configured"** or login fails offline | Missing `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` in `.env` or Vercel. | Add both variables and restart `npm run dev` (or redeploy on Vercel). |
| **Password reset link says expired or redirects to wrong domain** | Redirect URL is not whitelisted in Supabase Auth settings. | Add `https://your-domain/reset-password` and `http://localhost:3000/reset-password` under Supabase **Redirect URLs**. |
| **Admin dashboard says "Access Denied" or 403** | Signed-in email is not in `admin_roles` or lacks the required permission. | Sign in with the Platform Owner account (`houssemmhr213@gmail.com`) or invite the admin via the **Manage Admins** tab. |
| **Admin actions don't save to Supabase on Vercel** | `SUPABASE_SERVICE_ROLE_KEY` is missing in Vercel server environment variables. | Add `SUPABASE_SERVICE_ROLE_KEY` in Vercel (without `VITE_` prefix) and redeploy. |
| **TypeScript / Build error after editing** | Missing import or syntax typo. | Run `npm run lint` to see the exact filename and line number to fix. |
