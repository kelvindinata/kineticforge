import { useEffect, useState } from 'react';
import type { MovementPattern } from '../../types/domain';

interface MotionAnimatorProps {
  pattern: MovementPattern;
  compact?: boolean;
}

/**
 * Continuous 3-second biomechanical stick-figure loop:
 * 2.0s eccentric (0 -> 1) + 1.0s concentric (1 -> 0) smooth sinusoidal interpolation.
 */
export function MotionAnimator({ pattern, compact = false }: MotionAnimatorProps) {
  const [phase, setPhase] = useState(0); // 0 = top/start, 1 = bottom/peak

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      /jsdom/i.test(navigator.userAgent)
    ) {
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      const cycleMs = (now - start) % 3000;
      let t: number;
      if (cycleMs <= 2000) {
        // 2s eccentric
        t = 0.5 - 0.5 * Math.cos((cycleMs / 2000) * Math.PI);
      } else {
        // 1s concentric
        t = 0.5 + 0.5 * Math.cos(((cycleMs - 2000) / 1000) * Math.PI);
      }
      setPhase(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const lerp = (a: number, b: number) => a + (b - a) * phase;

  // Joint coordinates in 160x120 SVG box
  let head = { x: 80, y: 24 };
  let shoulder = { x: 80, y: 38 };
  let hip = { x: 76, y: 68 };
  let knee = { x: 84, y: 90 };
  let ankle = { x: 80, y: 110 };
  let hand = { x: 96, y: 54 };

  if (pattern === 'squat') {
    head = { x: lerp(80, 92), y: lerp(22, 46) };
    shoulder = { x: lerp(80, 90), y: lerp(36, 58) };
    hip = { x: lerp(78, 56), y: lerp(66, 86) };
    knee = { x: lerp(82, 98), y: lerp(88, 88) };
    ankle = { x: 80, y: 110 };
    hand = { x: lerp(96, 114), y: lerp(52, 62) };
  } else if (pattern === 'hinge') {
    head = { x: lerp(82, 116), y: lerp(22, 54) };
    shoulder = { x: lerp(80, 106), y: lerp(36, 58) };
    hip = { x: lerp(78, 58), y: lerp(66, 68) };
    knee = { x: lerp(80, 82), y: 90 };
    ankle = { x: 80, y: 110 };
    hand = { x: lerp(86, 102), y: lerp(68, 92) };
  } else if (pattern === 'pushup') {
    head = { x: 122, y: lerp(62, 86) };
    shoulder = { x: 110, y: lerp(68, 90) };
    hip = { x: 74, y: lerp(76, 94) };
    knee = { x: 48, y: lerp(88, 100) };
    ankle = { x: 26, y: 104 };
    hand = { x: 112, y: 104 };
  } else if (pattern === 'pullup') {
    head = { x: 80, y: lerp(42, 20) };
    shoulder = { x: 80, y: lerp(54, 32) };
    hip = { x: 80, y: lerp(80, 58) };
    knee = { x: 82, y: lerp(98, 78) };
    ankle = { x: 78, y: lerp(112, 94) };
    hand = { x: 80, y: 14 };
  } else if (pattern === 'press') {
    head = { x: 80, y: 26 };
    shoulder = { x: 80, y: 40 };
    hip = { x: 80, y: 70 };
    knee = { x: 80, y: 92 };
    ankle = { x: 80, y: 112 };
    hand = { x: 82, y: lerp(14, 42) };
  } else if (pattern === 'row') {
    head = { x: 114, y: 48 };
    shoulder = { x: 104, y: 54 };
    hip = { x: 64, y: 66 };
    knee = { x: 76, y: 88 };
    ankle = { x: 74, y: 110 };
    hand = { x: lerp(96, 104), y: lerp(66, 92) };
  } else if (pattern === 'lunge') {
    head = { x: 82, y: lerp(22, 42) };
    shoulder = { x: 82, y: lerp(36, 56) };
    hip = { x: 80, y: lerp(64, 84) };
    knee = { x: lerp(94, 104), y: lerp(88, 86) };
    ankle = { x: 104, y: 110 };
    hand = { x: 86, y: lerp(64, 84) };
  } else if (pattern === 'cardio' || pattern === 'hiit') {
    // Rhythmic light bounce / jump-rope & high-knee motion
    const bounce = Math.sin(phase * Math.PI);
    head = { x: 80, y: 24 - bounce * 10 };
    shoulder = { x: 80, y: 38 - bounce * 10 };
    hip = { x: 78, y: 66 - bounce * 10 };
    knee = { x: 84 + bounce * 10, y: 88 - bounce * 14 };
    ankle = { x: 80 + bounce * 4, y: 110 - bounce * 10 };
    hand = { x: 96 + Math.cos(phase * Math.PI * 2) * 8, y: 54 + Math.sin(phase * Math.PI * 2) * 8 };
  } else {
    // core plank/hollow
    head = { x: 122, y: lerp(78, 74) };
    shoulder = { x: 110, y: 82 };
    hip = { x: 74, y: lerp(84, 80) };
    knee = { x: 48, y: 92 };
    ankle = { x: 26, y: 102 };
    hand = { x: 110, y: 102 };
  }

  return (
    <div
      className={`relative flex items-center justify-center rounded-xl border border-white/10 bg-[#090D16] ${
        compact ? 'h-20 w-24 shrink-0' : 'h-32 w-full'
      }`}
    >
      <svg viewBox="0 0 160 120" className="h-full w-full" aria-label={`${pattern} motion guide`}>
        {/* Floor */}
        <line x1="16" y1="112" x2="144" y2="112" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
        {pattern === 'pullup' && (
          <line x1="36" y1="14" x2="124" y2="14" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />
        )}
        {/* Torso & Limbs */}
        <line
          x1={shoulder.x}
          y1={shoulder.y}
          x2={hip.x}
          y2={hip.y}
          stroke="var(--accent-primary)"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <line
          x1={hip.x}
          y1={hip.y}
          x2={knee.x}
          y2={knee.y}
          stroke="#38BDF8"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <line
          x1={knee.x}
          y1={knee.y}
          x2={ankle.x}
          y2={ankle.y}
          stroke="#38BDF8"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <line
          x1={shoulder.x}
          y1={shoulder.y}
          x2={hand.x}
          y2={hand.y}
          stroke="#E2E8F0"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Head & Key Joints */}
        <circle cx={head.x} cy={head.y} r="7" fill="#F8FAFC" />
        <circle cx={hip.x} cy={hip.y} r="3.5" fill="#F43F5E" />
        <circle cx={knee.x} cy={knee.y} r="3.5" fill="#10B981" />
      </svg>
      {!compact && (
        <span className="absolute bottom-1.5 right-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
          {pattern === 'cardio' || pattern === 'hiit'
            ? 'RHYTHMIC PACE'
            : phase < 0.95
              ? '2s ECC / 1s CON'
              : 'BOTTOM'}
        </span>
      )}
    </div>
  );
}
