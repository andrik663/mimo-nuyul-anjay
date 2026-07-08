#!/usr/bin/env tsx
// src/scripts/check-balance.ts
//
// Check MiMo account balances via external API.
// Sends accounts in batches of 45, polls for results, saves to /done/.
//
// Usage:
//   tsx src/scripts/check-balance.ts <accounts.json>           # full check, save to /done
//   tsx src/scripts/check-balance.ts <accounts.json> --check   # quick check, display only
//   tsx src/scripts/check-balance.ts <accounts.json> --batch 20 # custom batch size

import 'dotenv/config';
import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'fs';
import * as path from 'path';
import type { RegistrationResult } from './helpers.js';

// ── Types ──────────────────────────────────────────────────

interface ApiResult {
  email: string;
  userId: string;
  status: 'ok' | 'error';
  balance?: number;
  gift?: number;
  error?: string;
}

interface ApiResponse {
  status: string;
  progress: { done: number; total: number };
  results: ApiResult[];
  summary: {
    totalBalance: number;
    totalGift: number;
    okCount: number;
    failCount: number;
  };
}

interface CheckResult {
  email: string;
  password: string;
  userId: string;
  passToken: string;
  status: 'success-with-balance' | 'success-no-balance' | 'failed';
  balance: number;
  gift: number;
  error: string | null;
  checked_at: string;
}

interface BatchStats {
  batch: number;
  total: number;
  success_with_balance: number;
  success_no_balance: number;
  failed: number;
  total_balance: number;
  total_gift: number;
}

interface GlobalStats {
  checked_at: string;
  source_file: string;
  total_accounts: number;
  success_with_balance: number;
  success_no_balance: number;
  failed: number;
  total_balance: number;
  total_gift: number;
  batches: BatchStats[];
}

// ── API ────────────────────────────────────────────────────

const API_BASE = process.env.API_BASE_URL || 'https://apikey.jimixz.tech';
const API_CHECK = `${API_BASE}/api/check`;
const API_STATUS = `${API_BASE}/api/status`;
const MAX_BATCH = 45;
const POLL_INTERVAL = 2000; // 2 seconds
const MAX_POLLS = 60; // 2 minutes max

async function submitBatch(accounts: RegistrationResult[]): Promise<string> {
  const body = JSON.stringify({ cookies: JSON.stringify(accounts) });
  const res = await fetch(API_CHECK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  if (!res.ok) throw new Error(`API error: ${res.status} ${res.statusText}`);
  const data = await res.json() as { queue_id: string; total: number };
  return data.queue_id;
}

async function pollStatus(queueId: string): Promise<ApiResponse> {
  for (let i = 0; i < MAX_POLLS; i++) {
    const res = await fetch(`${API_STATUS}/${queueId}`);
    if (!res.ok) throw new Error(`Status API error: ${res.status}`);
    const data = await res.json() as ApiResponse;
    if (data.status === 'done') return data;
    // Still processing, wait
    await new Promise((r) => setTimeout(r, POLL_INTERVAL));
  }
  throw new Error(`Timeout waiting for results (queue: ${queueId})`);
}

// ── File helpers ───────────────────────────────────────────

function getBatchDir(doneDir: string): string {
  // Find existing batch folders, create next one
  if (!fs.existsSync(doneDir)) fs.mkdirSync(doneDir, { recursive: true });
  const batches = fs.readdirSync(doneDir)
    .filter((f) => f.startsWith('batch_'))
    .sort();
  const nextNum = batches.length + 1;
  const batchDir = path.join(doneDir, `batch_${nextNum}`);
  fs.mkdirSync(batchDir, { recursive: true });
  return batchDir;
}

function loadGlobalStats(doneDir: string): GlobalStats | null {
  const statsPath = path.join(doneDir, 'stats.json');
  if (!fs.existsSync(statsPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(statsPath, 'utf-8'));
  } catch {
    return null;
  }
}

function saveGlobalStats(doneDir: string, stats: GlobalStats): void {
  fs.writeFileSync(path.join(doneDir, 'stats.json'), JSON.stringify(stats, null, 2));
}

// ── Main check flow ────────────────────────────────────────

async function runFullCheck(filePath: string, doneDir: string, batchSize: number): Promise<void> {
  const accounts: RegistrationResult[] = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf-8'));
  console.log(chalk.cyan(`\n📂 Loaded ${accounts.length} accounts from ${filePath}`));

  const existingStats = loadGlobalStats(doneDir);
  const globalStats: GlobalStats = existingStats || {
    checked_at: new Date().toISOString(),
    source_file: filePath,
    total_accounts: 0,
    success_with_balance: 0,
    success_no_balance: 0,
    failed: 0,
    total_balance: 0,
    total_gift: 0,
    batches: [],
  };
  globalStats.checked_at = new Date().toISOString();
  globalStats.source_file = filePath;

  // Split into batches
  const batches: RegistrationResult[][] = [];
  for (let i = 0; i < accounts.length; i += batchSize) {
    batches.push(accounts.slice(i, i + batchSize));
  }

  console.log(chalk.gray(`   Batches: ${batches.length} (size: ${batchSize})`));

  for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
    const batch = batches[batchIdx];
    const batchLabel = `[${batchIdx + 1}/${batches.length}]`;
    console.log(chalk.cyan(`\n${batchLabel} Submitting ${batch.length} accounts...`));

    // Submit
    const queueId = await submitBatch(batch);
    console.log(chalk.gray(`   Queue ID: ${queueId}`));

    // Poll
    console.log(chalk.gray('   Waiting for results...'));
    const result = await pollStatus(queueId);
    console.log(chalk.green(`   ✅ Done! OK: ${result.summary.okCount}, Failed: ${result.summary.failCount}`));

    // Classify results
    const checkResults: CheckResult[] = result.results.map((r) => {
      const original = batch.find((a) => a.cookies.userId === r.userId) || batch[0];
      const balance = Number(r.balance) || 0;
      let status: CheckResult['status'];
      if (r.status === 'error') {
        status = 'failed';
      } else if (balance > 0) {
        status = 'success-with-balance';
      } else {
        status = 'success-no-balance';
      }
      return {
        email: r.email || original.email,
        password: original.password,
        userId: r.userId,
        passToken: original.cookies.passToken,
        status,
        balance,
        gift: Number(r.gift) || 0,
        error: r.error ?? null,
        checked_at: new Date().toISOString(),
      };
    });

    // Split into categories
    const withBalance = checkResults.filter((r) => r.status === 'success-with-balance');
    const noBalance = checkResults.filter((r) => r.status === 'success-no-balance');
    const failed = checkResults.filter((r) => r.status === 'failed');

    // Save to batch folder
    const batchDir = getBatchDir(doneDir);
    fs.writeFileSync(path.join(batchDir, 'success-with-balance.json'), JSON.stringify(withBalance, null, 2));
    fs.writeFileSync(path.join(batchDir, 'success-no-balance.json'), JSON.stringify(noBalance, null, 2));
    fs.writeFileSync(path.join(batchDir, 'failed.json'), JSON.stringify(failed, null, 2));

    // Batch stats
    const batchStats: BatchStats = {
      batch: batchIdx + 1,
      total: batch.length,
      success_with_balance: withBalance.length,
      success_no_balance: noBalance.length,
      failed: failed.length,
      total_balance: withBalance.reduce((s, r) => s + r.balance, 0),
      total_gift: withBalance.reduce((s, r) => s + r.gift, 0),
    };
    fs.writeFileSync(path.join(batchDir, 'stats.json'), JSON.stringify(batchStats, null, 2));

    // Update global stats
    globalStats.total_accounts += batch.length;
    globalStats.success_with_balance += withBalance.length;
    globalStats.success_no_balance += noBalance.length;
    globalStats.failed += failed.length;
    globalStats.total_balance += batchStats.total_balance;
    globalStats.total_gift += batchStats.total_gift;
    globalStats.batches.push(batchStats);

    console.log(chalk.gray(`   Saved to: ${batchDir}`));
    console.log(chalk.green(`   💰 With balance: ${withBalance.length} | No balance: ${noBalance.length} | Failed: ${failed.length}`));

    // Brief delay between batches
    if (batchIdx < batches.length - 1) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  // Save global stats
  saveGlobalStats(doneDir, globalStats);

  // Print summary
  console.log(chalk.cyan('\n═══════════════════════════════════════'));
  console.log(chalk.cyan('📊 Final Summary'));
  console.log(chalk.cyan('═══════════════════════════════════════'));
  console.log(chalk.green(`   ✅ With balance: ${globalStats.success_with_balance}`));
  console.log(chalk.yellow(`   ⚪ No balance:   ${globalStats.success_no_balance}`));
  console.log(chalk.red(`   ❌ Failed:       ${globalStats.failed}`));
  console.log(chalk.cyan(`   💰 Total balance: $${globalStats.total_balance.toFixed(2)}`));
  console.log(chalk.gray(`   📁 Saved to: ${doneDir}`));
}

// ── Quick check mode ───────────────────────────────────────

async function runQuickCheck(filePath: string): Promise<void> {
  const accounts: RegistrationResult[] = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf-8'));
  console.log(chalk.cyan(`\n📂 Quick check: ${accounts.length} accounts from ${filePath}`));

  // Submit all at once (up to MAX_BATCH)
  const batch = accounts.slice(0, MAX_BATCH);
  console.log(chalk.gray(`   Submitting ${batch.length} accounts...`));

  const queueId = await submitBatch(batch);
  console.log(chalk.gray(`   Queue ID: ${queueId}`));
  console.log(chalk.gray('   Waiting for results...'));

  const result = await pollStatus(queueId);

  // Display results
  console.log(chalk.cyan('\n═══════════════════════════════════════'));
  console.log(chalk.cyan('📊 Balance Check Results'));
  console.log(chalk.cyan('═══════════════════════════════════════'));

  for (const r of result.results) {
    if (r.status === 'ok') {
      const balance = Number(r.balance) || 0;
      const gift = Number(r.gift) || 0;
      console.log(chalk.green(`  ✅ ${r.email} (userId: ${r.userId})`));
      console.log(chalk.gray(`     Balance: $${balance.toFixed(2)} | Gift: $${gift.toFixed(2)}`));
    } else {
      console.log(chalk.red(`  ❌ ${r.email} (userId: ${r.userId})`));
      console.log(chalk.gray(`     Error: ${r.error}`));
    }
  }

  console.log(chalk.cyan('\n───────────────────────────────────────'));
  console.log(chalk.green(`   ✅ OK: ${result.summary.okCount}`));
  console.log(chalk.red(`   ❌ Failed: ${result.summary.failCount}`));
  console.log(chalk.cyan(`   💰 Total balance: $${result.summary.totalBalance.toFixed(2)}`));
  console.log(chalk.cyan(`   🎁 Total gift: $${result.summary.totalGift.toFixed(2)}`));
}

// ── CLI ────────────────────────────────────────────────────

const program = new Command();
program
  .name('check-balance')
  .description('Check MiMo account balances via API')
  .argument('<file>', 'Accounts JSON file path')
  .option('--check', 'Quick check mode — display only, no save')
  .option('-b, --batch <n>', 'Batch size (max 45)', parseInt, MAX_BATCH)
  .option('-d, --done <dir>', 'Output directory', 'done')
  .parse();

const opts = program.opts<{ check: boolean; batch: number; done: string }>();
const file = program.args[0];

if (!fs.existsSync(path.resolve(file))) {
  console.error(chalk.red(`File not found: ${file}`));
  process.exit(1);
}

const batchSize = Math.min(opts.batch, MAX_BATCH);

if (opts.check) {
  runQuickCheck(file).catch((err) => {
    console.error(chalk.red(`Error: ${err.message}`));
    process.exit(1);
  });
} else {
  runFullCheck(file, opts.done, batchSize).catch((err) => {
    console.error(chalk.red(`Error: ${err.message}`));
    process.exit(1);
  });
}
