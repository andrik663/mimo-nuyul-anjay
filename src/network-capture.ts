// src/network-capture.ts
import type { NetworkEntry } from './types.js';

interface RequestData {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
}

interface ResponseData {
  status: number;
  headers: Record<string, string>;
  body: string | null;
}

/**
 * Captures and stores HTTP request/response pairs during a browser session.
 */
export class NetworkCapture {
  private entries: NetworkEntry[] = [];
  private pendingRequests: Map<string, RequestData> = new Map();

  /** Record an outgoing request. */
  addRequest(req: RequestData): void {
    const entry: NetworkEntry = {
      ...req,
      response: null,
      timestamp: new Date().toISOString(),
    };
    this.entries.push(entry);
    this.pendingRequests.set(req.url, req);
  }

  /** Match an incoming response to its request by URL. */
  addResponse(url: string, res: ResponseData): void {
    const entry = this.entries.find(
      (e) => e.url === url && e.response === null,
    );
    if (entry) {
      entry.response = res;
    }
    this.pendingRequests.delete(url);
  }

  /** Get all captured entries. */
  getEntries(): NetworkEntry[] {
    return [...this.entries];
  }

  /** Clear all captured entries. */
  clear(): void {
    this.entries = [];
    this.pendingRequests.clear();
  }
}
