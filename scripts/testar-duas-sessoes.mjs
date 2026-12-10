// Homologação de duas sessões lógicas separadas, com Firebase Emulator.
// Não acessa produção nem depende de navegador real.
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,runTransaction,updateDoc} from 'firebase/firestore';
import {readFileSync} from 'node:fs';
const env=await initializeTestEnvironment({
  projectId:'demo-concorrencia-oficinas',
  firestore:{host:'127.0.0.1',port:8080,
    rules:readFileSync('firebase/firestore.membros-staging.rules','utf8')}
});
const root='oficinas/oficina_demo_concorrencia';
try {
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    for(const [id,role] of [['uid-admin','ADMIN'],['uid-gestor','GESTOR'],['uid-mecanico','MECANICO']]){
      await setDoc(doc(db,root+'/membros/'+id),{
        nome:'Teste '+role,email:id+'@exemplo.invalid',perfil:role,
        ativo:true,criadoEm:'2026-12-10',criadoPor:'uid-admin'
      });
    }
  });
  const admin=env.authenticatedContext('uid-admin',{email_verified:true}).firestore();
  const gestor=env.authenticatedContext('uid-gestor',{email_verified:true}).firestore();
  const mecanico=env.authenticatedContext('uid-mecanico',{email_verified:true}).firestore();
  const comercial=doc(admin,root+'/ordens/os-duas-sessoes');
  const comercialG=doc(gestor,root+'/ordens/os-duas-sessoes');
  const tecnicaA=doc(admin,root+'/ordensTecnicas/os-duas-sessoes');
  const tecnicaM=doc(mecanico,root+'/ordensTecnicas/os-duas-sessoes');
  await setDoc(comercial,{
    id:'os-duas-sessoes',numero:150,status:'EM_EXECUCAO',
    diagnostico:'Original',pecas:[{preco:380,custo:130}],
    servicos:[{valorUnitario:900,comissaoPercentual:25}]
  });
  await setDoc(tecnicaA,{
    id:'os-duas-sessoes',numero:150,versaoProjecao:1,
    status:'EM_EXECUCAO',diagnostico:'Original',diagnosticoOrigem:'Original',
    clienteResumo:{nome:'Cliente Sintético'},
    veiculoResumo:{marca:'Ford',modelo:'Fiesta',placa:'AAA0A00'},
    mecanicosIds:['uid-mecanico']
  });

  // Duas abas com cópias anteriores. A última não pode sobrescrever a primeira.
  const oldA=(await getDoc(comercial)).data();
  const oldG=(await getDoc(comercialG)).data();
  assert.deepEqual(oldA,oldG);
  await runTransaction(admin,async tx=>{
    const snap=await tx.get(comercial);
    assert.deepEqual(snap.data(),oldA);
    tx.update(comercial,{status:'FINALIZADA'});
  });
  let conflitante=false;
  try {
    await runTransaction(gestor,async tx=>{
      const latest=await tx.get(comercialG);
      if(JSON.stringify(latest.data())!==JSON.stringify(oldG))
        throw Error('CONFLITO_DE_EDICAO');
      tx.update(comercialG,{status:'ABERTA'});
    });
  } catch(e) {conflitante=String(e.message).includes('CONFLITO_DE_EDICAO');}
  assert(conflitante,'A sessão desatualizada deve ser recusada');
  assert.equal((await getDoc(comercial)).data().status,'FINALIZADA');

  // Técnico altera uma cópia separada, preservando valores comerciais.
  await updateDoc(tecnicaM,{
    diagnostico:'Técnico: suspensão verificada',
    atualizadoEm:'2026-12-10T14:00:00Z',atualizadoPor:'uid-mecanico'
  });
  assert.equal((await getDoc(comercial)).data().diagnostico,'Original');
  assert.equal((await getDoc(comercial)).data().pecas[0].preco,380);
  const techBefore=(await getDoc(tecnicaA)).data();
  assert.equal(techBefore.diagnosticoOrigem,'Original');

  // Outro gestor tenta publicar uma projeção com origem desatualizada.
  let tecnicoPreservado=false;
  try {
    await runTransaction(gestor,async tx=>{
      const ref=doc(gestor,root+'/ordensTecnicas/os-duas-sessoes');
      const latest=await tx.get(ref);
      if(latest.data().diagnostico!==latest.data().diagnosticoOrigem)
        throw Error('DIAGNOSTICO_PENDENTE');
      tx.update(ref,{diagnostico:'Gerente sobrescreveu'});
    });
  } catch(e) {tecnicoPreservado=String(e.message).includes('DIAGNOSTICO_PENDENTE');}
  assert(tecnicoPreservado);
  assert.equal((await getDoc(tecnicaA)).data().diagnostico,'Técnico: suspensão verificada');

  // Conciliação gerencial só transfere diagnóstico com origem intacta.
  await runTransaction(admin,async tx=>{
    const [c,t]=await Promise.all([tx.get(comercial),tx.get(tecnicaA)]);
    assert.equal(c.data().diagnostico,t.data().diagnosticoOrigem);
    tx.update(comercial,{diagnostico:t.data().diagnostico});
    tx.update(tecnicaA,{diagnosticoOrigem:t.data().diagnostico});
  });
  const final=(await getDoc(comercial)).data();
  assert.equal(final.diagnostico,'Técnico: suspensão verificada');
  assert.equal(final.status,'FINALIZADA');
  assert.equal(final.servicos[0].comissaoPercentual,25);
  assert.equal(final.pecas[0].preco,380);
  assert.equal((await getDoc(tecnicaA)).data().diagnosticoOrigem,final.diagnostico);
  console.log('Duas sessões: conflito gerencial, diagnóstico independente, conciliação e valores preservados.');
} finally {await env.cleanup();}
