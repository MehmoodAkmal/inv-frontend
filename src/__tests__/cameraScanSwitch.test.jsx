import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import CameraButton from '../components/camera-scan/CameraButton';
import { installCamera, removeCamera } from './cameraHelper';

describe('the camera scan switch (VITE_CAMERA_SCAN)', () => {
  beforeEach(() => installCamera());
  afterEach(() => {
    removeCamera();
    vi.unstubAllEnvs();
  });

  it.each(['', 'off'])('shows no button when it is "%s", even on a device with a camera', async (value) => {
    vi.stubEnv('VITE_CAMERA_SCAN', value);
    render(<CameraButton onClick={() => {}} />);
    await act(async () => {});
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the button when it is on', async () => {
    vi.stubEnv('VITE_CAMERA_SCAN', 'on');
    render(<CameraButton onClick={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Scan with camera' })).toBeTruthy();
  });
});
