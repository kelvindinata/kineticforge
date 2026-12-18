import { StickFigure } from './RoutineFigure';
import { demos } from '../../engines/demoPoses';
import { AnatomyGuide } from './AnatomyGuide';
import { hasAnatomyGuide } from '../../data/anatomyGuides';
import { useCallback, useEffect, useRef, useState, type RefObject, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { angle, pose, type Clip, type Point } from '../../engines/motionRig';

function Figure({clip,phase,angles}:{clip:Clip;phase:number;angles:boolean}) {
  const {head,neck,left,right,front}=pose(clip,phase);
  const {move,gear}=clip;
  const {hip,knee,ankle,shoulder,elbow,wrist}=right;
  const arm=['push','incline','decline','row','press','pull','curl'].includes(move);
  const hinge=['hinge','balance'].includes(move);
  const joint=arm?elbow:hinge?hip:knee;
  const degrees=arm?angle(shoulder,elbow,wrist):hinge?angle(shoulder,hip,knee):angle(hip,knee,ankle);
  const line=(...points:Point[])=>points.join(' ');
  return <svg viewBox="0 0 180 180" className="mx-auto h-full w-full" role="img"
    aria-label={`${front?'Front':'Side'} view · ${move} demonstration`}>
    <path d="M12 168H168" stroke="#64748b" strokeWidth="2"/>
    {move==='incline' && <path d="M92 168V139H136V168" fill="#334155"/>}
    {move==='decline' && <path d="M10 168V142H46V168" fill="#334155"/>}
    {gear==='rail' && <path d="M42 20H128" stroke="#94a3b8" strokeWidth="5"/>}
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {front && <polygon points={line(left.shoulder,right.shoulder,right.hip,left.hip)} fill="#155e75" stroke="#67e8f9" strokeWidth="3"/>}
      {[left,right].map(({ankle,knee,hip,shoulder,elbow,wrist},i)=>{
        const side=i?1:-1;
        const foot=front?side*9:10;
        const toe=move==='calf'||(move==='split'&&!i)?168:ankle[1]+6+(move==='push'||move==='decline'||move==='incline'?8:0);
        return <g key={i} stroke={front||i?'#e2e8f0':'#64748b'} strokeWidth="7">
          {gear==='band' && <polyline points={line(ankle,wrist)} stroke="#fbbf24" strokeWidth="2"/>}
          <polyline points={line(shoulder,hip,knee,ankle,[ankle[0]+foot,toe-2])}/>
          <polyline points={line(shoulder,elbow,wrist)} stroke={front||i?'#5eead4':'#0d9488'}/>
          {[hip,knee,shoulder,elbow].map(([cx,cy],j)=><circle key={j} cx={cx} cy={cy} r="2.8" stroke="none" fill="#0f172a"/>)}
          {gear==='dumbbell' && <path transform={`translate(${wrist})`} d="M-5 -4V4M-5 0H5M5 -4V4" stroke="#fbbf24" strokeWidth="4"/>}
          {gear==='bell' && <circle cx={wrist[0]} cy={wrist[1]+5} r="6" stroke="#fbbf24" strokeWidth="3"/>}
        </g>;
      })}
      <polyline points={line(head,neck)} stroke="#e2e8f0" strokeWidth="6"/>
      <circle cx={head[0]} cy={head[1]} r="10" fill="#f8fafc"/>
      {!front && <circle cx={head[0]+6} cy={head[1]-1} r="1.7" fill="#0f172a"/>}
      {gear==='barbell' && (front ?
        <path transform={`translate(85 ${wrist[1]})`} d="M-44 0H44M-42 -7V7M42 -7V7" stroke="#fbbf24" strokeWidth="5"/> :
        <circle cx={wrist[0]} cy={wrist[1]} r="8" fill="#78350f" stroke="#fbbf24" strokeWidth="3"/>)}
    </g>
    {angles && <g fill="#fbbf24"><circle cx={joint[0]} cy={joint[1]} r="4"/>
      <text x={joint[0]>90?10:133} y={joint[1]} fontSize="15" fontWeight="bold">{degrees}°</text></g>}
  </svg>;
}

function Playback({clip,active,angles,speed,loop,done,progress}:{
  clip:Clip;active:boolean;angles:boolean;speed:number;loop:boolean;done:()=>void;progress:RefObject<number>;
}) {
  const [phase,setPhase]=useState(progress.current);
  useEffect(()=>{
    if(!active) return;
    let frame=0, last=0, previous=0, slow=0;
    const tick=(now:number)=>{
      if(previous) slow=Math.min(24,Math.max(0,slow+(now-previous>45?3:-1)));
      previous=now;
      if(!last) last=now;
      if(now-last>=1000/(slow>=12?8:15)-1) {
        progress.current+=Math.min(200,now-last)*speed/(clip.move==='rope'?900:3200);
        last=now;
        if(progress.current>=1 && !loop) {
          progress.current=0;
          setPhase(0);
          done();
          return;
        }
        progress.current%=1;
        setPhase(progress.current);
      }
      frame=requestAnimationFrame(tick);
    };
    function sync(){
      cancelAnimationFrame(frame);
      last=previous=0;
      if(!document.hidden) frame=requestAnimationFrame(tick);
    }
    sync();
    document.addEventListener('visibilitychange',sync);
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',sync)};
  },[active,speed,loop,clip,done,progress]);
  return <Figure clip={clip} phase={phase} angles={angles}/>;
}

export function MotionAnimator({exerciseId,title,clip,camera,visible,countdown,focus,controls,slot}:{
  exerciseId:string;title:string;
  clip?:Clip;camera:boolean;visible:boolean;countdown:boolean;focus:boolean;controls:HTMLDivElement|null;slot:HTMLDivElement|null;
}) {
  const progress=useRef(0);
  const [paused,pause]=useState(()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false);
  const [speed,setSpeed]=useState(1);
  const [loop,setLoop]=useState(true);
  const [angles,setAngles]=useState(false);
  const [large,expand]=useState(false);
  const [hidden,hide]=useState(false);
  const [corner,setCorner]=useState({top:true,right:true});
  const drag=useRef<Point|null>(null);
  const tap=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>()=>{if(tap.current) clearTimeout(tap.current)},[]);
  const compact=camera && (countdown || !large);
  const collapsed=camera && hidden;
  const endDrag=(event:PointerEvent<HTMLButtonElement>)=>{
    if(!drag.current) return;
    const [x,y]=drag.current;
    drag.current=null;
    if(Math.hypot(event.clientX-x,event.clientY-y)<8) return;
    const box=event.currentTarget.parentElement!.getBoundingClientRect();
    setCorner({right:event.clientX>box.left+box.width/2,top:event.clientY<box.top+box.height/2});
    event.currentTarget.dataset.moved='true';
  };
  const stopPlayback=useCallback(()=>pause(true),[]);
  if(!camera && !slot) return null;
  const toolbar=<div className="flex flex-wrap items-center gap-1 text-xs text-slate-200">
    <button type="button" className="min-h-11 rounded-lg bg-teal-900 px-3" onClick={()=>pause(!paused)}>{paused?'Play guide':'Pause guide'}</button>
    <select className="min-h-11 rounded-lg bg-slate-800 px-2" aria-label="Guide speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
      {[0.5,1,1.5].map(n=><option key={n} value={n}>{n}×</option>)}
    </select>
    <button type="button" className="min-h-11 rounded-lg px-2 aria-pressed:bg-slate-700" aria-pressed={loop} onClick={()=>setLoop(!loop)}>Loop</button>
    {(clip || demos[exerciseId]) && <button type="button" className="min-h-11 rounded-lg px-2 aria-pressed:bg-slate-700" aria-pressed={angles} onClick={()=>setAngles(!angles)}>{clip ? (hasAnatomyGuide(exerciseId) ? 'Angles / stick guide' : 'Angles') : 'Stick guide'}</button>}
    {camera && <button type="button" className="min-h-11 px-2" onClick={()=>hide(!hidden)}>{hidden?'Show guide':'Hide guide'}</button>}
  </div>;
  const legacy = clip ?
    <Playback progress={progress} clip={clip} active={visible&&!paused&&!collapsed} speed={speed} loop={loop} angles={angles} done={stopPlayback}/> :
    <StickFigure id={exerciseId} title={title} active={visible&&!paused&&!collapsed}/>;
  const content=<>
    <button type="button" disabled={!camera} aria-label={collapsed?'Show guide':compact?'Expand guide':camera?'Minimize guide':'Motion demonstration'}
      className={camera?`absolute z-10 touch-none rounded-xl border border-white/25 bg-slate-950/80 shadow-md ${corner.top||countdown?'top-2':focus?'bottom-24':'bottom-2'} ${corner.right?'right-2':'left-2'} ${collapsed?'h-11 w-14 text-xs text-white':compact?'aspect-square w-1/4 max-w-32':'aspect-square w-1/2 max-w-48'}`:hasAnatomyGuide(exerciseId)?'block h-56 w-full rounded-xl bg-slate-950 sm:h-64':'block h-48 w-full rounded-xl bg-slate-950'}
      onPointerDown={e=>{drag.current=[e.clientX,e.clientY];delete e.currentTarget.dataset.moved;e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerCancel={()=>{drag.current=null}} onPointerUp={endDrag}
      onClick={e=>{
        if(e.currentTarget.dataset.moved && e.detail) return;
        if(tap.current){clearTimeout(tap.current);tap.current=null;hide(!hidden);return}
        if(hidden){hide(false);return}
        if(!e.detail){expand(!large);return}
        tap.current=setTimeout(()=>{tap.current=null;expand(!large)},280);
      }}>
      {collapsed && 'Guide'}
      <span className={collapsed?'hidden':'block h-full w-full'}>
        {angles ? legacy :
          <AnatomyGuide id={exerciseId} title={title} active={visible&&!paused&&!collapsed} speed={speed} loop={loop} done={stopPlayback}
            fallback={legacy}/>}
      </span>
    </button>
    {camera ? controls && createPortal(toolbar,controls) : toolbar}
  </>;
  return camera ? content : createPortal(content,slot!);
}
