import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BASE_URL,
  fetchCategories,
  fetchExercise,
  fetchExerciseImages,
  fetchExercises,
  fetchMuscles,
} from './wgerApi';
import { jsonResponse } from '../test/utils';

const english = (name) => ({ language: 2, name, description: `<p>${name} how-to</p>` });
const rawExercise = (id, name, extra = {}) => ({
  id,
  category: { id: 11, name: 'Chest' },
  muscles: [{ id: 4, name: 'Pectoralis major', name_en: 'Chest' }],
  muscles_secondary: [],
  equipment: [{ id: 1, name: 'Barbell' }],
  images: [],
  translations: [english(name)],
  ...extra,
});

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('wgerApi', () => {
  it('requests the English exercise list with paging and never sends cookies', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ count: 2, next: 'more', results: [rawExercise(1, 'Bench Press'), rawExercise(2, 'Fly')] })
    );
    const data = await fetchExercises({ limit: 50, offset: 100 });
    expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/exerciseinfo/?language=2&limit=50&offset=100`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    });
    expect(data.count).toBe(2);
    expect(data.next).toBe('more');
    expect(data.exercises.map((e) => e.name)).toEqual(['Bench Press', 'Fly']);
    expect(data.exercises[0].description).toBe('Bench Press how-to');
  });

  it('skips exercises without an English translation', async () => {
    const german = rawExercise(3, 'x', { translations: [{ language: 1, name: 'Bankdrücken' }] });
    fetchMock.mockResolvedValueOnce(jsonResponse({ count: 2, next: null, results: [german, rawExercise(1, 'Bench')] }));
    expect((await fetchExercises()).exercises.map((e) => e.id)).toEqual([1]);
  });

  it('handles an empty result list', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ count: 0, next: null, results: [] }));
    expect(await fetchExercises()).toEqual({ count: 0, next: null, exercises: [] });
  });

  it('throws a readable error for HTTP failures (404, 500)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 404));
    await expect(fetchExercise(999)).rejects.toThrow('wger API request failed (404)');
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 500));
    await expect(fetchCategories()).rejects.toThrow('(500)');
  });

  it('throws a readable error when offline', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(fetchMuscles()).rejects.toThrow(/could not reach the exercise database/i);
  });

  it('throws when the response is not valid JSON or has the wrong shape', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(new SyntaxError('Unexpected token <')));
    await expect(fetchCategories()).rejects.toThrow(/unreadable response/);
    fetchMock.mockResolvedValueOnce(jsonResponse({ results: 'nope' }));
    await expect(fetchCategories()).rejects.toThrow(/unexpected response/);
    fetchMock.mockResolvedValueOnce(jsonResponse(null));
    await expect(fetchMuscles()).rejects.toThrow(/unexpected response/);
  });

  it('rejects an exercise that has no English translation', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(rawExercise(5, 'x', { translations: [] })));
    await expect(fetchExercise(5)).rejects.toThrow(/no English translation/);
  });

  it('maps categories and prefers English muscle names', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ results: [{ id: 10, name: 'Abs', extra: true }] }));
    expect(await fetchCategories()).toEqual([{ id: 10, name: 'Abs' }]);
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ results: [{ id: 1, name: 'Biceps brachii', name_en: 'Biceps' }, { id: 2, name: 'Soleus', name_en: '' }] })
    );
    expect(await fetchMuscles()).toEqual([
      { id: 1, name: 'Biceps' },
      { id: 2, name: 'Soleus' },
    ]);
  });

  it('keeps only http(s) image URLs (drops javascript: and data: URLs)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        results: [
          { id: 1, image: 'https://wger.de/media/a.png', is_main: true },
          { id: 2, image: 'javascript:alert(1)', is_main: false },
          { id: 3, image: 'data:image/svg+xml,<svg onload=alert(1)>', is_main: false },
        ],
      })
    );
    expect(await fetchExerciseImages(7)).toEqual([{ id: 1, url: 'https://wger.de/media/a.png', isMain: true }]);
  });
});
