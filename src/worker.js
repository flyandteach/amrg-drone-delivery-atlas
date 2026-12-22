const decode64 = encoded => Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
const CACHE_IMAGE = 'public, max-age=604800';
const response = (body,status=200,headers={}) => new Response(body,{status,headers:{
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',...headers
}});
const json = (data,status=200) => response(JSON.stringify(data),status,{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'
});
const isPublicSource = source => !source.url.startsWith('https://chatgpt.com/library');

async function api(req,env,path){
  if(path==='/api/reviews'){
    if(req.method==='HEAD')return json(undefined);
    const results=await env.DB.prepare('SELECT payload FROM atlas_reviews ORDER BY checked DESC, review_key DESC LIMIT 120').all();
    const entries=results.results.map(row=>{
      const entry=JSON.parse(row.payload);
      entry.sources=entry.sources.filter(isPublicSource);
      return entry;
    });
    return json({entries});
  }
  return json({error:'Route unavailable'},404);
}

export default {
  async fetch(req,env){
    const url=new URL(req.url);
    const path=url.pathname;
    try{
      if(req.method!=='GET'&&req.method!=='HEAD')return response('Method not allowed',405,{Allow:'GET, HEAD'});
      if(path.startsWith('/api/'))return await api(req,env,path);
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
