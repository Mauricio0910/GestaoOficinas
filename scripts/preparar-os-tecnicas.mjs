// Migração OFFLINE: gera somente arquivos locais, não escreve no Firebase.
// Uso em ambiente controlado:
// node scripts/preparar-os-tecnicas.mjs backup.json mapeamento-uid.json pasta-saida
// mapeamento-uid.json: {"id-antigo-mecanico":"UID_FIREBASE_AUTENTICADO"}
// Nunca submeter backups ou resultados ao GitHub.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {sanitizarOrdemTecnica,validarProjecaoTecnica} from '../ordens-projecoes.js';

export function prepararProjecoes(backup,mapeamento){
  const source=backup?.ordens ? backup : backup?.database;
  if(!source || !Array.isArray(source.ordens))
    throw Error('Backup inválido: ordens deve ser uma lista.');
  if(!Array.isArray(source.clientes) || !Array.isArray(source.veiculos))
    throw Error('Backup incompleto: clientes e veiculos obrigatórios.');
  if(!mapeamento || typeof mapeamento!=='object' || Array.isArray(mapeamento))
    throw Error('Informe mapeamento explícito dos IDs antigos para UIDs Firebase.');
  const clientes=new Map(source.clientes.map(c=>[String(c.id),c]));
  const veiculos=new Map(source.veiculos.map(v=>[String(v.id),v]));
  const erros=[],projecoes=[],idsFonte=new Set();
  for(const os of source.ordens) {
    if(!os || typeof os.id!=='string' || !os.id.trim()) {
      erros.push({ordemId:String(os?.id||''),numero:os?.numero,motivo:'ID da OS ausente ou inválido'});
      continue;
    }
    if(idsFonte.has(os.id)) {
      erros.push({ordemId:os.id,numero:os.numero,motivo:'ID da OS duplicado no backup'});
      continue;
    }
    idsFonte.add(os.id);
    const membros=new Set((os.servicos||[]).map(s=>String(s?.mecanicoId||'')).filter(Boolean));
    const pendentes=[...membros].filter(id=>typeof mapeamento[id]!=='string' || !mapeamento[id].trim());
    if(pendentes.length){
      erros.push({ordemId:String(os.id),numero:os.numero,mecanicosSemUid:pendentes});
      continue;
    }
    const converted={...os,servicos:(os.servicos||[]).map(serv=>({
      ...serv,mecanicoId:serv.mecanicoId?String(mapeamento[serv.mecanicoId]):''
    }))};
    const cliente=clientes.get(String(os.clienteId))||{};
    const veiculo=veiculos.get(String(os.veiculoId))||{};
    const tech=sanitizarOrdemTecnica(converted,{
      clienteNome:cliente.nome||'',marca:veiculo.marca||'',
      modelo:veiculo.modelo||'',placa:veiculo.placa||''
    });
    if(!validarProjecaoTecnica(tech))throw Error('Falha de validação OS '+os.id);
    projecoes.push(tech);
  }
  const ids=new Set(projecoes.map(x=>x.id));
  if(ids.size!==projecoes.length)throw Error('Backup contém IDs duplicados nas ordens.');
  return {projecoes,erros,manifesto:{
    totalOs:source.ordens.length,
    preparadas:projecoes.length,
    pendentes:erros.length,
    prontoParaPreValidacao:erros.length===0 && source.ordens.length===projecoes.length,
    exigidaRevisaoManual:true,
    publicadoNoFirebase:false
  }};
}

function main(){
  const [backupPath,mapPath,outDir]=process.argv.slice(2);
  if(!backupPath||!mapPath||!outDir)
    throw Error('Uso: node scripts/preparar-os-tecnicas.mjs backup.json mapeamento-uid.json pasta-saida');
  const backup=JSON.parse(readFileSync(backupPath,'utf8'));
  const map=JSON.parse(readFileSync(mapPath,'utf8'));
  const {projecoes,erros,manifesto}=prepararProjecoes(backup,map);
  mkdirSync(outDir,{recursive:true});
  // Não gerar um arquivo importável parcialmente quando houver pendências.
  if (manifesto.prontoParaPreValidacao)
    writeFileSync(path.join(outDir,'ordensTecnicas.json'),JSON.stringify(projecoes,null,2));
  writeFileSync(path.join(outDir,'pendencias-uid.json'),JSON.stringify(erros,null,2));
  writeFileSync(path.join(outDir,'manifesto.json'),JSON.stringify(manifesto,null,2));
  process.stdout.write(JSON.stringify(manifesto)+'\n');
  if(erros.length){process.stderr.write('Migração bloqueada: resolva todas as pendências de IDs e UIDs.\n');process.exitCode=2;}
}
if(process.argv[1] && path.resolve(process.argv[1])===path.resolve(new URL(import.meta.url).pathname))main();
