import { WGER_API_URL } from '../config';
import { normalizeExercise } from '../utils/exercise';
import { safeUrl } from '../utils/sanitize';

export const BASE_URL = WGER_API_URL;
export const ENGLISH = 2;

/**
 * GET a wger endpoint and return parsed JSON, turning every failure mode
 * (offline, HTTP error, invalid JSON, unexpected shape) into a readable Error.
 */
async function getJson(path) {
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit', // never send GymLog cookies to a third-party API
    });
  } catch {
    throw new Error('Could not reach the exercise database. Check your connection.');
  }
  if (!response.ok) {
    throw new Error(`wger API request failed (${response.status})`);
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The exercise database sent an unreadable response');
  }
  if (!data || typeof data !== 'object') {
    throw new Error('The exercise database sent an unexpected response');
  }
  return data;
}

/** List endpoints must return { results: [...] }. */
function results(data) {
  if (!Array.isArray(data.results)) {
    throw new Error('The exercise database sent an unexpected response');
  }
  return data.results;
}

/** GET /exerciseinfo/ — full exercise list for the library page. */
export async function fetchExercises({ limit = 200, offset = 0 } = {}) {
  const data = await getJson(
    `/exerciseinfo/?language=${ENGLISH}&limit=${limit}&offset=${offset}`
  );
  return {
    count: data.count,
    next: data.next,
    exercises: results(data).map(normalizeExercise).filter(Boolean),
  };
}

/** GET /exerciseinfo/{id}/ — details for one exercise. */
export async function fetchExercise(id) {
  const data = await getJson(`/exerciseinfo/${id}/`);
  const exercise = normalizeExercise(data);
  if (!exercise) throw new Error('Exercise has no English translation');
  return exercise;
}

/** GET /exercisecategory/ — categories used as filter buttons. */
export async function fetchCategories() {
  const data = await getJson('/exercisecategory/');
  return results(data).map((c) => ({ id: c.id, name: c.name }));
}

/** GET /muscle/ — muscle groups used as filter options. */
export async function fetchMuscles() {
  const data = await getJson('/muscle/?limit=50');
  return results(data).map((m) => ({ id: m.id, name: m.name_en || m.name }));
}

/** GET /exerciseimage/?exercise={id} — demonstration images for one exercise. */
export async function fetchExerciseImages(exerciseId) {
  const data = await getJson(`/exerciseimage/?exercise=${exerciseId}`);
  return results(data)
    .map((img) => ({ id: img.id, url: safeUrl(img.image), isMain: Boolean(img.is_main) }))
    .filter((img) => img.url);
}
