import { createHmac } from 'node:crypto';
export const video = /\.(mkv|mp4|m4v|avi|webm|mov|ts)$/i;
const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const base = s => String(s || '').split(/[\\/]/).pop();
const has = (s,t) => (` ${norm(s)} `).includes(` ${norm(t)} `);
export function parseId(type,id){
  const m = (type === 'movie' ? /^(tt\d{7,12})$/ : type === 'series' ? /^(tt\d{7,12}):(\d{1,3}):(\d{1,4})$/ : /(?!) /).exec(id);
  return m ? {imdb:m[1],season:m[2]===undefined?null:Number(m[2]),episode:m[3]===undefined?null:Number(m[3])}:null;
}
export function ready(item){
  return item.download_present !== false && (item.download_finished === true || item.download_state === 'cached' || (item.download_present === true && Number(item.progress) === 1));
}
export function flatten(groups){
  return groups.flatMap(({kind,items})=>items.filter(ready).flatMap(item=>{
    if (!Number.isSafeInteger(item.id) || !Array.isArray(item.files)) return [];
    return item.files.filter(f=>Number.isSafeInteger(f.id)&&video.test(f.name||f.short_name||'')&&!/\b(sample|trailer|featurette|extras?)\b/i.test(norm(f.name||f.short_name))).map(f=>({kind,itemId:item.id,fileId:f.id,filename:base(f.name||f.short_name),path:f.name||f.short_name,release:item.name||'',size:Number(f.size)||0,hash:f.md5||null,cached:item.download_state==='cached'||item.cached===true}));
  }));
}
export function describe(f){
  const n=norm(`${f.filename} ${f.release}`);
  const ita=/\b(ita|italian|italiano|italiana)\b/.test(n);
  const multi=/\b(multi|dual|multiaudio)\b/.test(n);
  const eng=/\b(eng|english|inglese)\b/.test(n);
  const language=ita?(multi||eng?'ITA / MULTI':'ITA'):multi?'MULTI ?':eng?'ENG':'Lingua non verificata';
  const quality=/\b(2160p|4k|uhd)\b/.test(n)?'4K':/\b1080[pi]\b/.test(n)?'1080p':/\b720p\b/.test(n)?'720p':/\b480p\b/.test(n)?'480p':'Qualità n.d.';
  return {language,quality,italian:ita,rank:ita?3:multi?2:eng?0:1};
}
function episodeMatch(name,season,episode){
  const n=String(name).toLowerCase();
  const ranges=[...n.matchAll(/\bs(\d{1,3})[ ._-]*e(\d{1,4})(?:(?:[ ._-]*e|[-])\d{1,4})*/g)];
  if(ranges.length) return ranges.some(m=>Number(m[1])===season&&Number(m[2])===episode);
  return [...n.matchAll(/\b(\d{1,3})x(\d{1,4})\b/g)].some(m=>Number(m[1])===season&&Number(m[2])===episode);
}
export function select(files,type,id,meta,config={}){
  const p=parseId(type,id); if(!p) return [];
  const mapped=config.items?.[id];
  const titles=[meta?.name,meta?.originalName,...(config.aliases?.[p.imdb]||[])].filter(x=>typeof x==='string'&&norm(x).length>1);
  const year=String(meta?.year||meta?.releaseInfo||'').match(/\b(18|19|20)\d{2}\b/)?.[0];
  const chosen=files.filter(f=>{
    if(Array.isArray(mapped)) return mapped.some(x=>x.kind===f.kind&&x.itemId===f.itemId&&x.fileId===f.fileId);
    const titleMatch=titles.some(t=>has(f.filename,t)||has(f.release,t));
    const imdbMatch=has(`${f.filename} ${f.release}`,p.imdb);
    if(type==='movie') return (imdbMatch||(titleMatch&&year&&has(`${f.filename} ${f.release}`,year)))&&!/\bs\d{1,3}e\d{1,4}\b/i.test(f.filename);
    return (imdbMatch||titleMatch)&&episodeMatch(f.filename,p.season,p.episode);
  }).map(f=>({...f,...describe(f)}));
  // Apply global language/quality rules only after all sources have returned.
  return chosen;
}
export const signature=(secret,kind,item,file)=>createHmac('sha256',secret).update(`${kind}:${item}:${file}`).digest('hex');
