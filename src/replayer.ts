// src/replayer.ts
import type { Page } from 'playwright';
import type { WorkflowStep, AccountData } from './types.js';

/**
 * Replace {{variable}} placeholders in a string with values from data.
 */
export function replaceVariables(template: string, data: AccountData): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => data[key] ?? `{{${key}}}`);
}

/**
 * Execute a single workflow step against a Playwright page.
 * Throws a special error for pause steps so the caller can handle it.
 */
export async function executeStep(
  page: Page,
  step: WorkflowStep,
  data: AccountData
): Promise<void> {
  switch (step.type) {
    case 'navigate':
      await page.goto(replaceVariables(step.url, data));
      break;

    case 'click':
      await page.click(replaceVariables(step.selector, data));
      break;

    case 'fill':
      await page.fill(
        replaceVariables(step.selector, data),
        replaceVariables(step.value, data)
      );
      break;

    case 'select':
      await page.selectOption(
        replaceVariables(step.selector, data),
        replaceVariables(step.value, data)
      );
      break;

    case 'check':
      await page.check(replaceVariables(step.selector, data));
      break;

    case 'uncheck':
      await page.uncheck(replaceVariables(step.selector, data));
      break;

    case 'press':
      await page.press('body', step.key);
      break;

    case 'scroll':
      await page.mouse.wheel(0, step.direction === 'down' ? step.amount : -step.amount);
      break;

    case 'waitNavigation':
      await page.waitForURL(step.urlPattern, { timeout: step.timeout ?? 30000 });
      break;

    case 'waitSelector':
      await page.waitForSelector(step.selector, { timeout: step.timeout ?? 30000 });
      break;

    case 'pause':
      throw new Error(`PAUSE: ${step.reason}`);
  }
}
