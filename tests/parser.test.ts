// tests/parser.test.ts
import { describe, it, expect } from 'vitest';
import { parseCodegenOutput } from '../src/parser.js';

describe('parseCodegenOutput', () => {
  it('should parse navigate action', () => {
    const input = `await page.goto('https://example.com/login');`;
    const steps = parseCodegenOutput(input);
    expect(steps).toEqual([
      { type: 'navigate', url: 'https://example.com/login' },
    ]);
  });

  it('should parse click action with selector', () => {
    const input = `await page.click('button[type=submit]');`;
    const steps = parseCodegenOutput(input);
    expect(steps).toEqual([
      { type: 'click', selector: 'button[type=submit]' },
    ]);
  });

  it('should parse fill action', () => {
    const input = `await page.fill('#username', 'myuser');`;
    const steps = parseCodegenOutput(input);
    expect(steps).toEqual([
      { type: 'fill', selector: '#username', value: 'myuser' },
    ]);
  });

  it('should parse multiple actions', () => {
    const input = [
      `await page.goto('https://example.com');`,
      `await page.fill('#email', 'test@mail.com');`,
      `await page.click('button');`,
    ].join('\n');
    const steps = parseCodegenOutput(input);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toEqual({ type: 'navigate', url: 'https://example.com' });
    expect(steps[1]).toEqual({ type: 'fill', selector: '#email', value: 'test@mail.com' });
    expect(steps[2]).toEqual({ type: 'click', selector: 'button' });
  });

  it('should parse select action', () => {
    const input = `await page.selectOption('#country', 'ID');`;
    const steps = parseCodegenOutput(input);
    expect(steps).toEqual([
      { type: 'select', selector: '#country', value: 'ID' },
    ]);
  });

  it('should parse check action', () => {
    const input = `await page.check('#agree');`;
    const steps = parseCodegenOutput(input);
    expect(steps).toEqual([
      { type: 'check', selector: '#agree' },
    ]);
  });

  it('should parse press action', () => {
    const input = `await page.press('#input', 'Enter');`;
    const steps = parseCodegenOutput(input);
    expect(steps).toEqual([
      { type: 'press', key: 'Enter' },
    ]);
  });

  it('should parse uncheck action', () => {
    const input = `await page.uncheck('#agree');`;
    const steps = parseCodegenOutput(input);
    expect(steps).toEqual([
      { type: 'uncheck', selector: '#agree' },
    ]);
  });

  it('should parse waitNavigation action', () => {
    const input = `await page.waitForNavigation({ url: /dashboard/ });`;
    const steps = parseCodegenOutput(input);
    expect(steps).toEqual([
      { type: 'waitNavigation', urlPattern: '**/dashboard**' },
    ]);
  });

  it('should handle empty input', () => {
    const steps = parseCodegenOutput('');
    expect(steps).toEqual([]);
  });
});
