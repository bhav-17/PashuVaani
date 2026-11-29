/**
 * Subtle organic Web Audio API acoustic chimes for microphone start & stop.
 * Uses a shared AudioContext resumed directly on user gesture so browsers never
 * block or suspend playback.
 */
let sharedAudioCtx: AudioContext | null = null;

function getChimeContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playVoiceChime(kind: "start" | "stop"): void {
  try {
    const ctx = getChimeContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.01;
    // Warm rising cadence for start; calm descending cadence for stop
    const notes =
      kind === "start"
        ? [
            { freq: 523.25, start: 0, duration: 0.11, peak: 0.16 }, // C5
            { freq: 659.25, start: 0.065, duration: 0.16, peak: 0.18 }, // E5
          ]
        : [
            { freq: 587.33, start: 0, duration: 0.1, peak: 0.13 }, // D5
            { freq: 440.0, start: 0.06, duration: 0.16, peak: 0.14 }, // A4
          ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(
        note.peak,
        now + note.start + 0.016
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + note.start + note.duration
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }
  } catch {
    // Ignore autoplay/audio-device restrictions gracefully
  }
}
