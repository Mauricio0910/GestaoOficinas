import {firebaseConfig,FIREBASE_TENANT_ID} from './firebase-config.js';
const VERSION='12.14.0', LIMIT=5*1024*1024;
let sdk=null, urls=[];
async function init(){
 if(sdk)return sdk;
 const [a,b,c]=await Promise.all(['firebase-app','firebase-auth','firebase-storage'].map(n=>import('https://www.gstatic.com/firebasejs/'+VERSION+'/'+n+'.js')));
 const app=a.getApps().length?a.getApp():a.initializeApp(firebaseConfig);
 return sdk={auth:b,storage:c,user:b.getAuth(app),bucket:c.getStorage(app)};
}
function safe(v){return String(v).replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,120)}
function status(el,msg){el.querySelector('[data-message]').textContent=msg}
async function permitted(){
 const m=await init(),u=m.user.currentUser;
 if(!u||!u.emailVerified)throw Error('Entre com usuário Firebase de e-mail verificado.');
 const claims=(await u.getIdTokenResult()).claims;
 if(claims.oficinaId!==FIREBASE_TENANT_ID||!['admin','gestor','tecnico'].includes(claims.oficinaRole))throw Error('Usuário não autorizado nesta oficina.');
 return m;
}
async function refresh(id,el){
 const m=await permitted(),dir=m.storage.ref(m.bucket,'oficinas/'+safe(FIREBASE_TENANT_ID)+'/ordens/'+safe(id)+'/fotos');
 const photos=(await m.storage.listAll(dir)).items;
 urls.forEach(URL.revokeObjectURL);urls=[];
 const area=el.querySelector('[data-gallery]');area.replaceChildren();
 for(const f of photos){
  const meta=await m.storage.getMetadata(f),blob=await m.storage.getBlob(f),url=URL.createObjectURL(blob);urls.push(url);
  const card=document.createElement('div');card.className='os-photo-card';
  const img=document.createElement('img');img.src=url;img.loading='lazy';img.alt='Foto de vistoria';
  const desc=document.createElement('small');desc.textContent=(meta.customMetadata?.categoria||'Foto')+' · '+new Date(meta.timeCreated).toLocaleString('pt-BR');
  const del=document.createElement('button');del.type='button';del.className='btn small danger';del.textContent='Excluir';
  del.onclick=async()=>{if(!confirm('Excluir fotografia?'))return;try{await m.storage.deleteObject(f);await refresh(id,el)}catch(e){status(el,e.message)}};
  card.append(img,desc,del);area.append(card);
 }
 status(el,photos.length+' fotografia(s) nesta OS.');
 return photos.length;
}
export async function mountFotosOS(id,el){
 el.innerHTML='<article class="card"><h3>Fotos e vistoria</h3><p class="hint">Imagens privadas no Firebase Storage. Faça login com usuário Firebase autorizado.</p><form data-login class="form-grid"><label>E-mail Firebase<input type="email" name="email" required autocomplete="username"></label><label>Senha Firebase<input type="password" name="password" required autocomplete="current-password"></label><button type="submit" class="btn">Autorizar fotos</button></form><form data-upload class="form-grid" hidden><label>Etapa<select name="categoria"><option>Entrada</option><option>Avaria</option><option>Execucao</option><option>Saida</option></select></label><label>Fotografia<input type="file" name="imagem" accept="image/jpeg,image/png,image/webp" capture="environment" required></label><button type="submit" class="btn primary">Salvar fotografia</button></form><p role="status" data-message></p><div class="os-photo-grid" data-gallery></div></article>';
 const login=el.querySelector('[data-login]'),upload=el.querySelector('[data-upload]');
 const ready=async()=>{await permitted();login.hidden=true;upload.hidden=false;await refresh(id,el)};
 login.onsubmit=async ev=>{ev.preventDefault();try{const m=await init(),fd=new FormData(login);await m.auth.signInWithEmailAndPassword(m.user,String(fd.get('email')),String(fd.get('password')));await ready()}catch(e){status(el,e.message)}finally{login.reset()}};
 upload.onsubmit=async ev=>{ev.preventDefault();const button=upload.querySelector('button');button.disabled=true;try{
  const m=await permitted(),fd=new FormData(upload),file=fd.get('imagem');
  if(!(file instanceof File)||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size===0||file.size>LIMIT)throw Error('Use JPG/PNG/WebP de até 5 MB.');
  const dir='oficinas/'+safe(FIREBASE_TENANT_ID)+'/ordens/'+safe(id)+'/fotos/';
  const old=await m.storage.listAll(m.storage.ref(m.bucket,dir));
  if(old.items.length>=20)throw Error('Limite recomendado de 20 fotografias atingido.');
  await m.storage.uploadBytes(m.storage.ref(m.bucket,dir+crypto.randomUUID()),file,{contentType:file.type,customMetadata:{categoria:String(fd.get('categoria')),ordem:String(id)}});
  upload.reset();await refresh(id,el)
 }catch(e){status(el,e.message)}finally{button.disabled=false}};
 try{await ready()}catch(e){status(el,e.message)}
}