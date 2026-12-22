import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import worker from '../dist/server/index.js';

const sql=new DatabaseSync(':memory:');
sql.exec(await readFile(new URL('../drizzle/0000_atlas_reviews.sql',import.meta.url),'utf8'));
const DB={prepare(query){
  return {async all(){return {results:sql.prepare(query).all()};}};
}};
const assets=new Map();
const BUCKET={
  async get(key){const body=assets.get(key);return body?{body,size:body.length}:null;},
  async head(key){const data=assets.get(key);return data?{size:data.length}:null;}
};
const request=(path,options)=>worker.fetch(new Request('https://atlas.invalid'+path,options),{DB,BUCKET});
const source={title:'FAA environmental review',url:'https://www.faa.gov/uas/advanced_operations/nepa_and_drones'};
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
const privateSource={title:'Private report',url:'https://chatgpt.com/library?account_id=personal'};
const recent={...update,period:'2027-01',checked:'2027-01-03',kind:'review',summary:'A scoped source review.'};
const insert=sql.prepare('INSERT INTO atlas_reviews (review_key, checked, payload) VALUES (?, ?, ?)');
for(const record of [{...update,sources:[source,privateSource]},recent]){
  insert.run(record.period+'-'+record.kind,record.checked,JSON.stringify(record));
}
for(const route of ['/api/reviews','/api/figure-assets']){
  const result=await request(route,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal(result.status,405,route);
}
const list=(await (await request('/api/reviews')).json()).entries;
assert.deepEqual(list,[recent,update]);
const filename='fig-1.webp';
const full=await readFile(new URL('../assets/images/'+filename,import.meta.url));
assets.set('figures/'+filename,full);
const asset=await request('/images/'+filename+'?full=1');
assert.equal(asset.headers.get('X-Atlas-Asset'),'original');
assert.deepEqual(Buffer.from(await asset.arrayBuffer()),full);
assert.equal((await request('/images/unknown.webp')).status,404);
console.log('Verified catalog counts and image routes, read-only review and image storage access, and full figure readback.');
