import { useEffect, useRef } from 'react';

/**
 * Acquires the browser Screen Wake Lock while `active` is true (e.g., during an active set stopwatch)
 * so the phone screen does not dim or lock mid-set. Silently degrades if unsupported.
 */
export function useWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    let cancelled = false;

    const release = async () => {
      if (sentinelRef.current) {
        try {
          await sentinelRef.current.release();
        } catch {
          // ignore release errors
        }
        sentinelRef.current = null;
      }
    };

    const acquire = async () => {
      if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          await sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
      } catch {
        // Wake lock can fail if battery saver is on or document is hidden
      }
    };

    if (active) {
      void acquire();
    } else {
      void release();
    }

    const handleVisibility = () => {
      if (active && document.visibilityState === 'visible') {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      void release();
    };
  }, [active]);
}
