import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

export interface Session {
  id: string;
  context: BrowserContext;
  page: Page;
}

/**
 * Manages multiple isolated BrowserContexts (sessions) within one browser.
 */
export class SessionManager {
  private browser: Browser | null = null;
  private sessions: Map<string, Session> = new Map();

  /** Launch the browser. */
  async launch(headless: boolean = false): Promise<void> {
    this.browser = await chromium.launch({ headless });
  }

  /** Check if browser is running. */
  isRunning(): boolean {
    return this.browser !== null && this.browser.isConnected();
  }

  /** Create a new isolated session with its own BrowserContext. */
  async createSession(id: string): Promise<Session> {
    if (!this.browser) throw new Error('Browser not launched');

    const context = await this.browser.newContext();
    const page = await context.newPage();
    const session: Session = { id, context, page };
    this.sessions.set(id, session);
    return session;
  }

  /** Get a session by ID. */
  getSession(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  /** Get all sessions. */
  getAllSessions(): Session[] {
    return Array.from(this.sessions.values());
  }

  /** Get the number of active sessions. */
  getSessionCount(): number {
    return this.sessions.size;
  }

  /** Close a specific session. */
  async closeSession(id: string): Promise<void> {
    const session = this.sessions.get(id);
    if (session) {
      await session.context.close();
      this.sessions.delete(id);
    }
  }

  /** Close all sessions and the browser. */
  async closeAll(): Promise<void> {
    for (const session of this.sessions.values()) {
      await session.context.close();
    }
    this.sessions.clear();
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }
}
