import { firebaseConfig } from './firebase-config.js';
const version='12.14.0';
let authService;
async function client() {
  if (authService) return authService;
  const [app, auth] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/'+version+'/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/'+version+'/firebase-auth.js')
  ]);
  const firebaseApp=app.getApps().length?app.getApp():app.initializeApp(firebaseConfig);
  const instance=auth.getAuth(firebaseApp);
  await auth.setPersistence(instance,auth.browserLocalPersistence);
  authService={instance,auth};
  return authService;
}
export async function loginFirebase(email,password) {
  const {instance,auth}=await client();
  const credentials=await auth.signInWithEmailAndPassword(instance,email,password);
  return credentials.user;
}
export async function restoreFirebase() {
  const {instance,auth}=await client();
  await auth.authStateReady(instance);
  return instance.currentUser;
}
export async function logoutFirebase() {
  const {instance,auth}=await client();
  await auth.signOut(instance);
}

export async function recuperarSenhaFirebase(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new Error('Informe um e-mail válido para recuperar a senha.');
  }
  const { instance, auth } = await client();
  await auth.sendPasswordResetEmail(instance, clean);
  return true;
}
