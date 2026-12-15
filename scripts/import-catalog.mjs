import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const commit='7455efae41b330c265e7cd4b78dfa848e7ce5ebd';
const source=process.argv[2] ? readFileSync(process.argv[2]) :
  Buffer.from(await (await fetch('https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/'+commit+'/data/exercises.json')).arrayBuffer());
assert.equal(createHash('sha256').update(source).digest('hex'),'656634224b8977b99a6d765470ee123260d4979715eaa4e7c0b7c8bb0d79f93d');
const catalog=JSON.parse(source).map(({id,name,category,body_part,equipment,target,secondary_muscles,instructions,instruction_steps})=>({
  id:'ext_'+id,name,category,body_part,equipment,target,secondary_muscles,text:instructions.en,steps:instruction_steps.en
}));
assert.equal(new Set(catalog.map(x=>x.id)).size,1324);
writeFileSync('public/catalog-7455.bin',gzipSync(JSON.stringify(catalog),{level:9}));