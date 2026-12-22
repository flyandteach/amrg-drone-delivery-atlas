import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import worker from '../dist/server/index.js';

const sql=new DatabaseSync(':memory:');
sql.exec(await readFile(new URL('../drizzle/0000_atlas_reviews.sql',import.meta.url),'utf8'));
const DB={prepare(query){
  const stmt=sql.prepare(query);
  let bindings=[];
  const item={
    bind(...items){bindings=items;return item;},
    async run(){return stmt.run(...bindings);},
    async first(){return stmt.get(...bindings);},
    async all(){return {results:stmt.all(...bindings)};}
  };
  return item;
}};
const assets=new Map();
const BUCKET={
  async put(key,value){assets.set(key,value);},
  async get(key){const body=assets.get(key);return body?{body,size:body.length}:null;},
  async head(key){const data=assets.get(key);return data?{size:data.length}:null;}
};
const request=(path,options)=>worker.fetch(new Request('https://atlas.invalid'+path,options),{DB,BUCKET});
const source={title:'FAA environmental review',url:'https://www.faa.gov/uas/advanced_operations/nepa_and_drones'};
const headers={'X-Atlas-Write':'monthly-review','Content-Type':'application/json'};
const update={period:'2026-12',checked:'2026-12-22',kind:'publication',summary:'Initial edition for test.',sources:[source],changes:[]};
assert.equal((await request('/')).status,200);
const data=await (await request('/atlas.json')).json();
assert.equal(data.sites.length,171);
assert.equal(new Set(data.sites.map(s=>s.state)).size,21);
assert.equal(data.exhibits.length,64);
assert.equal(new Set(data.exhibits.flatMap(e=>e.sites)).size,61);
for(const route of ['/app.js','/styles.css','/images/amrg-mark.webp','/images/hero.webp',...data.sites.map(s=>s.image),...data.exhibits.map(f=>f.image)]){
  assert.equal((await request(route,{method:'HEAD'})).status,200,route);
}
assert.deepEqual(await (await request('/api/reviews')).json(),{entries:[]});
const post=(item,head=headers)=>request('/api/reviews',{method:'POST',headers:head,body:JSON.stringify(item)});
assert.equal((await post(update,{})).status,403);
assert.equal((await post(update,{...headers,Origin:'https://other.invalid'})).status,403);
assert.equal((await post({...update,sources:[{title:'Unsafe',url:'javascript:alert(0)'}]})).status,422);
assert.equal((await post(update)).status,200);
assert.equal((await post(update)).status,200);
const recent={...update,period:'2027-01',checked:'2027-01-03',kind:'review',summary:'A scoped source review.',changes:[
  {id:'STX6',action:'update',detail:{Milestone:'Updated illustrative test only.'},sources:[source],summary:'Test update.'}
]};
const receipt=await (await post(recent)).json();
assert.equal(receipt.entry.changes[0].id,'STX6');
const list=(await (await request('/api/reviews')).json()).entries;
assert.equal(list.length,2);
assert.equal(list[0].checked,'2027-01-03');
const filename='fig-1.webp';
const full=await readFile(new URL('../assets/images/'+filename,import.meta.url));
const assetWrite=await request('/api/figure-assets',{method:'POST',headers,body:JSON.stringify([{name:filename,base64:full.toString('base64')}])});
assert.equal(assetWrite.status,200);
const asset=await request('/images/'+filename+'?full=1');
assert.equal(asset.headers.get('X-Atlas-Asset'),'original');
assert.deepEqual(Buffer.from(await asset.arrayBuffer()),full);
assert.equal((await request('/images/unknown.webp')).status,404);
console.log('Verified catalog counts and image routes, private update request handling, idempotent monthly writes, and full figure readback.');
