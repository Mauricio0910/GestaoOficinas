// Homologação real do módulo fotos-os.js no Chromium mobile/tablet.
// Firebase substituído por memória; sem conexão externa ou dados de clientes.
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:8766';
const server=spawn('python3',['-m','http.server','8766','--bind','127.0.0.1'],{stdio:'ignore'});
const original=readFileSync('fotos-os.js','utf8');
const imp="import { firebaseConfig, FIREBASE_TENANT_ID } from './firebase-config.js';";
if(!original.includes(imp))throw Error('Import de fotos inesperado');
let moduleSource=original.replace(imp,"const FIREBASE_TENANT_ID='oficina_teste_mobile';");
const a=moduleSource.indexOf('async function getServices() {');
const b=moduleSource.indexOf('async function authorized() {',a);
if(a<0||b<0)throw Error('Não foi possível isolar os serviços externos do módulo de fotos');
moduleSource=moduleSource.slice(0,a)+
  'async function getServices(){return window.__photoServices;}\n\n'+moduleSource.slice(b);

async function ready(){
  for(let i=0;i<70;i++){
    try{const r=await fetch(origin+'/manifest.json');if(r.ok)return;}catch{}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('Servidor local não iniciou');
}
async function testar(browser,device){
  const context=await browser.newContext({
    viewport:device.viewport,isMobile:device.mobile,hasTouch:device.mobile,
    deviceScaleFactor:device.mobile?2:1,serviceWorkers:'block'
  });
  const page=await context.newPage();
  const exceptions=[];
  page.on('pageerror',err=>exceptions.push(err.message));
  await page.route('**/fotos-os.js?homologacao*',route=>route.fulfill({
    status:200,contentType:'text/javascript',body:moduleSource
  }));
  await page.goto(origin+'/manifest.json');
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<link rel="stylesheet" href="/styles.css"><main id="root"></main><main id="only"></main>');
  await page.evaluate(()=>{
    const fotos=[];
    const fs={
      collection:(_db,...segments)=>({path:segments.join('/')}),
      doc:(col,id)=>({path:col.path,id}),
      getDocs:async()=>({size:fotos.length,docs:fotos.map(p=>({id:p.id,data:()=>({...p})}))}),
      addDoc:async(_col,data)=>{const id='foto-'+String(fotos.length+1);fotos.push({id,...data});return {id};},
      deleteDoc:async ref=>{const i=fotos.findIndex(p=>p.id===ref.id);if(i>=0)fotos.splice(i,1);}
    };
    window.__photos=fotos;
    window.__photoServices={db:{},fs,authInstance:{currentUser:{uid:'uid-mecanico'}}};
    window.confirm=()=>true;
  });
  await page.evaluate(async()=>{
    window.__photoModule=await import('/fotos-os.js?homologacao=1');
    await window.__photoModule.mountFotosOS('os-1',document.querySelector('#root'));
  });
  const root=page.locator('#root');
  assert.equal(await root.locator('input[name=camera]').getAttribute('capture'),'environment');
  assert.equal(await root.locator('input[name=camera]').getAttribute('accept'),'image/*');
  assert(await root.locator('input[name=camera]').isVisible());
  assert(await root.locator('input[name=imagem]').isVisible());
  // PNG válido desenhado pelo próprio Chromium (evita arquivos mínimos incompatíveis).
  const pngBase64=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=64;c.height=64;
    const ctx=c.getContext('2d');ctx.fillStyle='rgb(32,100,190)';ctx.fillRect(0,0,64,64);
    return c.toDataURL('image/png').split(',')[1];
  });
  const tinyPng=Buffer.from(pngBase64,'base64');

  assert.equal(await root.locator('[data-photo-message]').innerText(),'0/6 fotografias nesta OS (Firestore gratuito).');
  await root.locator('input[name=camera]').setInputFiles({name:'camera.png',mimeType:'image/png',buffer:tinyPng});
  await root.locator('[data-photo-preview]').waitFor({state:'visible'});
  await root.locator('[data-photo-save]').click();
  await root.getByText('1/6 fotografias nesta OS').waitFor({timeout:8000}).catch(async error=>{
    const aviso=await root.locator('[data-photo-message]').innerText();
    throw Error('A primeira foto não foi salva: '+aviso+'; '+error.message);
  });
  const first=await page.evaluate(()=>window.__photos[0]);
  assert.equal(first.autorUid,'uid-mecanico');
  assert.equal(first.tipo,'image/jpeg');
  assert(first.imagem.startsWith('data:image/jpeg;base64,'));
  assert.equal(first.categoria,'Entrada');
  for(let n=1;n<6;n++){
    await root.locator('input[name=imagem]').setInputFiles({name:'galeria.png',mimeType:'image/png',buffer:tinyPng});
    await root.locator('[data-photo-save]').click();
    await root.getByText((n+1)+'/6 fotografias nesta OS').waitFor();
  }
  assert.equal(await root.locator('img[alt="Foto da vistoria"]').count(),6);
  await root.locator('input[name=imagem]').setInputFiles({name:'extra.png',mimeType:'image/png',buffer:tinyPng});
  await root.locator('[data-photo-save]').click();
  await root.getByText('Limite de 6 fotos por OS atingido.',{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>window.__photos.length),6,'Limite de fotos excedido');
  await page.evaluate(async()=>{
    await window.__photoModule.mountFotosOS('os-1',document.querySelector('#only'),{readOnly:true});
  });
  const only=page.locator('#only');
  assert(await only.locator('[data-photo-upload]').isHidden());
  assert.equal(await only.locator('button:has-text("Excluir")').count(),0);
  assert.equal(await only.locator('img[alt="Foto da vistoria"]').count(),6);
  assert.equal(await root.locator('button:has-text("Excluir")').count(),6);
  await root.locator('button:has-text("Excluir")').first().click();
  await root.getByText('5/6 fotografias nesta OS').waitFor();
  assert.equal(await page.evaluate(()=>window.__photos.length),5);
  assert.deepEqual(exceptions,[]);
  console.log('Fotos '+device.label+': captura simulada, JPEG, 6/6, exclusão e leitura aprovados.');
  await context.close();
}
let browser;
try{
  await ready();
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  await testar(browser,{label:'smartphone 390px',viewport:{width:390,height:844},mobile:true});
  await testar(browser,{label:'tablet 820px',viewport:{width:820,height:1180},mobile:true});
}finally{
  if(browser)await browser.close();
  server.kill();
}
