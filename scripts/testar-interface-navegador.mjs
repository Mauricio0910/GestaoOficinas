// Teste Chromium da interface real, com Firebase totalmente simulado.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8765';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function ready(){
  for(let i=0;i<50;i++){
    try{const r=await fetch(base+'/index.html');if(r.ok)return;}catch{}
    await delay(100);
  }
  throw Error('Servidor local indisponível.');
}
const original=readFileSync('app.js','utf8');
const source=original.replace(/^import[^\n]*;\s*$/gm,'');
assert(!/^import[^\n]*;\s*$/m.test(source),'Importações inesperadas no app.js');
function fixture(role) {
  const preamble=[
    "import {podeVerAba,abasPerfil,podeExcluir,podeCriar,podeEditarItensOs,podeAlterarStatus,statusPermitidos} from './perfis-acesso.js';",
    'const testePerfil='+JSON.stringify(role)+';',
    "const uid=testePerfil==='MECANICO'?'uid-mec':testePerfil==='ATENDENTE'?'uid-atendente':testePerfil==='GESTOR'?'uid-gestor':testePerfil==='FINANCEIRO'?'uid-financeiro':'uid-admin';",
    "const osTec={id:'os-teste',numero:12,status:'EM_EXECUCAO',reclamacao:'Ruído ao frear',diagnostico:'Aguardando inspeção',diagnosticoOrigem:'Aguardando inspeção',versaoProjecao:1,mecanicosIds:['uid-mec'],clienteResumo:{nome:'Cliente Sintético'},veiculoResumo:{marca:'Ford',modelo:'Fiesta',placa:'AAA1A11'}};",
    "const banco={config:{nomeFantasia:'Oficina Homologação',licencaStatus:'ATIVA',licencaTenant:'oficina_demo',garantiaPadraoDias:90,comissaoPadrao:0},users:[],clientes:[],veiculos:[],servicos:[],pecas:[],logs:[],ordens:[],ordensTecnicas:[osTec],catalogoVeiculos:[],catalogoPartes:[],catalogoPecas:[],servicosCatalogo:[]};",
    "const firebaseStore={enabled:true,tenantId:'oficina_demo',init:async()=>true,loadOrSeed:async()=>structuredClone(banco),save:async()=>true,reconciliarDiagnosticoTecnico:async()=>({updated:false})};",
    "const mountFotosOS=async (osId,root)=>{root.textContent='GALERIA_TESTE_'+osId;};",
    "const validarIdentificacaoVeicular=()=>({erros:[]});",
    "const loginFirebase=async(email,password)=>({uid,email,displayName:'Usuário Teste'});",
    "const restoreFirebase=async()=>null;",
    "const logoutFirebase=async()=>{};",
    "const recuperarSenhaFirebase=async()=>true;",
    "const meuVinculo=async()=>({nome:'Usuário Teste',perfil:testePerfil,ativo:true});",
    "const listMembros=async()=>[];",
    "const cadastrarMembro=async()=>({});",
    "const alterarStatusMembro=async()=>true;",
    "const membrosRoles=()=>({GESTOR:'Gestor',ATENDENTE:'Atendente',MECANICO:'Mecânico',FINANCEIRO:'Financeiro'});"
  ].join('\n');
  return preamble+'\n'+source;
}
async function testar(browser,role){
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/app.js?*',async route=>route.fulfill({
    status:200,contentType:'text/javascript',body:fixture(role)}));
  await page.route('**/resgate-login.js?*',async route=>route.fulfill({
    status:200,contentType:'text/javascript',body:'// recuperacao simulada'}));
  await page.goto(base+'/index.html?role='+role);
  await page.locator('#loginView').waitFor({state:'visible'});
  await page.locator('#btnEsqueciSenha').click();
  await page.getByText('Informe o e-mail cadastrado').waitFor();
  await page.locator('#loginEmail').fill(role.toLowerCase()+'@exemplo.invalid');
  await page.locator('#loginSenha').fill('senha-sintetica');
  await page.locator('#loginForm button[type=submit]').click();
  await page.locator('#mainView').waitFor({state:'visible',timeout:12000});
  const badge=await page.locator('#currentUserBadge').innerText();
  assert(badge.includes(role),'Perfil incorreto: '+badge);
  if(role==='MECANICO'||role==='ATENDENTE'){
    assert(await page.locator('#navTabs button[data-tab=dashboard]').isHidden());
    assert(await page.locator('#navTabs button[data-tab=ordens]').isVisible());
    assert(await page.locator('#btnNovaOs').isHidden());
    await page.getByText('Visualizar diagnóstico').click();
    await page.locator('#diagnosticoProjecao').waitFor();
    const text=await page.locator('#modalBody').innerText();
    assert(!text.includes('R' + String.fromCharCode(36)), 'Modal técnico expôs valores financeiros');
    await page.locator('#btnFotosTecnicas').click();
    await page.getByText('GALERIA_TESTE_os-teste').waitFor();
    assert(await page.locator('#galeriaFotosTecnicas').isVisible(), 'Galeria técnica não abriu');
    await page.locator('#btnFotosTecnicas').click();
    assert(await page.locator('#galeriaFotosTecnicas').isHidden(), 'Galeria técnica não fechou');
    if(role==='MECANICO'){
      await page.locator('#diagnosticoProjecao').fill('Inspeção sintética validada');
      await page.locator('#btnSalvarDiagnosticoTech').click();
      await page.locator('#modal').waitFor({state:'hidden'});
    }else{
      assert(await page.locator('#diagnosticoProjecao').getAttribute('readonly')!==null);
      assert.equal(await page.locator('#btnSalvarDiagnosticoTech').count(),0);
    }
  } else{
    assert(await page.locator('#navTabs button[data-tab=dashboard]').isVisible());
    await page.locator('#navTabs button[data-tab=ordens]').click();
    assert(await page.locator('#tab-ordens').isVisible());
    if(role==='FINANCEIRO'){
      assert(await page.locator('#btnNovaOs').isHidden(),'Financeiro não pode criar OS');
      assert(await page.locator('#navTabs button[data-tab=usuarios]').isHidden(),
        'Financeiro não pode administrar usuários');
      assert(await page.locator('#navTabs button[data-tab=config]').isHidden(),
        'Financeiro não pode editar configurações');
      assert(await page.locator('#navTabs button[data-tab=comissoes]').isVisible(),
        'Financeiro precisa consultar comissões');
    }
    if(role==='GESTOR'){
      assert(await page.locator('#navTabs button[data-tab=usuarios]').isHidden(),
        'Gestor não pode cadastrar usuários');
      assert(await page.locator('#btnNovaOs').isVisible(),
        'Gestor deve criar ordens');
      assert(await page.locator('#navTabs button[data-tab=config]').isVisible(),
        'Gestor deve configurar oficina');
    }
    if(role==='ADMIN'){
      assert(await page.locator('#navTabs button[data-tab=usuarios]').isVisible(),
        'Administrador deve gerenciar usuários');
    }
  }
  assert.equal(errors.length,0,'Erro JavaScript no navegador '+role+': '+errors.join('; '));
  await context.close();
  console.log('Chromium: '+role+' — login, navegação e permissões aprovados.');
}
let browser;
try{
  await ready();
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  for(const role of ['ADMIN','GESTOR','FINANCEIRO','MECANICO','ATENDENTE'])await testar(browser,role);
  console.log('Teste de interface executado com Firebase simulado, sem acesso à produção.');
}finally{
  if(browser)await browser.close();
  server.kill();
}
),'Modal técnico expôs valores financeiros');
    await page.locator('#btnFotosTecnicas').click();
    await page.getByText('GALERIA_TESTE_os-teste').waitFor();
    assert(await page.locator('#galeriaFotosTecnicas').isVisible(),
      'Galeria técnica não abriu');
    await page.locator('#btnFotosTecnicas').click();
    assert(await page.locator('#galeriaFotosTecnicas').isHidden(),
      'Galeria técnica não fechou');
    if(role==='MECANICO'){
      await page.locator('#diagnosticoProjecao').fill('Inspeção sintética validada');
      await page.locator('#btnSalvarDiagnosticoTech').click();
      await page.locator('#modal').waitFor({state:'hidden'});
    }else{
      assert(await page.locator('#diagnosticoProjecao').getAttribute('readonly')!==null);
      assert.equal(await page.locator('#btnSalvarDiagnosticoTech').count(),0);
    }
  } else{
    assert(await page.locator('#navTabs button[data-tab=dashboard]').isVisible());
    await page.locator('#navTabs button[data-tab=ordens]').click();
    assert(await page.locator('#tab-ordens').isVisible());
    if(role==='FINANCEIRO'){
      assert(await page.locator('#btnNovaOs').isHidden(),'Financeiro não pode criar OS');
      assert(await page.locator('#navTabs button[data-tab=usuarios]').isHidden(),'Financeiro não administra usuários');
      assert(await page.locator('#navTabs button[data-tab=config]').isHidden(),'Financeiro não configura a oficina');
      assert(await page.locator('#navTabs button[data-tab=comissoes]').isVisible(),'Financeiro consulta comissões');
    }
    if(role==='GESTOR'){
      assert(await page.locator('#navTabs button[data-tab=usuarios]').isHidden(),'Gestor não administra usuários');
      assert(await page.locator('#btnNovaOs').isVisible(),'Gestor pode criar OS');
      assert(await page.locator('#navTabs button[data-tab=config]').isVisible(),'Gestor configura a oficina');
    }
    if(role==='ADMIN'){
      assert(await page.locator('#navTabs button[data-tab=usuarios]').isVisible(),'Administrador administra usuários');
    }
  }
  assert.equal(errors.length,0,'Erro JavaScript no navegador '+role+': '+errors.join('; '));
  await context.close();
  console.log('Chromium: '+role+' — login, navegação e permissões aprovados.');
}
let browser;
try{
  await ready();
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  for(const role of ['ADMIN','GESTOR','FINANCEIRO','MECANICO','ATENDENTE'])await testar(browser,role);
  console.log('Teste de interface executado com Firebase simulado, sem acesso à produção.');
}finally{
  if(browser)await browser.close();
  server.kill();
}
