# CareerMatch 🚀

> **A modern "Swipe-to-Match" career exploration platform with intelligent job matchmaking across Web and Mobile.**

CareerMatch delivers an intuitive, fast, and engaging job search experience inspired by modern swipe interactions. It aggregates live job feeds from multiple providers, scores them against your profile with a dynamic matching engine, and lets you swipe through opportunities on both Web and Mobile.

---

## ✨ Features

- 🃏 **Interactive Swipe Interface**: Swipe Left to skip, Right to save — with a detailed job modal, quick-apply button, and keyboard shortcuts on Web.
- 🎯 **Dynamic Match Scoring Engine**:
  - Skill-weighted TF-IDF relevance scoring that learns from your swipe history.
  - Strict experience-level filtering (Junior/Entry, Mid, Senior, Lead) with automatic keyword expansion for junior searches.
  - Location-aware smart matching (Remote, city, or country-level).
- 🌍 **Geo-Lock Detection**: Automatically detects and flags jobs that require strict local presence (e.g., "USA Only", "UK Only") so you don't waste time applying.
- 📄 **CV / Resume Parser**: Upload PDF or DOCX resumes; the backend extracts skills, role titles, and a suggested headline to auto-populate your profile.
- 💼 **Saved Jobs Dashboard**: Track statuses (`Saved` → `Reviewed` → `Applied` → `Archived`) with direct links to official employer ATS postings.
- 📊 **Provider Telemetry & Analytics**: Real-time swipe conversion metrics per job source (`GET /api/analytics`) and top engaged skills across all users.
- 🔥 **Pro Auto-Apply Queue**: Backend scaffolding for a guided auto-apply workflow with audit trail (`/api/pro/queue`, `/api/pro/audit`).
- 🌐 **Web Application**: Built with React 19, Vite 8, Tailwind CSS v4, Framer Motion, and Lucide Icons. Includes responsive Dark/Light themes, a marketing landing page, and full profile/onboarding flow.
- 📱 **Mobile Application**: Built with React Native & Expo. Tab-based navigation (Swipe, Saved Jobs, Profile), native gesture support, and local AsyncStorage persistence.
- 🔌 **Unified Express Backend**: Aggregates live job feeds from **Remotive**, **Jobicy**, **Arbeitnow**, and **Jooble** APIs with automatic 30-day disk archiving and fallback.
- 🔥 **Optional Firebase Integration**: Firebase Auth, Firestore, and Cloud Storage (web client uses Firebase; backend uses Firebase Admin SDK — both are entirely optional with safe fallbacks).

---

## 🏗️ Architecture & Monorepo Structure

```
CareerMatch/
├── jobswipe_backend.js      # Express API server (port 3000) — scoring engine, job aggregation, CV parser
├── sources/companyBoards.js # Reads company job boards (Greenhouse / Lever / Ashby) + RemoteOK
├── sources/jobInsights.js   # Reads where / visa / salary / package details from each posting
├── config/companies.json    # The companies to read — edit to add your own
├── scripts/checkCompanies.js# `npm run check-companies` — reports which boards work
├── data/                    # Local, git-ignored: jobs_archive.json (30-day job cache) + user_data.json (your swipes & saved jobs)
├── package.json             # Root monorepo workspace & script runner
├── tests/
│   └── backend.test.js      # Backend health & CSV catalog integrity test suite
│
├── web/                     # React 19 + Vite 8 Web Application
│   ├── src/
│   │   ├── App.tsx          # Main swipe dashboard: auth, profile, saved jobs, analytics panel
│   │   ├── LandingPage.tsx  # Marketing landing page with animated phone mockup
│   │   ├── careermatchApi.ts# Typed API client (fetchJobs, recordSwipe, parseCvFile, fetchAnalytics)
│   │   ├── firebaseConfig.ts# Web Firebase initialization (Auth, Firestore, Storage)
│   │   ├── useTheme.ts      # Dark/Light theme hook (persisted in localStorage)
│   │   └── useDeviceInfo.ts # Responsive device detection hook
│   └── vite.config.ts
│
└── mobile/                  # React Native / Expo Mobile Application
    ├── App.tsx              # Root app with Auth → Onboarding → TabNavigator flow
    ├── src/
    │   ├── screens/
    │   │   ├── SwipeScreen.tsx        # Card swipe UI with filters and detail modal
    │   │   ├── SavedJobsScreen.tsx    # Saved jobs dashboard with rich detail modal
    │   │   ├── ProfileScreen.tsx      # Profile viewer
    │   │   ├── OnboardingScreen.tsx   # Multi-step profile setup with CV upload
    │   │   └── AuthScreen.tsx         # Local account registration & login
    │   ├── components/
    │   │   ├── JobCard.tsx            # Animated swipeable job card
    │   │   └── ActionButtons.tsx      # Swipe action buttons
    │   ├── api/careermatchApi.ts      # Mobile API client (fetchJobs, recordSwipe, parseCvFile)
    │   ├── navigation/TabNavigator.tsx# Bottom tab navigator (Swipe | Saved Jobs | Profile)
    │   ├── storage/storage.ts         # AsyncStorage persistence layer
    │   ├── types/job.ts               # Shared TypeScript types (Job, UserProfile, SavedJobEntry, etc.)
    │   ├── firebaseConfig.ts          # Mobile Firebase initialization
    │   └── config.ts                  # API base URL config (auto-detects Android emulator vs iOS/web)
    └── app.json
```

---

## 🏢 Job Sources (no API keys needed)

| Source | What it is | Key? |
| :--- | :--- | :--- |
| **Company job boards** | ~90 tech companies' own hiring-system feeds (Greenhouse, Lever, Ashby) — e.g. OpenAI, Anthropic, Stripe, Notion, Databricks, Figma. Jobs come straight from the employer with the real apply link. Developer roles only. | No |
| RemoteOK | Remote tech jobs | No |
| Remotive, Jobicy, Arbeitnow | Remote / EU job boards | No |
| Jooble | Job search aggregator | Optional (`JOOBLE_API_KEY`) |

Company boards are collected in the background on startup and every 6 hours (`COMPANY_REFRESH_HOURS`).

**Add a company:** find its careers page. If the URL looks like `job-boards.greenhouse.io/NAME`, `jobs.lever.co/NAME` or `jobs.ashbyhq.com/NAME`, add `NAME` to that list in `config/companies.json`, then run:

```bash
npm run check-companies
```

It lists which boards work and how many developer jobs each has. `GET /api/sources/status` shows the same for the running server.

## 🌍 Where, Visa & Pay

Every job is read for details job sites usually hide behind filters or paywalls (`sources/jobInsights.js`):

- **Where**: remote / hybrid / on-site. For remote jobs, *where from*: worldwide, a region (e.g. Europe, EMEA), or specific countries. Set the country you live in and the feed shows only remote jobs you can actually do from there.
- **Visa sponsorship**: yes / no / not mentioned, from the posting's own wording, plus whether relocation support is mentioned.
- **Salary**: the pay range, converted to a yearly figure, with an approximate USD amount to compare currencies. Conversion rates are rough. Edit `USD_RATE` to update them.
- **Package**: equity, bonus, health cover, pension/401(k), time off, parental leave, learning budget, home-office stipend.
- **Nomad-friendly**: jobs you can do from any country, which is what a digital nomad visa needs. Check each country's official visa page for its income rules.

These are read from free text, so "not mentioned" means the posting doesn't say, not that the answer is no.

`GET /api/jobs` filters: `country`, `workModes` (remote,hybrid,onsite), `remoteReach` (eligible | global | any), `includeUnclear`, `onsiteLocation`, `visa` (any | not_no | yes), `nomad`, `minSalaryUsd`, `hideNoSalary`.

## 💾 Local Data

Everything is saved on your machine in `data/` (git-ignored): swipes, saved jobs, learned skill preferences, and the apply queue survive restarts. Delete `data/user_data.json` to start fresh.

## 🌐 API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server liveness check |
| `GET` | `/api/jobs` | Fetch ranked, unswiped jobs. Pass `roles` and `skills` (comma-separated) to search and score by your resume |
| `POST` | `/api/swipe` | Record a swipe; updates telemetry & skill weights |
| `GET` | `/api/saved-jobs` | Retrieve right-swiped jobs for a user |
| `POST` | `/api/parse-cv` | Upload & parse a PDF/DOCX resume |
| `GET` | `/api/meta/countries` | Countries the location filters understand |
| `GET` | `/api/sources/status` | Company job-board health from the last refresh |
| `GET` | `/api/analytics` | Provider telemetry & top engaged skills |
| `GET` | `/api/pro/queue` | View guided auto-apply task queue |
| `POST` | `/api/pro/queue` | Queue a job for guided auto-apply |
| `GET` | `/api/pro/audit` | View auto-apply audit trail |
| `GET` | `/api/csv/validate` | Validate local CSV job catalog integrity |

---

## 🚀 Getting Started

### Prerequisites
- **Node.js**: v18.0.0 or later
- **npm**: v9.0.0 or later
- *(For Mobile)*: **Expo Go** app on your iOS/Android device, or an Android/iOS emulator

---

### 1. Installation

```bash
# Clone the repository
git clone https://github.com/VolanDeMorde/careerMatch.git
cd careerMatch

# Install root/backend dependencies
npm install

# Install web client dependencies
npm --prefix web install

# Install mobile client dependencies
npm --prefix mobile install
```

---

### 2. Environment Configuration

Copy the example environment files (all keys are optional with built-in fallbacks):

```bash
cp .env.example .env                  # Backend
cp web/.env.example web/.env          # Web client
cp mobile/.env.example mobile/.env    # Mobile client
```

#### Key Variables

| Variable | Where | Description |
| :--- | :--- | :--- |
| `PORT` | Root `.env` | Backend server port (default: `3000`) |
| `JOOBLE_API_KEY` | Root `.env` | *(Optional)* Jooble API key. Without it Jooble is skipped; the other 3 sources still work |
| `CAREERMATCH_DATA_DIR` | Root `.env` | *(Optional)* Where local data is stored (default: `./data`) |
| `VITE_API_URL` | `web/.env` | *(Optional)* Backend URL (default: `http://localhost:3000`) |
| `FIREBASE_PROJECT_ID` | Root `.env` | *(Optional)* Firebase Admin SDK project |
| `VITE_FIREBASE_*` | `web/.env` | *(Optional)* Firebase Web SDK config |
| `EXPO_PUBLIC_API_URL` | `mobile/.env` | Backend URL for mobile (e.g. `http://10.0.2.2:3000` for Android emulator, or your LAN IP for physical devices) |
| `EXPO_PUBLIC_FIREBASE_*` | `mobile/.env` | *(Optional)* Firebase Mobile SDK config |

---

### 3. Running the Applications

#### Backend + Web together (Recommended):
```bash
npm run dev
```
- **Backend API**: `http://localhost:3000`
- **Web App**: `http://localhost:5173`

#### Individual services:
```bash
npm run dev:backend      # Backend API only
npm run dev:web          # Web frontend only
npm run dev:mobile       # Mobile (starts Expo dev server — scan QR with Expo Go)
```

---

## 🧪 Testing & Verification

```bash
# Run backend tests (no server needed; uses a temp data folder)
npm test

# Build & typecheck the web application for production
npm run build:web

# Typecheck the mobile application
npx tsc --project mobile/tsconfig.json --noEmit
```

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
