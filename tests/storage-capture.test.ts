// tests/storage-capture.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { StorageCapture } from '../src/storage-capture.js';

describe('StorageCapture', () => {
  let capture: StorageCapture;

  beforeEach(() => {
    capture = new StorageCapture();
  });

  it('should start with empty storage', () => {
    const result = capture.getStorage();
    expect(result.localStorage).toEqual({});
    expect(result.sessionStorage).toEqual({});
  });

  it('should set and get localStorage items', () => {
    capture.setLocalStorage('theme', 'dark');
    capture.setLocalStorage('lang', 'id');
    const result = capture.getStorage();
    expect(result.localStorage).toEqual({ theme: 'dark', lang: 'id' });
  });

  it('should set and get sessionStorage items', () => {
    capture.setSessionStorage('step', '3');
    const result = capture.getStorage();
    expect(result.sessionStorage).toEqual({ step: '3' });
  });

  it('should clear storage', () => {
    capture.setLocalStorage('a', '1');
    capture.setSessionStorage('b', '2');
    capture.clear();
    const result = capture.getStorage();
    expect(result.localStorage).toEqual({});
    expect(result.sessionStorage).toEqual({});
  });
});
