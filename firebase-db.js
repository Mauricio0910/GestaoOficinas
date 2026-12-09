import {
  USE_FIREBASE,
  FIREBASE_TENANT_ID,
  firebaseConfig
} from './firebase-config.js';

const SDK_VERSION = '12.14.0';
// Usuários de Authentication são geridos separadamente; nunca gravar usuários legados com senhas.
const DATA_COLLECTIONS = ['clientes', 'veiculos', 'servicos', 'pecas', 'ordens', 'logs', 'catalogoVeiculos', 'catalogoPartes', 'catalogoPecas', 'servicosCatalogo'];

let firebaseApp = null;
let firestore = null;
let fb = null;
let saveQueue = Promise.resolve();
let lastPersisted = null;

function isPlaceholder(value) {
  return !value || String(value).includes('COLE_AQUI') || String(value).includes('SEU_');
}

function hasValidFirebaseConfig() {
  return Boolean(
    USE_FIREBASE &&
    firebaseConfig &&
    !isPlaceholder(firebaseConfig.apiKey) &&
    !isPlaceholder(firebaseConfig.projectId) &&
    !isPlaceholder(firebaseConfig.appId)
  );
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function sanitizeForFirestore(value) {
  if (value === undefined) return null;
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString();

  if (Array.isArray(value)) {
    return value.map(sanitizeForFirestore);
  }

  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = sanitizeForFirestore(val);
    }
    return out;
  }

  return value;
}

function sortByDateDesc(arr, field) {
  return arr.sort((a, b) => String(b[field] || '').localeCompare(String(a[field] || '')));
}

async function importFirebaseSdk() {
  const [appSdk, firestoreSdk, authSdk] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-firestore.js`),
    import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-auth.js`)
  ]);

  fb = {
    initializeApp: appSdk.initializeApp,
    getApps: appSdk.getApps,
    getApp: appSdk.getApp,
    getFirestore: firestoreSdk.getFirestore,
    getAuth: authSdk.getAuth,
    doc: firestoreSdk.doc,
    getDoc: firestoreSdk.getDoc,
    setDoc: firestoreSdk.setDoc,
    collection: firestoreSdk.collection,
    getDocs: firestoreSdk.getDocs,
    writeBatch: firestoreSdk.writeBatch
  };
}

async function commitInBatches(operations) {
  const chunkSize = 400;

  for (let i = 0; i < operations.length; i += chunkSize) {
    const batch = fb.writeBatch(firestore);
    for (const op of operations.slice(i, i + chunkSize)) {
      if (op.type === 'set') batch.set(op.ref, op.data);
      if (op.type === 'delete') batch.delete(op.ref);
    }
    await batch.commit();
  }
}

export const firebaseStore = {
  enabled: false,
  permissionError: false,
  tenantId: FIREBASE_TENANT_ID || 'oficina_demo',

  async init() {
    if (!hasValidFirebaseConfig()) {
      this.enabled = false;
      return false;
    }

    if (this.enabled) return true;

    await importFirebaseSdk();
    firebaseApp = fb.getApps().length ? fb.getApp() : fb.initializeApp(firebaseConfig);
    firestore = fb.getFirestore(firebaseApp);
    this.enabled = true;

    return true;
  },

  configDoc() {
    return fb.doc(firestore, 'oficinas', this.tenantId, 'meta', 'config');
  },

  collectionRef(name) {
    return fb.collection(firestore, 'oficinas', this.tenantId, name);
  },

  docRef(name, id) {
    return fb.doc(firestore, 'oficinas', this.tenantId, name, id);
  },

  async loadOrSeed(seedDatabase) {
    if (!this.enabled) return clone(seedDatabase);

    const configSnapshot = await fb.getDoc(this.configDoc());

    if (!configSnapshot.exists()) {
      throw new Error('A oficina não tem configuração no Firestore. Criação automática de dados demo bloqueada.');
    }

    const loaded = {
      config: configSnapshot.data(),
      session: null,
      users: [],
      clientes: [],
      veiculos: [],
      servicos: [],
      pecas: [],
      ordens: [],
      logs: [],
      catalogoVeiculos: [],
      catalogoPartes: [],
      catalogoPecas: [],
      servicosCatalogo: []
    };

    for (const name of DATA_COLLECTIONS) {
      const snapshot = await fb.getDocs(this.collectionRef(name));
      loaded[name] = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    }

    // Consulta somente o próprio vínculo; a listagem geral requer perfil de gestão.
    const currentUid = fb.getAuth(firebaseApp).currentUser?.uid;
    if (!currentUid) throw new Error('Sessão Firebase encerrada. Entre novamente.');
    const myMembership = await fb.getDoc(this.docRef('membros', currentUid));
    if (!myMembership.exists() || myMembership.data().ativo !== true)
      throw new Error('Conta não vinculada à oficina ou acesso bloqueado.');
    const own = myMembership.data();
    let membros = [{ id:currentUid, nome:own.nome, email:own.email,
      perfil:own.perfil, ativo:own.ativo, criadoEm:own.criadoEm }];
    if (own.perfil === 'ADMIN' || own.perfil === 'GESTOR') {
      const memberSnapshot = await fb.getDocs(this.collectionRef('membros'));
      membros = memberSnapshot.docs.map(doc => {
        const { nome, email, perfil, ativo, criadoEm } = doc.data();
        return { id:doc.id, nome, email, perfil, ativo, criadoEm };
      });
    }
    // Preserva os IDs antigos dos mecânicos apenas para o administrador
    // migrar referências históricas. NUNCA traz o campo senha ao app.
    let historicos = [];
    try {
      const legacy = await fb.getDocs(this.collectionRef('users'));
      historicos = legacy.docs.map(doc => {
        const { senha, ...dados } = doc.data();
        return { ...dados, id:doc.id };
      });
    } catch (err) {
      if (err?.code !== 'permission-denied') throw err;
    }
    loaded.users = historicos.concat(membros.filter(user => !historicos.some(old => old.id === user.id)));
    sortByDateDesc(loaded.logs, 'data');
    sortByDateDesc(loaded.ordens, 'dataAbertura');
    lastPersisted = clone(loaded);
    return loaded;
  },

  async save(database) {
    if (!this.enabled) return false;
    const snapshot = clone(database);

    saveQueue = saveQueue
      .catch(() => undefined)
      .then(() => this.saveNow(snapshot));

    return saveQueue;
  },

  async saveNow(database) {
    if (!this.enabled) return false;
    if (!lastPersisted) throw new Error('Dados não carregados; gravação bloqueada para evitar perda de informações.');

    const changes = [];
    const previousConfig = sanitizeForFirestore(lastPersisted.config || {});
    const currentConfig = sanitizeForFirestore(database.config || {});
    if (JSON.stringify(previousConfig) !== JSON.stringify(currentConfig)) {
      changes.push({type:'set',ref:this.configDoc(),data:currentConfig});
    }
    for (const name of DATA_COLLECTIONS) {
      const old = new Map((lastPersisted[name] || [])
        .filter(item => item && item.id)
        .map(item => [String(item.id),sanitizeForFirestore(item)]));
      for (const item of (database[name] || []).filter(item => item && item.id)) {
        const data = sanitizeForFirestore(item);
        if (JSON.stringify(old.get(String(item.id))) !== JSON.stringify(data)) {
          changes.push({type:'set',ref:this.docRef(name,String(item.id)),data});
        }
      }
    }
    await commitInBatches(changes);
    // As exclusões de registros operacionais exigem API pontual com auditoria.
    lastPersisted = clone(database);
    return true;
  }
};
