import { describe, expect, it } from 'vitest';
import { getParentRoute, parseHashToRoute, ROOT_ROUTE, routeToHash } from './navigation';

describe('navigation hierarchy', () => {
  it('round-trips all app routes through URL hashes', () => {
    const routes = [
      ROOT_ROUTE,
      { tab: 'today' as const, sessionId: 3, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false },
      { tab: 'today' as const, sessionId: 3, exerciseId: 8, routineId: null, analytics: false, pickingRoutine: false },
      { tab: 'today' as const, sessionId: 3, exerciseId: 8, routineId: null, analytics: true, pickingRoutine: false },
      { tab: 'today' as const, sessionId: 3, exerciseId: null, routineId: null, analytics: false, pickingRoutine: true },
      { tab: 'routines' as const, sessionId: null, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false },
      { tab: 'routines' as const, sessionId: null, exerciseId: null, routineId: 2, analytics: true, pickingRoutine: false },
      { tab: 'routines' as const, sessionId: null, exerciseId: 8, routineId: 2, analytics: true, pickingRoutine: false },
      { tab: 'exercises' as const, sessionId: null, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false },
      { tab: 'exercises' as const, sessionId: null, exerciseId: 8, routineId: null, analytics: true, pickingRoutine: false },
      { tab: 'sync' as const, sessionId: null, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false },
    ];

    for (const r of routes) {
      expect(parseHashToRoute(routeToHash(r))).toEqual(r);
    }
  });

  it('resolves the next higher level cleanly for every screen', () => {
    // Mid-workout analytics -> Exercise logger
    expect(
      getParentRoute({ tab: 'today', sessionId: 2, exerciseId: 7, routineId: null, analytics: true, pickingRoutine: false })
    ).toEqual({ tab: 'today', sessionId: 2, exerciseId: 7, routineId: null, analytics: false, pickingRoutine: false });

    // Exercise logger -> Session checklist
    expect(
      getParentRoute({ tab: 'today', sessionId: 2, exerciseId: 7, routineId: null, analytics: false, pickingRoutine: false })
    ).toEqual({ tab: 'today', sessionId: 2, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false });

    // Routine switcher -> Session checklist
    expect(
      getParentRoute({ tab: 'today', sessionId: 2, exerciseId: null, routineId: null, analytics: false, pickingRoutine: true })
    ).toEqual({ tab: 'today', sessionId: 2, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false });

    // Routine-scoped exercise analytics -> Routine analytics -> Routines list
    expect(
      getParentRoute({ tab: 'routines', sessionId: null, routineId: 4, exerciseId: 9, analytics: true, pickingRoutine: false })
    ).toEqual({ tab: 'routines', sessionId: null, routineId: 4, exerciseId: null, analytics: true, pickingRoutine: false });
    expect(
      getParentRoute({ tab: 'routines', sessionId: null, routineId: 4, exerciseId: null, analytics: true, pickingRoutine: false })
    ).toEqual({ tab: 'routines', sessionId: null, routineId: null, exerciseId: null, analytics: false, pickingRoutine: false });

    // Exercise analytics -> Exercises list
    expect(
      getParentRoute({ tab: 'exercises', sessionId: null, routineId: null, exerciseId: 9, analytics: true, pickingRoutine: false })
    ).toEqual({ tab: 'exercises', sessionId: null, routineId: null, exerciseId: null, analytics: false, pickingRoutine: false });

    // Secondary tabs -> Root Workout tab
    expect(
      getParentRoute({ tab: 'exercises', sessionId: null, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false })
    ).toEqual(ROOT_ROUTE);
    expect(
      getParentRoute({ tab: 'routines', sessionId: null, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false })
    ).toEqual(ROOT_ROUTE);
    expect(
      getParentRoute({ tab: 'sync', sessionId: null, exerciseId: null, routineId: null, analytics: false, pickingRoutine: false })
    ).toEqual(ROOT_ROUTE);

    // Root -> null
    expect(getParentRoute(ROOT_ROUTE)).toBeNull();
  });
});
