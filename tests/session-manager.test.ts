import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SessionManager } from '../src/session-manager.js';

// Mock playwright
vi.mock('playwright', () => ({
  chromium: {
    launch: vi.fn().mockResolvedValue({
      isConnected: vi.fn().mockReturnValue(true),
      newContext: vi.fn().mockResolvedValue({
        newPage: vi.fn().mockResolvedValue({
          goto: vi.fn(),
          close: vi.fn(),
        }),
        cookies: vi.fn().mockResolvedValue([]),
        close: vi.fn(),
      }),
      close: vi.fn(),
    }),
  },
}));

describe('SessionManager', () => {
  let manager: SessionManager;

  beforeEach(() => {
    manager = new SessionManager();
  });

  it('should initialize with no sessions', () => {
    expect(manager.getSessionCount()).toBe(0);
  });

  it('should launch browser', async () => {
    await manager.launch();
    expect(manager.isRunning()).toBe(true);
  });

  it('should create a new session', async () => {
    await manager.launch();
    const session = await manager.createSession('test-session');
    expect(session.id).toBe('test-session');
    expect(manager.getSessionCount()).toBe(1);
  });

  it('should close all sessions', async () => {
    await manager.launch();
    await manager.createSession('s1');
    await manager.createSession('s2');
    expect(manager.getSessionCount()).toBe(2);
    await manager.closeAll();
    expect(manager.getSessionCount()).toBe(0);
  });
});
