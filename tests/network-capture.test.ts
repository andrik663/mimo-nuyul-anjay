// tests/network-capture.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { NetworkCapture } from '../src/network-capture.js';

describe('NetworkCapture', () => {
  let capture: NetworkCapture;

  beforeEach(() => {
    capture = new NetworkCapture();
  });

  it('should start with empty entries', () => {
    expect(capture.getEntries()).toEqual([]);
  });

  it('should store a request entry', () => {
    capture.addRequest({
      method: 'POST',
      url: 'https://api.example.com/login',
      headers: { 'Content-Type': 'application/json' },
      body: '{"user":"test"}',
    });
    const entries = capture.getEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].method).toBe('POST');
    expect(entries[0].url).toBe('https://api.example.com/login');
  });

  it('should match response to pending request', () => {
    capture.addRequest({
      method: 'POST',
      url: 'https://api.example.com/login',
      headers: { 'Content-Type': 'application/json' },
      body: '{"user":"test"}',
    });
    capture.addResponse('https://api.example.com/login', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: '{"token":"abc"}',
    });
    const entries = capture.getEntries();
    expect(entries[0].response).not.toBeNull();
    expect(entries[0].response?.status).toBe(200);
  });

  it('should clear entries', () => {
    capture.addRequest({
      method: 'GET',
      url: 'https://example.com',
      headers: {},
      body: null,
    });
    capture.clear();
    expect(capture.getEntries()).toEqual([]);
  });
});
