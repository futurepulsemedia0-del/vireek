/**
 * Resolves with `fallback` if `p` has not settled within `ms` (or if it rejects).
 * Used by the navigation gates (MFA / legal / step-up) so a slow or timing-out database
 * can never keep a full-screen loader on screen: the gates already "fail open" and the
 * server stays authoritative.
 */
export function withTimeout<T>(p: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    Promise.resolve(p).then(
      (v) => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });
}
