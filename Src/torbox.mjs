const kinds={torrents:'torrent_id',usenet:'usenet_id',webdl:'web_id'};
export const validKind = k=>Object.hasOwn(kinds,k);
export function torbox(key,fetcher=fetch){
  const root='https://api.torbox.app/v1/api/';
  async function get(path,params={},link=false){
    const url=new URL(path,root); for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
    if(link) url.searchParams.set('token',key);
    const r=await fetcher(url,{headers:link?{}:{Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(10000),redirect:'error'});
    if(!r.ok)throw new Error(`TorBox HTTP ${r.status}`);
    const data=await r.json(); if(data.success!==true)throw new Error('TorBox API error'); return data.data;
  }
  async function list(kind){
    if(!validKind(kind))throw new Error('Invalid kind'); const items=[];
    for(let offset=0;offset<10000;offset+=100){
      const page=await get(`${kind}/mylist`,{offset,limit:100});
      if(!Array.isArray(page))throw new Error('Invalid TorBox response');items.push(...page);if(page.length<100)break;
    }return items;
  }
  async function link(kind,item,file){
    if(!validKind(kind))throw new Error('Invalid kind');const result=await get(`${kind}/requestdl`,{[kinds[kind]]:item,file_id:file},true);
    if(typeof result!=='string')throw new Error('Invalid TorBox link'); const u=new URL(result);
    if(u.protocol!=='https:'||u.username||u.password)throw new Error('Invalid CDN URL');return u.href;
  }
  return {list,link};
}
