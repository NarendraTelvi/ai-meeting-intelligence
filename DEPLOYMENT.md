# Deploy Minutes — AI Meeting Intelligence

This repository deploys two Render services from one GitHub repository:

- `minutes-ai-api`: FastAPI + LangGraph backend (Python 3.11)
- `minutes-ai-frontend`: Angular 15 static site (Node 18.20.8 build)

Supabase PostgreSQL stores meeting and task records. Gemini API is used for real AI processing.

## Before deploying

1. Push the contents of this project directory to a GitHub repository. Do not upload `.env`, `.venv`, `node_modules`, or API keys. The included `.gitignore` excludes these.
2. Create a Supabase project. In the Supabase dashboard select **Connect → Session pooler** and copy the URI/connection string. Use the session-pooler connection on port 5432 for an IPv4-hosted persistent backend. Replace the password placeholder carefully; URL-encode special characters in the database password if needed.
3. Create a Gemini API key in Google AI Studio. Keep it server-side; never put it in Angular source code.

## Deploy both services

1. Sign in to Render and choose **New → Blueprint**.
2. Connect the GitHub repository containing `render.yaml` at its repository root.
3. Render reads the Blueprint and creates the API and static frontend services.
4. When prompted for `GEMINI_API_KEY`, enter the key from Google AI Studio.
5. For `APP_ACCESS_TOKEN`, enter a long, unique password. This is the shared workspace password requested by the dashboard.
6. For `DATABASE_URL`, enter the Supabase Session Pooler connection string.
7. For `FRONTEND_ORIGIN`, enter a temporary value for the first deployment (for example `https://placeholder.onrender.com`). Update it after the static site receives its final URL.
8. Deploy the Blueprint. Wait for both services to finish building.

## Connect frontend to backend

1. Open the `minutes-ai-api` service in Render and copy its `https://...onrender.com` URL.
2. In GitHub edit `frontend/src/app/environment.prod.ts` and replace `https://YOUR-RENDER-API-URL.onrender.com` with the real API URL. Commit the change. The frontend static site should rebuild automatically.
3. Open the `minutes-ai-frontend` service and copy its public `https://...onrender.com` URL.
4. Go back to the `minutes-ai-api` service → **Environment**. Set `FRONTEND_ORIGIN` to the exact frontend origin (no trailing slash), e.g. `https://minutes-ai-frontend.onrender.com`.
5. Save and redeploy the API service.

## Verify the deployment

1. Open `https://YOUR-API.onrender.com/health`. Expected response: `{"status":"ok","service":"ai-meeting-intelligence-api"}`.
2. Open `https://YOUR-API.onrender.com/docs` to inspect the API.
3. Open the frontend URL. Enter the same `APP_ACCESS_TOKEN` value you configured in Render.
4. Paste a fictional or anonymized meeting transcript and run analysis.
5. Confirm the result appears and the meeting remains in the meeting library after a page refresh.

## Important configuration

- `GEMINI_API_KEY`: your Google AI Studio key; backend only.
- `GEMINI_MODEL`: `gemini-3.5-flash-lite` by default.
- `DEMO_MODE`: keep `false` for Gemini-backed analysis.
- `APP_ACCESS_TOKEN`: a private shared demo password.
- `DATABASE_URL`: Supabase PostgreSQL Session Pooler URI.
- `FRONTEND_ORIGIN`: exact deployed frontend origin, e.g. `https://minutes-ai-frontend.onrender.com`.

## Hosting limitations and data safety

- Render Free web services spin down after 15 minutes without inbound traffic; the next request can take about a minute to wake the API. Free web service filesystems are ephemeral, so do not use SQLite for deployed data.
- Render static sites are hosted separately and are not subject to the API process spin-down behavior.
- Supabase Free includes 500 MB database storage and may pause a project after a week of low activity. Check its current limits before relying on it.
- Gemini Free tier has request limits, and Google may use free-tier content to improve products. Use synthetic/anonymized meeting data only unless you have permission to send real recordings/transcripts to the provider.
- The current shared-password login is a demo protection layer, not enterprise multi-user authentication. Do not use it for confidential company meetings or as a production system.
- Get participants' permission before recording meetings and follow applicable policies.

## Local vs production frontend configuration

- `frontend/src/app/environment.ts` remains `http://localhost:8000` for local development.
- `frontend/src/app/environment.prod.ts` contains the deployed backend URL. Angular's production build automatically uses this file.
