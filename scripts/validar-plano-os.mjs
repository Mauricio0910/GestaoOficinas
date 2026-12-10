// Pré-homologação 100% offline; nunca conecta ao Firebase nem grava no banco.
// Uso: node scripts/validar-plano-os.mjs pasta-saida/ordensTecnicas.json backup.json membros.json existentes.json
// "membros.json": somente documentos de membros autenticados, sem senhas.
// "existentes.json": exportação atual de ordensTecnicas da oficina, [] se ainda vazia.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {validarProjecaoTecnica} from '../ordens-projecoes.js';

const canonical=v=>Array.isArray(v)?v.map(canonical)
  :v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const sha=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');

export function validarPlanoImportacao(projecoes,backup,membros,existentes=[]){
  const fonte=Array.isArray(backup?.ordens)?backup:backup?.database;
  if(!fonte || !Array.isArray(fonte.ordens))throw Error('Backup sem lista de ordens');
  if(!Array.isArray(projecoes) || !Array.isArray(membros) || !Array.isArray(existentes))
    throw Error('Projeções, membros e documentos existentes precisam ser listas');
  const problemas=[];
  const sourceIds=fonte.ordens.map(x=>String(x?.id??''));
  const ids=projecoes.map(x=>String(x?.id??''));
  const uniq=a=>new Set(a).size===a.length;
  if(!uniq(sourceIds))problemas.push('IDs duplicados no backup original');
  if(!uniq(ids))problemas.push('IDs duplicados na projeção');
  if(sourceIds.length!==ids.length || new Set(sourceIds).size!==new Set(ids).size
    || ids.some(x=>!sourceIds.includes(x)))
    problemas.push('Quantidades ou identidades das OS não coincidem com o backup');
  const active=new Map(membros.filter(x=>x&&x.id&&x.ativo===true&&x.perfil==='MECANICO')
    .map(x=>[String(x.id),x]));
  if(!uniq(membros.filter(x=>x?.id).map(x=>String(x.id))))
    problemas.push('UID duplicado no arquivo de membros');
  const current=new Map(existentes.map(x=>[String(x?.id),x]));
  if(!uniq(existentes.map(x=>String(x?.id))))
    problemas.push('OS técnicas existentes duplicadas');
  const errorsByOs=[];
  for(const p of projecoes){
    const issue=[];
    if(!validarProjecaoTecnica(p))issue.push('Projeção com formato inválido');
    if(p?.mecanicosIds?.some(id=>!active.has(String(id))))
      issue.push('UID de mecânico não corresponde a membro ativo com perfil MECANICO');
    if(p?.mecanicosIds && !uniq(p.mecanicosIds))
      issue.push('UID duplicado na atribuição de mecânicos');
    if(current.has(String(p?.id)))
      issue.push('Documento técnico existente: sobrescrita proibida');
    // Toda projeção deve ter origem para permitir conciliação controlada.
    if(typeof p?.diagnosticoOrigem!=='string')
      issue.push('Projeção sem diagnóstico de origem');
    if(issue.length)errorsByOs.push({id:String(p?.id||''),questoes:issue});
  }
  if(errorsByOs.length)problemas.push('Há OS que exigem resolução individual');
  const liberado=problemas.length===0;
  return {
    prontoParaImportacao:liberado,
    gravacaoRealizada:false,
    exigeBackupAtualizado:true,
    exigeHomologacaoFirebaseEmulator:true,
    totalOrdensOriginais:sourceIds.length,
    totalProjecoes:ids.length,
    uidsMecanicosUnicos:[...new Set(projecoes.flatMap(x=>x?.mecanicosIds||[]))].length,
    documentosPreExistentes:existentes.length,
    osComPendencias:errorsByOs.length,
    problemas,
    pendencias:errorsByOs,
    hashSHA256:sha(projecoes)
  };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const files=process.argv.slice(2);
  if(files.length!==4)throw Error('Uso: node scripts/validar-plano-os.mjs projecoes.json backup.json membros.json existentes.json');
  const data=files.map(p=>JSON.parse(readFileSync(p,'utf8')));
  const report=validarPlanoImportacao(...data);
  // Nenhum dado de cliente é impresso ou carregado em serviços externos.
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  if(!report.prontoParaImportacao)process.exitCode=2;
}
