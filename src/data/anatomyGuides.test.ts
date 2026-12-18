import { describe,it,expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ANATOMY_GUIDES, anatomyAssetUrls, hasAnatomyGuide } from './anatomyGuides';

describe('reviewed anatomical guide assets',()=>{
  it('contains explicit mappings for the main strength exercises and routine stages',()=>{
    for(const id of ['bodyweight_squat','goblet_squat','db_overhead_press','db_rdl','db_row','pushup','wu_march_jacks','wu_bw_squat_prep','cd_hamstring','cd_cross_shoulder']) expect(hasAnatomyGuide(id),id).toBe(true);
    expect(hasAnatomyGuide('custom-exercise')).toBe(false);
    expect(hasAnatomyGuide('ext_0001')).toBe(false);
  });
  it('has a valid local silent MP4 and WebP poster per registered guide',()=>{
    const urls=anatomyAssetUrls('/kineticforge/');
    expect(new Set(urls).size).toBe(urls.length);
    const entries=Object.values(ANATOMY_GUIDES);
    expect(entries.length).toBeGreaterThanOrEqual(25);
    let total=0;
    for(const url of anatomyAssetUrls('')){
      expect(url).toMatch(/^anatomy-v1\/[a-z0-9_-]+-[0-9a-f]{10}\.(mp4|webp)$/);
      const b=fs.readFileSync(path.join(process.cwd(),'public',url));
      total+=b.length;
      if(url.endsWith('.mp4'))expect(b.subarray(4,8).toString()).toBe('ftyp');
      else expect(b.subarray(8,12).toString()).toBe('WEBP');
    }
    expect(total).toBeLessThan(8*1024*1024);
  });
});
