// src/types.ts

/** Individual workflow step */
export type WorkflowStep =
  | { type: 'navigate'; url: string }
  | { type: 'click'; selector: string }
  | { type: 'fill'; selector: string; value: string }
  | { type: 'select'; selector: string; value: string }
  | { type: 'check'; selector: string }
  | { type: 'uncheck'; selector: string }
  | { type: 'scroll'; direction: 'up' | 'down'; amount: number }
  | { type: 'waitNavigation'; urlPattern: string; timeout?: number }
  | { type: 'waitSelector'; selector: string; timeout?: number }
  | { type: 'pause'; reason: string; waitFor: 'user-resume' }
  | { type: 'press'; key: string };

/** Captured HTTP request */
export interface NetworkEntry {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
  response: {
    status: number;
    headers: Record<string, string>;
    body: string | null;
  } | null;
  timestamp: string;
}

/** Captured cookie */
export interface CookieEntry {
  name: string;
  value: string;
  domain: string;
  path: string;
  /** Unix epoch seconds, or -1 for session cookies */
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
}

/** Captured storage */
export interface StorageEntry {
  localStorage: Record<string, string>;
  sessionStorage: Record<string, string>;
}

/** Complete workflow JSON structure */
export interface Workflow {
  name: string;
  /** ISO-8601 timestamp, e.g. "2026-07-07T10:00:00Z" */
  recordedAt: string;
  config: {
    tabs: number;
    parallel: boolean;
  };
  variables: Record<string, string>;
  steps: WorkflowStep[];
  network: NetworkEntry[];
  cookies: CookieEntry[];
  storage: StorageEntry;
}

/**
 * Single account data for batch processing.
 * Intentionally flexible — keys come from CSV/JSON column headers.
 * Used as template variable source for {{placeholder}} substitution.
 */
export interface AccountData {
  [key: string]: string;
}

/** Result of replaying one session */
export interface SessionResult {
  sessionId: string;
  status: 'success' | 'failed' | 'paused';
  error?: string;
  capturedCookies: CookieEntry[];
  capturedStorage: StorageEntry;
  capturedNetwork: NetworkEntry[];
}
