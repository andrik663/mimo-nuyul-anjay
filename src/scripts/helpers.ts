// src/scripts/helpers.ts
import type { BrowserContext, Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';

/** Target cookies to extract after login */
export interface TargetCookies {
  passToken: string;
  cUserId: string;
  userId: string;
  serviceToken: string;
  slh: string;
  ph: string;
}

/** Final registration result */
export interface RegistrationResult {
  email: string;
  password: string;
  cookies: TargetCookies;
  created_at: string;
  status: 'success' | 'failed';
  balance: number;
  ultraspeed: boolean;
  error: string | null;
}

/**
 * Extract auth cookies from the browser context.
 * Looks for cookies on .account.xiaomi.com, .xiaomi.com, and .xiaomimimo.com domains.
 */
export async function extractTargetCookies(context: BrowserContext): Promise<TargetCookies> {
  const allCookies = await context.cookies();

  const find = (name: string): string => {
    const cookie = allCookies.find(
      (c) => c.name === name && (c.domain.includes('xiaomi.com') || c.domain.includes('xiaomimimo.com'))
    );
    return cookie?.value ?? '';
  };

  return {
    passToken: find('passToken'),
    cUserId: find('cUserId'),
    userId: find('userId'),
    serviceToken: find('api-platform_serviceToken'),
    slh: find('api-platform_slh'),
    ph: find('api-platform_ph'),
  };
}

/**
 * Read balance amount from the MiMo balance page.
 * Returns the numeric value, e.g. 0.72 from "$ 0.72".
 *
 * The page structure is:
 *   "Balance" (label)
 *   "$ 0.72"  ← main balance (large text)
 *   "Cash Balance: $ 0.00"
 *   "Bonus Balance: $ 0.72"
 *
 * We need to read the main balance, NOT "Cash Balance".
 */
export async function readBalance(page: Page): Promise<number> {
  // Wait for balance text to appear
  await page.waitForSelector('text=/\\$\\s*[\\d.]+/', { timeout: 10000 });

  // The main balance is a standalone "$ X.XX" paragraph (not "Cash Balance: $ X.XX")
  // It appears right after the "Balance" label paragraph
  // Strategy: find all paragraphs with "$", skip ones that contain "Cash" or "Bonus"
  const allDollarPs = page.locator('p:has-text("$")');
  const count = await allDollarPs.count();

  for (let i = 0; i < count; i++) {
    const text = (await allDollarPs.nth(i).textContent()) ?? '';
    // Skip "Cash Balance: $ ..." and "Bonus Balance: $ ..."
    if (text.includes('Cash') || text.includes('Bonus')) continue;
    // This should be the main balance like "$ 0.72"
    const match = text.match(/\$\s*([\d.]+)/);
    if (match) return parseFloat(match[1]);
  }

  // Fallback: try reading any $ value
  const fallback = await page.locator('text=/\\$\\s*[\\d.]+/').first().textContent() ?? '';
  const match = fallback.match(/\$\s*([\d.]+)/);
  return match ? parseFloat(match[1]) : 0;
}

/**
 * Determine if the account has ultraspeed based on bonus balance.
 * Ultraspeed accounts get >= $0.70 bonus balance on registration.
 */
export function isUltraspeed(balance: number): boolean {
  return balance >= 0.7;
}

/**
 * Block on stdin until user presses Enter.
 * Used for manual CAPTCHA solving.
 */
export function waitForEnter(message: string = 'Press Enter to continue...'): Promise<void> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(`\n⏸  ${message}\n`, () => {
      rl.close();
      resolve();
    });
  });
}

/**
 * Show a floating "Continue" button in the top-right corner of the page.
 * Blocks until the user clicks it. Does not interfere with page content.
 */
export async function waitForContinueInBrowser(page: Page, message: string = 'Click Continue when done...'): Promise<void> {
  await page.evaluate((msg) => {
    document.getElementById('__mimo_pause_bar')?.remove();

    const bar = document.createElement('div');
    bar.id = '__mimo_pause_bar';
    bar.style.cssText = 'position:fixed;top:12px;right:12px;z-index:999999;background:#1976d2;color:#fff;padding:10px 16px;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.25);display:flex;align-items:center;gap:10px;font-family:system-ui,sans-serif;font-size:13px;';

    const text = document.createElement('span');
    text.textContent = msg;
    text.style.cssText = 'line-height:1.3;';

    const btn = document.createElement('button');
    btn.textContent = '▶ Continue';
    btn.style.cssText = 'padding:6px 14px;font-size:13px;font-weight:600;background:#fff;color:#1976d2;border:none;border-radius:5px;cursor:pointer;white-space:nowrap;';
    btn.onclick = () => {
      (window as any).__mimo_continue = true;
      bar.remove();
    };

    bar.appendChild(text);
    bar.appendChild(btn);
    document.body.appendChild(bar);
  }, message);

  await page.waitForFunction(() => (window as any).__mimo_continue === true, { timeout: 0 });
  await page.evaluate(() => { (window as any).__mimo_continue = false; });
}

/**
 * Solve CAPTCHA — currently pauses for manual solve.
 * TODO: integrate 2captcha/anticaptcha API here.
 */
export async function solveCaptcha(page: Page): Promise<void> {
  // Check if reCAPTCHA iframe is present
  const recaptchaFrame = page.frameLocator('iframe[src*="recaptcha"]');
  const checkbox = recaptchaFrame.locator('.recaptcha-checkbox-border');

  try {
    // Wait briefly for reCAPTCHA to load
    await checkbox.waitFor({ timeout: 5000 });
    console.log('\n🤖 reCAPTCHA detected!');
  } catch {
    // No reCAPTCHA visible, might be a different challenge or already solved
    console.log('\n✅ No reCAPTCHA visible, continuing...');
    return;
  }

  // Pause for manual solve
  await waitForEnter('Solve the CAPTCHA in the browser, then press Enter...');
}

// ── File output management ────────────────────────────────

const DEFAULT_OUTPUT_DIR = 'output';
const DEFAULT_MAX_PER_FILE = 45;

/**
 * Get the current output file path.
 * Finds the latest file that hasn't reached max capacity, or creates a new one.
 */
export function getCurrentOutputFile(outputDir: string = DEFAULT_OUTPUT_DIR, maxPerFile: number = DEFAULT_MAX_PER_FILE): string {
  // Ensure output directory exists
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Find existing account files
  const files = fs.readdirSync(outputDir)
    .filter((f) => f.startsWith('accounts-') && f.endsWith('.json'))
    .sort();

  // Check if the latest file has room
  if (files.length > 0) {
    const latestFile = path.join(outputDir, files[files.length - 1]);
    const existing = loadResults(latestFile);
    if (existing.length < maxPerFile) {
      return latestFile;
    }
  }

  // Create new file
  const nextNum = files.length + 1;
  return path.join(outputDir, `accounts-${nextNum}.json`);
}

/**
 * Load existing results from a JSON file.
 */
export function loadResults(filePath: string): RegistrationResult[] {
  if (!fs.existsSync(filePath)) return [];
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return [];
  }
}

/**
 * Save a result to the appropriate output file.
 * Automatically rotates to a new file when maxPerFile is reached.
 * Returns the file path where the result was saved.
 */
export function saveResult(result: RegistrationResult, outputDir: string = DEFAULT_OUTPUT_DIR, maxPerFile: number = DEFAULT_MAX_PER_FILE): string {
  const filePath = getCurrentOutputFile(outputDir, maxPerFile);
  const existing = loadResults(filePath);
  existing.push(result);
  fs.writeFileSync(filePath, JSON.stringify(existing, null, 2));
  return filePath;
}

/**
 * Count total accounts saved across all output files.
 */
export function countTotalAccounts(outputDir: string = DEFAULT_OUTPUT_DIR): number {
  if (!fs.existsSync(outputDir)) return 0;
  const files = fs.readdirSync(outputDir)
    .filter((f) => f.startsWith('accounts-') && f.endsWith('.json'));
  return files.reduce((sum, f) => sum + loadResults(path.join(outputDir, f)).length, 0);
}
