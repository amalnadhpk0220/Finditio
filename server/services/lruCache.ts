import crypto from 'node:crypto';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Bounded O(1) LRU cache with TTL expiration and SHA-256 key generation.
 */
export class LruCache<T> {
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly map: Map<string, CacheEntry<T>>;
  private hitsCount = 0;
  private missesCount = 0;

  constructor(maxEntries = 128, ttlMs = 15 * 60_000) {
    this.maxEntries = Math.max(1, maxEntries);
    this.ttlMs = Math.max(1, ttlMs);
    this.map = new Map();
  }

  /**
   * Computes a deterministic SHA-256 hex digest from one or more string inputs.
   */
  static sha256Key(...parts: Array<string | number | undefined | null>): string {
    const hash = crypto.createHash('sha256');
    for (const part of parts) {
      hash.update(String(part ?? ''));
      hash.update('\x00');
    }
    return hash.digest('hex');
  }

  get(key: string): T | undefined {
    const entry = this.map.get(key);
    if (!entry) {
      this.missesCount += 1;
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.map.delete(key);
      this.missesCount += 1;
      return undefined;
    }
    // Refresh recency in O(1)
    this.map.delete(key);
    this.map.set(key, entry);
    this.hitsCount += 1;
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  clear(): void {
    this.map.clear();
    this.hitsCount = 0;
    this.missesCount = 0;
  }

  get size(): number {
    return this.map.size;
  }

  get stats(): { size: number; maxEntries: number; hits: number; misses: number } {
    return {
      size: this.map.size,
      maxEntries: this.maxEntries,
      hits: this.hitsCount,
      misses: this.missesCount,
    };
  }
}
