/**
 * Uso no terminal confiável após configurar Application Default Credentials:
 * GOOGLE_APPLICATION_CREDENTIALS=<arquivo seguro local> node scripts/atribuir-claims.mjs <UID> <oficinaId> <admin|gestor|tecnico|atendente>
 * NÃO armazene JSON de serviço no repositório.
 */
import admin from 'firebase-admin';
const [uid, oficinaId, role] = process.argv.slice(2);
const roles = ['admin','gestor','tecnico','atendente'];
if(!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(oficinaId||'') || !roles.includes(role)) {
 console.error('Uso: node scripts/atribuir-claims.mjs UID oficinaId admin|gestor|tecnico|atendente');
 process.exit(2);
}
admin.initializeApp({credential:admin.credential.applicationDefault()});
const user=await admin.auth().getUser(uid);
if(!user.emailVerified)throw new Error('Verifique o e-mail antes de conceder acesso à oficina.');
const old=user.customClaims||{};
await admin.auth().setCustomUserClaims(uid,{...old,oficinaId,oficinaRole:role});
console.log('Permissões configuradas. O usuário precisa renovar o token (sair/entrar).');
