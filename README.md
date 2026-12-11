# HireVoice — autonomous first-round screening

Express + React application implementing the six-phase screening in the supplied problem statement. The UI focuses on applications, voice screening, and recruiter evidence review.

## 1. Run locally

From this folder, run:

```powershell
.\start.cmd
```

Open **http://localhost:5000**. The launcher builds the frontend, creates an AI Engineer sample role if absent, and serves the app and API together. Stop with Ctrl+C. It uses the installed Codex Node 24 runtime on this machine when available; otherwise install Node.js 24 LTS. The old Node 20/21 installations do not support this frontend's Vite version.

For a fresh installation:

```powershell
npm --prefix backend ci
npm --prefix frontend ci
.\start.cmd
```

The existing backend `.env` is preserved. Defaults use durable local JSON storage in `backend/data/store.json`, with audio in `backend/data/audio`. Set `DATA_STORE=mongo` and `MONGO_URI` to use MongoDB. Local storage supports one server process; use MongoDB for concurrent deployments. Do not run the seed command in another process while the local server is running.

## 2. Enable AI assessment

Install and start Ollama, then download the configured model:

```powershell
ollama pull llama3.2:1b
ollama serve
```

If the Ollama desktop app is already running, another `serve` process is unnecessary. Configure `OLLAMA_URL`, `OLLAMA_MODEL`, and `AI_TIMEOUT_MS` in `backend/.env` using `.env.example` as a reference. The small default model is suitable for a local demonstration; assessment quality must be checked against a recruiter-rated benchmark before operational use.

The local configuration allows 120 seconds per model request for cold loading and CPU inference. With Ollama running, `node backend/setup-ollama.cjs` downloads and warms the configured model through the local API even when the CLI is not on PATH. Run `node backend/test/ollama-live.cjs` to exercise all six interview phases against the real model in an isolated temporary store; this opt-in check uses synthetic candidate data.

On this machine, GPU inference timed out during the first response, while CPU inference succeeded. The project uses `OLLAMA_NUM_GPU=0` for reliable CPU execution. Clear this value to restore automatic GPU selection after resolving GPU/driver compatibility.

The dashboard reports AI readiness. When the model is unavailable, times out, or returns malformed evaluation data, deterministic resume-backed questions keep the interview moving and responses are marked **Pending / human assessment required**. They are excluded from the scored shortlist. Once AI is available, open a report and select **Evaluate saved responses with AI**. No responses need to be repeated. This fallback does not pretend to grade technical correctness.

## 3. Exercise the workflow in small steps

1. Open **Jobs**. Review the sample AI Engineer role or create a new job with location, work arrangement, requirements, experience, and CTC range. Roles can be closed and reopened.
2. Open **Candidate application** (`/?apply=1`) to apply with resume text. Submission automatically creates a screening invitation. Alternatively, select a job under **Candidates** and upload up to 15 text-based PDF resumes, 5 MB each; invitations are created automatically. Scanned image-only PDFs require OCR before uploading.
3. In **Interviews**, copy/open the candidate link. A candidate grants participation and camera/monitoring consent, enables the camera in the corner panel, and captures a single-face reference before starting. The agent reads each question aloud. Use voice transcription or typed answers. Enable **Hands-free conversation** to listen after questions and submit after 4.5 seconds of silence. Browser speech recognition support and microphone permission are required for voice input; Chrome is recommended.
4. The phases cover availability, logistics, resume-backed technical depth, ownership/challenges, peers/critical feedback, and career direction/production impact versus experimentation. A busy candidate is deferred without a negative score and may return to the same link. Future scheduled interviews cannot start early.
5. Optionally select **Record my audio** after starting. This explicitly opts into microphone recording, which is saved when stopped or completed, up to 30 MB per recording. It records the microphone, not system output. Timestamped text transcripts are saved regardless. Continuous video recording is not enabled; browser monitoring stores an immutable reference image, its face descriptor, and technical session events. Face analysis uses local bundled models.
6. Open **Reports** for the job-specific ranked shortlist. Review competency summaries, actual answer evidence, confirmed logistics, and full transcripts. Export JSON reports or a text transcript, and download consented audio. Save HR notes and a Selected / Rejected / On Hold decision. Selected updates the shortlist count. Previously flagged sessions can be resumed by HR. New monitoring sessions allow three warnings; the next sustained event submits the interview automatically with completed answers and the current draft. These partial reports remain Pending for HR assessment.

## 4. Optional outbound phone screening

The phone adapter uses Twilio's Calls API and signed TwiML webhooks. Set these in `backend/.env`:

```dotenv
TWILIO_ACCOUNT_SID=your-account-sid
TWILIO_AUTH_TOKEN=your-auth-token
TWILIO_FROM_NUMBER=your-voice-enabled-number
PUBLIC_BASE_URL=https://your-public-https-host
AUTO_CALL=false
```

For a laptop demo, start `node backend/phone-callbacks.cjs` from the project folder. It listens on loopback port 5002 and forwards Twilio callback requests to the backend port set in `backend/.env`. With Cloudflare Tunnel installed, run `cloudflared tunnel --url http://127.0.0.1:5002`. Set `PUBLIC_BASE_URL` to the printed HTTPS origin, restart the backend, and keep the tunnel and callback listener running during the interview. A new Quick Tunnel gets a new URL. This setup keeps the recruiter dashboard on localhost.

Candidate phone numbers must use E.164, for example `+919876543210`. Twilio account restrictions and destination permissions apply.

Create a **phone screening** from a candidate row, then select **Call candidate** in Interviews. The agent asks the candidate to press 1 to consent, 2 to defer, or 3 to decline. Speech responses are transcribed, evaluated asynchronously, and the next question is spoken. Call interruptions are flagged for HR; silence repeats the question. Raw call audio is not recorded by this adapter.

Set `AUTO_CALL=true` only when you intend to activate outbound calling for applicants who consented to automated screening. New applications then create Phone sessions; a worker checks due sessions every 15 seconds. Unanswered/failed calls are visible for HR follow-up and are not automatically dialed repeatedly. Schedule changes and cancellations are available in Interviews. Keep this worker running for due calls. Actual outbound calls require your credentials and a reachable public URL; the repository tests do not place calls.

Integration references: [Ollama chat API](https://docs.ollama.com/api/chat), [Twilio Gather speech input](https://www.twilio.com/docs/voice/twiml/gather), [Twilio webhook validation](https://www.twilio.com/docs/usage/security#validating-requests).

## 5. Verify

```powershell
.\start.cmd test
.\start.cmd build
```

Tests use an isolated temporary store. They cover the full six-phase workflow, duplicate applications, consent, all 15 supplied PDFs, location and experience extraction, duplicate upload reporting, competency-score fallback and AI recovery (mocked model), ranked reports, HR decisions, persistence, audio upload/playback, invalid inputs, availability deferral, and signed phone callbacks. Lint and the production build are separate checks. Test model output is mocked; live model quality, physical microphone/camera behavior, and paid outbound calls require validation in your environment.

For frontend development, run the backend separately and `start.cmd dev`; Vite proxies `/api` to port 5000. Production uses a single backend process serving `frontend/dist`. `VITE_API_URL` is the API base, normally `/api`.

## Requirement alignment

| Problem-statement requirement | Implementation |
| --- | --- |
| Automatically trigger first-round screening on application | Application API/UI and batch PDF import create invitations; optional due-call worker |
| Professional etiquette and availability | Spoken opening, explicit consent, busy/decline handling |
| Location, work arrangement, notice period, expected annual CTC | Logistics phase, job details, structured extraction, report |
| Resume-backed technical depth | Ollama prompt uses actual resume and role; fallback refers only to detected resume skills |
| Ownership, ambiguity, execution, challenge motivation | Dedicated behavioral question and evidence-based assessment |
| Peer collaboration and critical feedback | Dedicated behavioral question and evidence-based assessment |
| Career direction, business impact, experimentation | Career/role-fit phase explicitly addresses production versus experimentation |
| Recorded/transcribed conversation | Timestamped transcript; opt-in browser microphone audio; phone transcription |
| Ranked shortlist in HR workflow | Job-filtered reports, weighted scores, strengths/concerns, transcripts, exports, HR decisions |

Scoring weights: technical 35%, ownership 25%, collaboration/feedback 25%, career fit 15%. Availability and compensation/location are excluded from competency scoring. Recommendations are Strong Match (8+), Potential Match (6+), or Not Recommended; any unavailable AI evaluation leaves recommendation Pending. Scores describe interview answer evidence and support human review.

## Deployment boundaries

The default service binds to localhost. Set `HR_API_KEY` for recruiter access and enter it under Recruiter access in the UI. Candidate invitation links act as bearer links and should be shared only with the intended candidate. Use HTTPS for remote microphone/camera access, store secrets outside version control, and put authentication, retention/deletion policies, and backups around a deployed instance. Browser monitoring events are technical signals for review, not automatic misconduct findings. Local JSON storage and the in-process call worker are intended for a single-process demo; durable distributed jobs and full organizational account management are outside this implementation.

## Camera monitoring checks

The corner panel captures three consistent single-face samples and saves one immutable reference. A locally hosted face detector, landmark model, and recognition model compare current descriptors with the reference. Sustained absence (8 seconds), multiple faces (5 seconds), reference mismatch (10 seconds), camera interruptions, and hidden tabs (5 seconds) generate warnings with a 15-second interval between events. Short glitches are ignored. Three warnings are allowed; continued activity produces automatic submission, not a hiring rejection. Partial answers remain unscored for HR review. A page refresh reuses the original reference and warning count; it never enrolls a new face automatically.

Run `start.cmd test` for reference persistence, enrollment enforcement, cooldowns, warning thresholds, draft preservation, and submission idempotency. For real local model checks, run `start.cmd dev` and open `http://localhost:5173/camera-check.html`. The development-only fixture checks one face, multiple faces, a same-reference match, different-face distance, and a blank frame without accessing a physical camera. Physical camera lighting and device-specific behavior still need a user camera test. The bundled MIT license and model provenance are in `frontend/public/vendor/face-api`.

Invitation retrieval reuses the unfinished screening for the selected candidate and job. A screening for another role does not block creating this job's invitation. Paused screenings return their existing link with a Review and resume action. Get browser invitation shows an Open screening link and Copy invitation button; it does not send an email. Phone creation/call controls require configured Twilio settings. Until connected, the Phone setup required action opens setup instructions; the backend prevents creating or placing calls.
