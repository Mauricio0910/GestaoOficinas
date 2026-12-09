// Gestão de contas Firebase Authentication sem backend pago.
// Cadastro via instância secundária: preserva a sessão do administrador.
// A autorização efetiva é dada por regras Firestore sobre membros/{uid}.
import {firebaseConfig, FIREBASE_TENANT_ID} from './firebase-config.js';
const VERSION='12.14.0';
const ROLES={GESTOR:'Gestor',ATENDENTE:'Atendente',MECANICO:'Mecânico',FINANCEIRO:'Financeiro'};
let servicePromise;
function services(){
 if(!servicePromise)servicePromise=Promise.all([
  import('https://www.gstatic.com/firebasejs/'+VERSION+'/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/'+VERSION+'/firebase-auth.js'),
  import('https://www.gstatic.com/firebasejs/'+VERSION+'/firebase-firestore.js')
 ]).then(([app,auth,fs])=>{
  const primary=app.getApps().length?app.getApp():app.initializeApp(firebaseConfig);
  return {app,auth,fs,db:fs.getFirestore(primary),primaryAuth:auth.getAuth(primary)};
 }).catch(err=>{servicePromise=null;throw err;});
 return servicePromise;
}
function memberRef(s,uid){return s.fs.doc(s.db,'oficinas',FIREBASE_TENANT_ID,'membros',uid);}
function collectionRef(s){return s.fs.collection(s.db,'oficinas',FIREBASE_TENANT_ID,'membros');}
async function administrator(){
 const s=await services();
 const admin=s.primaryAuth.currentUser;
 if(!admin)throw Error('Faça login novamente no Firebase Authentication.');
 const my=s.fs.getDoc(memberRef(s,admin.uid));
 const snap=await my;
 if(!snap.exists()||snap.data().ativo!==true||snap.data().perfil!=='ADMIN')
   throw Error('O administrador ainda não tem permissão em membros/{UID}. Siga a etapa de ativação segura.');
 return s;
}
function randomPassword(){
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%&*';
 const values=crypto.getRandomValues(new Uint32Array(24));
 const prefix=['A','a','7','!'];
 const chars=prefix.concat(Array.from(values,v=>alphabet[v%alphabet.length]));
 for(let i=chars.length-1;i>0;i--){
  const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);
  [chars[i],chars[j]]=[chars[j],chars[i]];
 }
 return chars.join('');
}
export async function meuVinculo(){
 const s=await services();
 const user=s.primaryAuth.currentUser;
 if(!user)throw Error('Sessão Firebase encerrada.');
 const snap=await s.fs.getDoc(memberRef(s,user.uid));
 if(!snap.exists()||snap.data().ativo!==true)throw Error('Seu acesso não está vinculado à oficina ou foi bloqueado.');
 return {uid:user.uid,...snap.data()};
}

export async function listMembros(){
 const s=await administrator();
 const snap=await s.fs.getDocs(collectionRef(s));
 return snap.docs.map(d=>({uid:d.id,...d.data()}))
  .sort((a,b)=>String(a.nome||'').localeCompare(String(b.nome||''),'pt-BR'));
}
export async function cadastrarMembro({nome,email,perfil}){
 const s=await administrator();
 const cleanName=String(nome||'').trim();
 const cleanEmail=String(email||'').trim().toLowerCase();
 if(cleanName.length<2)throw Error('Informe o nome do funcionário.');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))throw Error('Informe um e-mail válido.');
 if(!Object.prototype.hasOwnProperty.call(ROLES,perfil))throw Error('Perfil inválido para autocadastro.');
 const password=randomPassword();
 const secondary=s.app.initializeApp(firebaseConfig,'provisionamento-'+crypto.randomUUID());
 const other=s.auth.getAuth(secondary);
 let uid=null;
 try{
  await s.auth.setPersistence(other,s.auth.inMemoryPersistence);
  const result=await s.auth.createUserWithEmailAndPassword(other,cleanEmail,password);
  uid=result.user.uid;
  await s.auth.updateProfile(result.user,{displayName:cleanName});
  await s.fs.setDoc(memberRef(s,uid),{
   nome:cleanName,email:cleanEmail,perfil,ativo:true,
   criadoEm:new Date().toISOString(),criadoPor:s.primaryAuth.currentUser.uid
  });
  let emailEnviado=false;
  try{await s.auth.sendEmailVerification(result.user);emailEnviado=true;}
  catch(error){console.warn('Não foi possível enviar verificação:',error?.code);}
  return {uid,email:cleanEmail,senhaInicial:password,emailEnviado};
 }catch(error){
  if(uid)throw Error('Conta criada no Authentication (UID '+uid+'), mas o cadastro da oficina falhou. Corrija as regras e vincule o UID manualmente antes de recriar. Detalhe: '+error.message);
  throw error;
 }finally{
  try{await s.auth.signOut(other);}catch{}
  try{await s.app.deleteApp(secondary);}catch{}
 }
}
export async function alterarStatusMembro(uid,ativo){
 const s=await administrator();
 if(uid===s.primaryAuth.currentUser.uid)throw Error('Não é permitido desativar sua própria conta.');
 const ref=memberRef(s,uid);
 const snap=await s.fs.getDoc(ref);
 if(!snap.exists())throw Error('Funcionário não encontrado.');
 if(snap.data().perfil==='ADMIN')throw Error('Não é permitido alterar administradores por esta interface.');
 await s.fs.updateDoc(ref,{ativo:Boolean(ativo)});
}
export function membrosRoles(){return ROLES;}
