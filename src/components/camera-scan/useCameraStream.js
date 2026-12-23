import { useEffect, useState } from 'react';

const DEVICE_KEY = 'cameraDeviceId';

function savedDevice() {
  try {
    return window.localStorage.getItem(DEVICE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveDevice(id) {
  try {
    if (id) window.localStorage.setItem(DEVICE_KEY, id);
    else window.localStorage.removeItem(DEVICE_KEY);
  } catch {
    // storage blocked: the choice is just not remembered
  }
}

/** 'permission' | 'none' | 'busy' */
function errorKind(error) {
  const name = error?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'permission';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'none';
  return 'busy';
}

async function openStream(deviceId) {
  const media = navigator.mediaDevices;
  if (!media?.getUserMedia) throw Object.assign(new Error('No camera'), { name: 'NotFoundError' });
  const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
  if (deviceId) {
    try {
      return await media.getUserMedia({ audio: false, video: { ...size, deviceId: { exact: deviceId } } });
    } catch (error) {
      if (errorKind(error) !== 'none') throw error;
      saveDevice(''); // the remembered camera is gone
    }
  }
  return media.getUserMedia({ audio: false, video: { ...size, facingMode: { ideal: 'environment' } } });
}

/**
 * Runs the camera into `videoRef` while mounted (rear camera preferred). The
 * camera is switched off when this unmounts or the page is hidden, and starts
 * again when the person comes back.
 */
export function useCameraStream(videoRef) {
  const [state, setState] = useState({ status: 'starting', error: null, track: null });
  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState(savedDevice);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    let stream = null;
    let pending = false;
    let ticket = 0; // a camera that opens after we stopped is switched off at once

    const stop = () => {
      ticket += 1;
      pending = false;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      if (video) video.srcObject = null;
    };

    const fail = (error) => setState({ status: 'error', error, track: null });

    const start = async () => {
      if (document.hidden || pending || stream) return;
      const mine = ticket;
      pending = true;
      setState({ status: 'starting', error: null, track: null });
      try {
        const opened = await openStream(deviceId);
        if (mine !== ticket) {
          opened.getTracks().forEach((track) => track.stop());
          return;
        }
        pending = false;
        stream = opened;
        const track = opened.getVideoTracks()[0] ?? null;
        track?.addEventListener?.('ended', () => {
          if (mine !== ticket) return;
          stop();
          fail('busy');
        });
        if (video) {
          video.srcObject = opened;
          video.play?.()?.catch?.(() => {});
        }
        setState({ status: 'live', error: null, track });
        const all = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
        if (mine === ticket) setDevices((all ?? []).filter((d) => d.kind === 'videoinput' && d.deviceId));
      } catch (error) {
        if (mine !== ticket) return;
        pending = false;
        fail(errorKind(error));
      }
    };

    const pause = () => {
      stop();
      setState({ status: 'starting', error: null, track: null });
    };
    const onVisibility = () => (document.hidden ? pause() : start());

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', start);
    start();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', start);
      stop();
    };
  }, [videoRef, deviceId, attempt]);

  const switchCamera = () => {
    if (devices.length < 2) return;
    const current = state.track?.getSettings?.().deviceId ?? deviceId;
    const next = devices[(devices.findIndex((d) => d.deviceId === current) + 1) % devices.length].deviceId;
    saveDevice(next);
    setDeviceId(next);
  };

  return {
    ...state,
    canSwitch: devices.length > 1,
    switchCamera,
    retry: () => setAttempt((n) => n + 1),
  };
}
