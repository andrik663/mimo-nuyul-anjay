# HANDOFF.md — Continuation Context

## What This Project Does

Automates Xiaomi MiMo API account registration using Playwright. Creates accounts one by one, extracts cookies (`passToken`, `cUserId`, `userId`), checks balance ($0.72 bonus for new accounts), and saves results to rotating JSON files.

Also includes a balance checker script that uses an external API to batch-check account balances without a browser.

## What Was Built (2026-07-07)

### Core Script: `src/scripts/register-mimo.ts`

Full automation flow (10 steps):

```
Step 1  📧 Open AnonymMail → extract temp email
Step 2  🔗 Open signup URL directly (fallback: balance redirect)
Step 3  ✍️  Fill form (email, password, confirm, terms checkbox) → submit
Step 4  🤖 CAPTCHA → PAUSE, user solves manually, presses Enter
Step 5  📬 Wait for verification email → extract 6-digit code from iframe
Step 6  🔢 Enter verification code → submit
Step 7  ⏳ Wait for MiMo dashboard redirect
Step 8  ✅ Terms & Agreement popup → check "I Agree" checkbox → click Confirm
Step 9  💰 Read balance directly from dashboard (no page reload)
Step 10 🍪 Extract cookies from browser context
```

### Balance Checker: `src/scripts/check-balance.ts`

Batch-checks MiMo account balances via external API (`https://apikey.jimixz.tech/api/check`). Two modes:

- **Full check** (default): sends accounts in batches of 45, polls for results, saves to `done/batch_N/` with 3 JSON categories + stats
- **Quick check** (`--check`): displays balance per account, no file output

Flow:
```
POST /api/check  { cookies: JSON.stringify(accounts[]) }
  → { queue_id: "abc123" }

GET /api/status/abc123  (poll until status === "done")
  → { results: [...], summary: { totalBalance, okCount, failCount } }
```

Output saved to `done/`:
- `batch_N/success-with-balance.json` — accounts with balance > 0
- `batch_N/success-no-balance.json` — balance = 0, no error
- `batch_N/failed.json` — API errors (expired cookies, missing fields, etc.)
- `batch_N/stats.json` — per-batch stats
- `stats.json` — global stats across all batches

### Helper Module: `src/scripts/helpers.ts`

- `extractTargetCookies(context)` — pulls `passToken`, `cUserId`, `userId` from BrowserContext
- `readBalance(page)` — parses `$ X.XX` from MiMo balance page, skips "Cash Balance" lines
- `isUltraspeed(balance)` — returns `true` if balance >= $0.70
- `waitForEnter(message)` — blocks on stdin for manual CAPTCHA solving
- `saveResult(result, outputDir, maxPerFile)` — appends to rotating JSON files
- `getCurrentOutputFile()` / `loadResults()` / `countTotalAccounts()` — file management

### Output Structure

```
output/
├── accounts-1.json                    ← first 45 accounts
├── accounts-2.json                    ← next 45
├── logs/
│   ├── run-2026-07-07T21-47-32/       ← one folder per run
│   │   ├── run.log                    ← full script log
│   │   ├── account-1/
│   │   │   ├── trace.zip              ← Playwright trace (open at trace.playwright.dev)
│   │   │   ├── 01-anonymmail.png
│   │   │   ├── ...                    ← screenshots per step
│   │   │   └── 10-balance.png
│   │   └── account-2/
│   └── run-2026-07-08T10-30-00/
```

### JSON Output Format

```json
{
  "email": "user@example.com",
  "password": "YOUR_PASSWORD",
  "cookies": {
    "passToken": "REDACTED",
    "cUserId": "REDACTED",
    "userId": "0000000000"
  },
  "created_at": "2026-07-07T21:48:28.000Z",
  "status": "success",
  "balance": 0.72,
  "ultraspeed": true,
  "error": null
}
```

## Known Issues & TODOs

### Confirm Button (Step 8)
The "Confirm" button inside the Terms & Agreement popup sometimes doesn't click. The script tries two approaches:
1. `locator('[role="dialog"] button').filter({ hasText: /confirm/i })` — dialog-specific
2. `getByRole('button', { name: /confirm/i })` — fallback

If it still fails, the user has to click manually. Possible fix: use `page.locator('button:has-text("Confirm")')` or inspect the exact button class/name in the popup.

### Direct Signup URL
`https://global.account.xiaomi.com/fe/service/register` is tried first. If it fails (missing `_sign` param), the script falls back to the balance redirect flow:
- Go to `https://platform.xiaomimimo.com/console/balance`
- Redirects to Xiaomi login
- Click "Sign up" button

### CAPTCHA Handling
Currently manual: script pauses, user solves reCAPTCHA, presses Enter in terminal.
TODO: integrate 2captcha/anticaptcha API for automated solving.

### Balance Reading
`readBalance()` in helpers.ts skips paragraphs containing "Cash" or "Bonus" text and reads the standalone `$ X.XX` value. This worked correctly in testing ($0.72).

## Key URLs

| Purpose | URL |
|---------|-----|
| Temp email | `https://anonymmail.net/` |
| MiMo balance | `https://platform.xiaomimimo.com/console/balance` |
| Direct signup | `https://global.account.xiaomi.com/fe/service/register` |
| Xiaomi login | `https://account.xiaomi.com/fe/service/login` |

## Selectors Used

| Element | Selector |
|---------|----------|
| Temp email | `text=/[\w.]+@[\w.]+\.[\w.]+/` (first match) |
| Sign up button | `getByRole('button', { name: 'Sign up' })` |
| Email field | `getByRole('textbox', { name: 'Email' })` |
| Password field | `getByRole('textbox', { name: 'Enter your new password' })` |
| Confirm password | `getByRole('textbox', { name: 'Confirm new password' })` |
| Terms checkbox | `getByRole('checkbox', { name: /I've read and agreed/ })` |
| Next button | `getByRole('button', { name: 'Next' })` |
| Verification code input | `getByRole('textbox').first()` |
| Verify button | `getByRole('button', { name: /verify\|confirm\|submit\|next/i })` |
| Terms & Agreement popup | `text=/Terms.*Agreement/i` |
| I Agree checkbox | `getByRole('checkbox', { name: /i agree/i })` |
| Confirm in dialog | `locator('[role="dialog"] button').filter({ hasText: /confirm/i })` |
| Cookie consent | `getByRole('button', { name: /accept all\|accept cookies/i })` |

## How to Continue

```bash
# Run registration script
npm run register -- --count 1

# Check account balances (quick view)
npm run check-balance -- --check output/accounts-1.json

# Check account balances (full, save to /done/)
npm run check-balance -- output/accounts-1.json

# Check logs
cat output/logs/run-*/run.log

# View Playwright trace
npx playwright show-trace output/logs/run-*/account-1/trace.zip

# Type check
npx tsc --noEmit
```
