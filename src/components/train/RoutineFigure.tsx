import { hasAnatomyGuide } from '../../data/anatomyGuides';
import { AnatomyGuide } from './AnatomyGuide';
import { useEffect, useState } from 'react';
import { demoFrame, demos } from '../../engines/demoPoses';

export function StickFigure({ id, title, active = true }: { id: string; title: string; active?: boolean }) {
  const [phase, setPhase] = useState(0);
  const seconds = demos[id]?.seconds;
  useEffect(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    setPhase(motion?.matches ? .4 : 0);
    if (!active || !seconds) return;
    const start = performance.now();
    const timer = window.setInterval(() => {
      if (!document.hidden && !motion?.matches) setPhase(((performance.now() - start) / 1000 / seconds) % 1);
    }, 67);
    return () => clearInterval(timer);
  }, [id, seconds, active]);
  const frame = demoFrame(id, phase);
  if (!frame) return null;
  const [head, shoulder, hip, elbowL, elbowR, handL, handR, kneeL, kneeR, footL, footR] = frame;
  const points = (...p: number[][]) => p.map(pair => pair.join(',')).join(' ');
  return <svg role="img" aria-label={title + ' movement demonstration'} viewBox="0 0 120 120"
    className="mx-auto h-40 w-full rounded-xl bg-[#090D16]" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="60" cy="113" rx="54" ry="4" fill="#18283a"/>
    <polyline points={points(shoulder,hip,kneeL,footL)} stroke="#71859b" strokeWidth="6"/>
    <polyline points={points(shoulder,elbowL,handL)} stroke="#147d7a" strokeWidth="5"/>
    <polyline points={points(shoulder,hip,kneeR,footR)} stroke="#cbd5e1" strokeWidth="6"/>
    <polyline points={points(shoulder,elbowR,handR)} stroke="#2dd4bf" strokeWidth="5"/>
    <circle cx={head[0]} cy={head[1]} r="7" fill="#dbeafe"/>
    {[hip, kneeR, elbowR].map(([x,y], i) => <circle key={i} cx={x} cy={y} r="1.8" fill="#203442"/>)}
  </svg>;
}

export function RoutineFigure({ id, title, active = true }: { id: string; title: string; active?: boolean }) {
  return <div className={`mx-auto ${hasAnatomyGuide(id) ? 'h-52' : 'h-40'} w-full rounded-xl bg-[#090D16]`}>
    <AnatomyGuide key={id} id={id} title={title} active={active} fallback={<StickFigure id={id} title={title} active={active}/>}/>
  </div>;
}
