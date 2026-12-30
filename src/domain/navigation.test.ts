import { describe, expect, it } from 'vitest';
import { getParentRoute, parseHashToRoute, ROOT_ROUTE, routeToHash } from './navigation';

describe('navigation hierarchy', () => {
  it('round-trips all app routes through URL hashes', () => {
    const routes = [
      ROOT_ROUTE,
      { tab: 'today' as const, sessionId: 3, exerciseId: null, pickingRoutine: false },
      { tab: 'today' as const, sessionId: 3, exerciseId: 8, pickingRoutine: false },
      { tab: 'today' as const, sessionId: 3, exerciseId: null, pickingRoutine: true },
      { tab: 'routines' as const, sessionId: null, exerciseId: null, pickingRoutine: false },
      { tab: 'exercises' as const, sessionId: null, exerciseId: null, pickingRoutine: false },
      { tab: 'sync' as const, sessionId: null, exerciseId: null, pickingRoutine: false },
    ];

    for (const r of routes) {
      expect(parseHashToRoute(routeToHash(r))).toEqual(r);
    }
  });

  it('resolves the next higher level cleanly for every screen', () => {
    // Exercise logger -> Session checklist
    expect(
      getParentRoute({ tab: 'today', sessionId: 2, exerciseId: 7, pickingRoutine: false })
    ).toEqual({ tab: 'today', sessionId: 2, exerciseId: null, pickingRoutine: false });

    // Routine switcher -> Session checklist
    expect(
      getParentRoute({ tab: 'today', sessionId: 2, exerciseId: null, pickingRoutine: true })
    ).toEqual({ tab: 'today', sessionId: 2, exerciseId: null, pickingRoutine: false });

    // Secondary tabs -> Root Workout tab
    expect(
      getParentRoute({ tab: 'exercises', sessionId: null, exerciseId: null, pickingRoutine: false })
    ).toEqual(ROOT_ROUTE);
    expect(
      getParentRoute({ tab: 'routines', sessionId: null, exerciseId: null, pickingRoutine: false })
    ).toEqual(ROOT_ROUTE);
    expect(
      getParentRoute({ tab: 'sync', sessionId: null, exerciseId: null, pickingRoutine: false })
    ).toEqual(ROOT_ROUTE);

    // Root -> null
    expect(getParentRoute(ROOT_ROUTE)).toBeNull();
  });
});
