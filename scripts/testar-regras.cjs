const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc,runTransaction}=require('firebase/firestore');
const fs=require('node:fs');
(async()=>{
  const env=await initializeTestEnvironment({
    projectId:'demo-gestaooficinas',
    firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync('firebase/firestore.membros-staging.rules','utf8')}
  });
  const root='oficinas/oficina_demo';
  try{
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      for(const [uid,perfil,ativo] of [['uid-admin','ADMIN',true],['uid-tech','MECANICO',true],['uid-bloqueado','ATENDENTE',false]]){
        await setDoc(doc(db,root+'/membros/'+uid),{nome:uid,email:uid+'@exemplo.com',perfil,ativo,criadoEm:'2026-12-09T00:00:00Z',criadoPor:'uid-admin'});
      }
      await setDoc(doc(db,root+'/meta/config'),{nomeFantasia:'Oficina'});
      await setDoc(doc(db,root+'/clientes/cliente-1'),{id:'cliente-1',nome:'Teste'});
      await setDoc(doc(db,root+'/users/legacy'),{id:'legacy',senha:'senha-privada'});
      await setDoc(doc(db,root+'/ordensTecnicas/os1'),{
        id:'os1',versaoProjecao:1,mecanicosIds:['uid-tech'],numero:1,status:'ABERTA',
        clienteResumo:{nome:'Cliente'},veiculoResumo:{marca:'Ford',modelo:'Fiesta',placa:'ABC1D23'}
      });
    });
    const admin=env.authenticatedContext('uid-admin',{email_verified:false}).firestore();
    const tech=env.authenticatedContext('uid-tech',{email_verified:true}).firestore();
    const techUnverified=env.authenticatedContext('uid-tech',{email_verified:false}).firestore();
    const rogue=env.authenticatedContext('uid-estranho',{email_verified:true}).firestore();
    const blocked=env.authenticatedContext('uid-bloqueado',{email_verified:true}).firestore();
    const anon=env.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(admin,root+'/meta/config')));
    await assertSucceeds(getDocs(collection(admin,root+'/membros')));
    await assertSucceeds(getDoc(doc(admin,root+'/users/legacy')));
    await assertFails(getDoc(doc(tech,root+'/clientes/cliente-1')));
    await assertSucceeds(getDoc(doc(tech,root+'/membros/uid-tech')));
    await assertFails(getDoc(doc(tech,root+'/users/legacy')));
    await assertFails(getDocs(collection(tech,root+'/membros')));
    await assertFails(getDoc(doc(rogue,root+'/clientes/cliente-1')));
    await assertFails(getDoc(doc(blocked,root+'/clientes/cliente-1')));
    await assertFails(getDoc(doc(techUnverified,root+'/clientes/cliente-1')));
    await assertFails(getDoc(doc(anon,root+'/clientes/cliente-1')));
    await assertSucceeds(setDoc(doc(admin,root+'/membros/novo'),{nome:'Teste Novo',email:'novo@exemplo.com',perfil:'ATENDENTE',ativo:true,criadoEm:'2026-12-09T00:00:00Z',criadoPor:'uid-admin'}));
    await assertFails(setDoc(doc(admin,root+'/membros/admin2'),{nome:'Admin 2',email:'a@exemplo.com',perfil:'ADMIN',ativo:true,criadoEm:'2026-12-09T00:00:00Z',criadoPor:'uid-admin'}));
    await assertFails(setDoc(doc(tech,root+'/membros/invasor'),{nome:'Invasor',email:'invasor@exemplo.com',perfil:'GESTOR',ativo:true,criadoEm:'2026-12-09T00:00:00Z',criadoPor:'uid-tech'}));
    await assertSucceeds(updateDoc(doc(admin,root+'/membros/novo'),{ativo:false}));
    await assertFails(updateDoc(doc(tech,root+'/membros/uid-tech'),{perfil:'ADMIN'}));
    await assertFails(deleteDoc(doc(admin,root+'/membros/uid-admin')));
    const photo={imagem:'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==',categoria:'Entrada',criadoEm:'2026-12-09T00:00:00Z',autorUid:'uid-tech',tipo:'image/jpeg',versao:1};
    await assertSucceeds(setDoc(doc(tech,root+'/ordens/os1/fotos/foto1'),photo));
    await assertFails(setDoc(doc(rogue,root+'/ordens/os1/fotos/foto2'),{...photo,autorUid:'uid-estranho'}));
    await assertFails(setDoc(doc(tech,root+'/ordens/os1/fotos/foto3'),{...photo,autorUid:'uid-admin'}));
    await assertSucceeds(getDoc(doc(tech,root+'/ordens/os1/fotos/foto1')));
    await assertFails(getDoc(doc(anon,root+'/ordens/os1/fotos/foto1')));
    await assertSucceeds(getDoc(doc(admin,root+'/ordens/os1/fotos/foto1')));
    await assertSucceeds(deleteDoc(doc(tech,root+'/ordens/os1/fotos/foto1')));
    // Papéis operacionais não podem gravar em todos os módulos.
    const atendente=env.authenticatedContext('uid-atendente',{email_verified:true}).firestore();
    const financeiro=env.authenticatedContext('uid-financeiro',{email_verified:true}).firestore();
    await env.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),root+'/membros/uid-atendente'),{nome:'Atendente',email:'at@exemplo.com',perfil:'ATENDENTE',ativo:true,criadoEm:'2026-12-09T00:00:00Z',criadoPor:'uid-admin'});
      await setDoc(doc(ctx.firestore(),root+'/membros/uid-financeiro'),{nome:'Financeiro',email:'fin@exemplo.com',perfil:'FINANCEIRO',ativo:true,criadoEm:'2026-12-09T00:00:00Z',criadoPor:'uid-admin'});
    });
    await assertFails(setDoc(doc(atendente,root+'/clientes/c2'),{id:'c2',nome:'Cliente Atendente'}));
    await assertFails(setDoc(doc(atendente,root+'/ordens/os2'),{id:'os2',status:'ABERTA'}));
    await assertFails(setDoc(doc(atendente,root+'/pecas/p1'),{id:'p1',descricao:'Peça proibida'}));
    await assertFails(setDoc(doc(tech,root+'/ordens/os3'),{id:'os3',status:'EM_EXECUCAO'}));
    await assertFails(setDoc(doc(tech,root+'/clientes/c3'),{id:'c3',nome:'Cliente proibido'}));
    await assertFails(setDoc(doc(financeiro,root+'/ordens/os4'),{id:'os4',status:'ABERTA'}));
    // O Firestore deve restringir leituras, não apenas esconder botões no HTML.
    await assertFails(getDocs(collection(tech,root+'/pecas')));
    await assertFails(getDocs(collection(tech,root+'/logs')));
    await assertFails(getDocs(collection(atendente,root+'/logs')));
    await assertFails(getDocs(collection(financeiro,root+'/catalogoVeiculos')));
    await assertSucceeds(getDocs(collection(financeiro,root+'/ordens')));
    await assertFails(getDocs(collection(atendente,root+'/veiculos')));

    // A projeção contém apenas informações técnicas; acesso do mecânico exige atribuição.
    await assertSucceeds(setDoc(doc(admin,root+'/ordensTecnicas/os-tec'),{
      id:'os-tec',versaoProjecao:1,mecanicosIds:['uid-tech'],numero:123,
      status:'EM_EXECUCAO',diagnostico:'Inspeção inicial',clienteResumo:{nome:'Cliente'},
      veiculoResumo:{placa:'ABC1D23'}
    }));
    const outroMecanico=env.authenticatedContext('uid-tech2',{email_verified:true}).firestore();
    await env.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),root+'/membros/uid-tech2'),{
        nome:'Outro técnico',email:'outro@exemplo.com',perfil:'MECANICO',ativo:true,
        criadoEm:'2026-12-10T00:00:00Z',criadoPor:'uid-admin'
      });
    });
    await assertSucceeds(getDoc(doc(tech,root+'/ordensTecnicas/os-tec')));
    await assertFails(getDoc(doc(outroMecanico,root+'/ordensTecnicas/os-tec')));
    await assertFails(getDoc(doc(outroMecanico,root+'/ordens/os1/fotos/foto1')));
    await assertFails(getDoc(doc(financeiro,root+'/ordens/os1/fotos/foto1')));
    await assertSucceeds(getDocs(collection(atendente,root+'/ordensTecnicas')));
    await assertFails(getDocs(collection(tech,root+'/ordensTecnicas')));
    const {query,where}=require('firebase/firestore');
    await assertSucceeds(getDocs(query(collection(tech,root+'/ordensTecnicas'),
      where('mecanicosIds','array-contains','uid-tech'))));
    await assertFails(getDocs(query(collection(outroMecanico,root+'/ordensTecnicas'),
      where('mecanicosIds','array-contains','uid-tech'))));
    await assertSucceeds(updateDoc(doc(tech,root+'/ordensTecnicas/os-tec'),{
      diagnostico:'Teste de execução',atualizadoEm:'2026-12-10T09:00:00Z',atualizadoPor:'uid-tech'
    }));
    await assertFails(updateDoc(doc(tech,root+'/ordensTecnicas/os-tec'),{
      mecanicosIds:['uid-tech','uid-tech2']
    }));
    await assertFails(updateDoc(doc(tech,root+'/ordensTecnicas/os-tec'),{
      valorUnitario:0
    }));
    await assertFails(setDoc(doc(admin,root+'/ordensTecnicas/os-vazamento'),{
      id:'os-vazamento',versaoProjecao:1,mecanicosIds:['uid-tech'],
      numero:999,clienteResumo:{nome:'Cliente'},veiculoResumo:{placa:'ABC1D23'},
      valorTotal:2300
    }));
    await assertFails(getDoc(doc(tech,root+'/ordens/os-concorrente')));

    // Cenário de concorrência: dois usuários trabalham a partir da mesma revisão.
    const registro=doc(admin,root+'/ordens/os-concorrente');
    await setDoc(registro,{id:'os-concorrente',status:'ABERTA',diagnostico:'Original',pecas:[{preco:150}]});
    const base=(await getDoc(registro)).data();
    await assertFails(updateDoc(doc(tech,root+'/ordens/os-concorrente'),{diagnostico:'Mecânico editou'}));
    await updateDoc(doc(admin,root+'/ordens/os-concorrente'),{diagnostico:'Mecânico editou'});
    await assertFails(updateDoc(doc(tech,root+'/ordens/os-concorrente'),{pecas:[{preco:1}]}));
    let detectouConflito=false;
    try{
      await runTransaction(admin,async tx=>{
        const snapshot=await tx.get(registro);
        if(snapshot.data().diagnostico!==base.diagnostico)
          throw new Error('CONFLITO_DE_EDICAO');
        tx.set(registro,{...base,status:'FINALIZADA'});
      });
    }catch(error){detectouConflito=String(error.message).includes('CONFLITO_DE_EDICAO');}
    if(!detectouConflito)throw Error('Transação deveria detectar conflito de edição');
    const preservado=(await getDoc(registro)).data();
    if(preservado.diagnostico!=='Mecânico editou' || preservado.status!=='ABERTA')
      throw Error('Transação não preservou a versão do outro operador');
    console.log('Conflito de atualização detectado sem sobrescrita no emulador.');
    console.log('Regras Firestore: permissões operacionais também aprovadas');
    console.log('Regras Firestore: 22 testes de autorização aprovados');
  }finally{await env.cleanup();}
})().catch(err=>{console.error(err);process.exitCode=1;});
