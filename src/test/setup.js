import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

// Shared by browser (jsdom) tests and API (node) tests — only touch the DOM when it exists.
const hasDom = typeof window !== 'undefined';

beforeEach(() => {
  if (hasDom) window.localStorage.clear();
});

afterEach(() => {
  if (hasDom) cleanup();
  vi.restoreAllMocks();
});
