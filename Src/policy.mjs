// Strict eligibility based on declared metadata or explicit filename tags, not media probing.
const arr=v=>Array.isArray(v)?v:v==null?[]:[v];
const normalize=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const langMap={it:'it',ita:'it',italian:'it',italiano:'it',italiana:'it',ja:'ja',jpn:'ja',jap:'ja',japanese:'ja',giapponese:'ja',en:'en',eng:'en',english:'en',inglese:'en',zh:'zh',chi:'zh',zho:'zh',chn:'zh',chinese:'zh',cinese:'zh',ko:'ko',kor:'ko',korean:'ko',coreano:'ko'};
const langCodes=v=>arr(v).flatMap(x=>String(x).split(/[,;/+\s]+/)).map(x=>langMap[normalize(x)]).filter(Boolean);
const langToken='(?:ita(?:lian[oa]?)?|it|jpn|jap|ja|japanese|giapponese|eng|en|english|inglese|chi|zho|chn|zh|chinese|cinese|kor|ko|korean|coreano)';
const subTag='(?:sub(?:s|bed|title[s]?|titled)?|sottotitol[io]|hardsub|softsub)';
const subForward=new RegExp(`\\b${subTag}\\s+(${langToken})\\b`,'gi');
const subReverse=new RegExp(`\\b(${langToken})\\s+${subTag}\\b`,'gi');
export const qualityRank=q=>({'8K':4320,'4K':2160,'1440p':1440,'1080p':1080,'720p':720})[q]||0;
function qualityOf(value){const n=normalize(value);if(/\b(4320p?|8k)\b/.test(n))return '8K';if(/\b(2160p?|4k|uhd)\b/.test(n))return '4K';if(/\b(1440p?|qhd)\b/.test(n))return '1440p';if(/\b1080p?\b/.test(n))return '1080p';if(/\b720p?\b/.test(n))return '720p';return null;}
export function inspect(f){
  const name=String(f.filename||'').replace(/\.[a-z0-9]{2,5}$/i,'');
  const release=String(f.release||'').replace(/\.(mkv|mp4|m4v|avi|webm|mov|ts)$/i,'');
  const n=normalize(`${name} ${release}`);
  const subs=[];
  // Mask subtitle labels before detecting audio. Do not equate MULTI with ITA.
  const mask=(_,a)=>{subs.push(...langCodes(a));return ' ';};
  const audioText=[name,release].map(v=>normalize(v).replace(subForward,mask).replace(subReverse,mask)).join(' ');
  const rawAudio=langCodes(audioText.replace(/\b(?:it|ja|en|zh|ko)\b/g,' ')), declared=langCodes(f.audioLanguages??f.declaredLanguage);
  const audio=[...new Set(declared.length?declared:rawAudio)];
  const subtitles=[...new Set([...subs,...langCodes(f.subtitleLanguages)])];
  const poor=/\b(?:cam|camrip|hdcam|hdts|hdtc|telesync|telecine|ts|tc|tsrip|tcrip|workprint|wp|scr|screener|dvdscr|dvdscreener|dvdrip|dvd rip|r5|vhs|vhsrip|240p|360p|480p|540p|576p|1080i)\b/.test(n);
  const quality=(f.declaredQuality!=null?qualityOf(f.declaredQuality):qualityOf(n))||'Qualità n.d.';
  const sourceRank=/\bremux\b/.test(n)?5:/\b(?:blu ray|bluray|bdrip|brrip)\b/.test(n)?4:/\b(?:web dl|webdl)\b/.test(n)?3:/\b(?:web rip|webrip)\b/.test(n)?2:/\bhdtv\b/.test(n)?1:0;
  const italian=audio.includes('it');
  const multi=audio.length>1||/\b(?:multi|dual|multiaudio)\b/.test(audioText);
  return {...f,audio,subtitles,italian,poor,quality,sourceRank,language:italian?(multi?'ITA / MULTI':'ITA'):'Lingua non verificata'};
}
export function animeOriginal(meta,config={},id=''){
  const imdb=id.split(':')[0];const override=config.anime?.[imdb];if(override===false)return null;
  const genre=arr(meta?.genres??meta?.genre).map(normalize);const countries=arr(meta?.country??meta?.countries??meta?.origin_country).map(normalize);
  const original=langCodes(meta?.originalLanguage??meta?.original_language)[0];
  const japan=countries.some(c=>/\b(japan|giappone|jp)\b/.test(c));
  const animated=genre.some(g=>['animation','animazione','anime'].includes(g))||arr(meta?.genreIds).includes(16);
  if(typeof override==='string')return langCodes(override)[0]||null;
  if(override===true||genre.includes('anime')||(animated&&(japan||original==='ja')))return original||(japan||genre.includes('anime')||override===true?'ja':null);
  return null;
}
export const compareStreams=(a,b)=>qualityRank(b.quality)-qualityRank(a.quality)||Number(!!b.cached)-Number(!!a.cached)||b.sourceRank-a.sourceRank||b.size-a.size;
export function eligibleStreams(files,meta,config,id){
  const acceptable=files.map(inspect).filter(f=>!f.poor&&qualityRank(f.quality)>=720);
  const italian=acceptable.filter(f=>f.italian);if(italian.length)return italian;
  const original=animeOriginal(meta,config,id);if(!original)return [];
  return acceptable.filter(f=>f.audio.includes(original)&&f.subtitles.includes('it')).map(f=>({...f,language:`${original==='ja'?'JPN':original.toUpperCase()} • SUB ITA`}));
}
