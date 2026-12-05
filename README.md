# Minutes — AI Meeting Intelligence Platform

A portfolio-ready Agentic AI MVP that turns meeting transcripts or audio into an executive summary, decisions, action items, risks, and follow-up suggestions. It uses a LangGraph workflow with four specialist agents and a task tracker.

## What is included

- Angular 15 dashboard with overview, meeting library, meeting brief, and action-item views.
- Browser audio recording or audio-file upload (MP3, WAV, M4A, AAC, FLAC, WebM; 15 MB demo limit).
- Paste-transcript mode so you can test the workflow without a microphone.
- LangGraph workflow: Transcription Agent → Summary Agent → Action Item Agent → Follow-up & Risk Agent.
- Gemini API for audio transcription and structured analysis.
- SQLAlchemy persistence for meetings and tasks; local SQLite for development or Supabase Postgres for deployment.
- Task status updates, overdue indicators, progress dashboard, and CSV export.
- Server-side shared-password protection for a small personal demo.
- Raw audio is processed in memory and is not written to the app database or disk.

## Architecture

```text
Angular 15 (Vercel)
       |
       | HTTPS + X-App-Token
       v
FastAPI (Render)
       |
       +--> LangGraph workflow
       |      1. Transcription Agent (Gemini audio understanding)
       |      2. Summary Agent (summary, topics, decisions)
       |      3. Action Item Agent (task, owner, due date, evidence quote)
       |      4. Follow-up Agent (risks and suggested follow-ups)
       |
       +--> SQLAlchemy --> Supabase Postgres
                         (SQLite locally)
```

## Prerequisites

- Python 3.11
- Node.js 18.12+ and npm 8+
- A free Gemini API key from Google AI Studio for actual AI processing.
- A free Supabase project for persistent cloud database storage (recommended for deployment).
- GitHub account for Vercel and Render Git-based deployment.

## 1. Run the backend locally

**Use Python 3.11 for this project.** The pinned LangGraph version is not intended for Python 3.13/3.14. If you use Anaconda on Windows, create a separate environment instead of installing into the Anaconda `base` environment:

```powershell
conda create -n meeting-ai python=3.11 -y
conda activate meeting-ai
cd backend
```

If you prefer a standard virtual environment and have Python 3.11 installed, use:

```powershell
cd backend
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
```

Then install dependencies using the active interpreter:

```powershell
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -c "from google import genai; print('Google GenAI SDK import OK')"
```

If PowerShell blocks activation, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` in that terminal and activate again. Do not run the `uvicorn` executable from another Python installation; start it with `python -m uvicorn` so it uses the same environment.

Create the environment file:

```powershell
copy .env.example .env
```

For macOS/Linux, use `cp .env.example .env` instead.

Open `backend/.env`:

- For a no-key, transcript-only UI demo, keep `DEMO_MODE=true` and leave `GEMINI_API_KEY` empty. The offline mode uses simple text rules; it is not an LLM and does not transcribe audio.
- For real meeting analysis, set `GEMINI_API_KEY` to your Google AI Studio key and set `DEMO_MODE=false`.
- Set `APP_ACCESS_TOKEN` to a password you choose. The dashboard asks for this password when it is configured.
- Leave `DATABASE_URL` empty for local SQLite.

Start the API:

```bash
python -m uvicorn app.main:app --reload --port 8000
```

Test the API health endpoint at `http://localhost:8000/health` and API documentation at `http://localhost:8000/docs`. If `from google import genai` fails, verify that `python -m pip show google-genai` reports an installed package in the active environment, then reinstall with `python -m pip install --force-reinstall google-genai`.

## 2. Run the Angular frontend locally

Open a second terminal:

```bash
cd frontend
npm install
npm start
```

Open `http://localhost:4200`.

If `APP_ACCESS_TOKEN` is set in the backend `.env`, enter that same password on the login screen. For local use the default UI points to `http://localhost:8000` in `frontend/src/app/environment.ts`.

### Test the workflow without an audio file

Choose **Meetings → Paste transcript** and paste this sample:

```text
Priya: We need to finalize the customer onboarding flow before the next release.
Alex: I will prepare the revised onboarding screens by Friday.
Priya: Agreed. The team approved keeping the current sign-in process for this release.
Sam: I will share the updated email copy with Alex tomorrow.
Priya: We still need to confirm whether analytics events are included in the release scope.
Alex: I will check with the analytics team and follow up in the next planning meeting.
```

With `DEMO_MODE=true`, this demonstrates the workflow using lightweight rules. With a Gemini key and `DEMO_MODE=false`, the specialist agents use the Gemini model.

## 3. Create a Supabase database

1. Create a Supabase project.
2. Open **Project Settings → Database → Connection string**.
3. Copy a PostgreSQL connection string. Prefer the pooler connection string if your hosting environment needs it.
4. Set it as `DATABASE_URL` in the backend environment. Keep `sslmode=require` if Supabase includes it.
5. The FastAPI app creates its `meetings` and `tasks` tables on startup through SQLAlchemy; no manual SQL script is required.

The free database has limited capacity and may pause after inactivity. Avoid storing audio blobs in the database; this app stores transcript and meeting metadata only.

## 4. Deploy the application

The current deployment configuration uses one Render Blueprint to create the FastAPI backend and an Angular static site. Angular 15 is built with Node 18.20.8; the local `environment.ts` remains pointed at localhost, while production builds use `environment.prod.ts`.

Follow [DEPLOYMENT.md](DEPLOYMENT.md) for the exact GitHub, Supabase, Render Blueprint, environment-variable, CORS, and smoke-test steps.

## 6. Free-tier notes and important limits

- Gemini API has a free tier for selected models, but it has rate limits and availability restrictions. Free-tier content may be used to improve Google's products. Do not upload confidential company meetings, personal data, customer information, or regulated data to the free API. Use synthetic or anonymized transcripts for a public portfolio demo unless your organization has explicitly approved the provider and data handling.
- Render Free web services spin down when idle and have an ephemeral filesystem. Render static sites are free to deploy. Supabase Free has database/storage quotas and may pause inactive projects. Check current provider terms before relying on free tiers.
- The backend uses one shared access password, not individual user accounts. This is suitable only for a private demo. Before real team use, implement Supabase Auth, workspace membership, row-level security, audit logging, retention controls, and stronger authorization.
- AI can mishear speech or infer an incorrect owner/deadline. Review summaries, decisions and action items with meeting participants before treating them as official records.
- Recording meetings requires appropriate notice and permission from participants. Follow your organization's policies and applicable laws.

## Environment variables

| Variable | Required | Purpose |
|---|---:|---|
| `GEMINI_API_KEY` | For real AI | Server-side Gemini API key |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.5-flash-lite` |
| `DEMO_MODE` | No | `true` enables a local heuristic path for pasted transcripts only |
| `APP_ACCESS_TOKEN` | Recommended for deployment | Shared password checked by the API |
| `DATABASE_URL` | For cloud persistence | Supabase PostgreSQL connection string; blank uses local SQLite |
| `FRONTEND_ORIGIN` | For deployment | Comma-separated allowed frontend origins for CORS |

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/api/meetings` | List meetings |
| GET | `/api/meetings/{id}` | Meeting details and transcript |
| POST | `/api/meetings/transcript` | Analyze pasted transcript |
| POST | `/api/meetings/audio` | Transcribe and analyze uploaded audio |
| GET | `/api/tasks` | List action items |
| PATCH | `/api/tasks/{id}` | Update task status |
| GET | `/api/reports/summary` | Dashboard metrics |
| GET | `/api/reports/export.csv` | Export action items |

## Suggested next improvements for an enterprise version

1. Supabase Auth + tenant/workspace membership + row-level security.
2. Background job queue for longer meetings and progress updates through Server-Sent Events.
3. Human review/approval before assigning tasks or sending notifications.
4. Calendar and email integrations behind explicit user approval.
5. Speaker diarization, meeting search, access audit trail, configurable retention, and admin analytics.
6. Unit/integration tests, CI workflow, rate limiting, and observability.

---

**Portfolio positioning:** Present this as a multi-agent workflow orchestrated by LangGraph, not as a single prompt. Explain how each agent owns one responsibility, how structured outputs flow through the graph, and how the deterministic task tracker stores and measures completion.


## Windows troubleshooting: Python version and Google GenAI import

If pip reports that package versions require Python `<3.12` or cannot find `psycopg-binary==3.2.5`, the command is probably using a newer Python interpreter or the old binary pin. This project uses Python 3.11, and the requirements now allow the compatible Psycopg 3.2 binary releases.

Check which interpreter and pip are active:

```powershell
python --version
python -c "import sys; print(sys.executable)"
python -m pip --version
```

The executable should point to the `meeting-ai` Conda environment or this project's `.venv`, not `C:\Users\<you>\anaconda3\python.exe` (the Anaconda `base` interpreter).

Then verify the Google SDK in that same interpreter:

```powershell
python -m pip show google-genai
python -c "from google import genai; print('OK')"
```

If `google-genai` is missing, install the requirements again with `python -m pip install -r requirements.txt`. Do not install the unrelated package named `google`; the SDK dependency is named `google-genai`.
