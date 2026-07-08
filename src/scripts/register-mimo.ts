#!/usr/bin/env tsx
// src/scripts/register-mimo.ts
//
// Automates Xiaomi MiMo account registration in batch mode.
// Registers accounts one by one, saves results to rotating JSON files.
//
// Usage:
//   tsx src/scripts/register-mimo.ts                     # batch mode, loop forever
//   tsx src/scripts/register-mimo.ts --count 10          # register 10 accounts then stop
//   tsx src/scripts/register-mimo.ts --password "mypass"  # custom password
//   tsx src/scripts/register-mimo.ts --headless           # headless browser
//   tsx src/scripts/register-mimo.ts --max-per-file 45    # rotate JSON every N accounts
//   DEBUG=pw:api tsx src/scripts/register-mimo.ts         # full Playwright debug logs

import 'dotenv/config';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'fs';
import * as path from 'path';
import {
  extractTargetCookies,
  readBalance,
  isUltraspeed,
  waitForContinueInBrowser,
  saveResult,
  getCurrentOutputFile,
  countTotalAccounts,
  type RegistrationResult,
} from './helpers.js';

const ANONYMMAIL_URL = 'https://anonymmail.net/';
const MIMO_BALANCE_URL = 'https://platform.xiaomimimo.com/console/balance';
const MIMO_SIGNUP_URL = 'https://global.account.xiaomi.com/fe/service/register';
const DEFAULT_PASSWORD = process.env.DEFAULT_PASSWORD || '';
const DEFAULT_MAX_PER_FILE = 45;

const program = new Command();
program
  .name('register-mimo')
  .description('Register Xiaomi MiMo accounts in batch mode')
  .option('-p, --password <password>', 'Account password (or set DEFAULT_PASSWORD in .env)')
  .option('-c, --count <n>', 'Number of accounts to register (omit for infinite loop)', parseInt)
  .option('--max-per-file <n>', 'Max accounts per JSON file before rotation', parseInt, DEFAULT_MAX_PER_FILE)
  .option('-o, --output <dir>', 'Output directory', 'output')
  .option('--headless', 'Run in headless mode', false)
  .option('--delay <ms>', 'Delay between registrations (ms)', parseInt, 3000)
  .parse();

const opts = program.opts<{
  password: string;
  count?: number;
  maxPerFile: number;
  output: string;
  headless: boolean;
  delay: number;
}>();

// Resolve password: CLI arg > .env DEFAULT_PASSWORD
opts.password = opts.password || DEFAULT_PASSWORD;
if (!opts.password) {
  console.error(chalk.red('Error: password is required. Use --password or set DEFAULT_PASSWORD in .env'));
  process.exit(1);
}

// ── Logging helpers ───────────────────────────────────────

function ts(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

class Logger {
  private stream: fs.WriteStream;
  private logPath: string;

  constructor(logDir: string) {
    fs.mkdirSync(logDir, { recursive: true });
    this.logPath = path.join(logDir, 'run.log');
    this.stream = fs.createWriteStream(this.logPath, { flags: 'a' });
  }

  info(msg: string): void {
    const line = `[${ts()}] [INFO]  ${msg}`;
    console.log(chalk.cyan(line));
    this.stream.write(line + '\n');
  }

  success(msg: string): void {
    const line = `[${ts()}] [OK]    ${msg}`;
    console.log(chalk.green(line));
    this.stream.write(line + '\n');
  }

  warn(msg: string): void {
    const line = `[${ts()}] [WARN]  ${msg}`;
    console.log(chalk.yellow(line));
    this.stream.write(line + '\n');
  }

  error(msg: string): void {
    const line = `[${ts()}] [ERROR] ${msg}`;
    console.error(chalk.red(line));
    this.stream.write(line + '\n');
  }

  detail(msg: string): void {
    const line = `[${ts()}] [DEBUG] ${msg}`;
    console.log(chalk.gray(line));
    this.stream.write(line + '\n');
  }

  raw(msg: string): void {
    console.log(msg);
    this.stream.write(msg + '\n');
  }

  getPath(): string { return this.logPath; }
  close(): void { this.stream.end(); }
}

async function screenshot(page: Page, logDir: string, name: string): Promise<string> {
  const filePath = path.join(logDir, `${name}.png`);
  await page.screenshot({ path: filePath, fullPage: false }).catch(() => {});
  return filePath;
}

// ── Registration ──────────────────────────────────────────

async function registerOne(
  context: BrowserContext,
  password: string,
  accountNum: number,
  runDir: string,
  log: Logger
): Promise<RegistrationResult> {
  const accountLogDir = path.join(runDir, `account-${accountNum}`);
  fs.mkdirSync(accountLogDir, { recursive: true });

  await context.tracing.start({ screenshots: true, snapshots: true, sources: true });

  log.info(`═══ Account #${accountNum} ═══`);
  log.detail(`Log dir: ${accountLogDir}`);

  const page = await context.newPage();
  let email = '';

  page.on('console', (msg) => {
    if (msg.type() === 'error') log.warn(`[Browser Console] ${msg.text()}`);
  });
  page.on('pageerror', (err) => log.warn(`[Page Error] ${err.message}`));

  try {
    // ── Step 1: Get temp email ──────────────────────────────
    log.info('Step 1: Opening AnonymMail...');
    await page.goto(ANONYMMAIL_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.temporary_inbox a, main', { timeout: 15000 });
    await screenshot(page, accountLogDir, '01-anonymmail');

    const emailEl = page.locator('text=/[\\w.]+@[\\w.]+\\.[\\w.]+/').first();
    await emailEl.waitFor({ timeout: 10000 });
    email = (await emailEl.textContent())?.trim() ?? '';

    if (!email || !email.includes('@')) throw new Error('Failed to extract temp email');
    log.success(`Email: ${email}`);

    // ── Step 2: Open signup page ────────────────────────────
    log.info('Step 2: Opening signup page...');
    const mimoPage = await context.newPage();

    // Try direct signup URL first, fallback to balance redirect
    try {
      await mimoPage.goto(MIMO_SIGNUP_URL, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await mimoPage.waitForURL('**/register**', { timeout: 10000 });
      log.detail('Direct signup URL worked');
    } catch {
      log.detail('Direct URL failed, using balance redirect...');
      await mimoPage.goto(MIMO_BALANCE_URL, { waitUntil: 'domcontentloaded' });
      await mimoPage.waitForURL('**/account.xiaomi.com/**', { timeout: 30000 });
      await mimoPage.waitForLoadState('domcontentloaded');
      await mimoPage.getByRole('button', { name: 'Sign up' }).click();
      await mimoPage.waitForURL('**/register**', { timeout: 15000 });
    }

    log.detail(`Register URL: ${mimoPage.url()}`);
    await screenshot(mimoPage, accountLogDir, '02-signup-page');

    // ── Step 3: Fill form ───────────────────────────────────
    log.info('Step 3: Filling sign up form...');
    await mimoPage.getByRole('textbox', { name: 'Email' }).fill(email);
    await mimoPage.getByRole('textbox', { name: 'Enter your new password' }).fill(password);
    await mimoPage.getByRole('textbox', { name: 'Confirm new password' }).fill(password);
    await mimoPage.getByRole('checkbox', { name: /I've read and agreed/ }).check();
    await mimoPage.getByRole('button', { name: 'Next' }).click();
    log.success('Form submitted');
    await screenshot(mimoPage, accountLogDir, '03-form-submitted');

    // ── Step 4: CAPTCHA ─────────────────────────────────────
    log.info('Step 4: CAPTCHA...');
    await screenshot(mimoPage, accountLogDir, '04-captcha');
    await waitForContinueInBrowser(mimoPage, 'Selesaikan CAPTCHA di browser, lalu klik Continue');
    log.success('CAPTCHA solved');

    // ── Step 5: Wait for verification code email ────────────
    log.info('Step 5: Menunggu email verifikasi masuk...');
    await page.bringToFront();

    await page.waitForFunction(() => {
      const text = document.body.innerText;
      return text.includes('Xiaomi') || text.includes('verification') || text.includes('verification code');
    }, { timeout: 300000 });

    await page.locator('a:has-text("Xiaomi"), a:has-text("verification")').first().click();
    await page.waitForTimeout(3000);
    await screenshot(page, accountLogDir, '05-email-opened');

    // Extract verification code — try iframe first, then main page
    let verificationCode = '';
    const frames = page.frames();
    log.detail(`Found ${frames.length} frames on email page`);
    for (const frame of frames) {
      const frameText = await frame.textContent('body').catch(() => '');
      if (frameText) log.detail(`  Frame (first 100): ${frameText.slice(0, 100)}`);
      const match = frameText?.match(/(\d{6})/);
      if (match) { verificationCode = match[1]; break; }
    }

    if (!verificationCode) {
      const mainText = await page.locator('main').textContent() ?? '';
      const match = mainText.match(/(\d{6})/);
      if (match) verificationCode = match[1];
    }

    if (!verificationCode) {
      const html = await page.content();
      fs.writeFileSync(path.join(accountLogDir, 'email-page.html'), html);
      throw new Error('Could not extract verification code from email');
    }
    log.success(`Verification code: ${verificationCode}`);

    // ── Step 6: Enter verification code ─────────────────────
    log.info(`Step 6: Memasukkan code: ${verificationCode}...`);
    await mimoPage.bringToFront();
    await screenshot(mimoPage, accountLogDir, '06-verification-page');

    const codeInput = mimoPage.getByRole('textbox').first();
    await codeInput.waitFor({ timeout: 10000 });
    await codeInput.fill(verificationCode);

    const verifyBtn = mimoPage.getByRole('button', { name: /verify|confirm|submit|next/i });
    await verifyBtn.click();
    log.success('Code submitted');
    await screenshot(mimoPage, accountLogDir, '07-code-submitted');

    // ── Step 7: Wait for redirect and extract userId ────────
    log.info('Step 7: Waiting for redirect...');
    await mimoPage.waitForURL('**/account.xiaomi.com/**?userId=*', { timeout: 15000 }).catch(() => {});
    const redirectUrl = mimoPage.url();
    const userIdMatch = redirectUrl.match(/userId=(\d+)/);
    const userId = userIdMatch ? userIdMatch[1] : '';
    if (!userId) throw new Error(`Could not extract userId from URL: ${redirectUrl}`);
    log.success(`userId: ${userId}`);

    // ── Step 8: Extract cookies ─────────────────────────────
    log.info('Step 8: Extracting cookies...');
    const cookies = await extractTargetCookies(context);
    if (!cookies.userId && userId) cookies.userId = userId;
    log.detail(`  passToken: ${cookies.passToken.slice(0, 30)}...`);
    log.detail(`  cUserId: ${cookies.cUserId}`);
    log.detail(`  userId: ${cookies.userId}`);
    log.detail(`  serviceToken: ${cookies.serviceToken.slice(0, 30)}...`);
    log.detail(`  slh: ${cookies.slh}`);
    log.detail(`  ph: ${cookies.ph}`);

    if (!cookies.userId) {
      throw new Error('Missing required cookie: userId');
    }
    log.success('Cookies extracted');

    // Stop trace and save
    const tracePath = path.join(accountLogDir, 'trace.zip');
    await context.tracing.stop({ path: tracePath });
    log.detail(`Trace saved: ${tracePath}`);

    await page.close();
    await mimoPage.close();

    return {
      email,
      password,
      cookies,
      created_at: new Date().toISOString(),
      status: 'success',
      balance: 0,
      ultraspeed: false,
      error: null,
    };
  } catch (err: any) {
    log.error(err.message);

    const tracePath = path.join(accountLogDir, 'trace.zip');
    await context.tracing.stop({ path: tracePath }).catch(() => {});
    log.detail(`Trace saved (on error): ${tracePath}`);

    for (const p of context.pages()) {
      await screenshot(p, accountLogDir, `error-${Date.now()}`).catch(() => {});
      const html = await p.content().catch(() => '');
      if (html) fs.writeFileSync(path.join(accountLogDir, `error-page-${Date.now()}.html`), html);
    }

    await page.close().catch(() => {});
    return {
      email,
      password,
      cookies: { passToken: '', cUserId: '', userId: '', serviceToken: '', slh: '', ph: '' },
      created_at: new Date().toISOString(),
      status: 'failed',
      balance: 0,
      ultraspeed: false,
      error: err.message,
    };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const browser = await chromium.launch({ headless: opts.headless });
  const totalCount = countTotalAccounts(opts.output);

  const runId = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const runDir = path.join(opts.output, 'logs', `run-${runId}`);
  const log = new Logger(runDir);

  log.info('═══════════════════════════════════════');
  log.info('🚀 MiMo Account Registration');
  log.info('═══════════════════════════════════════');
  log.detail(`Password: ${'*'.repeat(opts.password.length)}`);
  log.detail(`Count: ${opts.count ?? '∞ (loop forever)'}`);
  log.detail(`Max per file: ${opts.maxPerFile}`);
  log.detail(`Output: ${opts.output}/`);
  log.detail(`Total saved: ${totalCount}`);
  log.detail(`Delay: ${opts.delay}ms`);
  log.detail(`Headless: ${opts.headless}`);
  log.detail(`Logs: ${log.getPath()}`);
  log.raw('');

  let registered = 0;
  let failed = 0;
  let withBalance = 0;

  try {
    while (opts.count === undefined || registered + failed < opts.count) {
      const num = registered + failed + 1;
      const label = opts.count ? `[${num}/${opts.count}]` : `[${num}]`;
      log.info(`${label} Registering account...`);

      const context = await browser.newContext();

      try {
        const result = await registerOne(context, opts.password, num, runDir, log);
        const filePath = saveResult(result, opts.output, opts.maxPerFile);

        if (result.status === 'success') {
          registered++;
          if (result.balance > 0) withBalance++;
          log.success(`Saved to ${filePath}`);
        } else {
          failed++;
          log.warn(`Failed result saved to ${filePath}`);
        }
      } finally {
        await context.close().catch(() => {});
      }

      if (opts.delay > 0) {
        log.detail(`Waiting ${opts.delay}ms before next...`);
        await sleep(opts.delay);
      }
    }
  } catch (err: any) {
    if (err.message?.includes('SIGINT') || err.name === 'AbortError') {
      log.warn('Interrupted by user (Ctrl+C)');
    } else {
      log.error(`Fatal: ${err.message}`);
      throw err;
    }
  } finally {
    await browser.close();
  }

  const finalTotal = countTotalAccounts(opts.output);
  const currentFile = getCurrentOutputFile(opts.output, opts.maxPerFile);

  log.raw('');
  log.info('═══════════════════════════════════════');
  log.info('📊 Session Summary');
  log.info('═══════════════════════════════════════');
  log.success(`With balance: ${withBalance}`);
  log.warn(`No balance: ${registered - withBalance}`);
  log.error(`Failed: ${failed}`);
  log.detail(`Total in output: ${finalTotal}`);
  log.detail(`Latest file: ${currentFile}`);
  log.detail(`Logs: ${log.getPath()}`);

  log.close();
}

main().catch((err) => {
  console.error(chalk.red(`Fatal: ${err.message}`));
  process.exit(1);
});
