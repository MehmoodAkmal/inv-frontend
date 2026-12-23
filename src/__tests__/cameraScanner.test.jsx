import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { setLanguage } from '../i18n';
import CameraButton from '../components/camera-scan/CameraButton';
import CameraScanner from '../components/camera-scan/CameraScanner';
import { installCamera, removeCamera } from './cameraHelper';
import { scan } from './scanHelper';

let camera;

function Harness({ onCode, ...props }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <CameraButton onClick={() => setOpen(true)} />
      <CameraScanner open={open} onOpenChange={setOpen} onCode={onCode} {...props} />
    </>
  );
}

const open = async () => fireEvent.click(await screen.findByRole('button', { name: 'Scan with camera' }));
const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)));
const setHidden = (hidden) => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};

beforeEach(async () => {
  window.localStorage.clear();
  camera = installCamera();
  await act(() => setLanguage('en'));
});

afterEach(() => {
  delete document.hidden;
  removeCamera();
  vi.restoreAllMocks();
});

describe('Camera button', () => {
  it('is not shown on a device without a camera', async () => {
    camera.media.enumerateDevices.mockResolvedValue([]);
    render(<Harness onCode={() => {}} />);
    await wait(20);
    expect(screen.queryByRole('button', { name: 'Scan with camera' })).not.toBeInTheDocument();
  });

  it('is not shown where the browser gives no camera (plain HTTP)', async () => {
    delete navigator.mediaDevices;
    render(<Harness onCode={() => {}} />);
    await wait(20);
    expect(screen.queryByRole('button', { name: 'Scan with camera' })).not.toBeInTheDocument();
  });
});

describe('Camera scanner', () => {
  it('reads a code once, stays open, and reads it again after it was taken away', async () => {
    const onCode = vi.fn();
    render(<Harness onCode={onCode} />);
    await open();
    expect(camera.media.getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ facingMode: { ideal: 'environment' } }) })
    );
    camera.show('000123');
    await waitFor(() => expect(onCode).toHaveBeenCalledWith('000123'));
    await wait(600);
    expect(onCode).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    camera.show();
    await wait(1700);
    camera.show('000123');
    await waitFor(() => expect(onCode).toHaveBeenCalledTimes(2));
  });

  it('switches the camera off when closed', async () => {
    render(<Harness onCode={() => {}} />);
    await open();
    await waitFor(() => expect(camera.tracks).toHaveLength(1));
    await wait(10);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(camera.tracks[0].stop).toHaveBeenCalled();
  });

  it('switches the camera off while the page is hidden and on again after', async () => {
    render(<Harness onCode={() => {}} />);
    await open();
    await wait(30);
    setHidden(true);
    expect(camera.tracks[0].stop).toHaveBeenCalled();
    setHidden(false);
    await waitFor(() => expect(camera.tracks).toHaveLength(2));
    expect(camera.tracks[1].stop).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(camera.tracks[1].stop).toHaveBeenCalled();
  });

  it('switches off a camera that opens after the dialog was closed', async () => {
    let allow;
    const track = { stop: vi.fn() };
    camera.media.getUserMedia.mockImplementationOnce(() => new Promise((r) => (allow = r)));
    render(<Harness onCode={() => {}} />);
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await act(async () => allow({ getTracks: () => [track], getVideoTracks: () => [track] }));
    expect(track.stop).toHaveBeenCalled();
  });

  it('closes after one code with `once`', async () => {
    const onCode = vi.fn();
    render(<Harness once onCode={onCode} />);
    await open();
    camera.show('555', '666');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onCode).toHaveBeenCalledTimes(1);
    expect(camera.tracks[0].stop).toHaveBeenCalled();
  });

  it('reads nothing while paused', async () => {
    const onCode = vi.fn();
    render(<Harness paused onCode={onCode} />);
    camera.show('555');
    await open();
    await wait(500);
    expect(onCode).not.toHaveBeenCalled();
  });

  it('takes a USB scanner too, and its Enter presses nothing', async () => {
    const onCode = vi.fn();
    render(<Harness onCode={onCode} />);
    await open();
    scan('777888', { target: screen.getByRole('button', { name: 'Done' }) });
    expect(onCode).toHaveBeenCalledWith('777888');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('says what happened and offers "Add one more"', async () => {
    const onAddOne = vi.fn();
    render(<Harness onCode={() => {}} message={{ tone: 'success', text: 'Added Urea', at: 1, onAddOne }} />);
    await open();
    expect(screen.getByTestId('camera-message')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByTestId('camera-message')).toHaveTextContent('Added Urea');
    fireEvent.click(screen.getByRole('button', { name: 'Add one more' }));
    expect(onAddOne).toHaveBeenCalledTimes(1);
  });

  it('turns the light on and off where the camera has one', async () => {
    camera = installCamera({ torch: true, cameras: 2 });
    render(<Harness onCode={() => {}} />);
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Light on' }));
    expect(camera.tracks[0].applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
    expect(await screen.findByRole('button', { name: 'Light off' })).toBeInTheDocument();
  });

  it('changes camera and remembers the choice', async () => {
    camera = installCamera({ cameras: 2 });
    render(<Harness onCode={() => {}} />);
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change camera' }));
    await waitFor(() => expect(camera.tracks).toHaveLength(2));
    expect(camera.tracks[0].stop).toHaveBeenCalled();
    expect(camera.media.getUserMedia.mock.calls[1][0].video.deviceId).toEqual({ exact: 'cam2' });
    expect(window.localStorage.getItem('cameraDeviceId')).toBe('cam2');
  });

  it.each([
    ['NotAllowedError', 'The camera is not allowed.'],
    ['NotFoundError', 'No camera was found'],
    ['NotReadableError', 'The camera could not start.'],
  ])('explains %s and can try again', async (name, text) => {
    camera.media.getUserMedia.mockRejectedValueOnce(Object.assign(new Error(name), { name }));
    render(<Harness onCode={() => {}} />);
    await open();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('has Urdu wording', async () => {
    await act(() => setLanguage('ur'));
    render(<Harness onCode={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'کیمرے سے اسکین کریں' }));
    expect(screen.getByRole('button', { name: 'ہو گیا' })).toBeInTheDocument();
  });
});
