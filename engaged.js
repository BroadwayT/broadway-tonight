// Who has interacted with Broadway Tonight. The ON NOW pill shows for every
// named set that is playing; engaged artists get their Instagram handle shown
// under their name instead. Edit engaged-bands.json; notes stay off the public site.
const fs=require('fs'),path=require('path');
const FILE=path.join(__dirname,'engaged-bands.json');
const normName=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').replace(/\b(the|and)\b/g,' ').replace(/\s+/g,' ').trim();
function normHandle(s){
  let h=String(s||'').trim().toLowerCase();
  if(!h)return '';
  const m=h.match(/instagram\.com\/([a-z0-9._]+)/i);
  if(m)h=m[1];
  h=h.replace(/^@/,'').split(/[/?#\s]/)[0];
  return h;
}
const HANDLE_RE=/^[a-z0-9._]{1,30}$/;
function igFromHandlesFile(){
  const out=new Map();
  for(const f of ['handles.json',path.join('social','stories','handles.json')]){
    let raw;try{raw=JSON.parse(fs.readFileSync(path.join(__dirname,f),'utf8'));}catch(e){continue;}
    const bands=raw&&raw.bands;
    const add=(name,v)=>{
      const h=normHandle(v&&typeof v==='object'?(v.instagram||v.handle):v);
      const n=normName(name);
      if(n&&h&&HANDLE_RE.test(h)&&!out.has(n))out.set(n,h);
    };
    if(Array.isArray(bands)){for(const b of bands)if(b)add(b.name,b);}
    else if(bands&&typeof bands==='object'){for(const [k,v] of Object.entries(bands))add(k,v);}
  }
  return out;
}
let cache=null,mtime=0;
function load(){
  let st;try{st=fs.statSync(FILE);}catch(e){return {names:new Set(),handles:new Set()};}
  if(cache&&st.mtimeMs===mtime)return cache;
  let list=[];try{list=JSON.parse(fs.readFileSync(FILE,'utf8'));}catch(e){list=[];}
  if(list&&list.bands)list=list.bands;
  if(!Array.isArray(list))list=[];
  const names=new Set(),handles=new Set(),igByName=new Map(),nameByHandle=new Map();
  const fileIg=igFromHandlesFile();
  for(const b of list){
    const n=normName(b&&b.name);if(n)names.add(n);
    const h=normHandle(b&&(b.instagram||b.handle));if(h)handles.add(h);
    const ig=h||(n&&fileIg.get(n))||'';
    if(n&&ig&&HANDLE_RE.test(ig)){igByName.set(n,ig);nameByHandle.set(ig,n);}
    else if(n&&ig)igByName.set(n,ig);
  }
  // Manual schedules sometimes name the act and put @handle in the source note.
  try{const manual=require('./manual-sets.json');
    for(const s of manual.sets||[]){
      const tags=[...String(s.source||'').matchAll(/@([a-z0-9._]+)/ig)].map(m=>m[1].toLowerCase());
      const t=tags.find(t=>handles.has(t));
      if(t){const n=normName(s.band);if(n){names.add(n);const ig=nameByHandle.get(t);if(ig&&!igByName.has(n))igByName.set(n,ig);}}
    }
  }catch(e){}
  cache={names,handles,igByName};mtime=st.mtimeMs;return cache;
}
function isEngaged(row){
  if(!row)return false;
  const {names,handles}=load();
  const n=normName(row.band||row.name);
  if(n&&names.has(n))return true;
  const h=normHandle(row.instagram||row.instagramHandle||'');
  return !!(h&&handles.has(h));
}
// Instagram handle for an engaged artist, or '' when the artist is not engaged
// or no verified handle is known. Never returns the private notes.
function engagedInstagram(row){
  if(!isEngaged(row))return '';
  const {igByName,handles}=load();
  const n=normName(row.band||row.name);
  if(n&&igByName.has(n))return igByName.get(n);
  const own=normHandle(row.ig||'');
  if(own&&handles.has(own))return own;
  return '';
}
module.exports={isEngaged,engagedInstagram,normName,normHandle,load};
