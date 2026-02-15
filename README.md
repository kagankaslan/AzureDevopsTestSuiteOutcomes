# Test Suite Status Scanner

Full-stack web application that scans Azure DevOps Test Plan suites and aggregates test execution outcomes across the entire suite tree.

## Features

- **Recursive Suite Scanning**: Automatically discovers and scans all child suites in a test plan
- **Smart API Handling**: Supports both test points and requirement-based suites
- **Real-time Progress**: Live results table with suite count
- **Search & Filter**: Search suites by name
- **Sortable Columns**: Click any column header to sort
- **Excel Export**: Export filtered results to .xlsx
- **Error Resilience**: 
  - Retry logic for 503/429 errors with exponential backoff
  - Parallel pagination for large suites (6000+ test points)
  - Per-suite error handling (one failure won't crash the scan)
  - 60-second timeout per request
- **Secure PAT Input**: Enter your Personal Access Token directly in the UI (not stored)

## Quick Start

From the repo root:

```bash
npm install
npm run install:all
npm run dev
```

Then open `http://localhost:5173` in your browser.

## Setup

### Backend

```bash
cd server
npm install
npm run dev
```

The API listens on `http://localhost:5000`.

**Optional**: Copy `server/.env.example` to `server/.env` and set a default PAT for development:

```bash
cp server/.env.example server/.env
# Edit .env and add your PAT
```

### Frontend

```bash
cd client
npm install
npm run dev
```

Vite serves the UI on `http://localhost:5173` and proxies `/api` to the backend.

## Usage

1. Open `http://localhost:5173`
2. **Paste Test Plan Execute URL**  
   Example: `https://devops.app.com/Collection/Project/_testPlans/execute?planId=123456&suiteId=123456`
3. **Enter Personal Access Token (PAT)**  
   - Required scope: **Test Management (Read)**
   - PAT is sent to backend and never stored client-side
4. Click **Scan**
5. View results, search by suite name, sort columns, and export to Excel

## How It Works

1. **Parse URL** → Extract server, collection, project, planId, suiteId
2. **Discover Suites** → Recursively crawl the suite tree using Test Plan API
3. **Fetch Test Points** → For each suite, call Test Points API (or Test Cases API for requirement-based suites)
4. **Aggregate Outcomes** → Count Passed, Failed, Blocked, N/A, Active
5. **Calculate Progress** → `(Passed + Failed) / (Total - N/A)`

## API Reference

### `POST /api/scan`

Request:

```json
{
  "executeUrl": "https://devops.example.com/Collection/Project/_testPlans/execute?planId=123&suiteId=456",
  "pat": "your_personal_access_token"
}
```

Response:

```json
[
  {
    "suiteId": 456,
    "suitePath": "Root Suite / Child Suite",
    "passed": 10,
    "failed": 2,
    "blocked": 1,
    "na": 0,
    "active": 4,
    "total": 17,
    "progress": 0.7059,
    "error": null
  }
]
```

**Error Response:**

```json
{
  "error": "Invalid execute URL"
}
```

## Progress Color Coding

- **Green**: > 85% progress
- **Orange**: 60–85% progress
- **Red**: < 60% progress

## Tech Stack

- **Backend**: Node.js, Express, Axios, dotenv
- **Frontend**: React 18, Vite, XLSX
- **APIs**: Azure DevOps REST API 7.1
  - Test Plan API (suite tree)
  - Test Points API (test execution outcomes)
  - Test Cases API (requirement-based suites fallback)

## Deployment

Both frontend and backend can be deployed separately:

- **Backend**: Deploy to any Node.js host (Azure App Service, Heroku, etc.)
- **Frontend**: Build with `npm run build` in `client/`, deploy static files to any CDN/host

Update `client/vite.config.js` proxy target to point to your deployed backend.

## License

MIT
