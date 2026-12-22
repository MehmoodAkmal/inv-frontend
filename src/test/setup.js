import React from 'react';
import { beforeEach, afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

globalThis.React = React;

beforeEach(() => {
  cleanup();
});

afterEach(() => {
  cleanup();
});

// Mock localStorage
const localStorageMock = (() => {
  let store = {};
  return {
    getItem: (key) => store[key] ?? null,
    setItem: (key, value) => {
      store[key] = value.toString();
    },
    removeItem: (key) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i) => Object.keys(store)[i] ?? null,
  };
})();
Object.defineProperty(window, 'localStorage', { value: localStorageMock });

// Mock matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Mock ResizeObserver
if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}


// Top-layer pseudo-classes: jsdom's selector engine (nwsapi) recurses until the stack
// overflows on `:modal`/`:fullscreen`, which floating-ui asks about on every position
// update. That made each open Radix menu take ~40s in tests. Nothing is in the top
// layer in jsdom, so answer "no" directly.
if (typeof Element !== 'undefined') {
  const TOP_LAYER = new Set([':modal', ':popover-open', ':fullscreen']);
  const nativeMatches = Element.prototype.matches;
  Element.prototype.matches = function matches(selector) {
    if (TOP_LAYER.has(selector)) return false;
    return nativeMatches.call(this, selector);
  };
}

// Radix Select uses pointer capture and scrollIntoView, which jsdom does not have.
if (typeof Element !== 'undefined') {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
}
