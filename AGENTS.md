# AGENTS.md — mimo-account-checker

## Quick Reference

```bash
npm install                          # install deps
npx playwright install chromium      # install browser
npm run test                         # run all tests (vitest)
npm run test -- --watch              # watch mode
npx tsc --noEmit                     # type check
npm run build                        # compile to dist/
npm run dev -- <command>             # run CLI via tsx (dev mode)
```

## Commands

| Command | Description |
|---------|-------------|
| `npm run register` | Register MiMo accounts (batch mode, loop forever) |
| `npm run register -- --count 10` | Register 10 accounts then stop |
| `npm run register -- --password "mypass"` | Custom password |
| `npm run register -- --headless` | Headless browser |
| `npm run record -- -n <name> [-u <url>] [-o <dir>]` | Record a workflow via Playwright codegen |
| `npm run replay -- <workflow.json> [--headless]` | Replay a workflow in a single browser session |
| `npm run batch -- <workflow.json> <data.csv> [--headless]` | Replay across N accounts with isolated sessions |
| `npm run check-balance -- <accounts.json>` | Check balances via API, save to `/done/` |
| `npm run check-balance -- <accounts.json> --check` | Quick check — display only, no save |

## Project Structure

```
src/
├── types.ts              # All shared types (WorkflowStep, Workflow, NetworkEntry, etc.)
├── cli.ts                # CLI entry point — commander-based, 3 commands
├── recorder.ts           # Orchestrates recording: codegen → parse → save JSON
├── parser.ts             # Parses Playwright codegen JS output → WorkflowStep[]
├── replayer.ts           # Executes workflow steps against a Playwright Page
├── network-capture.ts    # HTTP request/response capture class
├── storage-capture.ts    # Cookie + localStorage + sessionStorage capture class
├── session-manager.ts    # Manages N isolated BrowserContexts in one browser
└── scripts/
    ├── register-mimo.ts  # Main registration automation (10-step flow)
    ├── check-balance.ts  # Balance checker via external API (batch + quick-check)
    └── helpers.ts        # Cookie extraction, balance reader, file management

tests/
├── parser.test.ts        # 10 tests — regex parsing of codegen output
├── network-capture.test.ts   # 4 tests — request/response capture
├── storage-capture.test.ts   # 4 tests — cookie/storage capture
├── replayer.test.ts      # 6 tests — step execution + variable substitution
└── session-manager.test.ts   # 4 tests — mocked Playwright browser contexts

workflows/                # Saved workflow JSON files
data/                     # Input data files (CSV/JSON) for batch mode
output/                   # Runtime output (accounts JSON + logs)
docs/                     # Design spec + implementation plan
```

## Modules

| Module | Exports | Purpose |
|--------|---------|---------|
| `types.ts` | `WorkflowStep`, `Workflow`, `NetworkEntry`, `CookieEntry`, `StorageEntry`, `AccountData`, `SessionResult` | Shared type definitions |
| `parser.ts` | `parseCodegenOutput(code: string): WorkflowStep[]` | Parses codegen JS into structured steps |
| `replayer.ts` | `executeStep(page, step, data)`, `replaceVariables(template, data)` | Runs one step, handles `{{var}}` substitution |
| `network-capture.ts` | `NetworkCapture` class | `addRequest()`, `addResponse()`, `getEntries()`, `clear()` |
| `storage-capture.ts` | `StorageCapture` class | `addCookie()`, `setLocalStorage()`, `setSessionStorage()`, `getStorage()`, `getCookies()`, `clear()` |
| `session-manager.ts` | `SessionManager` class, `Session` interface | `launch()`, `createSession()`, `getSession()`, `getAllSessions()`, `closeSession()`, `closeAll()` |
| `recorder.ts` | `recordWorkflow(options)` | Runs codegen, parses output, saves workflow JSON |
| `cli.ts` | (entry point) | Commander CLI wiring — `record`, `replay`, `batch` |
| `scripts/register-mimo.ts` | (entry point) | MiMo account registration automation — batch mode with logging |
| `scripts/check-balance.ts` | (entry point) | Balance checker via external API — `--check` for quick view, default saves to `done/` |
| `scripts/helpers.ts` | `extractTargetCookies`, `readBalance`, `isUltraspeed`, `waitForEnter`, `saveResult`, `RegistrationResult` | Utilities for registration script |

## Workflow JSON Format

```jsonc
{
  "name": "my-workflow",
  "recordedAt": "2026-07-07T10:00:00Z",   // ISO-8601
  "config": { "tabs": 1, "parallel": false },
  "variables": { "username": "{{username}}" },  // auto-extracted {{placeholders}}
  "steps": [
    { "type": "navigate", "url": "https://example.com" },
    { "type": "fill", "selector": "#user", "value": "{{username}}" },
    { "type": "click", "selector": "button[type=submit]" },
    { "type": "waitNavigation", "urlPattern": "**/dashboard**" },
    { "type": "pause", "reason": "Isi CAPTCHA manual", "waitFor": "user-resume" }
  ],
  "network": [],       // captured HTTP requests (NetworkEntry[])
  "cookies": [],       // captured cookies (CookieEntry[])
  "storage": { "localStorage": {}, "sessionStorage": {} }
}
```

### Step Types

| Type | Parameters | Description |
|------|-----------|-------------|
| `navigate` | `url` | Go to URL |
| `click` | `selector` | Click element |
| `fill` | `selector`, `value` | Fill input field (supports `{{var}}`) |
| `select` | `selector`, `value` | Select dropdown option |
| `check` | `selector` | Check checkbox |
| `uncheck` | `selector` | Uncheck checkbox |
| `press` | `key` | Press keyboard key (Enter, Tab, etc.) |
| `scroll` | `direction` (`up`/`down`), `amount` | Scroll page |
| `waitNavigation` | `urlPattern`, `timeout?` | Wait for URL to match (glob pattern) |
| `waitSelector` | `selector`, `timeout?` | Wait for element to appear |
| `pause` | `reason`, `waitFor: "user-resume"` | Stop and wait for manual input |

### Data Input Format (batch mode)

CSV or JSON. Columns/keys become `{{variable}}` values.

```csv
username,email,password
user1,user1@mail.com,pass123
user2,user2@mail.com,pass456
```

```json
[
  { "username": "user1", "email": "user1@mail.com", "password": "pass123" }
]
```

## Key Patterns

- **Variable substitution**: `{{key}}` in any step's string field gets replaced with matching key from `AccountData` at replay time. Unmatched placeholders are left as-is.
- **Pause mechanism**: `executeStep()` throws `Error("PAUSE: <reason>")` on pause steps. The CLI catches this and blocks on `stdin` until user presses Enter. This is how CAPTCHA/manual steps work.
- **Isolated sessions**: Each `SessionManager.createSession()` call creates a new `BrowserContext` — separate cookies, storage, and network state. One browser, N contexts.
- **Codegen parsing**: `parseCodegenOutput()` uses regex to match Playwright codegen's JS output line-by-line. Unrecognized lines are silently skipped.
- **Network capture**: `NetworkCapture` tracks pending requests by URL. `addResponse()` matches to the first unmatched request with that URL.

## Conventions

- TypeScript strict mode, ESM (`"type": "module"`)
- Import types with `import type` from `./types.js` (note `.js` extension for ESM)
- Vitest for tests, tests in `tests/` directory
- No tests for `cli.ts` and `recorder.ts` (they depend on interactive Playwright codegen)

## Gotchas

- **Playwright codegen** opens a real browser window — cannot run headless during recording
- **`recorder.ts`** reads codegen output from `./recording.js` or `./<name>.js` in the CWD, not from `workflows/`
- **`.js` extensions in imports** — all `import ... from './foo.js'` even though source is `.ts` (ESM requirement)
- **`pause` step** requires a TTY stdin — won't work in non-interactive environments
- **Batch mode** creates ALL sessions before executing any steps — memory scales with account count
- **`press` step** targets `body` element, not a specific selector
- **`waitForURL` glob patterns** use Playwright's glob syntax (`**/path**`), not regex
- **Auth storage** — codegen's `--save-storage` outputs an `auth.json` in the output directory containing cookies/storage at recording time
