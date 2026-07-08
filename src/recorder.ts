// src/recorder.ts
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { parseCodegenOutput } from './parser.js';
import type { Workflow, WorkflowStep } from './types.js';

interface RecordOptions {
  name: string;
  url?: string;
  outputDir: string;
}

/**
 * Orchestrates workflow recording:
 * 1. Runs playwright codegen to capture user interactions
 * 2. Parses the generated code into workflow steps
 * 3. Saves everything to a workflow JSON file
 */
export async function recordWorkflow(options: RecordOptions): Promise<string> {
  const { name, url, outputDir } = options;

  console.log(`\n🎬 Recording workflow: ${name}`);
  console.log('Browser will open. Interact normally, then close the browser.\n');

  // Ensure output directory exists
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Step 1: Run playwright codegen and capture output to file
  const codegenOutputPath = path.join(outputDir, `${name}-codegen.js`);
  const codegenArgs = ['codegen', '--save-storage', path.join(outputDir, `${name}-auth.json`)];
  if (url) codegenArgs.push(url);

  try {
    execSync(`npx playwright ${codegenArgs.join(' ')}`, {
      stdio: 'inherit',
    });
  } catch {
    // codegen exits when browser closes, this is expected
  }

  // Step 2: Read generated codegen files
  let codegenCode = '';
  
  // Playwright codegen saves to a file named after the URL or 'recording'
  // Look for any .js files that were recently created
  const possibleFiles = ['recording.js', `${name}.js`];
  for (const file of possibleFiles) {
    const filePath = path.join('.', file);
    if (fs.existsSync(filePath)) {
      codegenCode = fs.readFileSync(filePath, 'utf-8');
      fs.unlinkSync(filePath); // clean up
      break;
    }
  }

  // Step 3: Parse codegen output to workflow steps
  const steps: WorkflowStep[] = codegenCode ? parseCodegenOutput(codegenCode) : [];

  // Step 4: Build workflow JSON
  const workflow: Workflow = {
    name,
    recordedAt: new Date().toISOString(),
    config: { tabs: 1, parallel: false },
    variables: extractVariables(steps),
    steps,
    network: [],
    cookies: [],
    storage: { localStorage: {}, sessionStorage: {} },
  };

  // Step 5: Save workflow
  const outputPath = path.join(outputDir, `${name}.json`);
  fs.writeFileSync(outputPath, JSON.stringify(workflow, null, 2));

  console.log(`\n✅ Workflow saved to: ${outputPath}`);
  console.log(`   Steps recorded: ${steps.length}`);

  return outputPath;
}

/**
 * Extract unique {{variable}} placeholders from step values.
 */
function extractVariables(steps: WorkflowStep[]): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const step of steps) {
    if ('value' in step && typeof step.value === 'string') {
      const matches = step.value.match(/\{\{(\w+)\}\}/g);
      if (matches) {
        for (const match of matches) {
          const key = match.replace(/[{}]/g, '');
          vars[key] = `{{${key}}}`;
        }
      }
    }
  }
  return vars;
}
