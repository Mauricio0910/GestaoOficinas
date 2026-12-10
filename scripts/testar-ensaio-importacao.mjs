import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc} from 'firebase/firestore';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {ensaiarPlano} from './ensaiar-importacao-emulador.mjs';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const env=await initializeTestEnvironment({
  projectId:'demo-migracao-oficinas',
  firestore:{host:'127.0.0.1',port:8080,
    rules:readFileSync('firebase/firestore.membros-staging.rules','utf8')}
});
const tenant='oficina_teste_migracao';
const projecoes=[{id:'os-01',numero:1,versaoProjecao:1,status:'ABERTA',
  diagnostico:'Inspeção',diagnosticoOrigem:'Inspeção',
  mecanicosIds:['uid-tech'],clienteResumo:{nome:'Exemplo'},
  veiculoResumo:{marca:'Ford',modelo:'Ka',placa:'ABC1D23'}}];
const backup={clientes:[{id:'c1'}],veiculos:[{id:'v1'}],
  ordens:[{id:'os-01',numero:1,diagnostico:'Inspeção'}]};
const membros=[{id:'uid-tech',perfil:'MECANICO',ativo:true}];
try{
  await env.withSecurityRulesDisabled(async c=>{
    await setDoc(doc(c.firestore(),'oficinas',tenant,'membros','uid-admin'),{
      nome:'Administrador',email:'adm@exemplo.invalid',perfil:'ADMIN',ativo:true,
      criadoEm:'2026-12-10',criadoPor:'uid-admin'
    });
  });
  const db=env.authenticatedContext('uid-admin',{email_verified:true}).firestore();
  const ref=doc(db,'oficinas',tenant,'ordensTecnicas','os-01');
  const common={db,tenant,projecoes,backup,membros,hashConfirmado:hash(projecoes)};
  const dry=await ensaiarPlano(common);
  assert.equal(dry.gravacaoRealizada,false);
  assert.equal((await getDoc(ref)).exists(),false);
  await assert.rejects(ensaiarPlano({...common,tenant:'oficina_demo',gravar:true}),/TENANT_BLOQUEADO/);
  await assert.rejects(ensaiarPlano({...common,hashConfirmado:'invalido',gravar:true}),/HASH_INCORRETO/);
  await assert.rejects(ensaiarPlano({...common,membros:[{id:'uid-tech',perfil:'GESTOR',ativo:true}],gravar:true}),/PRE_VALIDACAO_BLOQUEADA/);
  assert.equal((await getDoc(ref)).exists(),false);
  const applied=await ensaiarPlano({...common,gravar:true});
  assert.equal(applied.gravacaoRealizada,true);
  const created=(await getDoc(ref)).data();
  assert.equal(created.diagnostico,'Inspeção');
  assert.equal(created.mecanicosIds[0],'uid-tech');
  assert.equal(created.valorUnitario,undefined);
  await assert.rejects(ensaiarPlano({...common,gravar:true}),/PRE_VALIDACAO_BLOQUEADA/);
  assert.deepEqual((await getDoc(ref)).data(),created);
  console.log('Ensaio emulador: prévia sem escrita, migração atômica, bloqueios e integridade aprovados.');
}finally{await env.cleanup();}
