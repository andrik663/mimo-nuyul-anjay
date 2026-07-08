// src/parser.ts
import type { WorkflowStep } from './types.js';

/**
 * Parse Playwright codegen JavaScript output into structured workflow steps.
 */
export function parseCodegenOutput(code: string): WorkflowStep[] {
  const lines = code
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const steps: WorkflowStep[] = [];

  for (const line of lines) {
    const step = parseLine(line);
    if (step) steps.push(step);
  }

  return steps;
}

function parseLine(line: string): WorkflowStep | null {
  // page.goto('url')
  const gotoMatch = line.match(/page\.goto\(['"]([^'"]+)['"]\)/);
  if (gotoMatch) return { type: 'navigate', url: gotoMatch[1] };

  // page.click('selector')
  const clickMatch = line.match(/page\.click\(['"]([^'"]+)['"]\)/);
  if (clickMatch) return { type: 'click', selector: clickMatch[1] };

  // page.fill('selector', 'value')
  const fillMatch = line.match(
    /page\.fill\(['"]([^'"]+)['"],\s*['"]([^'"]*)['"]\)/,
  );
  if (fillMatch)
    return { type: 'fill', selector: fillMatch[1], value: fillMatch[2] };

  // page.selectOption('selector', 'value')
  const selectMatch = line.match(
    /page\.selectOption\(['"]([^'"]+)['"],\s*['"]([^'"]+)['"]\)/,
  );
  if (selectMatch)
    return { type: 'select', selector: selectMatch[1], value: selectMatch[2] };

  // page.check('selector')
  const checkMatch = line.match(/page\.check\(['"]([^'"]+)['"]\)/);
  if (checkMatch) return { type: 'check', selector: checkMatch[1] };

  // page.uncheck('selector')
  const uncheckMatch = line.match(/page\.uncheck\(['"]([^'"]+)['"]\)/);
  if (uncheckMatch) return { type: 'uncheck', selector: uncheckMatch[1] };

  // page.press('selector', 'key')
  const pressMatch = line.match(
    /page\.press\(['"]([^'"]+)['"],\s*['"]([^'"]+)['"]\)/,
  );
  if (pressMatch) return { type: 'press', key: pressMatch[2] };

  // page.waitForNavigation({ url: /pattern/ })
  const navWaitMatch = line.match(
    /page\.waitForNavigation\(\{.*url:\s*\/([^/]+)\/.*\}\)/,
  );
  if (navWaitMatch)
    return { type: 'waitNavigation', urlPattern: `**/${navWaitMatch[1]}**` };

  return null;
}
