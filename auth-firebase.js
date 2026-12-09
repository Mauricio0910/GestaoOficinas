// Firebase Authentication central para o GestãoOficinas (plano Spark).
import {firebaseConfig,FIREBASE_TENANT_ID} from './firebase-config.js';
const V='12.14.0';
let impl=null;
async function services() {
 if(impl)return impl;
 const [app,auth]=await Promise.all([
  import('https://www.gstatic.com/firebasejs/'+V+'/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/'+V+'/firebase-auth.js')
 ]);
 const instance=app.getApps().length?app.getApp():app.initializeApp(firebaseConfig);
 const client=auth.getAuth(instance);
 await auth.setPersistence(client,auth.browserLocalPersistence);
 return impl={auth,client};
}
async function validate(user){
 if(!user)throw Error('Faça login com sua conta Firebase.');
 if(!user.emailVerified)throw Error('Verifique o e-mail no Firebase Authentication.');
 const claims=(await user.getIdTokenResult()).claims;
 if(claims.oficinaId!==FIREBASE_TENANT_ID)throw Error('Sua conta ainda não está vinculada a esta oficina. Solicite ao administrador a permissão de acesso.');
 if(!['admin','gestor','tecnico','atendente'].includes(claims.oficinaRole))throw Error('Perfil Firebase sem autorização para a oficina.');
 return {uid:user.uid,nome:user.displayName||user.email||'Usuário',email:user.email,perfil:claims.oficinaRole.toUpperCase(),ativo:true,oficinaId:claims.oficinaId};
}
export async function restoreFirebaseAuth(){
 const s=await services();
 await s.auth.authStateReady(s.client);
 return s.client.currentUser?validate(s.client.currentUser):null;
}
export async function loginFirebase(email,password){
 const s=await services();
 const credential=await s.auth.signInWithEmailAndPassword(s.client,email,password);
 return validate(credential.user);
}
export async function logoutFirebase(){
 const s=await services();
 await s.auth.signOut(s.client);
}
