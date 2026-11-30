# OFRION — Cryptographic Offer Trust, Career Studio & Transparent Hiring Ecosystem

> **Prepare Smarter. Hire Better. Trust Every Offer.**

**OFRION** is a full-stack recruitment trust, career readiness, and offer verification platform built for **Candidates**, **HR & Recruiters**, **Company Administrators**, and **Platform Governance Teams**. It unifies the entire hiring journey—from ATS resume engineering and job discovery to tamper-proof ECDSA P-256 signed offer letters, selective-disclosure compensation proofs, and structured two-way hiring feedback—inside a single privacy-by-design workspace.

---

## Table of Contents

1. [Problem Statement & Expected Impact](#problem-statement--expected-impact)
2. [Core Trust Pillars](#core-trust-pillars)
3. [Role-Based Portals & Features](#role-based-portals--features)
4. [Architecture & Tech Stack](#architecture--tech-stack)
5. [Project Directory Structure](#project-directory-structure)
6. [Security, Cryptography & Privacy Model](#security-cryptography--privacy-model)
7. [API Surface Overview](#api-surface-overview)
8. [Getting Started (Local Development)](#getting-started-local-development)
9. [Seeded Demo Personas](#seeded-demo-personas)
10. [Automated Testing & Verification](#automated-testing--verification)

---

## Problem Statement & Expected Impact

Traditional recruitment relies heavily on easily editable PDF offer letters, opaque applicant tracking, unverified salary claims, and fragmented communication—leaving students, candidates, campus placement cells, and employers vulnerable to forged offers, CTC inflation, and recruitment fraud.

OFRION addresses these gaps by:
- **Preventing Fake & Tampered Offer Letters:** Issuing ECDSA P-256 signed offers backed by SHA-256 document fingerprints and field-level forensic verification.
- **Protecting Candidate Salary Privacy:** Replacing raw PDF uploads during competing-offer checks with **OfferProof** selective-disclosure credentials.
- **Standardizing Human-Governed Evaluation:** Ensuring AI tools assist prioritization, forensics, and resume/interview coaching without ever auto-rejecting candidates or auto-blacklisting organizations.
- **Closing the Feedback Loop:** Providing structured 4-dimension HR evaluation scorecards with strict internal-note isolation alongside optional anonymous candidate experience reviews.

---

## Core Trust Pillars

Every portal highlights four foundational governance pillars:

1. **Fake & Duplicate Offer Detection (`OfferIntegrity` + `OfferChange Radar`)**
   - Compares uploaded offer documents against authoritative issuer records using SHA-256 hashing, deterministic field parsing, or sandboxed Gemini extraction.
   - Distinguishes harmless PDF re-exports from substantive compensation, role, or joining-date discrepancies and detects duplicate offer submissions across employers.
   - Flags anomalies for **human review** rather than making automated accusations.

2. **Consent-Based CTC & Credential Sharing (`OfferProof`)**
   - Candidates hold verifiable offer credentials bound to their ECDSA P-256 holder key in their **Offer Passport**.
   - Verifier HR teams request specific claims (e.g., *verified employer status*, *role title*, or *compensation band*) against a single-use cryptographic challenge—without forcing candidates to hand over full salary breakdowns unless consented.
   - Candidates can revoke active presentations at any time.

3. **Transparent Ecosystem & Immutable Verification Ledger**
   - Chains key verification events (`GENESIS`, `OFFER_SIGNED`, `OFFER_AMENDED`, `INTEGRITY_CHECK`, `KEY_ROTATION`, `PROOF_VERIFIED`) into a tamper-evident **SHA-256 hash chain** (`ledgerBlocks`).
   - Surfaces live verification telemetry, verified-offer ratios, and role-level compensation analytics.

4. **Evidence-Backed Fraud Reporting & Blacklist Governance**
   - Enables stakeholders to submit fraud reports with supporting evidence.
   - Platform Administrators evaluate reports with recorded rationale before placing entities on the restricted registry, and restricted organizations can file formal **Appeals** with supporting registrar documentation.

---

## Role-Based Portals & Features

### 1. Candidate Portal
- **Overview Dashboard:** Unified view of profile completeness, active applications, upcoming interview invites, unread alerts, and Offer Passport status.
- **My Profile (`CandidateProfileView`):** Full career profile (contact info, headline, bio, experience years, notice period, expected CTC, skills, certifications, education, portfolio/GitHub/LinkedIn URLs) with explicit `visibleToVerifiedHr` opt-in control.
- **Job Manager:**
  - **Find Jobs & Saved Jobs:** Filter verified openings by keyword, workplace type (`Remote`, `Hybrid`, `On-site`), employment type, experience, and salary disclosure status.
  - **Smart Apply Wizard:** Multi-step application submission with resume version selection, custom screening answers, privacy consent capture, idempotency protection, and an **immutable SHA-256 frozen resume snapshot** (`ResumeSnapshotRecord`).
  - **My Applications & Application Details:** Switch between List and Kanban views, inspect frozen resume snapshots, view immutable event timelines, message recruiters, withdraw applications (automatically cascading interview cancellations), inspect **shared HR evaluation feedback**, and submit **Hiring Process Experience** reviews (with optional anonymity).
  - **Interviews & Notifications:** Timezone-aware interview slot management (`accept`, `decline`, `reschedule_requested`) and categorized notification center.
- **Career Prep Suite:**
  - **Career Studio:** Multi-version ATS resume builder with 3 print-ready templates, live PDF export, and approval-gated Gemini bullet enhancement.
  - **ATS Analyzer:** Deterministic 100-point keyword and formatting scorer paired with optional AI narrative diagnostics.
  - **AI Interview Coach:** Voice-capable interactive interview simulator with 6-axis rubric feedback (`technicalCorrectness`, `conceptualUnderstanding`, `problemSolving`, `relevance`, `communicationClarity`, `completeness`).
- **Offer Passport Wallet:** View signed authoritative offers, inspect amendment diffs via OfferChange Radar, accept/decline offers, and generate selective-disclosure **OfferProof** presentations.

### 2. HR & Recruiter Portal
- **HR Overview:** Pipeline counts, average candidate ATS alignment, active signed offers, recruitment compensation benchmarks, and open review callouts.
- **Jobs & Human-Reviewed Pipeline (`HrPipeline`):**
  - Publish and manage organization vacancies (`published`, `paused`, `closed`).
  - Inspect candidates' immutable frozen resume snapshots, matched/missing skill evidence, screening responses, and opted-in **Candidate Profile Drawer**.
  - Update pipeline decisions, record strictly **HR-private recruiter notes**, schedule timezone-aware interviews, message candidates, and record **inline structured feedback scorecards**.
- **Candidate Profiles Directory (`HrCandidateDirectoryView`):** Browse opted-in talent across verified organizations or applicants scoped to the recruiter's organization.
- **Feedback & Reviews Console (`HrFeedbackConsole`):**
  - KPI strip tracking total scorecards, average rubric score (`1.0–5.0`), candidate-shared ratio, and candidate hiring-experience rating.
  - 4-dimension evaluation rubric (`Technical Depth`, `Problem Solving`, `Communication`, `Role Alignment`) + hiring recommendation (`Strong Hire`, `Hire`, `Hold`, `No Hire`).
  - Strict separation between **Candidate-Visible Constructive Summary** and **HR-Private Internal Calibration Notes**, with one-click share/unshare toggling.
  - **Candidate Experience** tab surfacing two-way reviews from applicants, masking identities (`Anonymous Candidate`) when requested.
- **Offer Issuance, OfferIntegrity & OfferProof Verifier:** Issue and amend ECDSA-signed offers, run document tampering forensics, and request/verify competing OfferProofs.

### 3. Company Admin Portal
- **Organization & Keys:** View corporate registration verification status (`CIN`, `domain`, authorized representatives) and rotate **ECDSA P-256** signing keys.
- **Authorized Issuers:** Provision and suspend/activate authorized HR signatories within the organization.
- **Offer Registry:** Audit all offers signed under the organization's keys alongside trust-pillar tooling.

### 4. Platform Governance (Admin) Portal
- **Organization Approvals:** Review pending organizations (`verified` vs `rejected`) with audit-logged rationale.
- **Fraud & Blacklist Management:** Investigate submitted fraud reports, issue evidence-backed restrictions, and review appeals.
- **Transparent Ecosystem & Audit:** Inspect organization-wide audit logs and verify the SHA-256 ledger chain integrity.

---

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React icons, Motion (`motion/react`).
- **Backend:** Node.js + Express (`server.ts`) running Vite middleware in development (`tsx server.ts`) and serving compiled static assets (`dist/`) in production.
- **AI Integration:** `@google/genai` (`gemini-4-hydrogen`) executed exclusively on the server (`src/server/geminiService.ts`) with strict JSON schemas and untrusted-input framing.
- **Cryptography & Security:** Native Node.js `node:crypto` (ECDSA P-256 signatures, SHA-256 hashing & ledger chaining, salted `scrypt` password hashing, HMAC-signed bearer session tokens).
- **Persistence & Deployment:** Runs on an auto-seeded in-memory domain store (`src/server/store.ts`) paired with an isolated server-side key/password vault (`KeyVault`), ensuring zero-filesystem compatibility on both Cloud Run (`node server.ts`) and serverless deployments (`api/index.ts`).

---

## Project Directory Structure

```text
.
├── index.html                        # App shell metadata, favicon, and root mount
├── metadata.json                     # AI Studio applet capability declaration
├── package.json                      # Dependencies and npm scripts
├── server.ts                         # Express API server, auth/RBAC middleware & Vite host
├── vite.config.ts                    # Vite & Tailwind configuration
├── .env.example                      # Required runtime environment variables template
└── src/
    ├── App.tsx                       # Root application shell & role/tab state coordinator
    ├── index.css                     # Luminous glassmorphism design tokens & Tailwind setup
    ├── main.tsx                      # React entrypoint
    ├── types/
    │   └── offertrust.ts             # Shared domain TypeScript interfaces & unions
    ├── lib/                          # Pure client/server-shared domain engines + unit tests
    │   ├── apiClient.ts              # Fetch client with in-memory bearer session handling
    │   ├── atsEngine.ts              # Deterministic ATS scoring & keyword matcher
    │   ├── atsEngine.test.ts
    │   ├── cryptoTrust.ts            # ECDSA P-256, OfferProof & SHA-256 ledger primitives
    │   ├── cryptoTrust.test.ts
    │   ├── hrFeedback.ts             # Rubric validation, analytics & privacy sanitization
    │   ├── hrFeedback.test.ts
    │   ├── jobManager.ts             # Job filters, Smart Apply validation & profile helpers
    │   ├── jobManager.test.ts
    │   ├── offerIntegrity.ts         # Deterministic offer parsing & discrepancy analysis
    │   └── offerIntegrity.test.ts
    ├── server/
    │   ├── geminiService.ts          # Server-only @google/genai structured AI workflows
    │   ├── seedData.ts               # Initial organizations, keys, offers, jobs & feedback
    │   ├── store.ts                  # Atomic file persistence & schema backfill
    │   └── jobManagerIntegration.test.ts # End-to-end API security & lifecycle tests
    └── components/
        ├── AuthScreen.tsx            # Dedicated Sign In / Register screen
        ├── DashboardWidgets.tsx      # Shared role hero banners, KPI cards & attention lists
        ├── LandingPage.tsx           # Public overview, stakeholder preview & offer lookup
        ├── TrustPillarsViews.tsx     # Shared Trust Pillars & Ecosystem Transparency hubs
        ├── WorkspaceShell.tsx        # Sidebar navigation, role switcher & top search bar
        ├── admin/
        │   ├── CompanyPortal.tsx     # Company Admin issuer & key rotation console
        │   └── PlatformAdminPortal.tsx # Platform Governance org & fraud/appeal console
        ├── candidate/
        │   ├── ApplicationDetailsView.tsx
        │   ├── AtsAnalyzer.tsx
        │   ├── CandidateDashboard.tsx
        │   ├── CandidateJobs.tsx
        │   ├── CandidateProfileView.tsx
        │   ├── CareerStudio.tsx
        │   ├── FindJobsView.tsx
        │   ├── InterviewCoach.tsx
        │   ├── InterviewsAndNotificationsView.tsx
        │   ├── JobDetailsView.tsx
        │   ├── JobFitPanel.tsx
        │   ├── MyApplicationsView.tsx
        │   ├── OfferPassportWallet.tsx
        │   └── SavedJobsView.tsx
        ├── hr/
        │   ├── CandidateProfileDrawer.tsx
        │   ├── HrDashboard.tsx
        │   ├── HrFeedbackConsole.tsx
        │   ├── HrOffersConsole.tsx
        │   ├── HrPipeline.tsx
        │   ├── OfferIntegrityConsole.tsx
        │   └── OfferProofVerifierConsole.tsx
        └── jobs/
            └── JobManagerPrimitives.tsx
```

---

## Security, Cryptography & Privacy Model

- **Authentication & RBAC:** Every protected route verifies an HMAC-signed session token (`requireAuth`) and enforces active role privileges (`requireRole`). Password-based accounts hash secrets with salted `crypto.scryptSync` and verify via `crypto.timingSafeEqual`.
- **Organization Isolation:** HR and Company Admin endpoints check `organizationId` ownership on every job, application, feedback scorecard, interview invite, and offer—blocking cross-organization reads/writes with HTTP `403`.
- **Candidate Data Protection:**
  - `sanitizeApplicationForCandidate` strips private `recruiterNotes` before candidate payloads leave the server.
  - `sanitizeHrFeedbackForCandidate` omits unshared evaluations (`sharedWithCandidate: false`) and always strips `internalCalibrationNotes`.
  - `sanitizeProcessFeedbackForHr` replaces `candidateName` with `'Anonymous Candidate'` and omits `candidateId` whenever `isAnonymous: true`.
  - `sanitizeExternalUrl` rejects unsafe URI schemes (`javascript:`, `data:`) on candidate profile links.
- **Server-Isolated Key Vault:** Issuer ECDSA private keys and candidate holder keys remain exclusively inside the server-side `KeyVault` (`src/server/store.ts`) and are never serialized to client responses.

---

## API Surface Overview

| Domain | Representative Endpoints |
| :--- | :--- |
| **Auth & Bootstrap** | `GET /api/bootstrap`, `GET /api/public/verify/:offerCode`, `POST /api/auth/session`, `POST /api/auth/login`, `POST /api/auth/register-candidate`, `GET /api/workspace` |
| **Candidate Profile & Prep** | `GET /api/candidate/profile`, `PUT /api/candidate/profile`, `POST /api/resumes`, `POST /api/ai/resume-assist`, `POST /api/ats/analyze`, `POST /api/interviews/start`, `POST /api/interviews/:id/answer` |
| **Job Manager (Candidate)** | `GET /api/jobs`, `GET /api/jobs/:jobId`, `POST/DELETE /api/jobs/:jobId/save`, `POST /api/jobs/:jobId/applications`, `GET /api/applications/:id/snapshot`, `POST /api/applications/:id/withdraw`, `POST /api/applications/:id/messages`, `POST /api/applications/:id/process-feedback`, `POST /api/jobs/:jobId/fit-analysis`, `POST /api/interviews/:id/respond`, `GET/PATCH/POST /api/me/notifications*` |
| **HR Pipeline & Feedback** | `POST /api/jobs`, `PATCH /api/hr/jobs/:jobId`, `GET /api/hr/jobs/:jobId/applications`, `PATCH /api/hr/applications/:id/status`, `POST /api/hr/applications/:id/interviews`, `PATCH /api/hr/interviews/:id`, `POST /api/hr/applications/:id/messages`, `GET/POST /api/hr/feedback`, `PATCH /api/hr/feedback/:feedbackId` |
| **Offers, Integrity & Proof** | `POST /api/offers/issue`, `POST /api/offers/:id/amend`, `PATCH /api/offers/:id/lifecycle`, `POST /api/offerintegrity/analyze`, `POST /api/offerintegrity/:id/decision`, `POST /api/offerproof/request`, `POST /api/offerproof/present`, `POST /api/offerproof/presentations/:id/revoke`, `POST /api/offerproof/verify/:id` |
| **Admin & Governance** | `POST /api/company/issuers`, `PATCH /api/company/issuers/:id/status`, `POST /api/company/keys/rotate`, `POST /api/admin/organizations/:id/review`, `POST /api/fraud-reports`, `POST /api/admin/fraud-reports/:id/decide`, `POST /api/admin/blacklist/:id/appeal` |

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js** (v20+ recommended) and **npm**
- A **Gemini API key** (`GEMINI_API_KEY`) for optional AI-assisted resume rewriting, interview coaching, JD fit explanations, and offer document field extraction (all deterministic workflows continue operating even when AI features are skipped).

### Installation & Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your credentials:
   ```bash
   cp .env.example .env
   ```
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
   APP_URL="http://localhost:3000"
   ```

3. **Run the development server (port 3000):**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

4. **Type-check and build for production:**
   ```bash
   npm run lint
   npm run build
   npm start
   ```

---

## Seeded Demo Personas

On first startup, OFRION seeds realistic test entities cleanly in memory:

| Persona | Email | Portal Role | Organization |
| :--- | :--- | :--- | :--- |
| **Aarav Mehta** | `aarav.mehta@example.in` | Candidate | — |
| **Priya Nair** | `priya.nair@acmefintech.in` | HR & Authorized Issuer | Acme FinTech India Pvt. Ltd. |
| **Vikram Rao** | `vikram.rao@razoredgelabs.in` | Verifier HR | RazorEdge Labs Pvt. Ltd. |
| **Rohan Deshmukh** | `rohan.deshmukh@acmefintech.in` | Company Admin | Acme FinTech India Pvt. Ltd. |
| **Ananya Iyer** | `ananya.iyer@ofrion.in` | Platform Admin | OFRION Governance |

You can launch any persona directly from the demo workspace switcher or register/sign in with a dedicated password-protected candidate account from **Create Account / Sign In**.

---

## Automated Testing & Verification

OFRION decouples core domain engines into pure TypeScript modules tested with both Node's native test runner (`node:test` via `tsx`) and **Vitest**, alongside HTTP integration tests covering authentication, RBAC, organization isolation, snapshot immutability, security headers, rate limiting, and feedback privacy boundaries.

Run the full unit, Vitest, and API integration test suites:

```bash
npm test
```

Run Vitest coverage diagnostics:

```bash
npm run test:coverage
```

Run static TypeScript verification and production bundling:

```bash
npm run lint && npm run build
```
