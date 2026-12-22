import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';

const handler=(await import('../dist/server/index.js')).default;
const DB={prepare(){return {async all(){return {results:[]}}}}};
const BUCKET={
  async get(key){
    const file=await readFile(new URL('../assets/images/'+key.split('/').pop(),import.meta.url)).catch(()=>null);
    return file ? {body:file,size:file.length} : null;
  }
};
const server=createServer(async (req,res)=>{
  try{
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
    const reply=await handler.fetch(new Request('http://localhost'+req.url,{method:req.method}),{DB,BUCKET});
    res.writeHead(reply.status,Object.fromEntries(reply.headers));
    if(reply.body)Readable.fromWeb(reply.body).pipe(res);else res.end();
  }catch{res.writeHead(500);res.end();}
});
server.listen(Number(process.env.PORT||5173),'0.0.0.0',()=>{
  process.stdout.write('Atlas preview listening on '+server.address().port+'\n');
});
