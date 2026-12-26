import { MuscleMap } from './MuscleMap';
import { ExerciseVideoGuide } from './train/ExerciseVideoGuide';
import { hasVideoGuide } from '../data/videoGuides';
import { useRef, useState } from 'react';
import { BUILT_IN_TOOLS } from '../data/equipment';
import { getAllAvailableExercises } from '../engines/planEngine';
import { useAppStore } from '../state/useAppStore';
import { imported } from '../data/catalog';

const field='min-h-11 min-w-0 rounded-xl border border-white/15 bg-slate-800 px-3 text-sm text-white';
const gearName=(id:string)=>BUILT_IN_TOOLS.find(t=>t.id===id)?.name ?? id;
export function Library({choose, action, disabled=false}:{choose:(id:string)=>void;action:string;disabled?:boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  const {state:{plan}}=useAppStore();
  const [query,search]=useState('');
  const [body,region]=useState('');
  const [gear,equipment]=useState('');
  const [tier,level]=useState('');
  const [mine,filter]=useState(plan.inventoryConfigured ?? false);
  const [limit,more]=useState(24);
  const [open,setOpen]=useState(false);
  const [expandedId,setExpandedId]=useState<string|null>(null);
  const catalog=open?getAllAvailableExercises(plan):[];
  const matches=catalog.filter(ex=>{
    const l=ex.library;
    return (!mine || (l?.verified!==false && ex.requiredToolIds.every(t=>plan.ownedToolIds.includes(t)) && !plan.excludedExerciseIds.includes(ex.id))) &&
      (!tier || tier===l?.tier) && (!body || body===l?.body_part) && (!gear || gear===l?.equipment) &&
      [ex.name,l?.target,l?.secondary_muscles.join(' '),l?.equipment].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  return <>
    <button type="button" disabled={disabled} className="mb-2 min-h-11 w-full rounded-xl border border-teal-400/40 bg-teal-400/10 px-3 text-sm font-semibold text-teal-200 disabled:opacity-40"
      onClick={()=>{setOpen(true);filter(plan.inventoryConfigured??false);dialog.current?.showModal()}}>Exercise Library</button>
    <dialog ref={dialog} onClose={()=>setOpen(false)} className="m-auto max-h-[90dvh] w-[94vw] max-w-xl rounded-2xl border border-white/10 bg-[#111827] px-4 pb-4 text-slate-100 backdrop:bg-black/75">
      <div className="sticky top-0 z-10 bg-[#111827] py-2">
        <div className="flex items-center justify-between"><h2 className="font-bold">Exercise Library</h2><button className="min-h-11 px-2 text-amber-300" onClick={()=>dialog.current?.close()}>Close</button></div>
        <input type="search" className={field+' w-full'} aria-label="Search library" placeholder="Exercise, muscle or equipment" value={query} onChange={e=>{search(e.target.value);more(24)}}/>
        <div className="mt-2 grid grid-cols-3 gap-1">
          {([['body_part','Body',body,region],['equipment','Gear',gear,equipment],['tier','Setup',tier,level]] as const).map(([key,label,v,set])=>
            <select key={key} aria-label={label} className={field+' px-1'} value={v} onChange={e=>set(e.target.value)}><option value="">{label}</option>
              {open&&Array.from(new Set(imported.map(ex=>ex.library![key]))).sort().map(x=><option key={x}>{x}</option>)}</select>)}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" checked={mine} onChange={e=>filter(e.target.checked)}/>My equipment only <span className="ml-auto text-teal-200">{matches.length} {matches.length===1?'result':'results'}</span></label>
      </div>
      {!imported.length&&<p>Extended catalog unavailable. Reconnect and reload.</p>}
      {!matches.length&&<p>Clear a filter or turn off My equipment only to see more.</p>}
      {matches.slice(0,limit).map(ex=><details key={ex.id} className="border-t border-white/10 py-3"
        onToggle={e=>{if(e.currentTarget.open) setExpandedId(ex.id); else if(expandedId===ex.id) setExpandedId(null);}}>
        <summary className="cursor-pointer text-sm font-semibold capitalize"><MuscleMap exercise={ex} small/>{ex.name}
          <span className="mt-1 block text-xs font-normal text-slate-400">{ex.library ? [ex.library.target,ex.library.equipment,ex.library.tier].join(' · ') : ex.formScoringEnabled?'Pose AI':'Manual'}</span>
        </summary>
        {expandedId===ex.id && hasVideoGuide(ex.id) && (
          <div className="my-2 aspect-video w-full overflow-hidden rounded-lg bg-slate-950">
            <ExerciseVideoGuide id={ex.id} title={ex.name} active fallback={<MuscleMap exercise={ex} />} />
          </div>
        )}
        <p className="my-2 text-xs text-teal-200">{ex.difficulty??'Unrated'} · {ex.requiredToolIds.map(gearName).join(', ') || ex.library?.equipment || 'No gear'}</p>
        {ex.library&&!ex.library.verified&&<p className="text-xs text-amber-300">Check equipment and setup before training.</p>}
        <ol className="list-decimal space-y-2 pl-5 text-sm">{ex.cues.map((cue,i)=><li key={i}>{cue}</li>)}</ol>
        <button className="mt-3 min-h-11 w-full rounded-lg bg-amber-400 font-bold text-slate-950" onClick={()=>{choose(ex.id);dialog.current?.close()}}>{action}</button>
      </details>)}
      {matches.length>limit&&<button className={field} onClick={()=>more(limit+24)}>Show more</button>}
    </dialog>
  </>;
}

export function Equipment(){
  const {state:{plan},updatePlan}=useAppStore();
  return <details className="my-3 rounded-xl border border-white/10 bg-[#111827] p-3 text-sm">
    <summary className="cursor-pointer py-2 font-semibold text-teal-200">My Equipment · {plan.ownedToolIds.length} selected</summary>
    <p className="text-xs text-slate-300">Select gear to filter the library. Add quantities, weights in kg or band resistance levels.</p>
    {BUILT_IN_TOOLS.map(({id,name})=>{
      const owned=plan.ownedToolIds.includes(id);
      const info=plan.gearDetails?.[id];
      return <div key={id}><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={owned} onChange={()=>updatePlan(p=>({...p,inventoryConfigured:true,ownedToolIds:owned?p.ownedToolIds.filter(t=>t!==id):[...p.ownedToolIds,id]}))}/>{name}</label>
        {owned&&<div className="flex gap-2">
          <input key={'qty'+info?.quantity} type="number" min="1" aria-label={name+' quantity'} className={field+' w-20'} defaultValue={info?.quantity??1} onBlur={e=>{const quantity=Math.max(1,Math.floor(Number(e.target.value)||1));updatePlan(p=>({...p,gearDetails:{...p.gearDetails,[id]:{...info,quantity}}}))}}/>
          {['adjustable_dumbbells','kettlebell','barbell','resistance_bands'].includes(id)&&<input className={field+' flex-1'} aria-label={name+' options'} placeholder={id==='resistance_bands'?'Light, medium':'kg e.g. 5, 10, 15'} defaultValue={info?.options} onBlur={e=>{const options=e.target.value.trim();updatePlan(p=>({...p,gearDetails:{...p.gearDetails,[id]:{...info,options}}}))}}/>}
        </div>}
      </div>
    })}
  </details>
}