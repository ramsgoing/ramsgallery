const express=require('express'),crypto=require('crypto'),fs=require('fs'),path=require('path'),{Readable}=require('stream');
const PASS=process.env.ADMIN_PASSWORD,PORT=process.env.PORT||3000,KEY=process.env.GOOGLE_API_KEY||'';
const DRIVE=process.env.DRIVE_API||'https://www.googleapis.com/drive/v3/files';
if(!PASS||PASS.length<8){console.error('Set ADMIN_PASSWORD dulu (minimal 8 karakter).');process.exit(1)}
if(!KEY)console.warn('PERINGATAN: GOOGLE_API_KEY belum diisi, foto dari Drive tidak akan tampil.');

// ---- Penyimpanan data: Firestore (produksi) atau file lokal (LOCAL_DEV=1, hanya untuk coba-coba) ----
let store;
if(process.env.LOCAL_DEV==='1'){const f=path.join(__dirname,'dev-data.json');
 store={load:async()=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return null}},save:async d=>fs.writeFileSync(f,JSON.stringify(d,null,1))}}
else{const admin=require('firebase-admin');
 const raw=process.env.FIREBASE_SERVICE_ACCOUNT_B64?Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_B64,'base64').toString():process.env.FIREBASE_SERVICE_ACCOUNT;
 let sa;try{sa=JSON.parse(raw)}catch{console.error('FIREBASE_SERVICE_ACCOUNT belum diisi atau bukan JSON yang valid.');process.exit(1)}
 admin.initializeApp({credential:admin.credential.cert(sa)});const ref=admin.firestore().doc('portfolio/content');
 store={load:async()=>{const s=await ref.get();return s.exists?s.data():null},save:d=>ref.set(d)}}

// ---- Auth admin ----
const SECRET=process.env.SESSION_SECRET||crypto.createHash('sha256').update('s|'+PASS).digest('hex');
const sha=v=>crypto.createHash('sha256').update(v).digest(),hm=v=>crypto.createHmac('sha256',SECRET).update(v).digest('hex');
const token=()=>{const e=String(Date.now()+6048e5);return e+'.'+hm(e)};
const valid=t=>{if(!t)return false;const[e,s]=t.split('.');return !!s&&s.length===64&&Number(e)>Date.now()&&crypto.timingSafeEqual(Buffer.from(s),Buffer.from(hm(e)))};
const auth=(q,r,n)=>valid(((q.headers.cookie||'').match(/(?:^|; )sid=([^;]+)/)||[])[1])?n():r.status(401).json({error:'Belum login'});

// ---- Konten ----
const DEF={site:{name:'Dimas Arya',role:'Fotografer',city:'Jakarta',heroTitle:'Menangkap momen,\nbukan sekadar gambar.',heroSub:'Portrait, wedding, dan perjalanan. Cerita visual dengan cahaya natural dan komposisi yang bersih.',email:'',whatsapp:'',instagram:'',aboutTitle:'Halo, saya Dimas.',aboutBody:'Fotografer freelance dengan fokus pada cerita manusia. Saya percaya foto terbaik lahir dari momen yang tidak dipaksakan.\n\nSudah bekerja bersama brand, majalah, dan ratusan pasangan di seluruh Indonesia.',aboutPhoto:''},
experience:[{role:'Fotografer Freelance',org:'Mandiri',period:'2019 - sekarang',desc:'Wedding, portrait, dan editorial untuk klien perorangan dan brand.'},{role:'Fotografer Junior',org:'Studio Lensa',period:'2016 - 2019',desc:'Foto produk dan event, asisten fotografer senior.'}],
albums:[['golden-hour','Golden Hour','Portrait'],['bromo','Bromo','Travel'],['anya-reza','Anya & Reza','Wedding']].map(a=>({id:a[0],title:a[1],category:a[2],desc:'Ganti deskripsi ini lewat dashboard admin.',folder:''}))};
let C;
const S=(v,n=300)=>String(v==null?'':v).slice(0,n);
const gid=s=>{s=S(s,400).trim();const m=s.match(/\/(?:folders|d)\/([\w-]{10,80})/)||s.match(/[?&]id=([\w-]{10,80})/)||(/^[\w-]{10,80}$/.test(s)?[0,s]:null);return m?m[1]:''};
function clean(b){const s=b.site||{},site={};
for(const k of Object.keys(DEF.site))site[k]=S(s[k],k==='aboutBody'?4000:400);
site.aboutPhoto=gid(site.aboutPhoto);
const experience=(b.experience||[]).slice(0,50).map(x=>({role:S(x.role,120),org:S(x.org,120),period:S(x.period,60),desc:S(x.desc,1000)}));
const seen=new Set(),albums=(b.albums||[]).slice(0,100).map(a=>{let id=S(a.id,60).replace(/[^a-z0-9-]/g,'');if(!id||seen.has(id))id='a'+crypto.randomBytes(4).toString('hex');seen.add(id);
return{id,title:S(a.title,120),category:S(a.category,40),desc:S(a.desc,600),folder:gid(a.folder)}});
return{site,experience,albums}}

// ---- Google Drive ----
const lc=new Map(),th=new Map();
async function list(folder){const h=lc.get(folder);if(h&&Date.now()-h.t<6e5)return h.p;
try{const files=[];let tok='';
do{const u=new URL(DRIVE),ps={q:`'${folder}' in parents and mimeType contains 'image/' and trashed=false`,fields:'nextPageToken,files(id,thumbnailLink,imageMediaMetadata(width,height))',orderBy:'name',pageSize:'200',key:KEY};if(tok)ps.pageToken=tok;u.search=new URLSearchParams(ps);
const r=await fetch(u,{signal:AbortSignal.timeout(8000)}),j=await r.json().catch(()=>({}));
if(!r.ok){const e=new Error((j.error&&j.error.message)||'Drive error '+r.status);e.status=r.status;throw e}
files.push(...(j.files||[]));tok=j.nextPageToken||''}while(tok&&files.length<600);
const p=files.map(f=>{if(f.thumbnailLink){if(th.size>5000)th.clear();th.set(f.id,f.thumbnailLink)}const m=f.imageMediaMetadata||{};return{id:f.id,w:m.width||0,h:m.height||0}});
lc.set(folder,{t:Date.now(),p});return p}catch(e){if(h)return h.p;throw e}}

const app=express();app.set('trust proxy',1);app.disable('x-powered-by');
app.use((q,r,n)=>{r.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});if(q.path.startsWith('/api'))r.set('Cache-Control','no-store');n()});
app.use(express.json({limit:'1mb'}));

const tries=new Map();
app.post('/api/login',(q,r)=>{const t=tries.get(q.ip)||{n:0,x:Date.now()+9e5};if(Date.now()>t.x){t.n=0;t.x=Date.now()+9e5}
if(t.n>=8)return r.status(429).json({error:'Terlalu banyak percobaan. Coba lagi 15 menit lagi.'});
if(!crypto.timingSafeEqual(sha(S(q.body&&q.body.password,200)),sha(PASS))){t.n++;tries.set(q.ip,t);return r.status(401).json({error:'Password salah'})}
r.set('Set-Cookie','sid='+token()+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800'+(q.secure?'; Secure':''));r.json({ok:1})});
app.post('/api/logout',(q,r)=>{r.set('Set-Cookie','sid=; HttpOnly; Path=/; Max-Age=0');r.json({ok:1})});

app.get('/api/site',async(q,r)=>{const albums=await Promise.all(C.albums.map(async a=>{const o={id:a.id,title:a.title,category:a.category,desc:a.desc,count:0,cover:''};
if(KEY&&a.folder)try{const p=await list(a.folder);o.count=p.length;o.cover=p[0]?p[0].id:''}catch{}return o}));
r.json({site:C.site,experience:C.experience,albums})});
app.get('/api/album/:id',async(q,r)=>{const a=C.albums.find(x=>x.id===q.params.id);if(!a)return r.sendStatus(404);
let photos=[],error='';if(!a.folder||!KEY)error='kosong';else try{photos=await list(a.folder)}catch{error='drive'}r.json({photos,error})});

const WS=[400,800,1600,2400];
app.get('/img/:id',async(q,r)=>{const id=q.params.id;if(!/^[\w-]{10,80}$/.test(id))return r.sendStatus(404);
const w=WS.find(x=>x>=(+q.query.w||800))||2400,t=th.get(id);
const url=t?t.replace(/=[sw]\d+[^=]*$/,'='+'w'+w):`https://drive.google.com/thumbnail?id=${id}&sz=w${w}`;
try{const u=await fetch(url,{signal:AbortSignal.timeout(15000)}),ct=u.headers.get('content-type')||'';if(!u.ok||!ct.startsWith('image/'))throw 0;
r.set({'Content-Type':ct,'Cache-Control':'public, max-age=604800'});const s=Readable.fromWeb(u.body);s.on('error',()=>r.destroy());s.pipe(r)}catch{r.sendStatus(502)}});

app.get('/api/admin/content',auth,(q,r)=>r.json(C));
app.put('/api/admin/content',auth,async(q,r)=>{try{const n=clean(q.body||{});await store.save(n);C=n;lc.clear();r.json(C)}catch(e){r.status(500).json({error:'Gagal menyimpan ke database: '+e.message})}});
app.get('/api/admin/drive-check',auth,async(q,r)=>{const f=gid(q.query.folder);if(!f)return r.status(400).json({error:'Link atau ID folder tidak valid'});
if(!KEY)return r.status(400).json({error:'GOOGLE_API_KEY belum diisi di server'});lc.delete(f);
try{r.json({count:(await list(f)).length})}catch(e){r.status(400).json({error:e.status===404?'Folder tidak ditemukan. Cek linknya.':e.status===403?'Akses ditolak. Pastikan folder dibagikan ke "Siapa saja yang memiliki link" dan Drive API sudah diaktifkan. ('+e.message+')':'Gagal membaca folder: '+e.message})}});
app.get('/admin',(q,r)=>{r.set('X-Robots-Tag','noindex');r.sendFile(path.join(__dirname,'public','admin.html'))});
app.use(express.static(path.join(__dirname,'public')));

(async()=>{try{C=await store.load();if(!C){C=DEF;await store.save(C)}}catch(e){console.error('Gagal terhubung ke Firestore:',e.message,'\nPastikan Firestore sudah dibuat (Build > Firestore Database > Create database).');process.exit(1)}
app.listen(PORT,()=>console.log('Jalan di http://localhost:'+PORT+'  (admin: /admin)'))})();
