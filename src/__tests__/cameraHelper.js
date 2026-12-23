import { vi } from 'vitest';

// Shared by every test: the app keeps the reader it made the first time
const inView = { codes: [] };

/**
 * A pretend camera for jsdom, read through the browser's BarcodeDetector.
 * `camera.show('123')` puts a code in front of it, `camera.show()` takes it away.
 */
export function installCamera({ torch = false, cameras = 1 } = {}) {
  inView.codes = [];
  const tracks = [];
  const newTrack = () => {
    const track = {
      stop: vi.fn(),
      addEventListener: vi.fn(),
      getCapabilities: () => (torch ? { torch: true } : {}),
      getSettings: () => ({ deviceId: 'cam1' }),
      applyConstraints: vi.fn(() => Promise.resolve()),
    };
    tracks.push(track);
    return track;
  };
  const media = {
    getUserMedia: vi.fn(async () => {
      const track = newTrack();
      return { getTracks: () => [track], getVideoTracks: () => [track] };
    }),
    enumerateDevices: vi.fn(async () =>
      Array.from({ length: cameras }, (_, i) => ({ kind: 'videoinput', deviceId: `cam${i + 1}` }))
    ),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media });
  Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  globalThis.BarcodeDetector = class {
    static getSupportedFormats = async () => ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'];

    detect = async () => inView.codes.map((rawValue) => ({ rawValue }));
  };
  return {
    media,
    tracks,
    show: (...codes) => {
      inView.codes = codes;
    },
  };
}

export function removeCamera() {
  delete navigator.mediaDevices;
  delete HTMLMediaElement.prototype.readyState;
  delete globalThis.BarcodeDetector;
}
