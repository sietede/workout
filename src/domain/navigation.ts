import type { NavTab } from '../components/BottomNav';

export interface AppRoute {
  tab: NavTab;
  sessionId: number | null;
  exerciseId: number | null;
  pickingRoutine: boolean;
}

export const ROOT_ROUTE: AppRoute = {
  tab: 'today',
  sessionId: null,
  exerciseId: null,
  pickingRoutine: false,
};

export function routeToHash(route: AppRoute): string {
  if (route.tab === 'routines') return '#routines';
  if (route.tab === 'exercises') return '#exercises';
  if (route.tab === 'sync') return '#sync';

  if (route.sessionId !== null && route.exerciseId !== null) {
    return `#workout/session/${route.sessionId}/exercise/${route.exerciseId}`;
  }
  if (route.pickingRoutine) {
    return route.sessionId !== null
      ? `#workout/pick/${route.sessionId}`
      : '#workout/pick';
  }
  if (route.sessionId !== null) {
    return `#workout/session/${route.sessionId}`;
  }
  return '#workout';
}

export function parseHashToRoute(hash: string): AppRoute {
  const clean = hash.replace(/^#\/?/, '').trim();
  if (!clean || clean === 'workout') return { ...ROOT_ROUTE };
  if (clean === 'routines') {
    return { tab: 'routines', sessionId: null, exerciseId: null, pickingRoutine: false };
  }
  if (clean === 'exercises') {
    return { tab: 'exercises', sessionId: null, exerciseId: null, pickingRoutine: false };
  }
  if (clean === 'sync') {
    return { tab: 'sync', sessionId: null, exerciseId: null, pickingRoutine: false };
  }

  const exMatch = clean.match(/^workout\/session\/(\d+)\/exercise\/(\d+)$/);
  if (exMatch) {
    return {
      tab: 'today',
      sessionId: Number.parseInt(exMatch[1], 10),
      exerciseId: Number.parseInt(exMatch[2], 10),
      pickingRoutine: false,
    };
  }

  const sessMatch = clean.match(/^workout\/session\/(\d+)$/);
  if (sessMatch) {
    return {
      tab: 'today',
      sessionId: Number.parseInt(sessMatch[1], 10),
      exerciseId: null,
      pickingRoutine: false,
    };
  }

  const pickWithSess = clean.match(/^workout\/pick\/(\d+)$/);
  if (pickWithSess) {
    return {
      tab: 'today',
      sessionId: Number.parseInt(pickWithSess[1], 10),
      exerciseId: null,
      pickingRoutine: true,
    };
  }

  if (clean === 'workout/pick') {
    return { tab: 'today', sessionId: null, exerciseId: null, pickingRoutine: true };
  }

  return { ...ROOT_ROUTE };
}

/**
 * Returns the next higher hierarchical level for a given route,
 * or null if already at the root Workout screen.
 */
export function getParentRoute(route: AppRoute): AppRoute | null {
  if (route.tab !== 'today') {
    return { ...ROOT_ROUTE };
  }
  if (route.exerciseId !== null) {
    return {
      tab: 'today',
      sessionId: route.sessionId,
      exerciseId: null,
      pickingRoutine: false,
    };
  }
  if (route.pickingRoutine) {
    return {
      tab: 'today',
      sessionId: route.sessionId,
      exerciseId: null,
      pickingRoutine: false,
    };
  }
  if (route.sessionId !== null) {
    return { ...ROOT_ROUTE };
  }
  return null;
}

export function routesEqual(a: AppRoute, b: AppRoute): boolean {
  return (
    a.tab === b.tab &&
    a.sessionId === b.sessionId &&
    a.exerciseId === b.exerciseId &&
    a.pickingRoutine === b.pickingRoutine
  );
}
