import assert from 'node:assert/strict';
import {prepararProjecoes} from './preparar-os-tecnicas.mjs';
const sample={
  clientes:[{id:'c1',nome:'Cliente Teste',cpfCnpj:'11122233344',telefone:'000'}],
  veiculos:[{id:'v1',marca:'Ford',modelo:'Focus',placa:'ABC1D23',renavam:'123'}],
  ordens:[{
    id:'os1',numero:1,status:'EM_EXECUCAO',clienteId:'c1',veiculoId:'v1',
    diagnostico:'Vistoria',pecas:[{valorUnitario:123}],
    servicos:[{mecanicoId:'id-legado',valorUnitario:999,comissaoPercentual:20}]
  }]
};
const pending=prepararProjecoes(sample,{});
assert.equal(pending.manifesto.preparadas,0);
assert.equal(pending.manifesto.pendentes,1);
assert.deepEqual(pending.erros[0].mecanicosSemUid,['id-legado']);
const result=prepararProjecoes(sample,{'id-legado':'uid-tech'});
assert.equal(result.manifesto.totalOs,1);
assert.equal(result.manifesto.preparadas,1);
assert.equal(result.manifesto.publicadoNoFirebase,false);
assert.deepEqual(result.projecoes[0].mecanicosIds,['uid-tech']);
const projection=JSON.stringify(result.projecoes[0]);
for(const secret of ['cpfCnpj','11122233344','valorUnitario','999','comissaoPercentual','renavam'])
  assert.equal(projection.includes(secret),false,'Dado sensível na projeção: '+secret);
assert.throws(()=>prepararProjecoes({ordens:[]},{}),/incompleto/);
console.log('Migração offline: mapeamento por UID e exclusão de dados comerciais aprovados.');
