import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { initialWorkoutState, useWorkouts, workoutReducer, WorkoutProvider } from './WorkoutContext';
import { COACH, MEMBER, mockAuth, sampleExercises } from '../test/utils';

const [bench, squat] = sampleExercises;

describe('workoutReducer', () => {
  it('adds an exercise to a user draft without mutating previous state', () => {
    const frozen = Object.freeze({ ...initialWorkoutState, drafts: Object.freeze({}) });
    const next = workoutReducer(frozen, { type: 'ADD_EXERCISE', email: 'a@b.c', exercise: bench });
    expect(next.drafts['a@b.c']).toEqual([{ exerciseId: 1, name: 'Bench Press', category: 'Chest' }]);
    expect(frozen.drafts['a@b.c']).toBeUndefined();
    expect(next).not.toBe(frozen);
  });

  it('ignores duplicate exercises in the draft', () => {
    const once = workoutReducer(initialWorkoutState, { type: 'ADD_EXERCISE', email: 'x', exercise: bench });
    const twice = workoutReducer(once, { type: 'ADD_EXERCISE', email: 'x', exercise: bench });
    expect(twice).toBe(once);
  });

  it('logs a session onto the right workout only', () => {
    const state = {
      ...initialWorkoutState,
      workouts: [
        { id: 'w1', logs: [] },
        { id: 'w2', logs: [] },
      ],
    };
    const session = { id: 's1', date: '2026-01-01', entries: [] };
    const next = workoutReducer(state, { type: 'LOG_SESSION', id: 'w2', session });
    expect(next.workouts[1].logs).toEqual([session]);
    expect(next.workouts[0]).toBe(state.workouts[0]);
    expect(state.workouts[1].logs).toEqual([]);
  });
});

describe('WorkoutContext', () => {
  const wrapper = ({ children }) => (
    <AuthProvider>
      <WorkoutProvider>{children}</WorkoutProvider>
    </AuthProvider>
  );

  /** Renders the hook with a logged-in user restored from the (mocked) server session. */
  async function renderAs(user) {
    mockAuth(user);
    const hook = renderHook(() => ({ workouts: useWorkouts(), auth: useAuth() }), { wrapper });
    await waitFor(() => expect(hook.result.current.auth.user).toEqual(user));
    return { result: { get current() { return hook.result.current.workouts; } } };
  }

  it('builds a draft, saves it as a workout, and logs a session', async () => {
    const { result } = await renderAs(MEMBER);

    act(() => result.current.addExercise(bench));
    act(() => result.current.addExercise(squat));
    expect(result.current.draft).toHaveLength(2);
    expect(result.current.isInDraft(1)).toBe(true);

    act(() => result.current.removeExercise(2));
    expect(result.current.draft.map((e) => e.name)).toEqual(['Bench Press']);

    let saved;
    act(() => {
      saved = result.current.saveDraft('Push Day');
    });
    expect(result.current.draft).toEqual([]);
    expect(result.current.workouts).toHaveLength(1);
    expect(result.current.workouts[0]).toMatchObject({ name: 'Push Day', ownerEmail: 'member@gymlog.test' });

    act(() => result.current.logSet(saved.id, [{ exerciseId: 1, sets: 3, reps: 8, weight: 60 }]));
    expect(result.current.getWorkoutById(saved.id).logs).toHaveLength(1);
  });

  it('lets a coach assign their draft as a plan to a member', async () => {
    const { result } = await renderAs(COACH);

    act(() => result.current.addExercise(squat));
    act(() => {
      result.current.assignPlan({ memberEmail: 'member@gymlog.test', name: 'Leg Day' });
    });

    expect(result.current.workouts).toHaveLength(0); // not in the coach's own list
    expect(result.current.allWorkouts[0]).toMatchObject({
      name: 'Leg Day',
      ownerEmail: 'member@gymlog.test',
      assignedBy: 'Carlos Coach',
    });
  });
});

describe('WorkoutContext edge cases', () => {
  const wrapper = ({ children }) => (
    <AuthProvider>
      <WorkoutProvider>{children}</WorkoutProvider>
    </AuthProvider>
  );

  it('does nothing for guests and refuses to save an empty draft', async () => {
    mockAuth(null);
    const { result } = renderHook(() => ({ w: useWorkouts(), a: useAuth() }), { wrapper });
    await waitFor(() => expect(result.current.a.status).toBe('ready'));
    act(() => result.current.w.addExercise(bench));
    expect(result.current.w.draft).toEqual([]);
    expect(result.current.w.saveDraft('x')).toBeNull();
  });

  it('sanitizes workout names before storing them', async () => {
    mockAuth(MEMBER);
    const { result } = renderHook(() => ({ w: useWorkouts(), a: useAuth() }), { wrapper });
    await waitFor(() => expect(result.current.a.user).toEqual(MEMBER));
    act(() => result.current.w.addExercise(bench));
    act(() => {
      result.current.w.saveDraft('  <img src=x onerror=alert(1)>Push   Day ');
    });
    expect(result.current.w.workouts[0].name).toBe('img src=x onerror=alert(1)Push Day');
  });

  it('falls back to "Untitled workout" and keeps workouts per user', async () => {
    mockAuth(MEMBER);
    const { result } = renderHook(() => ({ w: useWorkouts(), a: useAuth() }), { wrapper });
    await waitFor(() => expect(result.current.a.user).toEqual(MEMBER));
    act(() => result.current.w.addExercise(bench));
    act(() => {
      result.current.w.saveDraft('   ');
    });
    expect(result.current.w.workouts[0].name).toBe('Untitled workout');
    expect(JSON.parse(window.localStorage.getItem('gymlog.workouts')).workouts[0].ownerEmail).toBe(MEMBER.email);
  });

  it('deletes a workout', async () => {
    mockAuth(MEMBER);
    const { result } = renderHook(() => ({ w: useWorkouts(), a: useAuth() }), { wrapper });
    await waitFor(() => expect(result.current.a.user).toEqual(MEMBER));
    act(() => result.current.w.addExercise(bench));
    let saved;
    act(() => {
      saved = result.current.w.saveDraft('Temp');
    });
    act(() => result.current.w.deleteWorkout(saved.id));
    expect(result.current.w.workouts).toEqual([]);
  });

  it('returns the same state for unknown actions', () => {
    expect(workoutReducer(initialWorkoutState, { type: 'NOPE' })).toBe(initialWorkoutState);
  });
});
