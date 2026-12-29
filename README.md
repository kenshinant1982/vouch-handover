# Vouch night-shift handover

A service that turns a hotel's structured front-desk events plus a free-text night log into an
action-first handover for the morning manager. Every item points back to the source entries it
was built from, and a small browser view lets the manager pick a morning and read the evidence.

The assessment brief is in [BRIEF.md](BRIEF.md). Design choices, limits and what was skipped are in
[DECISIONS.md](DECISIONS.md).

## URLs

- Browser view: https://vouch-handover-uw39.onrender.com/
- API: `POST https://vouch-handover-uw39.onrender.com/handover`
- Health: `https://vouch-handover-uw39.onrender.com/health`

The free Render tier sleeps when idle, so the first request after a pause can take 30-50 s to wake
up. A handover with new prose also makes one LLM call (about 10 s).

## Try it with curl

`scripts/sample-request.mjs` prints the request body built from `data/` for a chosen morning, so
no long JSON has to be pasted.

```bash
# macOS / Linux / Git Bash
node scripts/sample-request.mjs 2026-05-30 | curl -s -X POST https://vouch-handover-uw39.onrender.com/handover -H "Content-Type: application/json" --data-binary @-
```

```bat
:: Windows CMD (one line)
node scripts\sample-request.mjs 2026-05-30 | curl.exe -s -X POST https://vouch-handover-uw39.onrender.com/handover -H "Content-Type: application/json" --data-binary @-
```

Use `2026-05-29` for the other morning. Add `?debug=1` to the URL to include the pipeline's
decisions (`debug.decisions`: the rule that set each priority).

Empty feed returns 200 with a warning, never an "all clear":

```bash
curl -s -X POST https://vouch-handover-uw39.onrender.com/handover -H "Content-Type: application/json" \
  -d '{"hotel":{"id":"lumen-sg","name":"Lumen Boutique Hotel","timezone":"+08:00"},"events":[],"proseText":"","morningDate":"2026-05-30"}'
# {"morningDate":"2026-05-30","items":[],"sources":{},"warnings":["No input received; verify the feed."]}
```

Malformed JSON returns 400:

```bash
curl -s -w " HTTP %{http_code}\n" -X POST https://vouch-handover-uw39.onrender.com/handover -H "Content-Type: application/json" -d '{bad'
# {"error":"invalid_json"} HTTP 400
```

Other errors: invalid fields or dates return 400 `{"error":"invalid_request","details":[...]}`; an LLM
failure returns 502 `{"error":"generation_failed","reason":"..."}` (never an empty handover).

## Response

```json
{
  "morningDate": "2026-05-30",
  "items": [
    { "id": "item_1", "text": "...", "priority": "act", "state": "still_open",
      "refs": ["evt_0003", "evt_0009", "evt_0019"], "room": null,
      "flags": [{ "type": "ambiguous_date", "note": "...", "refs": ["evt_0019"] }] }
  ],
  "sources": { "evt_0003": { "text": "...", "kind": "event" },
               "prose_2026-05-28_5": { "text": "...", "kind": "prose", "night": "2026-05-28" } },
  "warnings": []
}
```

`priority`: `act` | `pending` | `fyi`. `state`: `still_open` | `newly_resolved` | `new_tonight` |
`resolved_earlier`. `sources` holds the original event description or the verbatim prose quote.

## Run locally

```bash
npm install
cp .env.example .env      # then set LLM_API_KEY (DeepSeek); never commit .env
npm run dev               # http://localhost:3000
```

With DevCatz, point the site at this folder and use `npm run dev` (PORT 3000).

The service starts without a key; only requests that contain prose need one (without it they get 502).

## Tests

```bash
npm test          # vitest, no network: the LLM is replaced by a fixture extractor
npm run build     # tsc -> dist/
npm run try:prose # real LLM check on data/night-logs.md (needs .env), prints verification results
```

## Environment

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | listen port | `3000` |
| `HOST` | listen address | `0.0.0.0` |
| `LLM_API_KEY` | DeepSeek key (secret) | none |
| `LLM_BASE_URL` | OpenAI-compatible endpoint | `https://api.deepseek.com` |
| `LLM_MODEL` | model name | `deepseek-chat` (`deepseek-v4-pro` on Render) |
| `LLM_THINKING` | `enabled` or `disabled` | `disabled` |
| `LLM_EFFORT` | `low`, `high`, `max` (only sent when thinking is enabled) | provider default |
| `LLM_TIMEOUT_MS` | request timeout | `90000` |
| `LLM_MAX_TOKENS` | output cap | `8000` |
| `LOG_LEVEL` | pino level | `info` |

## Deploy on Render

`render.yaml` describes the service (build `npm ci && npm run build`, start `npm start`, health check
`/health`).

1. Push the repo to GitHub (public: `kenshinant1982/vouch-handover`).
2. In Render choose New > Blueprint, connect the repo, and apply `render.yaml`.
3. When asked, set `LLM_API_KEY` in the dashboard (it is `sync: false`, so it is not in the repo).
4. Wait for the deploy, open the URL, check `/health`, and run the curl above against it.

`data/` is in the repo and is read at request time by `GET /sample`.

## Layout

```
src/
  server.ts        Express app (createApp), POST /handover, errors
  index.ts         listen on PORT / HOST
  schema.ts        request validation (zod)
  time.ts          timezone and 07:00 shift maths, no date library
  normalize.ts     sort, shift assignment, cutoff
  llm.ts           OpenAI-compatible client (DeepSeek), timeout, thinking, error kinds
  prose/           split.ts, extract.ts (LLM + cache), verify.ts (grounding), pipeline.ts
  handover/        entries, threads, state, priority, text, build (all deterministic)
  browser.ts       CSP header and GET /sample
public/            browser view (plain HTML + JS, no innerHTML)
data/              sample events and night log
test/              vitest + supertest, fixtures/prose-extraction.json
scripts/           sample-request.mjs, try-prose.ts
```
