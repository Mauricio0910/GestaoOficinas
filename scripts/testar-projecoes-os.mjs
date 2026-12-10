import assert from 'node:assert/strict';
import {sanitizarOrdemTecnica,extrairOrdemComercial,validarProjecaoTecnica} from '../ordens-projecoes.js';

const source={
  id:'os-101',numero:101,status:'EM_EXECUCAO',clienteId:'cliente-1',veiculoId:'v-1',
  reclamacao:'Barulho na suspensão',diagnostico:'Folga nos terminais',
  kmEntrada:1000,dataAbertura:'2026-12-10T09:00:00Z',
  preco:99999,total:399,valorTotal:499,valorDesconto:30,
  comissaoPercentual:35,custo:100,clienteCpf:'12345678900',telefone:'000000',
  servicos:[{id:'serv1',descricao:'Trocar terminais',valorUnitario:390,
    comissaoPercentual:30,mecanicoId:'mec-A',mecanicoNome:'Fulano'}],
  pecas:[{id:'p1',descricao:'terminal',valorUnitario:129,custoUnitario:80}],
  checklist:{entrada:{
    tipoVeiculo:'AUTOMOVEL',combustivel:50,
    marcacoes:[{area:'Dianteira',tipo:'Amassado',obs:'Marcação',status:'Pendente',
      valorUnitario:600,custo:100,pecasSelecionadas:['amortecedor'],
      servicoSelecionado:'Trocar amortecedor'}]
  },saida:null,aprovacaoComercial:{valor:1000}},
  inspecaoTecnica:{tipoVeiculo:'AUTOMOVEL',
    partes:[{area:'Dianteira',tipo:'Risco',status:'Pendente',valor:220}],
    custo:99,orcamento:1100},
  assinaturaCliente:'data:image/png;base64,abcdef',
  faturadoEm:'',aprovadoEm:'',garantia:{termo:'comercial'}
};
const tech=sanitizarOrdemTecnica(source,{clienteNome:'Cliente Teste',
  marca:'Ford',modelo:'Fiesta',placa:'ABC1D23'});
assert(validarProjecaoTecnica(tech));
assert.deepEqual(tech.mecanicosIds,['mec-A']);
assert.equal(tech.diagnostico,source.diagnostico);
assert.equal(tech.checklist.entrada.marcacoes[0].valorUnitario,undefined);
assert.equal(tech.checklist.entrada.marcacoes[0].pecasSelecionadas,undefined);
assert.equal(tech.inspecaoTecnica.partes[0].valor,undefined);
for(const key of ['servicos','pecas','valorTotal','total','preco','clienteId',
  'veiculoId','comissaoPercentual','assinaturaCliente','garantia','faturadoEm'])
  assert.equal(Object.hasOwn(tech,key),false,key+' não pode vazar');
const serialized=JSON.stringify(tech);
for(const secret of ['399','499','129','390','220','1100','12345678900',
  'comissaoPercentual','valorUnitario','custoUnitario','orcamento'])
  assert.equal(serialized.includes(secret),false,'Dados comerciais vazaram: '+secret);
const commercial=extrairOrdemComercial(source);
assert.equal(commercial.servicos[0].valorUnitario,390);
assert.equal(commercial.pecas[0].valorUnitario,129);
assert.equal(commercial.inspecaoTecnica,undefined);
assert.equal(commercial.checklist,undefined);
assert.equal(commercial.assinaturaCliente,source.assinaturaCliente);
assert.throws(()=>sanitizarOrdemTecnica({}),/ID/);
assert.equal(validarProjecaoTecnica({id:'x',versaoProjecao:1,mecanicosIds:[],senha:'abc'}),false);
assert.equal(validarProjecaoTecnica({...tech,checklist:{
  entrada:{marcacoes:[{area:'Dianteira',valorUnitario:100}]}
}}),false,'Não permitir preço dentro de checklist');
assert.equal(validarProjecaoTecnica({...tech,inspecaoTecnica:{
  partes:[{area:'Traseira',comissaoPercentual:15}]
}}),false,'Não permitir comissão dentro de inspeção');
assert.equal(validarProjecaoTecnica({...tech,clienteResumo:{
  nome:'Exemplo',cpfCnpj:'00000000000'
}}),false,'Não permitir CPF na projeção');
assert.equal(validarProjecaoTecnica({...tech,mecanicosIds:['uid-tech',99]}),false,
  'UIDs precisam ser strings');
console.log('Projeções de OS: segregação estrutural e aninhada validada.');
