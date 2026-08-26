# CareerMatch 🚀

> **A modern "Swipe-to-Match" career exploration platform bridging job seekers and opportunities with intelligent matchmaking.**

CareerMatch delivers an intuitive, fast, and engaging job search experience inspired by modern swipe interactions. Featuring intelligent keyword matching, experience-level filtering, geo-lock requirement detection, CV upload parsing, and cross-platform clients (Web & Mobile).

---

## ✨ Features

- 🃏 **Interactive Swipe & Match Interface**: Fast swipe gestures (Left: Skip, Right: Save & Apply) with detailed modal drawers and keyboard shortcuts.
- 🎯 **Intelligent Match Scoring Engine**:
  - Dynamic TF-IDF keyword relevance scoring between candidate profile/skills and job requirements.
  - Strict experience-level exclusions (Junior, Entry, Mid, Senior, Lead).
  - **Geo-Lock Detection**: Automatically detects and flags strict local residency requirements and timezone locks.
- 📄 **CV / Resume Parser**: Seamless upload support for PDF and DOCX formats with automatic skill extraction and profile hydration.
- 💼 **Saved Jobs Dashboard**: Track application statuses (`Saved`, `Reviewed`, `Applied`, `Archived`) with direct links to official employer postings.
- 🌐 **Web Application**: Built with React 19, Vite, Tailwind CSS, Framer Motion, Lucide Icons, and responsive Dark/Light themes.
- 📱 **Mobile Application**: Built with React Native & Expo with smooth native gesture interactions and local offline storage support.
- 🔌 **Unified Express Backend**: Aggregates job feeds (Jooble API + fallback jobs archive), telemetry tracking, and REST endpoints for cross-platform clients.
- 🔥 **Optional Firebase Integration**: Support for Firebase Auth, Firestore, and Cloud Storage.

---

## 🏗️ Architecture & Monorepo Structure

```
CareerMatch/
├── jobswipe_backend.js      # Express API server (port 3000) & scoring engine
├── jobs_archive.json        # Curated catalog of jobs for offline & fallback modes
├── package.json             # Root monorepo workspace & script runner
├── tests/                   # Backend API and integrity test suite
│   └── backend.test.js
│
├── web/                     # React 19 + Vite Web Application
│   ├── src/
│   │   ├── App.tsx          # Main interactive dashboard & swipe card interface
│   │   ├── LandingPage.tsx  # Marketing and onboarding landing page
│   │   ├── careermatchApi.ts# Typed API client
│   │   └── firebaseConfig.ts# Web Firebase initialization
│   └── vite.config.ts
│
└── mobile/                  # React Native / Expo Mobile Application
    ├── App.tsx              # Root mobile application with TabNavigator
    ├── src/
    │   ├── screens/         # SwipeScreen, SavedJobsScreen, ProfileScreen, AuthScreen
    │   ├── components/      # JobCard, ActionButtons
    │   └── storage/         # AsyncStorage persistence layer
    └── app.json
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js**: v18.0.0 or later
- **npm**: v9.0.0 or later
- *(For Mobile development)*: **Expo Go** app on your iOS/Android device or emulator

---

### 1. Installation

Clone the repository and install dependencies for the root, web, and mobile workspaces:

```bash
# Clone the repository
git clone https://github.com/VolanDeMorde/careerMatch.git
cd careerMatch

# Install root dependencies
npm install

# Install web client dependencies
npm --prefix web install

# Install mobile client dependencies
npm --prefix mobile install
```

---

### 2. Environment Configuration

Copy the example environment files and configure your keys (all optional with built-in fallbacks):

```bash
# Root / Backend environment
cp .env.example .env

# Web client environment
cp web/.env.example web/.env

# Mobile client environment
cp mobile/.env.example mobile/.env
```

#### Key Variables
| Variable | Description |
| :--- | :--- |
| `PORT` | Backend server port (default: `3000`) |
| `JOOBLE_API_KEY` | *(Optional)* Jooble Job Search API key |
| `EXPO_PUBLIC_API_URL` | Mobile API URL (e.g. `http://10.0.2.2:3000` for Android emulator or LAN IP for physical devices) |

---

### 3. Running the Applications

#### Run Backend + Web together (Recommended):
```bash
npm run dev
```
- **Backend API**: `http://localhost:3000`
- **Web App**: `http://localhost:5173`

#### Run Individual Services:
```bash
# Backend only
npm run dev:backend

# Web frontend only
npm run dev:web

# Mobile (Expo development server)
npm run dev:mobile
```

---

## 🧪 Testing & Verification

Run automated test suites and typecheck validations:

```bash
# Run backend contract & diagnostic tests
npm test

# Build & validate web application
npm run build:web

# Typecheck mobile application
npx tsc --project mobile/tsconfig.json --noEmit
```

---

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.
