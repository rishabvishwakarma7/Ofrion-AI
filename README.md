# OFRION — AI-Powered Verified Recruitment Ecosystem

**Prepare Smarter. Hire Better. Trust Every Offer.**

OFRION is a full-stack recruitment integrity platform that connects career preparation, transparent ATS scoring, cryptographic offer verification, and AI-driven interview coaching into one coherent workspace.

---

## What OFRION Does

The platform addresses three critical failure points in modern recruitment:

1. **Fake and inflated offer letters** circulating in campus placements
2. **Opaque ATS screening** that disadvantages qualified candidates
3. **No verifiable proof** of compensation when switching jobs

OFRION solves all three with a layered trust architecture:

| Pillar | What it delivers |
|---|---|
| Career Studio & ATS Analyzer | Transparent 100-point resume scoring with an inspectable rubric — no black-box vendor scores |
| AI Interview Coach | Voice and text practice sessions with per-turn Gemini evaluation and an overall performance report |
| OfferIntegrity | SHA-256 fingerprinting + field-by-field diff against an authoritative issuer record to detect fake, inflated, or duplicated offer letters |
| OfferProof | ECDSA P-256 selective-disclosure credentials — candidates share a compensation band or offer status without sending the full PDF |
| Transparent Ecosystem | A SHA-256 hash-chain ledger of every offer issuance, amendment, integrity check, and key rotation |
| Fraud & Governance | Evidence-backed fraud reporting with human-review gate — AI alone cannot blacklist any entity |

---

## Portal Roles

| Role | Persona (seed) | Access |
|---|---|---|
| Candidate | Aarav Mehta | Career Studio, Job Manager, Offer Passport, Interview Coach, OfferIntegrity self-check, Fraud reporting |
| HR / Recruiter | Priya Nair (Acme FinTech) | Jobs & Pipeline, Offer Issuance, OfferIntegrity Console, OfferProof Verifier |
| Company Admin | Rohan Deshmukh (Acme FinTech) | Organization keys, ECDSA P-256 key rotation, Authorized issuers |
| Platform Admin | Ananya Iyer | Organization approvals, Fraud governance, Blacklist management, Full audit ledger |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Tailwind CSS v4, Lucide icons |
| Backend | Express.js (Node.js), TypeScript, `tsx` for dev |
| AI | Google Gemini API (`gemini-4-hydrogen`) via `@google/genai` |
| Crypto | Node.js `crypto` — ECDSA P-256, SHA-256, HMAC-SHA256 session tokens |
| Storage | Flat JSON files in `.data/` (dev/demo) — `offertrust-db.json` + `kms-vault.json` |
| Build | Vite 5, `esbuild` |

---

## Project Structure

```
offertrust/
├── server.ts                  # Express API + Vite dev server
├── src/
│   ├── App.tsx                # Root component — role-based workspace routing
│   ├── components/
│   │   ├── candidate/         # Candidate portal views
│   │   ├── hr/                # HR & recruiter views
│   │   ├── admin/             # Company admin & platform admin views
│   │   ├── jobs/              # Shared job primitives
│   │   ├── LandingPage.tsx    # Public landing + persona selector
│   │   ├── WorkspaceShell.tsx # Sidebar navigation shell
│   │   ├── DashboardWidgets.tsx
│   │   └── TrustPillarsViews.tsx
│   ├── lib/
│   │   ├── atsEngine.ts       # Deterministic 100-point ATS scoring
│   │   ├── cryptoTrust.ts     # ECDSA, selective disclosure, ledger hashing
│   │   ├── jobManager.ts      # Application state machine, job filtering
│   │   ├── offerIntegrity.ts  # Offer diff engine
│   │   └── apiClient.ts       # Browser fetch wrapper
│   ├── server/
│   │   ├── geminiService.ts   # All Gemini API calls (server-only)
│   │   ├── seedData.ts        # Initial demo data + key generation
│   │   ├── store.ts           # JSON file persistence
│   │   ├── verifyStore.ts     # Anonymous verification session store
│   │   └── verifyEngine.ts    # Standalone offer verification logic
│   └── types/
│       └── offertrust.ts      # All shared TypeScript types
├── .env.example               # Required environment variables
├── .gitignore
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Running Locally

### Prerequisites

- Node.js 20 or later
- A [Google Gemini API key](https://aistudio.google.com/app/apikey)

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/rishabvishwakarma7/Ofrion-AI.git
cd Ofrion-AI

# 2. Install dependencies
npm install --legacy-peer-deps

# 3. Configure environment
cp .env.example .env.local
# Edit .env.local and set your GEMINI_API_KEY

# 4. Start the development server
npm run dev
```

The app runs at **http://localhost:3000**

The first run generates cryptographic ECDSA P-256 key pairs for demo organizations and writes them to `.data/kms-vault.json`. This directory is gitignored and must never be committed.

### Available Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start the Express + Vite dev server |
| `npm run build` | Build the React frontend to `dist/` |
| `npm run lint` | TypeScript type-check (no emit) |

---

## Key Features in Detail

### ATS Analyzer

Runs a deterministic scoring rubric — no third-party ATS vendor, no opaque scoring:

| Component | Weight |
|---|---|
| Required skills match | 40 pts |
| Preferred skills match | 15 pts |
| Experience & quantified evidence | 20 pts |
| Section completeness | 15 pts |
| ATS hygiene & formatting | 10 pts |

Optional Gemini narrative explains gaps in plain language alongside the score. If Gemini is unavailable, the deterministic score remains fully functional.

### OfferIntegrity

1. Accepts PDF upload or pasted text
2. Hashes the submitted document with SHA-256
3. Extracts structured fields (Gemini or deterministic parser)
4. Compares against the issuer-signed authoritative record
5. Produces a field-by-field diff table with severity ratings
6. Flags duplicates within the same session and globally
7. Generates an evidence-backed risk assessment

A SHA-256 mismatch signals that the file differs from the reference — it does not independently prove fraud. PDF re-exports legitimately alter byte fingerprints. The field comparison is the primary evidence.

### OfferProof (Selective Disclosure)

Implements a W3C Verifiable Credential-style flow using ECDSA P-256:

1. HR issues a signed offer → a credential with salted claim digests is minted automatically
2. HR verifier sends a proof request with a cryptographic challenge
3. Candidate selects which claims to disclose (e.g. compensation band, not exact CTC)
4. Candidate generates a holder-bound presentation signed with their private key
5. Verifier runs a 7-point cryptographic check: issuer signature, key status, claim digests, holder binding, challenge match, audience match, expiry, credential status

Exact compensation is never exposed unless the candidate explicitly selects that claim.

### Audit Ledger

Every significant event (offer signed, amended, integrity checked, key rotated, proof verified) is appended to a SHA-256 hash chain. Each block includes:

- `blockHash = SHA-256([index, timestamp, eventType, summary, actor, resourceId, payloadHash, previousHash])`
- `previousHash` from the preceding block

`verifyLedgerChain()` traverses the entire chain on every load and reports the first broken link.

---

## Security Notes

- **Private keys never leave the server.** The KMS vault (`.data/kms-vault.json`) is excluded from git and from all API responses.
- **Session tokens** are HMAC-SHA256 signed, 24-hour expiry, with timing-safe comparison.
- **Role enforcement** is server-side on every endpoint — the browser cannot escalate its own role.
- **Recruiter notes** are stored in a separate `applicationPrivate` collection and never sent to candidates.
- **Blacklist records** are not accessible to candidates through any API endpoint.
- **Gemini errors** are logged server-side only — raw API errors, stack traces, and API keys are never forwarded to the browser.
- **Candidate consent** is required before any profile data is shared with an employer (application, OfferProof presentation).

---

## Demo Accounts

The seed data creates five personas accessible from the landing page — no passwords, no registration required for the demo:

| Name | Role | Organization |
|---|---|---|
| Aarav Mehta | Candidate | — |
| Priya Nair | HR / Recruiter | Acme FinTech India Pvt. Ltd. |
| Vikram Rao | HR / Recruiter | RazorEdge Labs Pvt. Ltd. |
| Rohan Deshmukh | Company Admin | Acme FinTech India Pvt. Ltd. |
| Ananya Iyer | Platform Admin | OFRION |

To reset all seed data, delete `.data/offertrust-db.json` and `.data/kms-vault.json` and restart the server.

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | Yes (for AI features) | Google Gemini API key from [aistudio.google.com](https://aistudio.google.com) |
| `SESSION_SECRET` | Optional | HMAC signing secret for session tokens. Auto-generated if not set (not persistent across restarts in that case) |
| `APP_URL` | Optional | Public URL — used for self-referential links in production |

---

## License

This project is a prototype built for the [PromptWars 2026 OfferTrust challenge](./public/assets/aistudio/PromptWars_2026_Problem_Statement_OfferTrust_8b6ff4d4.pdf). All seeded company names, offer codes, and personas are fictional and for demonstration purposes only.
