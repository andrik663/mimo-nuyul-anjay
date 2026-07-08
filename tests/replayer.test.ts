// tests/replayer.test.ts
import { describe, it, expect, vi } from 'vitest';
import { executeStep, replaceVariables } from '../src/replayer.js';

describe('replaceVariables', () => {
  it('should replace template variables', () => {
    const result = replaceVariables('Hello {{name}}, age {{age}}', {
      name: 'Hanif',
      age: '25',
    });
    expect(result).toBe('Hello Hanif, age 25');
  });

  it('should return original string if no variables', () => {
    const result = replaceVariables('Hello World', {});
    expect(result).toBe('Hello World');
  });
});

describe('executeStep', () => {
  it('should call page.goto for navigate step', async () => {
    const page = { goto: vi.fn() } as any;
    await executeStep(page, { type: 'navigate', url: 'https://example.com' }, {});
    expect(page.goto).toHaveBeenCalledWith('https://example.com');
  });

  it('should call page.click for click step', async () => {
    const page = { click: vi.fn() } as any;
    await executeStep(page, { type: 'click', selector: '#btn' }, {});
    expect(page.click).toHaveBeenCalledWith('#btn');
  });

  it('should call page.fill with replaced variables', async () => {
    const page = { fill: vi.fn() } as any;
    await executeStep(
      page,
      { type: 'fill', selector: '#name', value: '{{username}}' },
      { username: 'testuser' }
    );
    expect(page.fill).toHaveBeenCalledWith('#name', 'testuser');
  });

  it('should throw on pause step', async () => {
    const page = {} as any;
    await expect(
      executeStep(page, { type: 'pause', reason: 'CAPTCHA', waitFor: 'user-resume' }, {})
    ).rejects.toThrow('PAUSE: CAPTCHA');
  });
});
