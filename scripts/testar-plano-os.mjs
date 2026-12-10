import assert from 'node:assert/strict';
import {prepararProjecoes} from './preparar-os-tecnicas.mjs';
import {validarPlanoImportacao} from './validar-plano-os.mjs';
const backup={
  clientes:[{id:'c1',nome:'Exemplo'}],
  veiculos:[{id:'v1',placa:'AAA0A00',marca:'Ford',modelo:'Ka'}],
  ordens:[{id:'os1',numero:11,clienteId:'c1',veiculoId:'v1',diagnostico:'Original',
    servicos:[{mecanicoId:'antigo-7',valorUnitario:900}],pecas:[{custo:200}]}]
};
const users=[{id:'uid-1',perfil:'MECANICO',ativo:true},
  {id:'uid-2',perfil:'FINANCEIRO',ativo:true},
  {id:'uid-3',perfil:'MECANICO',ativo:false}];
const preparation=prepararProjecoes(backup,{'antigo-7':'uid-1'});
assert.equal(preparation.manifesto.prontoParaPreValidacao,true);
const projections=preparation.projecoes;
const ready=validarPlanoImportacao(projections,backup,users,[]);
assert.equal(ready.prontoParaImportacao,true);
assert.equal(ready.totalOrdensOriginais,1);
assert.equal(ready.totalProjecoes,1);
assert.equal(ready.uidsMecanicosUnicos,1);
assert.equal(ready.gravacaoRealizada,false);
assert.match(ready.hashSHA256,/^[a-f0-9]{64}$/);
assert.equal(validarPlanoImportacao(projections,backup,users,[]).hashSHA256,ready.hashSHA256);
const collision=validarPlanoImportacao(projections,backup,users,[projections[0]]);
assert.equal(collision.prontoParaImportacao,false);
assert.equal(collision.osComPendencias,1);
const inactive=validarPlanoImportacao(projections,backup,[users[2]],[]);
assert.equal(inactive.prontoParaImportacao,false);
const role=validarPlanoImportacao(projections,backup,[users[1]],[]);
assert.equal(role.prontoParaImportacao,false);
const duplicate=validarPlanoImportacao([...projections,projections[0]],backup,users,[]);
assert.equal(duplicate.prontoParaImportacao,false);
const partial=validarPlanoImportacao([],backup,users,[]);
assert.equal(partial.prontoParaImportacao,false);
const missing=validarPlanoImportacao([{...projections[0],diagnosticoOrigem:undefined}],backup,users,[]);
assert.equal(missing.prontoParaImportacao,false);
const issue=prepararProjecoes({...backup,ordens:[backup.ordens[0],backup.ordens[0]]},{'antigo-7':'uid-1'});
assert.equal(issue.manifesto.prontoParaPreValidacao,false);
assert.equal(issue.manifesto.pendentes,1);
const nomap=prepararProjecoes(backup,{});
assert.equal(nomap.manifesto.prontoParaPreValidacao,false);
console.log('Pré-importação offline: 11 cenários de integridade e segurança aprovados.');
