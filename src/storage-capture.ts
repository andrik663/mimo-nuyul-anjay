// src/storage-capture.ts
import type { CookieEntry, StorageEntry } from './types.js';

/**
 * Captures and manages cookies, localStorage, and sessionStorage.
 */
export class StorageCapture {
  private cookies: CookieEntry[] = [];
  private localStorage: Record<string, string> = {};
  private sessionStorage: Record<string, string> = {};

  /** Add a cookie entry. */
  addCookie(cookie: CookieEntry): void {
    this.cookies.push(cookie);
  }

  /** Set a localStorage item. */
  setLocalStorage(key: string, value: string): void {
    this.localStorage[key] = value;
  }

  /** Set a sessionStorage item. */
  setSessionStorage(key: string, value: string): void {
    this.sessionStorage[key] = value;
  }

  /** Get all captured storage. */
  getStorage(): StorageEntry {
    return {
      localStorage: { ...this.localStorage },
      sessionStorage: { ...this.sessionStorage },
    };
  }

  /** Get all captured cookies. */
  getCookies(): CookieEntry[] {
    return [...this.cookies];
  }

  /** Clear all captured data. */
  clear(): void {
    this.cookies = [];
    this.localStorage = {};
    this.sessionStorage = {};
  }
}
