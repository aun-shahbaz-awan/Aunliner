'use client';

import { useEffect, useRef, useState } from 'react';
import { useBooking } from './store';

let hydration: Promise<void> | null = null;

/** Restores the booking from sessionStorage after mount (avoids hydration mismatches). */
export function useHydratedBooking(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    hydration ??= Promise.resolve(useBooking.persist.rehydrate()).then(() => undefined);
    void hydration.then(() => setReady(true));
  }, []);
  return ready;
}

let audio: AudioContext | null = null;
function audioContext(): AudioContext {
  if (!audio) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audio = new AC();
  }
  return audio;
}

/** Two-tone cabin chime. */
export function playChime() {
  const ctx = audioContext();
  void ctx.resume();
  [659.25, 523.25].forEach((f, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    const t0 = ctx.currentTime + i * 0.32;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + 1.4);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + 1.5);
  });
}

/** Soft synthesized cabin hum (filtered noise), started only after a user gesture. */
export function useCabinSound(enabled: boolean, inside: boolean) {
  const gainRef = useRef<GainNode | null>(null);
  const filterRef = useRef<BiquadFilterNode | null>(null);
  useEffect(() => {
    if (!enabled) {
      if (gainRef.current && audio) gainRef.current.gain.linearRampToValueAtTime(0, audio.currentTime + 0.4);
      return;
    }
    const ctx = audioContext();
    if (!gainRef.current) {
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; // brown noise
        data[i] = last * 3.2;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(lp).connect(gain).connect(ctx.destination);
      src.start();
      gainRef.current = gain;
      filterRef.current = lp;
    }
    void ctx.resume();
    // muffled inside the cabin, brighter rush of air outside
    filterRef.current?.frequency.linearRampToValueAtTime(inside ? 420 : 900, ctx.currentTime + 1);
    gainRef.current.gain.linearRampToValueAtTime(inside ? 0.3 : 0.2, ctx.currentTime + 1);
  }, [enabled, inside]);
}

/** Calls back with +1 / -1 for wheel, arrow keys and horizontal swipes. Throttled so one gesture is one step. */
export function useStepGesture(onStep: (dir: 1 | -1) => void, active = true) {
  const cb = useRef(onStep);
  cb.current = onStep;
  useEffect(() => {
    if (!active) return;
    let last = 0;
    let touchX = 0;
    let touchY = 0;
    const fire = (dir: 1 | -1) => {
      const now = performance.now();
      if (now - last < 650) return;
      last = now;
      cb.current(dir);
    };
    const wheel = (e: WheelEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('[data-scroll]')) return;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) > 12) fire(d > 0 ? 1 : -1);
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') fire(1);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') fire(-1);
    };
    const ts = (e: TouchEvent) => {
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    };
    const te = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - touchX;
      const dy = e.changedTouches[0].clientY - touchY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) fire(dx < 0 ? 1 : -1);
    };
    window.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('keydown', key);
    window.addEventListener('touchstart', ts, { passive: true });
    window.addEventListener('touchend', te, { passive: true });
    return () => {
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('touchstart', ts);
      window.removeEventListener('touchend', te);
    };
  }, [active]);
}
