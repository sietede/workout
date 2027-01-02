import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { NavTab } from '../components/BottomNav';
import {
  type AppRoute,
  getParentRoute,
  parseHashToRoute,
  ROOT_ROUTE,
  routesEqual,
  routeToHash,
} from '../domain/navigation';

interface HistoryEntryState {
  __workoutNav: true;
  route: AppRoute;
  depth: number;
  modalDepth: number;
}

interface ModalEntry {
  id: number;
  onClose: () => void;
}

interface AppNavigationValue {
  route: AppRoute;
  goToTab: (tab: NavTab) => void;
  selectSession: (sessionId: number | null, options?: { replace?: boolean }) => void;
  openRoutinePicker: (currentSessionId: number | null) => void;
  closeRoutinePicker: () => void;
  openExercise: (
    sessionId: number,
    exerciseId: number,
    options?: { replaceActiveModal?: boolean }
  ) => void;
  openExerciseAnalytics: (
    exerciseId: number,
    options?: { routineId?: number | null; fromSessionId?: number | null }
  ) => void;
  openRoutineAnalytics: (routineId: number) => void;
  goBackOneLevel: () => void;
  registerModal: (onClose: () => void) => number;
  unregisterModal: (id: number) => void;
}

const AppNavigationContext = createContext<AppNavigationValue | null>(null);

function isWorkoutState(val: unknown): val is HistoryEntryState {
  return Boolean(val && typeof val === 'object' && '__workoutNav' in val);
}

function normalizeRoute(raw: Partial<AppRoute>): AppRoute {
  return {
    tab: raw.tab ?? 'today',
    sessionId: raw.sessionId ?? null,
    exerciseId: raw.exerciseId ?? null,
    routineId: raw.routineId ?? null,
    analytics: raw.analytics ?? false,
    pickingRoutine: raw.pickingRoutine ?? false,
  };
}

export const NavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<AppRoute>(() => {
    if (typeof window === 'undefined') return { ...ROOT_ROUTE };
    if (isWorkoutState(window.history.state)) {
      return normalizeRoute(window.history.state.route);
    }
    return parseHashToRoute(window.location.hash);
  });

  const routeRef = useRef<AppRoute>(route);
  const depthRef = useRef<number>(
    typeof window !== 'undefined' && isWorkoutState(window.history.state)
      ? window.history.state.depth
      : 0
  );
  const modalStackRef = useRef<ModalEntry[]>([]);
  const nextModalIdRef = useRef<number>(1);
  const ignorePopCountRef = useRef<number>(0);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  // Seed initial history state cleanly on mount so back transitions always have valid state
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initialRoute = parseHashToRoute(window.location.hash);
    const parent = getParentRoute(initialRoute);

    // If the user opened a deep link directly (e.g. #exercises), ensure our base state is structured
    const existing = window.history.state;
    if (isWorkoutState(existing)) {
      depthRef.current = existing.depth;
    } else if (parent) {
      // Seed parent at depth 0, then push current route at depth 1 so Back walks up cleanly
      const baseState: HistoryEntryState = {
        __workoutNav: true,
        route: parent,
        depth: 0,
        modalDepth: 0,
      };
      window.history.replaceState(baseState, '', routeToHash(parent));
      const topState: HistoryEntryState = {
        __workoutNav: true,
        route: initialRoute,
        depth: 1,
        modalDepth: 0,
      };
      window.history.pushState(topState, '', routeToHash(initialRoute));
      depthRef.current = 1;
    } else {
      const baseState: HistoryEntryState = {
        __workoutNav: true,
        route: initialRoute,
        depth: 0,
        modalDepth: 0,
      };
      window.history.replaceState(baseState, '', routeToHash(initialRoute));
      depthRef.current = 0;
    }
  }, []);

  // Single global popstate listener handling BOTH modals and screen hierarchy
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePopState = (event: PopStateEvent) => {
      if (ignorePopCountRef.current > 0) {
        ignorePopCountRef.current -= 1;
        return;
      }

      const incoming = isWorkoutState(event.state) ? event.state : null;
      const targetModalDepth = incoming ? incoming.modalDepth : 0;

      // If one or more modals were open above the popped history state, close them first
      if (modalStackRef.current.length > targetModalDepth) {
        while (modalStackRef.current.length > targetModalDepth) {
          const popped = modalStackRef.current.pop();
          popped?.onClose();
        }
        return;
      }

      if (incoming) {
        const normalized = normalizeRoute(incoming.route);
        depthRef.current = incoming.depth;
        routeRef.current = normalized;
        setRoute(normalized);
      } else {
        const parsed = parseHashToRoute(window.location.hash);
        depthRef.current = 0;
        routeRef.current = parsed;
        setRoute(parsed);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const pushRoute = useCallback((next: AppRoute) => {
    if (routesEqual(routeRef.current, next)) return;
    const nextDepth = depthRef.current + 1;
    const state: HistoryEntryState = {
      __workoutNav: true,
      route: next,
      depth: nextDepth,
      modalDepth: 0,
    };
    window.history.pushState(state, '', routeToHash(next));
    depthRef.current = nextDepth;
    routeRef.current = next;
    setRoute(next);
  }, []);

  const replaceRoute = useCallback((next: AppRoute) => {
    const state: HistoryEntryState = {
      __workoutNav: true,
      route: next,
      depth: depthRef.current,
      modalDepth: 0,
    };
    window.history.replaceState(state, '', routeToHash(next));
    routeRef.current = next;
    setRoute(next);
  }, []);

  const goToTab = useCallback(
    (tab: NavTab) => {
      const current = routeRef.current;

      // Close any open modals cleanly before switching tabs
      if (modalStackRef.current.length > 0) {
        const count = modalStackRef.current.length;
        modalStackRef.current = [];
        ignorePopCountRef.current += count;
        window.history.go(-count);
      }

      if (tab === 'today') {
        if (current.tab === 'today') {
          // If inside exercise logger, analytics, or picker on today tab, step back to today's checklist
          if (current.exerciseId !== null || current.pickingRoutine || current.analytics) {
            if (depthRef.current > 0) {
              window.history.go(-depthRef.current);
            } else {
              replaceRoute({
                tab: 'today',
                sessionId: current.sessionId,
                exerciseId: null,
                routineId: null,
                analytics: false,
                pickingRoutine: false,
              });
            }
          }
          return;
        }
        // Moving from a secondary tab back to Workout root: unwind pushed depth cleanly
        if (depthRef.current > 0) {
          window.history.go(-depthRef.current);
        } else {
          replaceRoute({ ...ROOT_ROUTE });
        }
        return;
      }

      const target: AppRoute = {
        tab,
        sessionId: null,
        exerciseId: null,
        routineId: null,
        analytics: false,
        pickingRoutine: false,
      };

      if (current.tab === 'today') {
        // Stepping from Workout into a secondary tab pushes so Back returns straight to Workout
        pushRoute(target);
      } else {
        // Switching between sibling secondary tabs (or resetting an analytics drill-down on the same tab)
        replaceRoute(target);
      }
    },
    [pushRoute, replaceRoute]
  );

  const selectSession = useCallback(
    (sessionId: number | null, _options?: { replace?: boolean }) => {
      const next: AppRoute = {
        tab: 'today',
        sessionId,
        exerciseId: null,
        routineId: null,
        analytics: false,
        pickingRoutine: false,
      };
      replaceRoute(next);
    },
    [replaceRoute]
  );

  const openRoutinePicker = useCallback(
    (currentSessionId: number | null) => {
      pushRoute({
        tab: 'today',
        sessionId: currentSessionId,
        exerciseId: null,
        routineId: null,
        analytics: false,
        pickingRoutine: true,
      });
    },
    [pushRoute]
  );

  const closeRoutinePicker = useCallback(() => {
    if (routeRef.current.pickingRoutine) {
      if (depthRef.current > 0) {
        window.history.back();
      } else {
        replaceRoute({
          tab: 'today',
          sessionId: routeRef.current.sessionId,
          exerciseId: null,
          routineId: null,
          analytics: false,
          pickingRoutine: false,
        });
      }
    }
  }, [replaceRoute]);

  const openExercise = useCallback(
    (sessionId: number, exerciseId: number, options?: { replaceActiveModal?: boolean }) => {
      const next: AppRoute = {
        tab: 'today',
        sessionId,
        exerciseId,
        routineId: null,
        analytics: false,
        pickingRoutine: false,
      };

      if (options?.replaceActiveModal && modalStackRef.current.length > 0) {
        // Reuse the modal's pushed history entry directly for SetLoggerView (zero race!)
        modalStackRef.current.pop();
        const nextDepth = depthRef.current + 1;
        const state: HistoryEntryState = {
          __workoutNav: true,
          route: next,
          depth: nextDepth,
          modalDepth: modalStackRef.current.length,
        };
        window.history.replaceState(state, '', routeToHash(next));
        depthRef.current = nextDepth;
        routeRef.current = next;
        setRoute(next);
        return;
      }

      pushRoute(next);
    },
    [pushRoute]
  );

  const openExerciseAnalytics = useCallback(
    (
      exerciseId: number,
      options?: { routineId?: number | null; fromSessionId?: number | null }
    ) => {
      if (options?.fromSessionId !== undefined && options.fromSessionId !== null) {
        pushRoute({
          tab: 'today',
          sessionId: options.fromSessionId,
          exerciseId,
          routineId: null,
          analytics: true,
          pickingRoutine: false,
        });
        return;
      }

      if (options?.routineId !== undefined && options.routineId !== null) {
        pushRoute({
          tab: 'routines',
          sessionId: null,
          routineId: options.routineId,
          exerciseId,
          analytics: true,
          pickingRoutine: false,
        });
        return;
      }

      pushRoute({
        tab: 'exercises',
        sessionId: null,
        routineId: null,
        exerciseId,
        analytics: true,
        pickingRoutine: false,
      });
    },
    [pushRoute]
  );

  const openRoutineAnalytics = useCallback(
    (routineId: number) => {
      pushRoute({
        tab: 'routines',
        sessionId: null,
        routineId,
        exerciseId: null,
        analytics: true,
        pickingRoutine: false,
      });
    },
    [pushRoute]
  );

  const goBackOneLevel = useCallback(() => {
    if (modalStackRef.current.length > 0 || depthRef.current > 0) {
      window.history.back();
      return;
    }
    const parent = getParentRoute(routeRef.current);
    if (parent) {
      replaceRoute(parent);
    }
  }, [replaceRoute]);

  const registerModal = useCallback((onClose: () => void): number => {
    const id = nextModalIdRef.current++;
    modalStackRef.current.push({ id, onClose });
    const state: HistoryEntryState = {
      __workoutNav: true,
      route: routeRef.current,
      depth: depthRef.current,
      modalDepth: modalStackRef.current.length,
    };
    window.history.pushState(state, '', window.location.href);
    return id;
  }, []);

  const unregisterModal = useCallback((id: number) => {
    const idx = modalStackRef.current.findIndex((m) => m.id === id);
    if (idx === -1) {
      // Already popped via browser Back button
      return;
    }
    modalStackRef.current.splice(idx, 1);
    ignorePopCountRef.current += 1;
    window.history.back();
  }, []);

  return (
    <AppNavigationContext.Provider
      value={{
        route,
        goToTab,
        selectSession,
        openRoutinePicker,
        closeRoutinePicker,
        openExercise,
        openExerciseAnalytics,
        openRoutineAnalytics,
        goBackOneLevel,
        registerModal,
        unregisterModal,
      }}
    >
      {children}
    </AppNavigationContext.Provider>
  );
};

export function useAppNavigation(): AppNavigationValue {
  const ctx = useContext(AppNavigationContext);
  if (!ctx) throw new Error('useAppNavigation must be used within NavigationProvider');
  return ctx;
}

/**
 * Binds an open modal/sheet to the browser history stack so pressing the hardware/browser
 * Back button closes the modal instead of leaving the current screen or app.
 */
export function useModalBackButton(isOpen: boolean, onClose: () => void): void {
  const { registerModal, unregisterModal } = useAppNavigation();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const id = registerModal(() => onCloseRef.current());
    return () => {
      unregisterModal(id);
    };
  }, [isOpen, registerModal, unregisterModal]);
}
