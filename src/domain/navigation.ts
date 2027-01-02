import type { NavTab } from '../components/BottomNav';

export interface AppRoute {
  tab: NavTab;
  sessionId: number | null;
  exerciseId: number | null;
  routineId: number | null;
  analytics: boolean;
  pickingRoutine: boolean;
}

export const ROOT_ROUTE: AppRoute = {
  tab: 'today',
  sessionId: null,
  exerciseId: null,
  routineId: null,
  analytics: false,
  pickingRoutine: false,
};

export function routeToHash(route: AppRoute): string {
  if (route.tab === 'routines') {
    if (route.analytics && route.routineId !== null && route.exerciseId !== null) {
      return `#routines/${route.routineId}/exercise/${route.exerciseId}/analytics`;
    }
    if (route.analytics && route.routineId !== null) {
      return `#routines/${route.routineId}/analytics`;
    }
    return '#routines';
  }
  if (route.tab === 'exercises') {
    if (route.analytics && route.exerciseId !== null) {
      return `#exercises/${route.exerciseId}/analytics`;
    }
    return '#exercises';
  }
  if (route.tab === 'sync') return '#sync';

  if (route.sessionId !== null && route.exerciseId !== null && route.analytics) {
    return `#workout/session/${route.sessionId}/exercise/${route.exerciseId}/analytics`;
  }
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

  const routineExAnalytics = clean.match(/^routines\/(\d+)\/exercise\/(\d+)\/analytics$/);
  if (routineExAnalytics) {
    return {
      tab: 'routines',
      sessionId: null,
      routineId: Number.parseInt(routineExAnalytics[1], 10),
      exerciseId: Number.parseInt(routineExAnalytics[2], 10),
      analytics: true,
      pickingRoutine: false,
    };
  }

  const routineAnalytics = clean.match(/^routines\/(\d+)\/analytics$/);
  if (routineAnalytics) {
    return {
      tab: 'routines',
      sessionId: null,
      routineId: Number.parseInt(routineAnalytics[1], 10),
      exerciseId: null,
      analytics: true,
      pickingRoutine: false,
    };
  }

  if (clean === 'routines') {
    return {
      tab: 'routines',
      sessionId: null,
      exerciseId: null,
      routineId: null,
      analytics: false,
      pickingRoutine: false,
    };
  }

  const exAnalytics = clean.match(/^exercises\/(\d+)\/analytics$/);
  if (exAnalytics) {
    return {
      tab: 'exercises',
      sessionId: null,
      exerciseId: Number.parseInt(exAnalytics[1], 10),
      routineId: null,
      analytics: true,
      pickingRoutine: false,
    };
  }

  if (clean === 'exercises') {
    return {
      tab: 'exercises',
      sessionId: null,
      exerciseId: null,
      routineId: null,
      analytics: false,
      pickingRoutine: false,
    };
  }
  if (clean === 'sync') {
    return {
      tab: 'sync',
      sessionId: null,
      exerciseId: null,
      routineId: null,
      analytics: false,
      pickingRoutine: false,
    };
  }

  const sessionExAnalytics = clean.match(/^workout\/session\/(\d+)\/exercise\/(\d+)\/analytics$/);
  if (sessionExAnalytics) {
    return {
      tab: 'today',
      sessionId: Number.parseInt(sessionExAnalytics[1], 10),
      exerciseId: Number.parseInt(sessionExAnalytics[2], 10),
      routineId: null,
      analytics: true,
      pickingRoutine: false,
    };
  }

  const exMatch = clean.match(/^workout\/session\/(\d+)\/exercise\/(\d+)$/);
  if (exMatch) {
    return {
      tab: 'today',
      sessionId: Number.parseInt(exMatch[1], 10),
      exerciseId: Number.parseInt(exMatch[2], 10),
      routineId: null,
      analytics: false,
      pickingRoutine: false,
    };
  }

  const sessMatch = clean.match(/^workout\/session\/(\d+)$/);
  if (sessMatch) {
    return {
      tab: 'today',
      sessionId: Number.parseInt(sessMatch[1], 10),
      exerciseId: null,
      routineId: null,
      analytics: false,
      pickingRoutine: false,
    };
  }

  const pickWithSess = clean.match(/^workout\/pick\/(\d+)$/);
  if (pickWithSess) {
    return {
      tab: 'today',
      sessionId: Number.parseInt(pickWithSess[1], 10),
      exerciseId: null,
      routineId: null,
      analytics: false,
      pickingRoutine: true,
    };
  }

  if (clean === 'workout/pick') {
    return {
      tab: 'today',
      sessionId: null,
      exerciseId: null,
      routineId: null,
      analytics: false,
      pickingRoutine: true,
    };
  }

  return { ...ROOT_ROUTE };
}

/**
 * Returns the next higher hierarchical level for a given route,
 * or null if already at the root Workout screen.
 */
export function getParentRoute(route: AppRoute): AppRoute | null {
  if (route.tab === 'routines') {
    if (route.analytics && route.routineId !== null && route.exerciseId !== null) {
      return {
        tab: 'routines',
        sessionId: null,
        routineId: route.routineId,
        exerciseId: null,
        analytics: true,
        pickingRoutine: false,
      };
    }
    if (route.analytics && route.routineId !== null) {
      return {
        tab: 'routines',
        sessionId: null,
        routineId: null,
        exerciseId: null,
        analytics: false,
        pickingRoutine: false,
      };
    }
    return { ...ROOT_ROUTE };
  }

  if (route.tab === 'exercises') {
    if (route.analytics && route.exerciseId !== null) {
      return {
        tab: 'exercises',
        sessionId: null,
        routineId: null,
        exerciseId: null,
        analytics: false,
        pickingRoutine: false,
      };
    }
    return { ...ROOT_ROUTE };
  }

  if (route.tab !== 'today') {
    return { ...ROOT_ROUTE };
  }

  if (route.analytics && route.sessionId !== null && route.exerciseId !== null) {
    return {
      tab: 'today',
      sessionId: route.sessionId,
      exerciseId: route.exerciseId,
      routineId: null,
      analytics: false,
      pickingRoutine: false,
    };
  }
  if (route.exerciseId !== null) {
    return {
      tab: 'today',
      sessionId: route.sessionId,
      exerciseId: null,
      routineId: null,
      analytics: false,
      pickingRoutine: false,
    };
  }
  if (route.pickingRoutine) {
    return {
      tab: 'today',
      sessionId: route.sessionId,
      exerciseId: null,
      routineId: null,
      analytics: false,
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
    a.routineId === b.routineId &&
    a.analytics === b.analytics &&
    a.pickingRoutine === b.pickingRoutine
  );
}
