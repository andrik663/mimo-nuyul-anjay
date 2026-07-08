#!/usr/bin/env node

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import ora from 'ora';
import { recordWorkflow } from './recorder.js';
import { executeStep, replaceVariables } from './replayer.js';
import { SessionManager } from './session-manager.js';
import type { Workflow, AccountData } from './types.js';

const program = new Command();

program
  .name('mimo-account-checker')
  .description('Browser workflow automation - record and replay browser interactions')
  .version('1.0.0');

// ── RECORD ──────────────────────────────────────────────
program
  .command('record')
  .description('Record a new workflow')
  .requiredOption('-n, --name <name>', 'Workflow name')
  .option('-u, --url <url>', 'Starting URL')
  .option('-o, --output <dir>', 'Output directory', 'workflows')
  .action(async (opts) => {
    try {
      const outputPath = await recordWorkflow({
        name: opts.name,
        url: opts.url,
        outputDir: path.resolve(opts.output),
      });
      console.log(chalk.green(`\nDone! Workflow at: ${outputPath}`));
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });

// ── REPLAY SINGLE ───────────────────────────────────────
program
  .command('replay <workflow>')
  .description('Replay a workflow in a single session')
  .option('--headless', 'Run in headless mode', false)
  .action(async (workflowPath, opts) => {
    const workflow = loadWorkflow(workflowPath);
    const manager = new SessionManager();
    const spinner = ora('Launching browser...').start();

    try {
      await manager.launch(opts.headless);
      spinner.text = 'Creating session...';
      const session = await manager.createSession('replay-1');

      spinner.succeed('Browser ready');

      for (let i = 0; i < workflow.steps.length; i++) {
        const step = workflow.steps[i];
        const stepNum = `[${i + 1}/${workflow.steps.length}]`;

        try {
          console.log(chalk.cyan(`${stepNum} ${step.type}`) + (step.type === 'fill' ? ` → ${step.selector}` : ''));
          await executeStep(session.page, step, {});
        } catch (err: any) {
          if (err.message.startsWith('PAUSE:')) {
            console.log(chalk.yellow(`\n⏸  ${err.message}`));
            console.log(chalk.yellow('Press Enter to continue...'));
            await waitForEnter();
            continue;
          }
          throw err;
        }
      }

      console.log(chalk.green('\n✅ Workflow completed!'));
    } catch (err: any) {
      console.error(chalk.red(`\n❌ Error: ${err.message}`));
    } finally {
      await manager.closeAll();
    }
  });

// ── BATCH REPLAY ────────────────────────────────────────
program
  .command('batch <workflow> <dataFile>')
  .description('Replay workflow for multiple accounts')
  .option('--headless', 'Run in headless mode', false)
  .option('--parallel', 'Run all sessions in parallel', true)
  .action(async (workflowPath, dataFilePath, opts) => {
    const workflow = loadWorkflow(workflowPath);
    const accounts = loadDataFile(dataFilePath);

    console.log(chalk.bold(`\n🚀 Batch replay: ${accounts.length} accounts\n`));

    const manager = new SessionManager();
    const spinner = ora('Launching browser...').start();

    try {
      await manager.launch(opts.headless);
      spinner.succeed('Browser ready');

      // Create sessions for all accounts
      for (let i = 0; i < accounts.length; i++) {
        await manager.createSession(`session-${i + 1}`);
      }

      console.log(chalk.cyan(`Created ${accounts.length} isolated sessions\n`));

      // Execute steps for each session
      for (let stepIdx = 0; stepIdx < workflow.steps.length; stepIdx++) {
        const step = workflow.steps[stepIdx];
        const stepLabel = `[Step ${stepIdx + 1}/${workflow.steps.length}] ${step.type}`;

        if (step.type === 'pause') {
          console.log(chalk.yellow(`\n⏸  ${step.reason}`));
          console.log(chalk.yellow('Complete the action in all tabs, then press Enter...'));
          await waitForEnter();
          continue;
        }

        console.log(chalk.cyan(`\n${stepLabel}`));

        // Execute step for all sessions
        const promises = manager.getAllSessions().map(async (session, i) => {
          try {
            await executeStep(session.page, step, accounts[i]);
            console.log(chalk.green(`  ✓ ${session.id}`));
          } catch (err: any) {
            console.log(chalk.red(`  ✗ ${session.id}: ${err.message}`));
          }
        });

        await Promise.all(promises);
      }

      console.log(chalk.green('\n✅ Batch replay completed!'));
    } catch (err: any) {
      console.error(chalk.red(`\n❌ Error: ${err.message}`));
    } finally {
      await manager.closeAll();
    }
  });

// ── HELPERS ─────────────────────────────────────────────

function loadWorkflow(filePath: string): Workflow {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    console.error(chalk.red(`Workflow file not found: ${resolved}`));
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(resolved, 'utf-8'));
}

function loadDataFile(filePath: string): AccountData[] {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    console.error(chalk.red(`Data file not found: ${resolved}`));
    process.exit(1);
  }

  const content = fs.readFileSync(resolved, 'utf-8');

  if (resolved.endsWith('.json')) {
    return JSON.parse(content);
  }

  if (resolved.endsWith('.csv')) {
    return parseCsv(content);
  }

  console.error(chalk.red('Data file must be .json or .csv'));
  process.exit(1);
}

function parseCsv(content: string): AccountData[] {
  const lines = content.trim().split('\n');
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(',').map((v) => v.trim());
    const row: AccountData = {};
    headers.forEach((h, i) => {
      row[h] = values[i] ?? '';
    });
    return row;
  });
}

function waitForEnter(): Promise<void> {
  return new Promise((resolve) => {
    process.stdin.once('data', () => resolve());
  });
}

program.parse();
