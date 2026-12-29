const express=require('express'),cookieParser=require('cookie-parser'),crypto=require('crypto'),path=require('path'),fs=require('fs');
const db=require('./db'),S=require('./scoring');
try{if(!db.prepare('SELECT COUNT(*) c FROM bars').get().c){console.log('Empty DB, seeding');require('./scripts/seed.js');}}catch(e){console.error('seed failed',e)}
const BARS=require('./bars');console.log('bars added',BARS.upsertBars(db));const L=require('./lineup');const SRC=require('./sources');const TIPS=require('./tips');
const TF=require('./public/timefmt');const ENG=require('./engaged');const CONF=require('./confirmed');const LB=require('./public/live-band');
function appNow(){const raw=process.env.BT_NOW;if(raw){const t=Date.parse(raw);if(!Number.isNaN(t))return t;}return Date.now();}
const nightNow=()=>S.ctNight(appNow());
function nightKey(t){const [h,m]=String(t||'').split(':').map(Number);return ((Number.isFinite(h)?(h<6?h+24:h):0)*60)+(Number.isFinite(m)?m:0);}
function stageOf(r){return String(r&&r.stage||'').trim();}
// Main floor (no stage) keeps its existing order. Named stages follow, each by start time,
// and stages themselves by their earliest start, so a bar can have any number of floors.
function orderBarSets(rows){
  if(!rows.some(r=>stageOf(r)))return rows;
  const main=[],groups=new Map();
  for(const r of rows){const s=stageOf(r);if(!s){main.push(r);continue;}
    const k=s.toLowerCase();let g=groups.get(k);if(!g){g={name:s,rows:[]};groups.set(k,g);}g.rows.push(r);}
  const byStart=(a,b)=>nightKey(a.set_start)-nightKey(b.set_start)||String(a.set_start).localeCompare(String(b.set_start))||String(a.id).localeCompare(String(b.id));
  for(const g of groups.values())g.rows.sort(byStart);
  const stages=[...groups.values()].sort((a,b)=>nightKey(a.rows[0].set_start)-nightKey(b.rows[0].set_start)||a.name.localeCompare(b.name));
  return main.concat(...stages.map(g=>g.rows));
}
function orderLineup(rows){const out=[];for(let i=0;i<rows.length;){const id=rows[i].bar_id;let j=i;while(j<rows.length&&rows[j].bar_id===id)j++;out.push(...orderBarSets(rows.slice(i,j)));i=j;}return out;}
const tagEngaged=rows=>CONF.tagConfirmed((rows||[]).map(r=>{const engaged=ENG.isEngaged(r);return {...r,engaged,engagedIg:engaged?(ENG.engagedInstagram(r)||null):null};}));
const DATA_DIR=process.env.DATA_DIR||(process.env.DB_PATH?path.dirname(process.env.DB_PATH):path.join(__dirname,'data'));
const FEATURED_SEED=path.join(__dirname,'data','featured.json');
const FEATURED_PATH=process.env.FEATURED_PATH||path.join(DATA_DIR,'featured.json');
function seedFeaturedIfMissing(){
  if(path.resolve(FEATURED_PATH)===path.resolve(FEATURED_SEED))return;
  try{
    if(fs.existsSync(FEATURED_PATH))return;
    fs.mkdirSync(path.dirname(FEATURED_PATH),{recursive:true});
    fs.copyFileSync(FEATURED_SEED,FEATURED_PATH);
  }catch(e){console.error('featured seed',e.message);}
}
seedFeaturedIfMissing();
// Featured Artist and Featured Bar stay on the host disk. Hot Right Now is the daily
// pick in data/featured.json, so a deploy replaces only that block.
function syncHotRightNowFromSeed(){
  if(path.resolve(FEATURED_PATH)===path.resolve(FEATURED_SEED))return;
  let seed,cur;
  try{seed=JSON.parse(fs.readFileSync(FEATURED_SEED,'utf8'));}catch(e){return;}
  try{cur=JSON.parse(fs.readFileSync(FEATURED_PATH,'utf8'));}catch(e){return;}
  const next=seed&&seed.hotRightNow;
  if(!next||typeof next!=='object')return;
  const hot={barId:String(next.barId||'').trim().slice(0,40),band:String(next.band||'').trim().slice(0,80),line:String(next.line||'').trim().slice(0,180)};
  if(!hot.barId&&!hot.band)return;
  const prev=cur.hotRightNow||{};
  if(String(prev.barId||'')===hot.barId&&String(prev.band||'')===hot.band&&String(prev.line||'')===hot.line)return;
  cur.hotRightNow=hot;
  try{fs.mkdirSync(path.dirname(FEATURED_PATH),{recursive:true});fs.writeFileSync(FEATURED_PATH,JSON.stringify(cur,null,2)+'\n');}
  catch(e){console.error('hot right now sync',e.message);}
}
syncHotRightNowFromSeed();
const BAR_ENGAGE_NOTE='Bands that follow us, comment or send us a DM get spotlighted sooner.';
const blankFeatured=()=>({_note:'',barOfTheWeek:{barId:'',blurb:'',history:'',offers:[],website:'',sourceUrl:'',image:'',imageCredit:'',handle:'',weekOf:'',bands:[],engageNote:BAR_ENGAGE_NOTE},bandSpotlight:{name:'',photo:'',photoCredit:'',story:'',nextBroadwaySets:[],instagram:'',tiktok:'',website:'',video:null,engageNote:''},hotRightNow:{barId:'',band:'',line:''}});
function readFeatured(){
  let raw={};try{raw=JSON.parse(fs.readFileSync(FEATURED_PATH,'utf8'));}catch(e){}
  const b=blankFeatured();
  return {_note:typeof raw._note==='string'?raw._note:b._note,barOfTheWeek:{...b.barOfTheWeek,...(raw.barOfTheWeek||{})},bandSpotlight:{...b.bandSpotlight,...(raw.bandSpotlight||{})},hotRightNow:{...b.hotRightNow,...(raw.hotRightNow||{})}};
}
const clip=(v,n)=>String(v==null?'':v).trim().slice(0,n);
const httpsUrl=v=>/^https:\/\/\S+$/.test(v);
const siteImage=v=>httpsUrl(v)||/^\/\S+$/.test(v);
function barBrief(id){if(!id)return null;return db.prepare('SELECT id,name,address FROM bars WHERE id=?').get(id)||null;}
function cleanOffers(list){if(!Array.isArray(list))return [];return list.slice(0,8).map(o=>({title:clip(o&&o.title,80),detail:clip(o&&o.detail,220)})).filter(o=>o.title||o.detail);}
function cleanSlugs(list){if(!Array.isArray(list))return [];return [...new Set(list.map(s=>clip(s,80)).filter(Boolean))].slice(0,8);}
function engageCopy(value,fallback){return clip(value,360)||fallback;}
function mustHttps(v,label){const s=clip(v,400);if(!s)return '';if(!httpsUrl(s)){const e=new Error(label+' must be an https URL');e.code=400;throw e;}return s;}
function cleanVideo(v){
  if(!v||typeof v!=='object')return null;
  const src=clip(v.src,400);if(!src)return null;
  if(!httpsUrl(src)){const e=new Error('video src must be an https URL');e.code=400;throw e;}
  const poster=clip(v.poster,400);
  if(poster&&!siteImage(poster)){const e=new Error('video poster must be an https URL or a site path');e.code=400;throw e;}
  const sourceUrl=clip(v.sourceUrl,400);
  if(sourceUrl&&!httpsUrl(sourceUrl)){const e=new Error('video sourceUrl must be an https URL');e.code=400;throw e;}
  return {src,poster:poster||'',sourceUrl:sourceUrl||''};
}
function ctToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date());}
function setAlreadyEnded(date,start,end){
  // Compare against the Broadway night (rolls at 3 AM CT), not the calendar date.
  // An end before the start (22:00–02:00) is still that night, through the morning end.
  const night=nightNow();
  if(date>night)return false;
  if(date<night)return true;
  const n=toMin(ctHM()),s=toMin(start),e=toMin(end);
  if(!Number.isFinite(n)||!Number.isFinite(e))return false;
  const endAt=e<s?e+24*60:e;
  const nowAt=n<3*60?n+24*60:n;
  return nowAt>=endAt;
}
function nextSetsFor(name){
  const want=ENG.normName(name);if(!want)return [];
  const rows=db.prepare(`SELECT s.date,s.set_start,s.set_end,s.stage,b.id bar_id,b.name bar,bd.name band FROM sets s JOIN bars b ON b.id=s.bar_id JOIN bands bd ON bd.id=s.band_id WHERE s.date>=? ORDER BY s.date,s.set_start`).all(nightNow());
  const out=[];
  for(const r of rows){if(ENG.normName(r.band)!==want||setAlreadyEnded(r.date,r.set_start,r.set_end))continue;out.push({barId:r.bar_id,bar:r.bar,date:r.date,set_start:r.set_start,set_end:r.set_end,stage:stageOf(r)||null});if(out.length>=3)break;}
  return out;
}
function playingHere(barId,slugs){
  if(!barId||!Array.isArray(slugs))return [];
  try{TIPS.ensureSlugs();}catch(e){}
  const out=[];
  for(const slug of cleanSlugs(slugs)){
    const b=db.prepare('SELECT id,name,slug FROM bands WHERE slug=?').get(slug);
    if(!b||LB.isNonBand(b.name))continue;
    const rows=db.prepare('SELECT date,set_start,set_end,stage FROM sets WHERE bar_id=? AND band_id=? AND date>=? ORDER BY date,set_start').all(barId,b.id,nightNow());
    const next=rows.find(r=>!setAlreadyEnded(r.date,r.set_start,r.set_end));
    if(!next)continue;
    out.push({name:b.name,slug:b.slug,date:next.date,set_start:next.set_start,set_end:next.set_end,stage:stageOf(next)||null});
  }
  return out;
}

const hideNonBands=rows=>LB.hideNonBands(rows);
const namedLiveSets=rows=>LB.namedLiveSets(rows);
function addIsoDays(iso,n){
  const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return '';
  return new Date(Date.UTC(+m[1],+m[2]-1,+m[3]+n)).toISOString().slice(0,10);
}
function setIsOnNow(set,nowHM){
  const night=hm=>{const [h,m]=String(hm||'').split(':').map(Number);if(!Number.isFinite(h))return null;return ((h<6?h+24:h)*60)+(Number.isFinite(m)?m:0);};
  const now=hm=>{const [h,m]=String(hm||'').split(':').map(Number);if(!Number.isFinite(h))return null;return ((h<3?h+24:h)*60)+(Number.isFinite(m)?m:0);};
  const start=night(set.set_start),at=now(nowHM);let end=night(set.set_end);
  if(start==null||at==null)return false;
  if(end==null||end<=start)end=start+1;
  return at>=start&&at<end;
}
function barSetRows(barId,date){
  return orderBarSets(db.prepare(`SELECT s.*,bd.name band,bd.slug FROM sets s JOIN bands bd ON bd.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start`).all(barId,date));
}
function tonightAtBar(barId){
  if(!barId)return {date:'',today:true,sets:[]};
  try{TIPS.ensureSlugs();}catch(e){}
  const today=nightNow(),hm=ctHM();
  for(let i=0;i<=14;i++){
    const date=addIsoDays(today,i);
    const rows=namedLiveSets(barSetRows(barId,date));
    if(!rows.length)continue;
    return {date,today:i===0,sets:rows.map(s=>({name:s.band,slug:s.slug||'',set_start:s.set_start,set_end:s.set_end,stage:stageOf(s)||null,nowPlaying:i===0&&setIsOnNow(s,hm)}))};
  }
  return {date:today,today:true,sets:[]};
}
function upcomingDaysForBar(barId,fromDate){
  if(!barId||!fromDate)return [];
  try{TIPS.ensureSlugs();}catch(e){}
  const out=[];
  for(let i=1;i<=14;i++){
    const date=addIsoDays(fromDate,i);
    const rows=namedLiveSets(barSetRows(barId,date));
    if(!rows.length)continue;
    out.push({date,sets:tagEngaged(TIPS.decorate(rows.map(r=>({...r,ratedByMe:false}))))});
  }
  return out;
}
function bandLinkFor(name){
  const want=ENG.normName(name);if(!want)return '';
  try{TIPS.ensureSlugs();}catch(e){}
  const rows=db.prepare("SELECT name,slug FROM bands WHERE slug IS NOT NULL AND slug<>''").all();
  const hit=rows.find(b=>ENG.normName(b.name)===want);
  return hit?hit.slug:'';
}
// weekOf stays on /api/picks for older clients. Blank it once that Monday is more than 7 days ago. The site does not show it.
function freshWeekOf(weekOf){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(weekOf||''))return '';
  const days=(Date.parse(ctToday()+'T00:00:00Z')-Date.parse(weekOf+'T00:00:00Z'))/86400000;
  return days>7?'':weekOf;
}
function publicPicks(){
  const j=readFeatured(),w=j.barOfTheWeek||{},h=j.hotRightNow||{},s=j.bandSpotlight||{};
  const bar=w.barId?barBrief(w.barId):null;
  const image=clip(w.image,400);
  const weekOf=freshWeekOf(w.weekOf);
  const botw=bar?{barId:bar.id,name:bar.name,address:bar.address,blurb:clip(w.blurb,280),history:clip(w.history,700),offers:cleanOffers(w.offers),website:httpsUrl(w.website)?w.website:'',sourceUrl:httpsUrl(w.sourceUrl)?w.sourceUrl:'',image:siteImage(image)?image:'',imageCredit:clip(w.imageCredit,140),handle:clip(w.handle,40).replace(/^@/,''),weekOf,engageNote:engageCopy(w.engageNote,BAR_ENGAGE_NOTE),playing:playingHere(bar.id,w.bands),tonightAt:tonightAtBar(bar.id)}:null;
  const hb=h.barId?barBrief(h.barId):null;
  const band=clip(h.band,80),line=clip(h.line,180);
  const hot=(hb||band)&&!LB.isNonBand(band)?{barId:hb?hb.id:'',barName:hb?hb.name:'',band,slug:band?bandLinkFor(band):'',line}:null;
  const spotName=clip(s.name,80);
  const photo=clip(s.photo,400);
  let video=null;try{video=cleanVideo(s.video);}catch(e){video=null;}
  const spot=spotName?{name:spotName,slug:bandLinkFor(spotName),photo:siteImage(photo)?photo:'',photoCredit:clip(s.photoCredit,140),story:clip(s.story,700),instagram:clip(s.instagram,40).replace(/^@/,''),tiktok:clip(s.tiktok,40).replace(/^@/,''),website:httpsUrl(s.website)?s.website:'',video,engageNote:clip(s.engageNote,360),nextSets:nextSetsFor(spotName)}:null;
  return {barOfTheWeek:botw,hotRightNow:hot,bandSpotlight:spot};
}
function writeFeatured(body){
  const cur=readFeatured();
  const check=id=>{if(!id)return '';if(!barBrief(id)){const e=new Error('unknown bar '+id);e.code=400;throw e;}return id;};
  if(body.barOfTheWeek){
    const w=body.barOfTheWeek,image=clip(w.image,400),weekOf=clip(w.weekOf,10);
    if(image&&!siteImage(image)){const e=new Error('image must be an https URL or a site path');e.code=400;throw e;}
    if(weekOf&&!/^\d{4}-\d{2}-\d{2}$/.test(weekOf)){const e=new Error('weekOf must be YYYY-MM-DD');e.code=400;throw e;}
    cur.barOfTheWeek={barId:check(clip(w.barId,40)),blurb:clip(w.blurb,280),history:clip(w.history,700),offers:cleanOffers(w.offers),website:mustHttps(w.website,'website'),sourceUrl:mustHttps(w.sourceUrl,'sourceUrl'),image,imageCredit:clip(w.imageCredit,140),handle:clip(w.handle,40).replace(/^@/,''),weekOf,bands:cleanSlugs(w.bands),engageNote:engageCopy(w.engageNote,BAR_ENGAGE_NOTE)};
  }
  if(body.hotRightNow){
    const h=body.hotRightNow;
    cur.hotRightNow={barId:check(clip(h.barId,40)),band:clip(h.band,80),line:clip(h.line,180)};
  }
  if(body.bandSpotlight){
    const s=body.bandSpotlight,photo=clip(s.photo,400);
    if(photo&&!siteImage(photo)){const e=new Error('photo must be an https URL or a site path');e.code=400;throw e;}
    cur.bandSpotlight={name:clip(s.name,80),photo,photoCredit:clip(s.photoCredit,140),story:clip(s.story,700),nextBroadwaySets:Array.isArray(s.nextBroadwaySets)?s.nextBroadwaySets.slice(0,6):[],instagram:clip(s.instagram,40).replace(/^@/,''),tiktok:clip(s.tiktok,40).replace(/^@/,''),website:mustHttps(s.website,'website'),video:cleanVideo(s.video),engageNote:clip(s.engageNote,360)};
  }
  fs.mkdirSync(path.dirname(FEATURED_PATH),{recursive:true});
  fs.writeFileSync(FEATURED_PATH,JSON.stringify(cur,null,2)+'\n');
  return publicPicks();
}
const app=express();app.use(express.json());app.use(cookieParser());app.set('trust proxy','loopback');
app.use((req,res,next)=>{
 // Analytics must not mint the ratings cookie. Page views use a daily hash, not this id.
 if(req.path==='/api/collect'||req.path==='/api/stats'||req.path==='/stats'||req.path==='/api/subscribers.csv'||req.path==='/unsubscribe'||req.path==='/privacy')return next();
 let d=req.cookies.device_id;if(!d){d=crypto.randomUUID();res.cookie('device_id',d,{maxAge:365*864e5,httpOnly:true,sameSite:'lax'});}req.deviceId=d;
 req.ipHash=crypto.createHash('sha256').update(String(req.ip)).digest('hex');next();}); // raw IP never stored
// ---- SEO: robots, sitemap, server-rendered head + JSON-LD + noscript lineup (no visible UI change) ----
const SEO=require('./seo');
const INDEX_HTML=path.join(__dirname,'public','index.html');
const seoBars=(date=nightNow())=>db.prepare('SELECT id,name,address FROM bars').all().filter(b=>BARS.listedOn(b.id,date)).sort((a,b)=>(BARS.STREET_ORDER[a.id]||99)-(BARS.STREET_ORDER[b.id]||99));
function seoSetsByBar(date,barId){
 const rows=barId?db.prepare('SELECT s.*,bd.name band FROM sets s JOIN bands bd ON bd.id=s.band_id WHERE s.date=? AND s.bar_id=?').all(date,barId)
  :db.prepare('SELECT s.*,bd.name band FROM sets s JOIN bands bd ON bd.id=s.band_id WHERE s.date=?').all(date);
 const by={};for(const r of rows){if(!LB.isLiveBand(r)||!BARS.listedOn(r.bar_id,date))continue;(by[r.bar_id]=by[r.bar_id]||[]).push(r);}
 for(const k of Object.keys(by))by[k].sort((a,b)=>nightKey(a.set_start)-nightKey(b.set_start));
 return by;}
app.get('/robots.txt',(q,r)=>{r.type('text/plain').send(SEO.robotsTxt());});
app.get('/sitemap.xml',(q,r)=>{const night=nightNow();r.set('Content-Type','application/xml; charset=utf-8').send(SEO.sitemapXml(seoBars(night),night));});
app.get(['/','/index.html'],(q,r,next)=>{try{const night=nightNow();const html=SEO.renderHome(fs.readFileSync(INDEX_HTML,'utf8'),{bars:seoBars(night),byBar:seoSetsByBar(night),night});r.set('Cache-Control','no-cache').type('html').send(html);}catch(e){console.error('seo home',e.message);next();}});
const GUIDES=require('./guides');
function seoRoofBarIds(){
  const ids=new Set();
  for(const r of db.prepare("SELECT DISTINCT bar_id, stage FROM sets WHERE stage IS NOT NULL AND TRIM(stage)<>''").all()){
    if(WALK_ROOF(r.stage))ids.add(r.bar_id);
  }
  return [...ids];
}
function WALK_ROOF(stage){return require('./public/broadway-walk').isRoofStage(stage);}
function sendGuide(render){return (q,r)=>{try{const night=nightNow();r.set('Cache-Control','no-cache').type('html').send(render(night));}catch(e){console.error('guide',e.message);r.status(500).type('text').send('Guide unavailable');}};}
app.get('/guides',sendGuide(night=>GUIDES.renderGuidesHub({bars:seoBars(night),byBar:seoSetsByBar(night),night})));
app.get('/broadway-music-times',sendGuide(night=>GUIDES.renderMusicTimes({bars:seoBars(night),byBar:seoSetsByBar(night),night})));
app.get('/broadway-cover-charges',sendGuide(night=>GUIDES.renderCoverCharges({bars:seoBars(night),byBar:seoSetsByBar(night),night})));
app.get('/broadway-bar-map',sendGuide(night=>GUIDES.renderBarMap({bars:seoBars(night),byBar:seoSetsByBar(night),night})));
app.get('/broadway-rooftop-bars',sendGuide(night=>GUIDES.renderRooftops({bars:seoBars(night),byBar:seoSetsByBar(night),night,roofBarIds:seoRoofBarIds()})));
app.get('/new-years-eve-broadway',sendGuide(night=>GUIDES.renderNye({bars:seoBars(GUIDES.NYE_DATE),nyeByBar:seoSetsByBar(GUIDES.NYE_DATE),night})));
app.use(express.static(path.join(__dirname,'public'),{setHeaders(res,filePath){if(path.basename(filePath)==='sw.js'){res.set('Cache-Control','no-cache');res.set('Service-Worker-Allowed','/');}}}));
// today through the furthest lineup date, plus the canonical bar list, for the public day filter.
function lineupSpan(date){
 const today=nightNow();
 const row=db.prepare('SELECT MAX(date) AS d FROM sets WHERE date>=?').get(today);
 const through=row&&/^\d{4}-\d{2}-\d{2}$/.test(row.d||'')&&row.d>=today?row.d:today;
 const night=date&&/^\d{4}-\d{2}-\d{2}$/.test(date)?date:today;
 return {today,through,bars:BARS.listedBars(night).map(b=>({id:b[0],name:b[1]}))};
}
app.get('/api/lineup',(req,res)=>{const date=(!req.query.date||req.query.date==='today')?nightNow():req.query.date;
 const rows=orderLineup(db.prepare(`SELECT s.*,b.name bar,bd.name band FROM sets s JOIN bars b ON b.id=s.bar_id JOIN bands bd ON bd.id=s.band_id WHERE s.date=? ORDER BY b.name,s.set_start`).all(date)).filter(r=>BARS.listedOn(r.bar_id,date));
 const mine=new Set(db.prepare('SELECT set_id FROM ratings WHERE device_id=?').all(req.deviceId).map(r=>r.set_id));
 const span=lineupSpan(date);
 res.json({date,today:span.today,through:span.through,bars:span.bars,closedBars:span.bars.filter(b=>L.closedTonight(b.id,date)).map(b=>b.id),sets:tagEngaged(TIPS.decorate(hideNonBands(rows.map(r=>({...r,ratedByMe:mine.has(r.id)})))))});});
const VIBES=new Set(['loud','chill','packed','dancing','tipsy']);
function vibesForBars(barIds,windowH){
 const now=Date.now();const ids=barIds.length?barIds:[''];
 const rows=db.prepare(`SELECT bar_id,vibe,COUNT(*) c FROM ratings WHERE hidden=0 AND vibe IS NOT NULL AND vibe!='' AND created_at>=? AND bar_id IN (${ids.map(()=>'?').join(',')}) GROUP BY bar_id,vibe`).all(now-windowH*S.H,...ids);
 const map={};for(const r of rows){(map[r.bar_id]=map[r.bar_id]||[]).push({vibe:r.vibe,n:r.c});}
 for(const k of Object.keys(map))map[k].sort((a,b)=>b.n-a.n);
 return map;
}
function withVibes(list,windowH){
 const map=vibesForBars(list.map(x=>x.barId),windowH);
 return list.map(x=>({...x,vibes:(map[x.barId]||[]).slice(0,3).map(v=>v.vibe)}));
}
app.post('/api/ratings',(req,res)=>{const {barId,bandId,setId,rating,checkIn,vibe}=req.body||{};const now=Date.now();
 const r=Number(rating);if(!Number.isInteger(r)||r<1||r>5)return res.status(400).json({error:'rating must be 1-5'});
 const v=(vibe==null||vibe==='')?null:String(vibe).toLowerCase();
 if(v&&!VIBES.has(v))return res.status(400).json({error:'vibe must be loud, chill, packed, dancing, or tipsy'});
 const set=db.prepare('SELECT * FROM sets WHERE id=?').get(setId);if(!set||set.bar_id!==barId||set.band_id!==bandId)return res.status(400).json({error:'unknown set'});
 const d=req.deviceId;
 if(db.prepare('SELECT COUNT(*) c FROM ratings WHERE device_id=? AND created_at>?').get(d,now-S.H).c>=3)return res.status(429).json({error:'Limit: 3 ratings per hour'});
 const nights=db.prepare('SELECT created_at FROM ratings WHERE device_id=? AND created_at>?').all(d,now-36*S.H).filter(x=>S.ctNight(x.created_at)===S.ctNight(now)).length;
 if(nights>=10)return res.status(429).json({error:'Limit: 10 ratings per night'});
 const ipCount=db.prepare('SELECT COUNT(*) c FROM ratings WHERE ip_hash=? AND created_at>?').get(req.ipHash,now-S.H).c;
 const hidden=ipCount>=3?1:0;
 try{db.prepare('INSERT INTO ratings(bar_id,band_id,set_id,set_window_id,rating,device_id,ip_hash,check_in,created_at,hidden,vibe) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(barId,bandId,setId,set.set_window_id,r,d,req.ipHash,checkIn?1:0,now,hidden,v);}
 catch(e){if(String(e).includes('UNIQUE'))return res.status(409).json({error:'Already rated this set'});throw e;}
 spikeCheck(barId,now);res.json({ok:true,softHidden:!!hidden,vibe:v});});
function spikeCheck(bar,now){const q=(a,b)=>db.prepare('SELECT COUNT(*) c,AVG(rating) a FROM ratings WHERE bar_id=? AND hidden=0 AND created_at>=? AND created_at<?').get(bar,a,b);
 const total=q(now-6*S.H,now+1).c,before=q(now-6*S.H,now-0.5*S.H).c;
 const cur=q(now-S.H,now+1),prev=q(now-2*S.H,now-S.H);let why=[];
 if(before>0&&total>=2*before)why.push('N doubled <30min');if(cur.a!=null&&prev.a!=null&&cur.a-prev.a>1)why.push('avg +1.0 vs prior hour');
 if(why.length&&!db.prepare('SELECT 1 FROM review_queue WHERE bar_id=? AND created_at>?').get(bar,now-S.H))db.prepare('INSERT INTO review_queue(bar_id,reason,created_at) VALUES(?,?,?)').run(bar,why.join('; '),now);}
let cache={};const cached=(k,ms,f)=>{const c=cache[k];if(c&&Date.now()-c.t<ms)return c.v;const v=f();cache[k]={t:Date.now(),v};return v;};
app.use('/api',(req,res,next)=>{if(req.method==='POST')cache={};next();});
app.get('/api/leaderboards/tonight',(q,r)=>r.json(cached('t',60e3,()=>withVibes(S.tonight().map(s=>s.visible?s:{...s,score:null,base:null}),6))));
app.get('/api/leaderboards/week',(q,r)=>r.json(cached('w',60e3,()=>withVibes(S.week(),7*24))));// spec says hourly; 1 min for demo
app.get('/api/leaderboards/streak',(q,r)=>r.json(cached('s',60e3,()=>withVibes(S.streaks(),7*24))));
app.get('/api/bars/:id/score',(q,r)=>r.json({tonight:S.tonight().find(s=>s.barId===q.params.id),week:S.week().find(s=>s.barId===q.params.id)}));
app.get('/api/featured',(q,r)=>r.json(db.prepare('SELECT sp.*,b.name,b.address FROM sponsors sp JOIN bars b ON b.id=sp.bar_id WHERE day=? LIMIT 3').all(nightNow()).map(x=>({...x,sponsored:true,label:'Sponsored'}))));
app.get('/api/bars/:id',(req,res)=>{const id=req.params.id;const bar=db.prepare('SELECT * FROM bars WHERE id=?').get(id);if(!bar)return res.status(404).json({error:'unknown bar'});
 const date=nightNow();if(!BARS.listedOn(id,date))return res.status(404).json({error:'unknown bar'});
 const mine=new Set(db.prepare('SELECT set_id FROM ratings WHERE device_id=?').all(req.deviceId).map(r=>r.set_id));
 const sets=orderBarSets(db.prepare(`SELECT s.*,bd.name band FROM sets s JOIN bands bd ON bd.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start`).all(id,date)).map(r=>({...r,ratedByMe:mine.has(r.id)}));
 const t=S.tonight().find(x=>x.barId===id);const tonight=t&&!t.visible?{...t,score:null,base:null}:t||null;
 const sponsored=!!db.prepare('SELECT 1 FROM sponsors WHERE bar_id=? AND day=?').get(id,date);
 const weekPick=publicPicks().barOfTheWeek;
 const weekBadge=weekPick&&weekPick.barId===id?{blurb:weekPick.blurb,history:weekPick.history,handle:weekPick.handle,website:weekPick.website}:null;
 res.json({...bar,date,ctTime:ctHM(),closedTonight:L.closedTonight(id,date),sponsored,barOfTheWeek:weekBadge,tonight,week:S.week().find(x=>x.barId===id)||null,vibes:(vibesForBars([id],6)[id]||[]),sets:tagEngaged(TIPS.decorate(hideNonBands(sets))),upcomingDays:upcomingDaysForBar(id,date)});});


// ---- competitive: now / street / pulse / search ----
const STREET_ORDER=BARS.STREET_ORDER;
function ctHM(t=appNow()){
  const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(t));
  const h=p.find(x=>x.type==='hour').value.padStart(2,'0'),m=p.find(x=>x.type==='minute').value.padStart(2,'0');
  return h+':'+m;
}
function toMin(t){const [h,m]=String(t).split(':').map(Number);return h*60+m;}
function inSet(nowHM,start,end){
  const n=toMin(nowHM),s=toMin(start),e=toMin(end);
  if(e<=s)return n>=s||n<e; // crosses midnight (e.g. 22:00–02:00)
  return n>=s&&n<e;
}
function lastCallHint(sets){
  if(!sets||!sets.length)return null;
  // pick latest set_end treating overnight ends (< noon) as after midnight
  let best=null,bestKey=-1;
  for(const s of sets){const e=toMin(s.set_end);const key=e<12*60?e+24*60:e;if(key>bestKey){bestKey=key;best=s;}}
  return best?{lastEnd:best.set_end,label:`Music til ~${TF.formatTime(best.set_end)} · last call ~30 min before`}:null;
}
function hourCounts(windowH){
  const now=Date.now();
  const rows=db.prepare('SELECT bar_id,COUNT(*) c FROM ratings WHERE hidden=0 AND created_at>=? GROUP BY bar_id').all(now-windowH*S.H);
  return Object.fromEntries(rows.map(r=>[r.bar_id,r.c]));
}
app.get('/api/now',(req,res)=>{
  const date=nightNow(), hm=ctHM();
  const rows=db.prepare(`SELECT s.*,b.name bar,b.address,bd.name band FROM sets s JOIN bars b ON b.id=s.bar_id JOIN bands bd ON bd.id=s.band_id WHERE s.date=?`).all(date);
  const live=hideNonBands(rows).filter(r=>inSet(hm,r.set_start,r.set_end)&&BARS.listedOn(r.bar_id,date))
    .sort((a,b)=>(STREET_ORDER[a.bar_id]||99)-(STREET_ORDER[b.bar_id]||99))
    .map(r=>({barId:r.bar_id,bar:r.bar,address:r.address,band:r.band,bandId:r.band_id,setId:r.id,set_start:r.set_start,set_end:r.set_end,stage:stageOf(r)||null,streetOrder:STREET_ORDER[r.bar_id]||99}));
  res.json({date,ctTime:hm,nowPlaying:tagEngaged(TIPS.decorate(live))});
});
app.get('/api/pulse',(req,res)=>{
  const now=Date.now();
  const h1=db.prepare('SELECT COUNT(*) c FROM ratings WHERE hidden=0 AND created_at>=?').get(now-S.H).c;
  const h6=db.prepare('SELECT COUNT(*) c FROM ratings WHERE hidden=0 AND created_at>=?').get(now-6*S.H).c;
  const windowH=h1>0?1:6, total=h1>0?h1:h6;
  const byBar=hourCounts(windowH);
  const vibeRows=db.prepare(`SELECT vibe,COUNT(*) c FROM ratings WHERE hidden=0 AND vibe IS NOT NULL AND vibe!='' AND created_at>=? GROUP BY vibe ORDER BY c DESC LIMIT 5`).all(now-windowH*S.H);
  res.json({windowHours:windowH,ratings:total,byBar,topVibes:vibeRows.map(v=>v.vibe),label:total?`${total} rating${total===1?'':'s'} in the last ${windowH===1?'hour':windowH+' hours'} on Broadway`:'Be the first to rate a set tonight'});
});
app.get('/api/street',(req,res)=>{
  const date=nightNow(), hm=ctHM();
  const tonight=Object.fromEntries(S.tonight().map(s=>[s.barId,s]));
  const bars=db.prepare('SELECT * FROM bars').all().filter(b=>BARS.listedOn(b.id,date)).sort((a,b)=>(STREET_ORDER[a.id]||99)-(STREET_ORDER[b.id]||99));
  const vibes=vibesForBars(bars.map(b=>b.id),6);
  const counts=hourCounts(6);
  const setsAll=db.prepare(`SELECT s.*,bd.name band FROM sets s JOIN bands bd ON bd.id=s.band_id WHERE s.date=?`).all(date);
  const byBar={};for(const s of setsAll){(byBar[s.bar_id]=byBar[s.bar_id]||[]).push(s);}
  const list=bars.map(b=>{
    const sets=byBar[b.id]||[];
    const now=sets.find(s=>inSet(hm,s.set_start,s.set_end)&&!LB.isNonBand(s));
    const t=tonight[b.id];
    const lc=lastCallHint(sets);
    const vs=(vibes[b.id]||[]).slice(0,3);
    const pulse=vs.length?vs.map(v=>v.vibe).join(' · '):null;
    return {
      barId:b.id,name:b.name,address:b.address,streetOrder:STREET_ORDER[b.id]||99,
      score:t&&t.visible?t.score:null,n:t?t.n:0,visible:!!(t&&t.visible),
      vibes:vs.map(v=>v.vibe),pulse,ratingsLast6h:counts[b.id]||0,
      nowPlaying:now?(()=>{const d=TIPS.decorate([now])[0];return {band:d.band,set_start:d.set_start,set_end:d.set_end,stage:stageOf(d)||null,engaged:ENG.isEngaged(d)};})():null,
      lastCall:lc,
      closed:L.closedTonight(b.id,date)
    };
  });
  res.json({date,ctTime:hm,bars:list});
});
app.get('/api/search',(req,res)=>{
  const q=String(req.query.q||'').trim().toLowerCase();
  const today=nightNow();
  if(q.length<2)return res.json({q,date:today,today,matches:[]});
  const requested=String(req.query.date||'');
  const date=/^\d{4}-\d{2}-\d{2}$/.test(requested)?requested:today;
  const rows=TIPS.decorate(db.prepare(`SELECT s.*,b.name bar,b.address,bd.name band FROM sets s JOIN bars b ON b.id=s.bar_id JOIN bands bd ON bd.id=s.band_id WHERE s.date=? AND lower(bd.name) LIKE ? ORDER BY s.set_start`).all(date,'%'+q+'%')).filter(r=>BARS.listedOn(r.bar_id,date));
  const hm=ctHM();
  res.json({q,date,today,matches:hideNonBands(rows).map(r=>({id:r.id,barId:r.bar_id,bar:r.bar,address:r.address,band:r.band,set_start:r.set_start,set_end:r.set_end,stage:stageOf(r)||null,note:r.note||null,live:date===today&&inSet(hm,r.set_start,r.set_end),engaged:ENG.isEngaged(r),engagedIg:ENG.engagedInstagram(r)||null,ig:r.ig||null,igUrl:r.igUrl||null,tt:r.tt||null,ttUrl:r.ttUrl||null}))});
});
// ---- owner magic links ----
const ownerBar=t=>{const r=db.prepare('SELECT bar_id FROM owner_tokens WHERE token=?').get(String(t||''));return r&&db.prepare('SELECT id,name,address FROM bars WHERE id=?').get(r.bar_id);};
const ownerSets=(bar,date)=>orderBarSets(db.prepare('SELECT s.id,s.set_start,s.set_end,s.stage,s.band_id,b.name band,b.venmo,b.cashapp,b.paypal,b.instagram FROM sets s LEFT JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start').all(bar,date));
app.get('/api/owner/:token',(req,res)=>{const bar=ownerBar(req.params.token);if(!bar)return res.status(404).json({error:'invalid link'});const date=S.ctNight();
 const c=db.prepare('SELECT email,phone FROM owner_contacts WHERE bar_id=?').get(bar.id)||null;res.json({bar,date,contact:c,sets:ownerSets(bar.id,date)});});
app.post('/api/owner/:token',(req,res)=>{const bar=ownerBar(req.params.token);if(!bar)return res.status(404).json({error:'invalid link'});const date=S.ctNight();
 const {contact,sets}=req.body||{};if(sets&&!Array.isArray(sets))return res.status(400).json({error:'sets must be array'});
 const tm=v=>v==null||v===''?null:(/^\d{1,2}:\d{2}$/.test(String(v))?String(v).padStart(5,'0'):undefined);
 try{db.transaction(()=>{for(const x of sets||[]){const s=db.prepare('SELECT * FROM sets WHERE id=? AND bar_id=? AND date=?').get(x&&x.id,bar.id,date);if(!s)throw Object.assign(new Error('set not found for this bar tonight: '+(x&&x.id)),{code:400});
   const name=String(x.band||'').trim().slice(0,80);let bandId=s.band_id;
   if(name){const ex=db.prepare('SELECT id FROM bands WHERE lower(name)=lower(?)').get(name);if(ex)bandId=ex.id;else{bandId='b_'+(name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,30)||'band')+'_'+crypto.randomBytes(3).toString('hex');db.prepare('INSERT INTO bands(id,name) VALUES(?,?)').run(bandId,name);}}
   const st=tm(x.set_start),en=tm(x.set_end);if(st===undefined||en===undefined)throw Object.assign(new Error('time must be HH:MM'),{code:400});
   db.prepare("UPDATE sets SET band_id=?,set_start=COALESCE(?,set_start),set_end=COALESCE(?,set_end),source='owner' WHERE id=?").run(bandId,st,en,s.id);
   if(x.tips&&typeof x.tips==='object'&&bandId!=='tba'){const cur=db.prepare('SELECT venmo,cashapp,paypal,instagram FROM bands WHERE id=?').get(bandId)||{};const h={};
    for(const k of ['venmo','cashapp','paypal','instagram']){if(x.tips[k]==null||String(x.tips[k]).trim()==='')continue;let v;try{v=TIPS.cleanHandle(k,x.tips[k])}catch(e){throw Object.assign(e,{code:400})}
     if(cur[k]&&cur[k].toLowerCase()!==v.toLowerCase())throw Object.assign(new Error(`${name||'This band'} already has a ${k} handle on file. To change it, reply to our email and we'll verify with the band.`),{code:409});h[k]=v;}
    if(Object.keys(h).length)TIPS.setHandles(bandId,h);}}
  if(contact&&typeof contact==='object'){const e=String(contact.email||'').trim().slice(0,120)||null,p=String(contact.phone||'').trim().slice(0,40)||null;
   db.prepare('INSERT INTO owner_contacts(bar_id,email,phone,updated_at) VALUES(?,?,?,?) ON CONFLICT(bar_id) DO UPDATE SET email=excluded.email,phone=excluded.phone,updated_at=excluded.updated_at').run(bar.id,e,p,Date.now());}
  db.prepare('UPDATE owner_tokens SET last_used_at=? WHERE token=?').run(Date.now(),req.params.token);})();}
 catch(e){return res.status(e.code||500).json({error:e.message});}
 cache={};res.json({ok:true});});
app.get('/owner/:token',(q,r)=>r.sendFile(path.join(__dirname,'public','owner.html')));
app.get('/band/:slug',(q,r)=>r.sendFile(path.join(__dirname,'public','index.html')));
app.get('/api/band/:slug',(q,r)=>{const p=TIPS.bandPage(q.params.slug);if(!p)return r.status(404).json({error:'unknown band'});r.json(p);});
const tipcard=async(q,r)=>{try{if(!TIPS.bandBySlug(q.params.slug))return r.status(404).json({error:'unknown band'});r.type('application/pdf');r.set('Content-Disposition',`inline; filename="tipcard-${q.params.slug}${q.query.layout==='small'?'-4up':''}.pdf"`);await TIPS.tipCardPdf(q.params.slug,q.query.layout==='small'?'small':'letter',r);}catch(e){if(!r.headersSent)r.status(e.code||500).json({error:e.message});}};
app.get('/band/:slug/tipcard.pdf',tipcard);
app.get('/bar/underground',(q,r)=>r.redirect(302,'/'));
app.get('/bar/:id',(q,r)=>{
 const id=q.params.id,bar=db.prepare('SELECT id,name,address FROM bars WHERE id=?').get(id);
 if(!bar)return r.sendFile(INDEX_HTML);
 const night=nightNow();
 if(!BARS.listedOn(id,night))return r.redirect(302,'/');
 try{const html=SEO.renderBar(fs.readFileSync(INDEX_HTML,'utf8'),{bar,bars:seoBars(night),sets:seoSetsByBar(night,id)[id]||[],night});r.set('Cache-Control','no-cache').type('html').send(html);}
 catch(e){console.error('seo bar',e.message);r.sendFile(INDEX_HTML);}});
const ADMIN_KEY=process.env.ADMIN_KEY||'';
app.use('/api/admin',(q,r,n)=>{const k=String(q.get('x-admin-key')||q.query.key||'');const ok=ADMIN_KEY&&k.length===ADMIN_KEY.length&&crypto.timingSafeEqual(Buffer.from(k),Buffer.from(ADMIN_KEY));if(!ok)return r.status(401).json({error:'unauthorized'});n();});
app.get('/api/picks',(q,r)=>r.json(publicPicks()));
app.get('/api/admin/featured',(q,r)=>r.json(readFeatured()));
app.post('/api/admin/featured',(q,r)=>{try{r.json(writeFeatured(q.body||{}));}catch(e){r.status(e.code||500).json({error:e.message});}});
app.get('/api/admin/owner-links',(q,r)=>{const base=(process.env.PUBLIC_BASE_URL||'https://broadway-tonight.onrender.com').replace(/\/$/,'');
 const bars=db.prepare('SELECT id,name FROM bars ORDER BY name').all();
 r.json(bars.map(b=>{let t=db.prepare('SELECT token FROM owner_tokens WHERE bar_id=?').get(b.id);
  if(!t){t={token:crypto.randomBytes(24).toString('hex')};db.prepare('INSERT INTO owner_tokens(token,bar_id,created_at) VALUES(?,?,?)').run(t.token,b.id,Date.now());}
  return {barId:b.id,name:b.name,url:base+'/owner/'+t.token};}));});
app.post('/api/admin/refresh-lineup',async(q,r)=>{const d=String(q.query.date||q.body&&q.body.date||S.ctNight());if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return r.status(400).json({error:'date must be YYYY-MM-DD'});
 try{const x=await L.refresh([d]);cache={};r.json(x);}catch(e){r.status(500).json({error:e.message})}});
app.get('/api/admin/sources-check',async(q,r)=>{const d=String(q.query.date||S.ctNight());const out={date:d,checkedFrom:'server',bars:{}};
 for(const [bar,list] of Object.entries(SRC.SOURCES)){out.bars[bar]=[];for(const s of list){const x=await SRC.fetchSource(s,d);out.bars[bar].push({...x.diag,sample:x.events.slice(0,3).map(e=>e.start+' '+e.name)});await new Promise(r=>setTimeout(r,1000));}}
 r.json(out);});
try{db.exec('ALTER TABLE bars ADD COLUMN logo_url TEXT')}catch(e){}
app.get('/api/logos',(q,r)=>{r.set('Cache-Control','public, max-age=300');r.json(Object.fromEntries(db.prepare("SELECT id,logo_url FROM bars WHERE logo_url IS NOT NULL AND logo_url<>''").all().map(x=>[x.id,x.logo_url])));});
app.post('/api/admin/bars/:id/logo',(q,r)=>{const b=db.prepare('SELECT id FROM bars WHERE id=?').get(q.params.id);if(!b)return r.status(404).json({error:'no such bar'});
 const u=String((q.body&&q.body.logo_url)||'').trim();if(u&&!/^https:\/\/[^\s"'<>]+$/i.test(u))return r.status(400).json({error:'logo_url must be an https URL (or empty to clear)'});
 db.prepare('UPDATE bars SET logo_url=? WHERE id=?').run(u||null,b.id);r.json({ok:true,id:b.id,logo_url:u||null});});
app.get('/api/admin/band/:slug/tipcard.pdf',tipcard);
app.post('/api/admin/bands/:key/handles',(q,r)=>{const k=q.params.key;const b=TIPS.bandBySlug(k)||db.prepare('SELECT * FROM bands WHERE id=?').get(k);if(!b||b.id==='tba')return r.status(404).json({error:'unknown band'});
 try{r.json({ok:true,band:TIPS.setHandles(b.id,q.body||{})});}catch(e){r.status(400).json({error:e.message});}});
app.get('/api/admin/lineup-status',(q,r)=>r.json(L.status()||{}));
app.get('/api/admin/review',(q,r)=>r.json(db.prepare('SELECT * FROM review_queue ORDER BY id DESC').all()));
// streak snapshot: check every 5 min; snapshot previous night once after 3 AM CT
setInterval(()=>{try{const h=+new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hour:'numeric',hourCycle:'h23'}).format(new Date());
 if(h===2){const day=S.ctNight();db.prepare('DELETE FROM daily_top5 WHERE day=?').run(day);S.snapshotTonight();}}catch(e){console.error(e)}},5*60e3); // final write in the 2-3 AM CT hour = 3 AM snapshot
let analyticsApi=null;
try{analyticsApi=require('./analytics').mount(app);}catch(e){console.error('analytics disabled',e.message);}
require('./subscribe').mount(app,db,{analytics:analyticsApi});
app.get('/privacy',(q,r)=>r.sendFile(path.join(__dirname,'public','privacy.html')));
L.start();const PORT=process.env.PORT||3847;app.listen(PORT,'0.0.0.0',()=>console.log('Broadway MVP on port '+PORT));
