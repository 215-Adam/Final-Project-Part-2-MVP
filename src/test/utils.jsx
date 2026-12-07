import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from '../App';
import AppProviders from '../contexts/AppProviders';
import * as authApi from '../services/authApi';

export const MEMBER = { name: 'Maya Member', email: 'member@gymlog.test', role: 'member' };
export const COACH = { name: 'Carlos Coach', email: 'coach@gymlog.test', role: 'coach' };

const HOUR = 60 * 60 * 1000;
export const sessionFor = (user, expiresAt = Date.now() + 2 * HOUR) => ({ user, expiresAt });

/**
 * Mocks the auth API. `user` is who the server says is logged in when the app
 * loads (null for a guest). Returns the spies so tests can assert on calls.
 */
export function mockAuth(user = null, { members = [MEMBER] } = {}) {
  return {
    fetchSession: vi.spyOn(authApi, 'fetchSession').mockResolvedValue(user ? sessionFor(user) : null),
    login: vi.spyOn(authApi, 'login').mockImplementation(async (email, password) => {
      if (email === COACH.email && password === 'coach123') return sessionFor(COACH);
      if (email === MEMBER.email && password === 'member123') return sessionFor(MEMBER);
      throw new authApi.ApiError('Invalid email or password', 401);
    }),
    register: vi
      .spyOn(authApi, 'register')
      .mockImplementation(async ({ name, email, role }) => sessionFor({ name, email, role })),
    logout: vi.spyOn(authApi, 'logout').mockResolvedValue(undefined),
    fetchMembers: vi.spyOn(authApi, 'fetchMembers').mockResolvedValue(members),
  };
}

/**
 * Renders the whole app (providers + routes) at a given URL.
 * @param {string | { pathname: string, state?: unknown }} [route]
 */
export function renderApp(route = '/') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AppProviders>
        <App />
      </AppProviders>
    </MemoryRouter>
  );
}

/** Renders any element inside the real providers and a router. */
export function renderWithProviders(ui, { route = '/' } = {}) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AppProviders>{ui}</AppProviders>
    </MemoryRouter>
  );
}

export const sampleExercises = [
  {
    id: 1,
    name: 'Bench Press',
    description: 'Press the bar.',
    category: 'Chest',
    categoryId: 11,
    muscles: ['Chest'],
    secondaryMuscles: ['Triceps'],
    muscleIds: [4, 5],
    equipment: ['Barbell'],
    images: [],
    imageUrl: null,
  },
  {
    id: 2,
    name: 'Squat',
    description: 'Sit down and stand up.',
    category: 'Legs',
    categoryId: 9,
    muscles: ['Quads'],
    secondaryMuscles: ['Glutes'],
    muscleIds: [10, 8],
    equipment: ['Barbell'],
    images: [],
    imageUrl: null,
  },
  {
    id: 3,
    name: 'Bicep Curl',
    description: 'Curl it.',
    category: 'Arms',
    categoryId: 8,
    muscles: ['Biceps'],
    secondaryMuscles: [],
    muscleIds: [1],
    equipment: ['Dumbbell'],
    images: [],
    imageUrl: null,
  },
];

export const sampleCategories = [
  { id: 8, name: 'Arms' },
  { id: 11, name: 'Chest' },
  { id: 9, name: 'Legs' },
];

export const sampleMuscles = [
  { id: 1, name: 'Biceps' },
  { id: 4, name: 'Chest' },
  { id: 10, name: 'Quads' },
];

/** Builds a fetch Response-like object. */
export function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (data instanceof Error) throw data;
      return data;
    },
  };
}
