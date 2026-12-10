import {
  USE_FIREBASE,
  FIREBASE_TENANT_ID,
  firebaseConfig
} from './firebase-config.js';
import { sanitizarOrdemTecnica, validarProjecaoTecnica } from './ordens-projecoes.js';

const SDK_VERSION = '12.14.0';
// Registros comerciais nunca são baixados pelas contas operacionais.
// A coleção técnica é uma projeção sem dados financeiros.
const DATA_COLLECTIONS = ['clientes', 'veiculos', 'servicos', 'pecas', 'ordens',
  'ordensTecnicas', 'logs', 'catalogoVeiculos', 'catalogoPartes',
  'catalogoPecas', 'servicosCatalogo'];
const ROLE_COLLECTIONS = Object.freeze({
  ADMIN: DATA_COLLECTIONS,
  GESTOR: DATA_COLLECTIONS,
  FINANCEIRO: ['clientes','veiculos','servicos','pecas','ordens'],
  ATENDENTE: ['ordensTecnicas'],
  MECANICO: ['ordensTecnicas']
});
let firebaseApp = null;
let firestore = null;
let fb = null;
let saveQueue = Promise.resolve();
let lastPersisted = null;
let writeBlocked = false;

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
    query: firestoreSdk.query,
    where: firestoreSdk.where,
    writeBatch: firestoreSdk.writeBatch,
    runTransaction: firestoreSdk.runTransaction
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

function canonical(value) {
  if(Array.isArray(value)) return value.map(canonical);
  if(value&&typeof value==='object') {
    const obj={};
    for(const k of Object.keys(value).sort()) obj[k]=canonical(value[k]);
    return obj;
  }
  return value;
}
function equalData(a,b) {
  return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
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

    // Autorização antes de qualquer acesso a documentos operacionais ou meta.
    const currentUid = fb.getAuth(firebaseApp).currentUser?.uid;
    if (!currentUid) throw new Error('Sessão Firebase encerrada. Entre novamente.');
    const myMembership = await fb.getDoc(this.docRef('membros',currentUid));
    if (!myMembership.exists() || myMembership.data().ativo !== true)
      throw new Error('Conta não vinculada à oficina ou acesso bloqueado.');
    const own = myMembership.data();
    const collections = ROLE_COLLECTIONS[own.perfil];
    if (!collections) throw new Error('Perfil não reconhecido para esta oficina.');
    // Funcionários não recebem configurações internas, chaves ou comissões.
    let config = {nomeFantasia:'Oficina', garantiaPadraoDias:90,
      comissaoPadrao:0, licencaStatus:'RESTRITO', licencaTenant:this.tenantId};
    if (own.perfil === 'ADMIN' || own.perfil === 'GESTOR' || own.perfil === 'FINANCEIRO') {
      const configSnapshot = await fb.getDoc(this.configDoc());
      if (!configSnapshot.exists()) throw new Error('Configuração da oficina não localizada.');
      config = configSnapshot.data();
    }

    const loaded = {
      config,
      session: null,
      users: [],
      clientes: [],
      veiculos: [],
      servicos: [],
      pecas: [],
      ordens: [],
      ordensTecnicas: [],
      logs: [],
      catalogoVeiculos: [],
      catalogoPartes: [],
      catalogoPecas: [],
      servicosCatalogo: []
    };

    for(const name of collections) {
      const source = (name==='ordensTecnicas' && own.perfil==='MECANICO')
        ? fb.query(this.collectionRef(name),fb.where('mecanicosIds','array-contains',currentUid))
        : this.collectionRef(name);
      const snapshot = await fb.getDocs(source);
      loaded[name] = snapshot.docs.map(d => ({id:d.id,...d.data()}));
    }
    let membros = [{id:currentUid,nome:own.nome,email:own.email,
      perfil:own.perfil,ativo:own.ativo,criadoEm:own.criadoEm}];
    if (own.perfil === 'ADMIN' || own.perfil === 'GESTOR') {
      const memberSnapshot = await fb.getDocs(this.collectionRef('membros'));
      membros = memberSnapshot.docs.map(doc => {
        const {nome,email,perfil,ativo,criadoEm} = doc.data();
        return {id:doc.id,nome,email,perfil,ativo,criadoEm};
      });
    }
    // Preserva os IDs antigos dos mecânicos apenas para o administrador
    // migrar referências históricas. NUNCA traz o campo senha ao app.
    let historicos = [];
    try {
      if (own.perfil !== 'ADMIN') throw Object.assign(new Error('Não autorizado'),{code:'permission-denied'});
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
    writeBlocked = false;
    return loaded;
  },

  async reconciliarDiagnosticoTecnico(osId) {
    if (!this.enabled || writeBlocked) throw new Error('Reabra o aplicativo antes de conciliar diagnósticos.');
    const uid=fb.getAuth(firebaseApp).currentUser?.uid;
    if (!uid) throw new Error('Sua sessão foi encerrada.');
    const membership=await fb.getDoc(this.docRef('membros',uid));
    if (!membership.exists() || membership.data().ativo!==true
      || !['ADMIN','GESTOR'].includes(membership.data().perfil))
      throw new Error('Somente administrador ou gestor pode conciliar diagnósticos.');
    if(!osId || typeof osId!=='string')throw new Error('ID da OS inválido.');
    const comercialRef=this.docRef('ordens',osId);
    const tecnicaRef=this.docRef('ordensTecnicas',osId);
    const logId=uid+'__'+'conciliacao-'+Date.now().toString(36)+'-'+
      Array.from(crypto.getRandomValues(new Uint8Array(10)),b=>b.toString(16).padStart(2,'0')).join('');
    const logRef=this.docRef('logs',logId);
    const result=await fb.runTransaction(firestore,async tx=>{
      const [comercial,tecnica]=await Promise.all([tx.get(comercialRef),tx.get(tecnicaRef)]);
      if(!comercial.exists()||!tecnica.exists())throw new Error('OS comercial ou técnica não encontrada.');
      const source=comercial.data();
      const target=tecnica.data();
      if(typeof target.diagnosticoOrigem!=='string')
        throw new Error('Projeção histórica sem diagnóstico original. Migre a OS antes de conciliar.');
      const original=String(target.diagnosticoOrigem||'');
      const changed=String(target.diagnostico||'');
      const current=String(source.diagnostico||'');
      if(current!==original)
        throw new Error('CONFLITO_DE_EDICAO: Gestor e mecânico alteraram o diagnóstico. Revisão manual necessária; nenhum dado foi sobrescrito.');
      if(changed===original)return {updated:false};
      const at=new Date().toISOString();
      tx.update(comercialRef,{diagnostico:changed});
      tx.update(tecnicaRef,{diagnosticoOrigem:changed});
      tx.set(logRef,{
        id:logId,entidade:'ordens_servico',idEntidade:osId,
        acao:'CONCILIAR_DIAGNOSTICO_TECNICO',usuarioId:uid,
        usuarioNome:String(membership.data().nome||'Gestor'),
        dadosAntes:{diagnostico:original},
        dadosDepois:{diagnostico:changed},
        data:at
      });
      return {updated:true};
    });
    // A cópia local pode estar desatualizada após o commit. Exigir recarga.
    if(result.updated)writeBlocked=true;
    return result;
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
    if (writeBlocked) throw new Error('Gravação suspensa: há alterações simultâneas ou falha de persistência. Reabra o aplicativo para atualizar os dados.');

    const uid=fb.getAuth(firebaseApp).currentUser?.uid;
    if(!uid)throw new Error('Sessão de trabalho encerrada.');
    const membroSnap=await fb.getDoc(this.docRef('membros',uid));
    if(!membroSnap.exists()||membroSnap.data().ativo!==true)
      throw new Error('Seu vínculo com a oficina não está ativo.');
    const papel=membroSnap.data().perfil;
    const changes = [];
    const generatedProjections = [];
    const previousConfig = sanitizeForFirestore(lastPersisted.config || {});
    const currentConfig = sanitizeForFirestore(database.config || {});
    const gerencia = papel === 'ADMIN' || papel === 'GESTOR';
    // Configuração local (inclusive deviceId) não deve provocar gravação
    // na meta/config de funcionários sem autorização gerencial.
    if (gerencia && !equalData(previousConfig,currentConfig)) {
      changes.push({ref:this.configDoc(),before:previousConfig,after:currentConfig});
    }
    // As coleções operacionais não devem permitir escritas laterais a partir
    // de mudanças de estado locais. Firestore aplica as regras definitivas.
    const writableCollections = gerencia ? DATA_COLLECTIONS
      : papel === 'MECANICO' ? ['ordensTecnicas'] : [];
    for (const name of writableCollections) {
      // Gerência nunca regrava diretamente uma projeção técnica carregada:
      // alterações da equipe podem ter ocorrido desde o carregamento.
      // Projeções gerenciais são derivadas somente de mudanças comerciais.
      if (name === 'ordensTecnicas' && ['ADMIN','GESTOR'].includes(papel)) continue;
      const old = new Map((lastPersisted[name] || [])
        .filter(item => item && item.id)
        .map(item => [String(item.id),sanitizeForFirestore(item)]));
      for (const item of (database[name] || []).filter(item => item && item.id)) {
        const data = sanitizeForFirestore(item);
        const before = old.get(String(item.id)) ?? null;
        if (JSON.stringify(before) !== JSON.stringify(data)) {
          changes.push({ref:this.docRef(name,String(item.id)),before,after:data});
        }
      }
    }
    // Gerentes mantêm a projeção técnica em sincronia, no mesmo commit
    // transacional da OS comercial. Falha por conflito em qualquer uma delas
    // aborta ambas as alterações; nunca publicar projeção sem a OS.
    if ((papel === 'ADMIN' || papel === 'GESTOR') &&
        changes.some(x=>x.ref.parent.id==='ordens')) {
      const existing = new Map((lastPersisted.ordensTecnicas||[]).map(x=>[String(x.id),sanitizeForFirestore(x)]));
      const clientMap = new Map((database.clientes||[]).map(x=>[String(x.id),x]));
      const vehicleMap = new Map((database.veiculos||[]).map(x=>[String(x.id),x]));
      for (const changed of changes.filter(x=>x.ref.parent.id==='ordens')) {
        const os = changed.after;
        const cliente=clientMap.get(String(os.clienteId))||{};
        const veiculo=vehicleMap.get(String(os.veiculoId))||{};
        const after=sanitizarOrdemTecnica(os,{
          clienteNome:cliente.nome||'',
          marca:veiculo.marca||'',
          modelo:veiculo.modelo||'',
          placa:veiculo.placa||''
        });
        if(!validarProjecaoTecnica(after))
          throw new Error('Projeção técnica inválida: gravação da OS bloqueada.');
        const before=existing.get(String(os.id))??null;
        // Uma atualização gerencial não pode descartar diagnóstico ainda não
        // conciliado do mecânico, mesmo se ambos foram carregados nesta sessão.
        if(before && typeof before.diagnosticoOrigem === 'string'
            && String(before.diagnostico||'')!==String(before.diagnosticoOrigem||'')){
          throw new Error('DIAGNOSTICO_PENDENTE: Há diagnóstico técnico não conciliado na OS '
            +String(os.numero||os.id)+'. Sincronize na área Ordens antes de salvar alterações comerciais.');
        }
        if(!equalData(before,after)){
          changes.push({ref:this.docRef('ordensTecnicas',String(os.id)),before,after});
          generatedProjections.push(after);
        }
      }
    }
    if (!changes.length) return true;
    // Firestore limita o volume de leituras/escritas por transação.
    // Falhar com mensagem é mais seguro que salvar apenas parte de um lote.
    if (changes.length > 100) throw new Error('Muitas alterações simultâneas ('+changes.length+'). Divida o processamento em operações menores.');

    try {
      await fb.runTransaction(firestore,async tx=>{
        // Todas as leituras devem acontecer antes de qualquer escrita.
        const remote = [];
        for (const change of changes) {
          const snap = await tx.get(change.ref);
          const serverData = snap.exists() ? sanitizeForFirestore(snap.data()) : null;
          // Dados antigos podem não ter campo "id" dentro do documento;
          // a leitura do aplicativo injeta esse campo a partir do caminho.
          const comparedData = serverData && change.before?.id
            && !Object.prototype.hasOwnProperty.call(serverData,'id')
              ? {id:change.before.id,...serverData} : serverData;
          remote.push(comparedData);
        }
        // Não sobrescrever dados alterados no servidor depois de nosso último carregamento.
        for(let i=0;i<changes.length;i++){
          const change=changes[i];
          const expected=change.before;
          const actual=remote[i];
          if (!equalData(expected,actual)) {
            throw new Error('CONFLITO_DE_EDICAO: Outro usuário modificou um registro. Seus dados não foram sobrescritos. Recarregue a página para obter a versão atual.');
          }
        }
        for(const change of changes) tx.set(change.ref,change.after);
      });
      lastPersisted = clone(database);
      if(generatedProjections.length){
        const byId=new Map((lastPersisted.ordensTecnicas||[]).map(x=>[String(x.id),x]));
        for(const tech of generatedProjections) byId.set(String(tech.id),tech);
        lastPersisted.ordensTecnicas=[...byId.values()];
      }
      return true;
    } catch(err) {
      writeBlocked = true;
      throw err;
    }
  }
};
