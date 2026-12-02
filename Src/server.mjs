import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { flatten,select,parseId,signature } from './matcher.mjs';
import { externalSearch,localizedMetadata,mergeStreams } from './sources.mjs';
import { torbox,validKind } from './torbox.mjs';
const eq=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
export function makeServer({key,secret,base,ttl=60,api=torbox(key),metadata=async(type,id)=>{const r=await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${id}.json`,{signal:AbortSignal.timeout(5000)});return r.ok?(await r.json()).meta:null;},config={},sources=externalSearch,tmdbToken=process.env.TMDB_READ_TOKEN}){
  if(!key||!/^[-_a-zA-Z0-9]{32,128}$/.test(secret||''))throw new Error('Impostare TORBOX_API_KEY e ADDON_SECRET (32-128 caratteri URL-safe)');
  const root=new URL(base);if(root.username||root.password||root.search||root.hash||root.pathname!=='/'||(root.protocol!=='https:'&&!(root.protocol==='http:'&&['127.0.0.1','localhost'].includes(root.hostname))))throw new Error('PUBLIC_BASE_URL deve essere una origine HTTPS o localhost HTTP');
  const prefix=`/${secret}`,origin=root.origin;
  const manifest={id:'org.debridflow.personal',version:'1.2.0',name:'DebridFlow | TorBox',description:'Libreria TorBox e archivi aperti, HD o superiore, audio ITA, fallback anime SUB ITA.',resources:[{name:'stream',types:['movie','series'],idPrefixes:['tt']}],types:['movie','series'],catalogs:[],idPrefixes:['tt']};
  let cache=null,expiry=0,pending=null;
  const sourceCache=new Map();
  async function searchExternal(type,id,meta){const k=`${type}:${id}`;const c=sourceCache.get(k);if(c&&Date.now()<c.expiry)return c.promise;const promise=Promise.resolve().then(()=>sources(type,id,meta,config)).catch(()=>[]);sourceCache.set(k,{promise,expiry:Date.now()+ttl*1000});if(sourceCache.size>250)sourceCache.delete(sourceCache.keys().next().value);return promise;}
  async function library(){
    if(cache&&Date.now()<expiry)return cache;
    if(!pending)pending=(async()=>{const kinds=['torrents','usenet','webdl'];const results=await Promise.allSettled(kinds.map(kind=>api.list(kind).then(items=>({kind,items}))));const ok=results.filter(r=>r.status==='fulfilled').map(r=>r.value);if(!ok.length)throw new Error('Libreria non disponibile');cache=flatten(ok);expiry=Date.now()+ttl*1000;return cache;})().finally(()=>pending=null);
    return pending;
  }
  function json(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'*','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(body));}
  return http.createServer(async(req,res)=>{
    try{
      const path=new URL(req.url,'http://localhost').pathname;
      if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Method not allowed'});
      if(path==='/health')return json(res,200,{status:'ok',version:'1.2.0'});
      const segments=path.split('/');if(!eq(segments[1]||'',secret))return json(res,404,{error:'Not found'});
      if(path===`${prefix}/manifest.json`)return json(res,200,manifest);
      const stream=/^\/stream\/(movie|series)\/([^/]+)\.json$/.exec(path.slice(prefix.length));
      if(stream){const [,type,encoded]=stream,id=decodeURIComponent(encoded),parsed=parseId(type,id);if(!parsed)return json(res,200,{streams:[]});
        const [files,rawMeta]=await Promise.all([library().catch(()=>[]),metadata(type,parsed.imdb).catch(()=>null)]);
        const meta=await localizedMetadata(type,parsed.imdb,rawMeta,tmdbToken);
        const extra=await searchExternal(type,id,meta);
        const streams=mergeStreams(select(files,type,id,meta,config),extra,meta,config,id).map(f=>f.url?({name:`${f.source}\n${f.quality}`,description:[f.language,f.filename,f.credit,f.license,f.page].filter(Boolean).join(' • '),url:f.url,behaviorHints:{filename:f.filename,notWebReady:! /\.(mp4|webm)$/i.test(f.filename)}}):({name:`TorBox ${f.cached?'⚡':''}\n${f.quality}`,description:`${f.language} • ${f.size?(f.size/1024**3).toFixed(2)+' GB':'dimensione n.d.'}\n${f.filename}`,url:`${origin}${prefix}/play/${f.kind}/${f.itemId}/${f.fileId}/${signature(secret,f.kind,f.itemId,f.fileId)}`,behaviorHints:{filename:f.filename,notWebReady:! /\.(mp4|webm)$/i.test(f.filename)}}));return json(res,200,{streams});}
      const play=/^\/play\/(torrents|usenet|webdl)\/(\d+)\/(\d+)\/([a-f0-9]{64})$/.exec(path.slice(prefix.length));
      if(play){const [,kind,i,f,sig]=play,item=Number(i),file=Number(f);if(!validKind(kind)||!Number.isSafeInteger(item)||!Number.isSafeInteger(file)||!eq(sig,signature(secret,kind,item,file)))return json(res,404,{error:'Not found'});const url=await api.link(kind,item,file);res.writeHead(307,{Location:url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Access-Control-Allow-Origin':'*'});return res.end();}
      return json(res,404,{error:'Not found'});
    }catch{if(!res.headersSent)json(res,503,{error:'Servizio temporaneamente non disponibile'});else res.end();}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const config=await readFile(new URL('../library.json',import.meta.url),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return {};throw e;});
  const port=Number(process.env.PORT||7000),ttl=Number(process.env.CACHE_SECONDS||60);
  if(!Number.isFinite(ttl)||ttl<5||ttl>600)throw new Error('CACHE_SECONDS: 5-600');
  makeServer({key:process.env.TORBOX_API_KEY,secret:process.env.ADDON_SECRET,base:process.env.PUBLIC_BASE_URL||`http://127.0.0.1:${port}`,ttl,config}).listen(port,'0.0.0.0',()=>console.log(`DebridFlow 1.2 in ascolto sulla porta ${port}`));
}
