// @vitest-environment node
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