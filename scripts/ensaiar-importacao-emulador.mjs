// Ensaiador seguro: SOMENTE Firebase Emulator local, nunca produção.
// Para executar: firebase emulators:exec ... "node scripts/ensaiar-importacao-emulador.mjs"
// Os arquivos utilizados devem ser dados SINTÉTICOS ou cópias autorizadas sem PII.
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,runTransaction,setDoc} from 'firebase/firestore';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {validarProjecaoTecnica} from '../ordens-projecoes.js';
import {validarPlanoImportacao} from './validar-plano-os.mjs';

const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const checksum=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');

function assertEmulator(projectId,host,port){
  if(!/^demo-[a-z0-9-]+$/.test(projectId)
    || !['127.0.0.1','localhost'].includes(host)
    || !Number.isInteger(Number(port)) || Number(port)<1
    || Number(port)>65535)
    throw Error('AMBIENTE_BLOQUEADO: somente projetos demo-* no emulador local.');
}

/**
 * Aplica uma transação ACID com no máximo 40 projeções. Modo padrão é apenas inspeção.
 * Cada tentativa exige hash da lista, ausência de documentos existentes e escopo idêntico.
 */
export async function ensaiarPlano({db,tenant,projecoes,backup,membros,hashConfirmado,gravar=false}){
  // Segunda barreira contra produção, inclusive para chamadas programáticas
  // diretas que não passam pela função executarEnsaio().
  if(!/^demo-[a-z0-9-]+$/.test(String(db?._databaseId?.projectId||'')))
    throw Error('PROJETO_BLOQUEADO: somente Firebase Emulator projeto demo-*.');
  if(tenant!=='oficina_teste_migracao')
    throw Error('TENANT_BLOQUEADO: usar somente oficina_teste_migracao no ensaio.');
  if(!Array.isArray(projecoes)||!projecoes.length||projecoes.length>40)
    throw Error('LIMITE: o ensaio aceita no máximo 40 projeções em uma transação.');
  if(hashConfirmado!==checksum(projecoes))throw Error('HASH_INCORRETO: conjunto alterado.');
  if(!projecoes.every(validarProjecaoTecnica))throw Error('Projeção inválida.');
  const refs=projecoes.map(item=>doc(db,'oficinas',tenant,'ordensTecnicas',item.id));
  const existing=[];
  for(const ref of refs) {
    const snap=await getDoc(ref);
    if(snap.exists())existing.push({id:ref.id,...snap.data()});
  }
  const plano=validarPlanoImportacao(projecoes,backup,membros,existing);
  if(!plano.prontoParaImportacao)throw Error('PRE_VALIDACAO_BLOQUEADA: '+plano.problemas.join('; '));
  if(!gravar)return {simulacao:true,gravacaoRealizada:false,total:projecoes.length,
    sha256:plano.hashSHA256};
  await runTransaction(db,async tx=>{
    // Todas as leituras antes de qualquer escrita. Aborta integralmente se
    // qualquer documento foi criado desde a pré-validação.
    const snaps=[];
    for(const ref of refs)snaps.push(await tx.get(ref));
    if(snaps.some(s=>s.exists()))throw Error('COLISAO_DE_ESCRITA: documento já existe.');
    for(let i=0;i<refs.length;i++)tx.set(refs[i],projecoes[i]);
  });
  for(let i=0;i<refs.length;i++){
    const check=await getDoc(refs[i]);
    if(!check.exists()||checksum(check.data())!==checksum(projecoes[i]))
      throw Error('FALHA_VERIFICACAO: conferir integridade após ensaio.');
  }
  return {simulacao:false,gravacaoRealizada:true,total:projecoes.length,
    sha256:plano.hashSHA256};
}

export async function executarEnsaio({projecoes,backup,membros,gravar=false,hashAutorizado=null}){
  const projectId=process.env.FIREBASE_PROJECT_ID||'demo-migracao-oficinas';
  const host=process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0]||'127.0.0.1';
  const port=process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1]||'8080';
  assertEmulator(projectId,host,port);
  if(gravar && (!hashAutorizado || hashAutorizado!==checksum(projecoes)))
    throw Error('CONFIRMACAO_INSUFICIENTE: para gravar no emulador informe o hash SHA-256 conferido no pré-voo.');
  const env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port),
    rules:readFileSync(new URL('../firebase/firestore.membros-staging.rules',import.meta.url),'utf8')}});
  try {
    await env.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),'oficinas','oficina_teste_migracao','membros','uid-admin'),{
        nome:'Administrador Teste',email:'admin@exemplo.invalid',perfil:'ADMIN',ativo:true,
        criadoEm:'2026-12-10T00:00:00.000Z',criadoPor:'uid-admin'
      });
    });
    const db=env.authenticatedContext('uid-admin',{email_verified:true}).firestore();
    return await ensaiarPlano({db,tenant:'oficina_teste_migracao',projecoes,
      backup,membros,hashConfirmado:checksum(projecoes),gravar});
  }finally{await env.cleanup();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [projFile,backupFile,membersFile,mode,hashFlag]=process.argv.slice(2);
  if(!projFile||!backupFile||!membersFile)
    throw Error('Uso: node scripts/ensaiar-importacao-emulador.mjs projecoes.json backup.json membros.json [--gravar-no-emulador --sha256=<hash_do_prevoo>]');
  if(mode&&mode!=='--gravar-no-emulador')throw Error('Modo inválido.');
  if(mode==='--gravar-no-emulador' && !/^--sha256=[a-f0-9]{64}$/.test(hashFlag||''))
    throw Error('Informe --sha256=<hash_do_prevoo> para ensaio com escrita.');
  if(!mode&&hashFlag)throw Error('Hash de autorização só pode acompanhar modo explícito.');
  const result=await executarEnsaio({
    projecoes:JSON.parse(readFileSync(projFile,'utf8')),
    backup:JSON.parse(readFileSync(backupFile,'utf8')),
    membros:JSON.parse(readFileSync(membersFile,'utf8')),
    gravar:mode==='--gravar-no-emulador',
    hashAutorizado:mode==='--gravar-no-emulador'?hashFlag.slice('--sha256='.length):null
  });
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}
