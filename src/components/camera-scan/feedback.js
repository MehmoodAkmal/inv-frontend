/** Beep and vibrate on a read. Both are optional: a device without them stays quiet. */
let audio = null;

/** Call from a tap: phones only allow sound that a tap started. */
export function primeBeep() {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    audio ??= new Context();
    audio.resume?.()?.catch?.(() => {});
  } catch {
    // no sound on this device
  }
}

export function signalRead() {
  try {
    if (audio) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = 1400;
      volume.gain.value = 0.15;
      tone.connect(volume);
      volume.connect(audio.destination);
      tone.start();
      tone.stop(audio.currentTime + 0.12);
    }
    navigator.vibrate?.(80);
  } catch {
    // feedback only, never stop a scan for it
  }
}
