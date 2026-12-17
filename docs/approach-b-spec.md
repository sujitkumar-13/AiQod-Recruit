# Approach B Specification — Browser-Assisted Job Posting & Candidate Capture Extension

> Saved reference from *Job Board Integration for the ATS · Technical design (16 December 2026)* — **Approach B only**.

## 1. Core Summary & Strategy
- **Goal:** Post ATS jobs to external job boards (LinkedIn, Indeed, Naukri, Unstop, Internshala, HireMee, etc.) and bring candidates back into the ATS without waiting for official partner API approvals.
- **Human-in-the-loop Compliance:**
  - Recruiter signs into their own board account (passwords are never stored or typed by the extension).
  - The extension opens the post-a-job page, fills supported fields, highlights gaps, scrolls to and outlines the **Post** button, and never clicks Post automatically.
  - Recruiter reviews and clicks **Post** manually.
- **Candidate Attribution & Inflow:**
  - External apply URL fields are filled with `https://careers.yourats.com/...?src=<board>`.
  - Where boards don't support external apply URLs, inbound notification emails are parsed per tenant, supplemented by one-click candidate capture.
- **Future Swap Path:** Board-by-board adapters can later be replaced by official partner APIs (Indeed Job Sync API, LinkedIn Apply Connect, Naukri via Zwayam) without changing the rest of the ATS.

## 2. Extension Architecture (Manifest V3)
- **Recommended Stack:** WXT (TypeScript, Manifest V3, React popup with hot reload; builds for Chrome/Edge/Firefox).
- **3 Parts:**
  1. **Background Service Worker (`sw.js`):** Fetches job payload & versioned board adapters from the ATS API, opens board tabs, maintains run state in `chrome.storage.session` (never in memory variables), injects `filler.js`, and re-sends `FILL` on `chrome.tabs.onUpdated` (`complete`) to handle multi-page forms & login redirects.
  2. **Filler Content Script (`filler.js`):** Executes adapter JSON steps sequentially with 150–400 ms random pauses. Supports `type` (native setter + input/change/blur), `richtext` (synthetic paste + `insertHTML` fallback), `typeahead`, `select`, `click`, `waitFor` (`MutationObserver`), and `highlightSubmit`. Supports `world: "MAIN"` fallback if a board ignores isolated-world events.
  3. **Capture Content Script (`capture.js`):** Injects a Shadow DOM floating **Save to YourATS** button on profile/applicant pages. Prefers structured data (JSON-LD / embedded script state) before DOM scraping, fetches same-origin resume links with `credentials: "include"`, lets recruiter select Job + Stage, and uploads to `POST /candidates/capture`.

## 3. Permissions & Security
- `permissions`: `["tabs", "scripting", "storage"]` (or `activeTab` during development).
- `optional_host_permissions`: Board domains requested via `chrome.permissions.request` when the user first enables a board.
- `externally_connectable`: Restricted to the ATS web app origins.
- Short-lived JWT (~10–15 min) minted by the ATS backend; stored in `chrome.storage.session`.
- **LinkedIn Capture Guardrails:** Capture only on explicit user click, only from the currently viewed page (no crawling or hidden tabs), minimal fields on LinkedIn, and clear ToS disclosure.

## 4. Required ATS Backend APIs
- `GET /api/jobs/:id/board-payload?board=<board>` — normalized payload, pre-launch required-field validation, and `?src=<board>` apply link.
- `GET /api/adapters/:board` — remote versioned JSON adapter config (no remote JS code, compliant with MV3).
- `POST /api/jobs/:id/board-status` — updates board status, posted URL, adapter version, and last error.
- `POST /api/candidates/capture` (and `/candidates/capture`) — multipart/JSON candidate capture with email/phone/profileUrl deduplication (`created`, `updated`, or conflict).
- `POST /api/telemetry/fill-run` — per-step fill telemetry (`ok`, `not_found`, `validation_error`) for broken-adapter alerts.

## 5. Operations & Delivery Plan
- **Monitoring:** Alert when a board's fill failure rate jumps; update adapter JSON and bump version same-day without Chrome Web Store review.
- **Testing:** Save HTML snapshots for Vitest unit tests; run nightly Playwright (`--load-extension`) tests on test employer accounts stopping before Post.
- **Delivery Phases:** Spike (1w) → MVP (2–3w) → Expand (2–4d/board + 1w capture) → Harden (1–2w).
