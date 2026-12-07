import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './services/wgerApi';
import * as authApi from './services/authApi';
import {
  COACH,
  MEMBER,
  mockAuth,
  renderApp,
  sampleCategories,
  sampleExercises,
  sampleMuscles,
} from './test/utils';

beforeEach(() => {
  vi.spyOn(api, 'fetchExercises').mockResolvedValue({ count: 3, next: null, exercises: sampleExercises });
  vi.spyOn(api, 'fetchCategories').mockResolvedValue(sampleCategories);
  vi.spyOn(api, 'fetchMuscles').mockResolvedValue(sampleMuscles);
  vi.spyOn(api, 'fetchExerciseImages').mockResolvedValue([]);
});

const nav = () => screen.getByRole('navigation', { name: 'Main' });

describe('Routing', () => {
  it('renders the home page with guest navigation', async () => {
    mockAuth(null);
    renderApp('/');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/know what you lifted/i);
    expect(nav()).toHaveTextContent('Log in');
    expect(nav()).not.toHaveTextContent('My Workouts');
  });

  it('shows the 404 page for unknown URLs', () => {
    mockAuth(null);
    renderApp('/nope');
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');
  });

  it('navigates between pages using navbar links', async () => {
    mockAuth(null);
    const user = userEvent.setup();
    renderApp('/');
    await user.click(screen.getByRole('link', { name: 'Exercises' }));
    expect(await screen.findByRole('heading', { name: 'Exercise Library' })).toBeInTheDocument();
  });
});

describe('Protected routes', () => {
  it('shows a spinner while the session is being checked, not the login page', async () => {
    let resolve;
    vi.spyOn(authApi, 'fetchSession').mockReturnValue(new Promise((r) => (resolve = r)));
    renderApp('/workouts');
    expect(screen.getByRole('status')).toHaveTextContent(/checking your session/i);
    expect(screen.queryByRole('heading', { name: 'Log in' })).not.toBeInTheDocument();
    resolve({ user: MEMBER, expiresAt: Date.now() + 60_000 });
    expect(await screen.findByRole('heading', { name: 'My Workouts' })).toBeInTheDocument();
  });

  it.each(['/workouts', '/workouts/abc', '/coach'])('redirects guests from %s to login', async (path) => {
    mockAuth(null);
    renderApp(path);
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('returns the user to the page they wanted after logging in', async () => {
    mockAuth(null);
    const user = userEvent.setup();
    renderApp('/coach');
    await screen.findByRole('heading', { name: 'Log in' });
    await user.type(screen.getByLabelText('Email'), 'coach@gymlog.test');
    await user.type(screen.getByLabelText('Password'), 'coach123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Coach Dashboard' })).toBeInTheDocument();
  });

  it('sends members away from the coach dashboard', async () => {
    mockAuth(MEMBER);
    renderApp('/coach');
    expect(await screen.findByRole('heading', { name: 'My Workouts' })).toBeInTheDocument();
  });

  it('keeps a logged-in user away from the login and register pages', async () => {
    mockAuth(MEMBER);
    renderApp('/register');
    expect(await screen.findByRole('heading', { name: 'My Workouts' })).toBeInTheDocument();
  });

  it('shows a "session expired" message and sends the user to login when the server returns 401', async () => {
    const spies = mockAuth(COACH);
    spies.fetchMembers.mockRestore();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      /** @type {Response} */ ({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Your session has expired. Please log in again.' }),
      })
    );
    renderApp('/coach');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Your session has expired');
  });
});

describe('Login form', () => {
  it('validates empty fields without calling the API', async () => {
    const spies = mockAuth(null);
    const user = userEvent.setup();
    renderApp('/login');
    await user.click(await screen.findByRole('button', { name: 'Log in' }));
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(spies.login).not.toHaveBeenCalled();
  });

  it('shows the server error for bad credentials and clears the password', async () => {
    mockAuth(null);
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByLabelText('Email'), 'member@gymlog.test');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('disables the button while submitting', async () => {
    const spies = mockAuth(null);
    let resolve;
    spies.login.mockReturnValue(new Promise((r) => (resolve = r)));
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByLabelText('Email'), 'member@gymlog.test');
    await user.type(screen.getByLabelText('Password'), 'member123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(screen.getByRole('button', { name: 'Logging in…' })).toBeDisabled();
    resolve({ user: MEMBER, expiresAt: Date.now() + 60_000 });
    expect(await screen.findByRole('heading', { name: 'My Workouts' })).toBeInTheDocument();
  });

  it('logs in, shows a welcome notice and updates the navbar', async () => {
    mockAuth(null);
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByLabelText('Email'), 'coach@gymlog.test');
    await user.type(screen.getByLabelText('Password'), 'coach123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'My Workouts' })).toBeInTheDocument();
    expect(screen.getByText('Welcome back, Carlos!')).toBeInTheDocument();
    expect(within(nav()).getByRole('link', { name: 'Coach' })).toBeInTheDocument();
  });

  it('ignores an unsafe redirect target after login', async () => {
    mockAuth(null);
    const user = userEvent.setup();
    // Router state pointing off-site (e.g. planted by a malicious link) must be ignored.
    renderApp(/** @type {any} */ ({ pathname: '/login', state: { from: '//evil.example/phish' } }));
    await user.type(await screen.findByLabelText('Email'), 'member@gymlog.test');
    await user.type(screen.getByLabelText('Password'), 'member123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'My Workouts' })).toBeInTheDocument();
  });
});

describe('Register form', () => {
  const fill = async (user, values) => {
    for (const [label, value] of Object.entries(values)) {
      if (value) await user.type(screen.getByLabelText(label), value);
    }
  };

  it('shows field errors, including a password mismatch and HTML in the name', async () => {
    const spies = mockAuth(null);
    const user = userEvent.setup();
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create your account' });
    await fill(user, {
      Name: '<script>x</script>',
      Email: 'not-an-email',
      Password: 'Lifting2026',
      'Confirm password': 'Different1',
    });
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(screen.getByText(/name can only contain letters/i)).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(spies.register).not.toHaveBeenCalled();
  });

  it('shows a password strength meter', async () => {
    mockAuth(null);
    const user = userEvent.setup();
    renderApp('/register');
    await user.type(await screen.findByLabelText('Password'), 'Abcdefghij1!');
    expect(screen.getByText('Strength: Strong')).toBeInTheDocument();
  });

  it('creates a coach account and opens the coach dashboard', async () => {
    const spies = mockAuth(null);
    const user = userEvent.setup();
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create your account' });
    await fill(user, {
      Name: 'Pat Coach',
      Email: 'pat@gymlog.test',
      Password: 'Lifting2026',
      'Confirm password': 'Lifting2026',
    });
    await user.click(screen.getByLabelText('Coach'));
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByRole('heading', { name: 'Coach Dashboard' })).toBeInTheDocument();
    expect(spies.register).toHaveBeenCalledWith(expect.objectContaining({ email: 'pat@gymlog.test', role: 'coach' }));
    expect(screen.getByText(/account created/i)).toBeInTheDocument();
  });

  it('shows server-side field errors (e.g. email already taken)', async () => {
    const spies = mockAuth(null);
    spies.register.mockRejectedValue(
      new authApi.ApiError('An account with that email already exists', 409, {
        email: 'An account with that email already exists',
      })
    );
    const user = userEvent.setup();
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create your account' });
    await fill(user, {
      Name: 'Maya Two',
      Email: 'member@gymlog.test',
      Password: 'Lifting2026',
      'Confirm password': 'Lifting2026',
    });
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already exists');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Logout', () => {
  it('logs out from the navbar, goes home, and shows a notice', async () => {
    const spies = mockAuth(MEMBER);
    const user = userEvent.setup();
    renderApp('/workouts');
    await screen.findByRole('heading', { name: 'My Workouts' });
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/know what you lifted/i);
    expect(spies.logout).toHaveBeenCalled();
    expect(screen.getByText('You have been logged out.')).toBeInTheDocument();
    expect(nav()).toHaveTextContent('Log in');
  });
});

describe('Exercise library (API data + local state)', () => {
  it('shows a loading state, then the exercises from the API', async () => {
    mockAuth(null);
    renderApp('/exercises');
    expect(screen.getByRole('status')).toHaveTextContent(/loading exercises/i);
    expect(await screen.findByText('Bench Press')).toBeInTheDocument();
    expect(screen.getByText(/showing 3 of 3/i)).toBeInTheDocument();
  });

  it('filters by search text, category and muscle, and shows an empty state', async () => {
    mockAuth(null);
    const user = userEvent.setup();
    renderApp('/exercises');
    await screen.findByText('Bench Press');

    const search = screen.getByRole('searchbox', { name: /search exercises/i });
    await user.type(search, 'bench');
    expect(screen.queryByText('Squat')).not.toBeInTheDocument();

    await user.clear(search);
    await user.click(screen.getByRole('button', { name: 'Legs' }));
    expect(screen.getByText('Squat')).toBeInTheDocument();
    expect(screen.queryByText('Bench Press')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: /filter by muscle/i }), 'Biceps');
    expect(screen.getByRole('heading', { name: 'No exercises match' })).toBeInTheDocument();
  });

  it('shows an error with a working retry button when the API fails', async () => {
    mockAuth(null);
    api.fetchExercises.mockRejectedValueOnce(new Error('wger API request failed (500)'));
    const user = userEvent.setup();
    renderApp('/exercises');
    expect(await screen.findByRole('alert')).toHaveTextContent('500');
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Bench Press')).toBeInTheDocument();
  });

  it('loads more exercises from the API when the user asks', async () => {
    mockAuth(null);
    api.fetchExercises
      .mockResolvedValueOnce({ count: 4, next: 'page-2', exercises: sampleExercises })
      .mockResolvedValueOnce({
        count: 4,
        next: null,
        exercises: [{ ...sampleExercises[0], id: 9, name: 'Deadlift' }],
      });
    const user = userEvent.setup();
    renderApp('/exercises');
    await screen.findByText('Bench Press');
    await user.click(screen.getByRole('button', { name: /load more exercises/i }));
    expect(await screen.findByText('Deadlift')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /load more exercises/i })).not.toBeInTheDocument();
  });

  it('asks guests to log in before adding to a workout', async () => {
    mockAuth(null);
    renderApp('/exercises');
    await screen.findByText('Bench Press');
    expect(screen.getAllByRole('link', { name: 'Log in to add' })[0]).toHaveAttribute('href', '/login');
  });

  it('adds an exercise to the workout via context and updates the navbar badge', async () => {
    mockAuth(MEMBER);
    const user = userEvent.setup();
    renderApp('/exercises');
    await screen.findByText('Bench Press');
    await user.click(screen.getAllByRole('button', { name: '+ Add to Workout' })[0]);
    expect(screen.getByRole('button', { name: '✓ Added' })).toBeInTheDocument();
    expect(screen.getByLabelText('1 in current workout')).toBeInTheDocument();
  });
});

describe('Exercise detail', () => {
  it('fetches an exercise by id when it is not cached yet', async () => {
    mockAuth(null);
    vi.spyOn(api, 'fetchExercise').mockResolvedValue(sampleExercises[1]);
    renderApp('/exercises/2');
    expect(await screen.findByRole('heading', { name: 'Squat' })).toBeInTheDocument();
    expect(api.fetchExercise).toHaveBeenCalledWith('2');
  });

  it('shows an error for an exercise that does not exist', async () => {
    mockAuth(null);
    vi.spyOn(api, 'fetchExercise').mockRejectedValue(new Error('wger API request failed (404)'));
    renderApp('/exercises/999999');
    expect(await screen.findByRole('alert')).toHaveTextContent('Exercise not found');
  });
});

describe('Workouts end to end', () => {
  it('saves a workout and logs a session with sets, reps and weight', async () => {
    mockAuth(MEMBER);
    const user = userEvent.setup();
    renderApp('/exercises');
    await screen.findByText('Bench Press');
    await user.click(screen.getAllByRole('button', { name: '+ Add to Workout' })[0]);

    await user.click(screen.getByRole('link', { name: /my workouts/i }));
    await user.type(screen.getByLabelText('Workout name'), 'Push Day');
    await user.click(screen.getByRole('button', { name: 'Save workout' }));

    await user.click(screen.getByRole('link', { name: /open & log/i }));
    expect(screen.getByRole('heading', { name: 'Push Day' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Bench Press Sets'), '3');
    await user.type(screen.getByLabelText('Bench Press Reps'), '8');
    await user.type(screen.getByLabelText('Bench Press Weight (kg)'), '60');
    await user.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(() =>
      expect(screen.getAllByRole('status').some((el) => /Session saved — 1 exercise logged/.test(el.textContent))).toBe(true)
    );
    expect(screen.getByText('Bench Press: 3×8 @ 60 kg')).toBeInTheDocument();
    expect(screen.getByText('Last: 3×8 @ 60 kg')).toBeInTheDocument();
  });

  it('refuses to log a session with no sets/reps entered', async () => {
    mockAuth(MEMBER);
    const user = userEvent.setup();
    renderApp('/exercises');
    await screen.findByText('Bench Press');
    await user.click(screen.getAllByRole('button', { name: '+ Add to Workout' })[0]);
    await user.click(screen.getByRole('link', { name: /my workouts/i }));
    await user.click(screen.getByRole('button', { name: 'Save workout' }));
    await user.click(screen.getByRole('link', { name: /open & log/i }));
    await user.click(screen.getByRole('button', { name: 'Save session' }));
    expect(screen.getByText('Enter sets and reps for at least one exercise.')).toBeInTheDocument();
  });

  it('renders a malicious workout name as plain text (no XSS)', async () => {
    mockAuth(MEMBER);
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const user = userEvent.setup();
    renderApp('/exercises');
    await screen.findByText('Bench Press');
    await user.click(screen.getAllByRole('button', { name: '+ Add to Workout' })[0]);
    await user.click(screen.getByRole('link', { name: /my workouts/i }));
    await user.type(screen.getByLabelText('Workout name'), '<img src=x onerror=alert(1)>');
    await user.click(screen.getByRole('button', { name: 'Save workout' }));

    const link = await screen.findByRole('link', { name: 'img src=x onerror=alert(1)' });
    expect(link.querySelector('img')).toBeNull();
    expect(document.querySelector('img[onerror]')).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('shows "not found" for a workout id that does not exist', async () => {
    mockAuth(MEMBER);
    renderApp('/workouts/does-not-exist');
    expect(await screen.findByRole('heading', { name: 'Workout not found' })).toBeInTheDocument();
  });
});

describe('Coach dashboard', () => {
  it('loads members from the protected API and assigns a plan', async () => {
    mockAuth(COACH, { members: [MEMBER, { name: 'Tess Trainee', email: 'tess@gymlog.test' }] });
    const user = userEvent.setup();
    renderApp('/exercises');
    await screen.findByText('Squat');
    await user.click(screen.getAllByRole('button', { name: '+ Add to Workout' })[1]);
    await user.click(within(nav()).getByRole('link', { name: 'Coach' }));

    expect(await screen.findByRole('heading', { name: 'Tess Trainee' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Plan name'), 'Leg Day');
    await user.selectOptions(screen.getByLabelText('Assign to'), 'tess@gymlog.test');
    await user.click(screen.getByRole('button', { name: 'Assign plan' }));

    expect(screen.getByText('Assigned “Leg Day” to Tess Trainee.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Leg Day' })).toBeInTheDocument();
  });

  it('requires choosing a member before assigning', async () => {
    mockAuth(COACH);
    const user = userEvent.setup();
    renderApp('/exercises');
    await screen.findByText('Squat');
    await user.click(screen.getAllByRole('button', { name: '+ Add to Workout' })[0]);
    await user.click(within(nav()).getByRole('link', { name: 'Coach' }));
    await user.click(await screen.findByRole('button', { name: 'Assign plan' }));
    expect(screen.getByText('Choose a member to assign this plan to.')).toBeInTheDocument();
  });

  it('shows an error and retries when members fail to load', async () => {
    const spies = mockAuth(COACH);
    spies.fetchMembers.mockRejectedValueOnce(new authApi.ApiError('Could not reach the server.', 0));
    const user = userEvent.setup();
    renderApp('/coach');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.');
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('heading', { name: 'Maya Member' })).toBeInTheDocument();
  });

  it('shows an empty state when there are no members', async () => {
    mockAuth(COACH, { members: [] });
    renderApp('/coach');
    expect(await screen.findByRole('heading', { name: 'No members yet' })).toBeInTheDocument();
  });
});
