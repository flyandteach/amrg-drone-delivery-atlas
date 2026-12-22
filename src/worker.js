const decode64 = encoded => Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
const CACHE_IMAGE = 'public, max-age=604800';
const DATES = /^\d{4}-\d{2}-\d{2}$/;
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const SITE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,29}$/;
const FIELDS = ['Milestone','Facility and zoning','Zoning','Vicinity','¼-mile housing','Community and approvals','FAA noise','Reference point'];
const US_STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));

const response = (body,status=200,headers={}) => new Response(body,{status,headers:{
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',...headers
}});
const json = (data,status=200) => response(JSON.stringify(data),status,{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'
});
const readable = (value,max) => typeof value==='string'&&value.trim().length>0&&value.length<=max;
const validDate = date => typeof date==='string'&&DATES.test(date)&&
  Number.isFinite(Date.parse(date))&&new Date(Date.parse(date)).toISOString().slice(0,10)===date;

function sourcesValid(sources,minimum=0){
  return Array.isArray(sources)&&sources.length>=minimum&&sources.length<=35&&sources.every(s=>{
    if(!s||!readable(s.title,250)||!readable(s.url,1800))return false;
    try{const url=new URL(s.url);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password;}
    catch{return false;}
  });
}

function changeValid(change){
  if(!change||!SITE_ID.test(change.id||'')||!['add','update'].includes(change.action)||
    !readable(change.summary,1600)||!sourcesValid(change.sources,1))return false;
  const standard=['title','operator','location','category'];
  if(standard.some(field=>change[field]!==undefined&&!readable(change[field],200)))return false;
  if(change.state!==undefined&&!US_STATES.has(change.state))return false;
  if(change.housing!==undefined&&!['Inside','Outside','Unresolved'].includes(change.housing))return false;
  if(change.detail!==undefined&&(!change.detail||typeof change.detail!=='object'||Array.isArray(change.detail)||
    Object.entries(change.detail).some(([key,value])=>!FIELDS.includes(key)||!readable(value,2100))))return false;
  if(change.action==='add'&&(!standard.every(field=>readable(change[field],200))||
    !US_STATES.has(change.state)||!change.housing||!change.detail?.Milestone))return false;
  return true;
}

function reviewValid(item){
  return !!(item&&PERIOD.test(item.period||'')&&validDate(item.checked)&&item.checked.startsWith(item.period)&&
    ['review','publication'].includes(item.kind)&&readable(item.summary,2500)&&sourcesValid(item.sources,1)&&
    Array.isArray(item.changes)&&item.changes.length<=35&&
    new Set(item.changes.map(c=>c?.id)).size===item.changes.length&&item.changes.every(changeValid)&&
    (item.kind!=='publication'||item.changes.length===0));
}

function allowWriter(req){
  // This endpoint is deployed only behind the owner-private Sites dispatch.
  // Require an explicit write header and block cross-origin browser requests.
  return req.headers.get('X-Atlas-Write')==='monthly-review' &&
    (!req.headers.get('Origin')||req.headers.get('Origin')===new URL(req.url).origin);
}

async function api(req,env,path){
  if(path==='/api/reviews'&&req.method==='GET'){
    const results=await env.DB.prepare('SELECT payload FROM atlas_reviews ORDER BY checked DESC, review_key DESC LIMIT 120').all();
    return json({entries:results.results.map(row=>JSON.parse(row.payload))});
  }
  if(path==='/api/reviews'&&req.method==='POST'){
    if(!allowWriter(req))return json({error:'Write access required'},403);
    const raw=await req.text();
    if(raw.length>220000)return json({error:'Review payload too large'},413);
    let item;
    try{item=JSON.parse(raw);}catch{return json({error:'Invalid JSON'},400);}
    if(!reviewValid(item))return json({error:'Review evidence or format is invalid'},422);
    const key=item.period+'-'+item.kind;
    await env.DB.prepare(
      'INSERT INTO atlas_reviews (review_key, checked, payload) VALUES (?, ?, ?) ON CONFLICT(review_key) DO UPDATE SET checked=excluded.checked, payload=excluded.payload WHERE excluded.checked >= atlas_reviews.checked'
    ).bind(key,item.checked,JSON.stringify(item)).run();
    const row=await env.DB.prepare('SELECT payload FROM atlas_reviews WHERE review_key = ?').bind(key).first();
    return json({key,entry:JSON.parse(row.payload)});
  }
  if(path==='/api/figure-assets'&&req.method==='POST'){
    if(!allowWriter(req))return json({error:'Write access required'},403);
    const raw=await req.text();
    if(raw.length>1900000)return json({error:'Asset batch too large'},413);
    let items;
    try{items=JSON.parse(raw);}catch{return json({error:'Invalid JSON'},400);}
    if(!Array.isArray(items)||items.length===0||items.length>24)return json({error:'Invalid batch'},422);
    const uploads=[];
    for(const item of items){
      if(!item||typeof item.name!=='string'||!Object.hasOwn(IMAGES,'/images/'+item.name)||typeof item.base64!=='string')
        return json({error:'Asset is outside the atlas catalog'},422);
      try{
        const bytes=decode64(item.base64);
        if(bytes.length>200000||bytes.length<100)throw new Error('Image size');
        const signature=String.fromCharCode(...bytes.slice(0,12));
        if(!signature.startsWith('RIFF')||!signature.endsWith('WEBP'))throw new Error('Image type');
        uploads.push({name:item.name,bytes});
      }catch{return json({error:'Invalid atlas image'},422);}
    }
    await Promise.all(uploads.map(({name,bytes})=>env.BUCKET.put('figures/'+name,bytes)));
    return json({stored:uploads.map(({name})=>name)});
  }
  return json({error:'Route unavailable'},404);
}

export default {
  async fetch(req,env){
    const url=new URL(req.url);
    const path=url.pathname;
    try{
      if(path.startsWith('/api/'))return await api(req,env,path);
      if(req.method!=='GET'&&req.method!=='HEAD')return response('Method not allowed',405,{Allow:'GET, HEAD'});
      if(Object.hasOwn(PAGES,path)){
        const [content,type]=PAGES[path];
        return response(req.method==='HEAD'?null:content,200,{'Content-Type':type,'Cache-Control':'public, max-age=300'});
      }
      if(Object.hasOwn(IMAGES,path)){
        const headers={'Content-Type':'image/webp','Cache-Control':CACHE_IMAGE};
        if(url.searchParams.get('full')==='1'&&env.BUCKET){
          const item=req.method==='HEAD'?await env.BUCKET.head('figures/'+path.slice(8)):await env.BUCKET.get('figures/'+path.slice(8));
          if(item)return response(req.method==='HEAD'?null:item.body,200,{...headers,'Content-Length':String(item.size),'X-Atlas-Asset':'original'});
        }
        return response(req.method==='HEAD'?null:decode64(IMAGES[path]),200,{
          ...headers,'X-Atlas-Asset':'screen',
          ...(url.searchParams.has('full')?{'Cache-Control':'no-store'}:{})
        });
      }
      return response('Not found',404,{'Content-Type':'text/plain; charset=utf-8'});
    }catch{
      return json({error:'Atlas storage is temporarily unavailable'},503);
    }
  }
};
