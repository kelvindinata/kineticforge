// @vitest-environment node
import { EXERCISES } from './exercises';
import { clips, pose } from '../engines/motionRig';
import { muscleRegions } from '../engines/muscleRegions';
import { describe,expect,it } from 'vitest';
import { vi } from 'vitest';
import { type Entry,toExercise } from './catalog';
import { exerciseFocus,pickWarmupAndCooldown } from './routines';
import { parseVoiceCommand } from '../adapters/voiceCommands';
import { createDefaultPlanState,resolveDayPlan } from '../engines/planEngine';

const {readFileSync}=await vi.importActual<{readFileSync:(path:string)=>Uint8Array}>('node:fs');
const {gunzipSync}=await vi.importActual<{gunzipSync:(data:Uint8Array)=>{toString():string}}>('node:zlib');
const rows:Entry[]=JSON.parse(gunzipSync(readFileSync('public/catalog-7455.bin')).toString());

describe('Exercise library and guided training',()=>{
  const data:Entry[]=rows;
  const catalog=data.map(toExercise);
  it('accounts for all catalog and curated targets without guessing',()=>{
    const results=catalog.map(muscleRegions);
    expect(results.filter(m=>m.cardio)).toHaveLength(29);
    expect([...new Set(results.filter(m=>!m.primary.length&&!m.cardio).map(m=>m.target))].sort())
      .toEqual(['levator scapulae','serratus anterior','spine']);
    expect(EXERCISES.map(muscleRegions).every(m=>m.cardio||m.primary.length)).toBe(true);
    expect(muscleRegions({id:'custom'}).primary).toEqual([]);
    expect(muscleRegions({id:'test',library:{...catalog[0].library!,target:'pectorals',
      secondary_muscles:['chest','deltoids','delts','spine']}})).toMatchObject({
        primary:['chest'],secondary:['shoulders'],unmapped:['spine']});
  });
  it('keeps each approved rig in frame with rigid limbs and smooth returns',()=>{
    const ids=new Set([...catalog,...EXERCISES].map(e=>e.id));
    expect(clips.size).toBe(38);
    for(const [id,clip] of clips){
      expect(ids.has(id),id).toBe(true);
      expect(pose(clip,0)).toEqual(pose(clip,1));
      expect(pose(clip,0)).not.toEqual(pose(clip,.5));
      for(const phase of [0,.125,.25,.375,.5,.75]){
        const p=pose(clip,phase);
        for(const {ankle,knee,hip,shoulder,elbow,wrist} of [p.left,p.right]){
          expect([ankle,knee,hip,shoulder,elbow,wrist,p.head,p.neck].flat()
            .every(n=>n>0 && n<180),id).toBe(true);
          const length=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1]);
          expect(length(hip,knee),id).toBeCloseTo(30);
          expect(length(knee,ankle),id).toBeCloseTo(30);
          expect(length(shoulder,elbow),id).toBeCloseTo(22);
          expect(length(elbow,wrist),id).toBeCloseTo(22);
          if(clip.gear==='rail') expect(wrist[1]).toBe(20);
          if(['squat','goblet','rack','hinge','row'].includes(clip.move)) expect(ankle[1]).toBe(162);
        }
      }
    }
  });
  it('retains unique stable IDs, English steps and no media or automatic scoring',()=>{
    expect(new Set(catalog.map(e=>e.id)).size).toBe(1324);
    expect(data.every(e=>e.id.startsWith('ext_') && e.steps.length && e.text && !('image' in e) && !('gif_url' in e))).toBe(true);
    expect(catalog.every(e=>!e.formScoringEnabled && e.difficulty===null)).toBe(true);
  });
  it('separates the four equipment tiers',()=>{
    expect(['Minimal home','Standard home','Heavy home gym','Gym / specialty'].map(t=>catalog.filter(e=>e.library?.tier===t).length)).toEqual([325,460,215,324]);
    expect(catalog.filter(e=>e.library?.equipment==='cable').every(e=>!e.library?.verified)).toBe(true);
  });
  it('matches the scheduled body region and standalone exercises',()=>{
    const plan=createDefaultPlanState();
    expect(resolveDayPlan(plan,'2026-12-07',[]).warmUp[0].id).toBe('wu_march_jacks');
    expect(resolveDayPlan(plan,'2026-12-08',[]).warmUp[0].id).toBe('wu_arm_circles');
    expect(exerciseFocus(catalog.find(e=>e.library?.body_part==='upper legs')!)).toBe('lower');
  });
  it.each(['upper','lower','cardio_hiit','full_body'] as const)('rotates %s without changing warm-up',focus=>{
    const first=pickWarmupAndCooldown(focus);
    const second=pickWarmupAndCooldown(focus,1);
    expect(first.warmUp).toEqual(second.warmUp);
    expect(first.cooldown).not.toEqual(second.cooldown);
    const longer=pickWarmupAndCooldown(focus,1,true).cooldown;
    expect(longer.length).toBeGreaterThan(second.cooldown.length);
    expect(new Set(longer.map(step=>step.id)).size).toBe(longer.length);
  });
  it('recognizes bilingual navigation commands and prevents mid-set skips',()=>{
    const idle={isSetRunning:false,isSetPaused:false,hasPendingSet:false};
    expect(parseVoiceCommand('ulangi instruksi',idle)).toBe('repeat');
    expect(parseVoiceCommand('skip rest',idle)).toBe('skipRest');
    expect(parseVoiceCommand('latihan berikutnya',idle)).toBe('next');
    expect(parseVoiceCommand('next exercise',{...idle,isSetRunning:true})).toBeNull();
  });
});