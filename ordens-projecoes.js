// V15.9 - projeção segura de ordem de serviço para equipe técnica.
// Firestore autoriza documentos inteiros; nunca apresentar o documento comercial
// aos usuários operacionais. O espelho técnico tem whitelist explícita.
const CAMPOS_TECNICOS = Object.freeze([
  'id','numero','status','dataAbertura','previsaoEntrega',
  'tipoVeiculo','kmEntrada','reclamacao','diagnostico','checklist',
  'inspecaoTecnica','atualizadoEm','atualizadoPor'
]);

const CAMPOS_MARCACAO = Object.freeze([
  'id','key','parteKey','area','tipo','gravidade','obs','status',
  'statusServico','ativo','grupo','observacoes'
]);

const CAMPOS_INSPECAO = Object.freeze([
  'tipoVeiculo','combustivel','observacoes','totalPartes','pendencias',
  'servicosAExecutar','atualizadoEm','atualizadoPor','partes'
]);

const CAMPOS_CHECKLIST = Object.freeze([
  'entrada','saida'
]);

const CAMPOS_ETAPA = Object.freeze([
  'tipoVeiculo','combustivel','estepe','macaco','chaveRoda',
  'observacoes','atualizadoEm','atualizadoPor','marcacoes',
  'quilometragem','kmEntrada','nivelCombustivel','itens'
]);

const CAMPOS_ITEM = Object.freeze([
  'id','key','parteKey','nome','descricao','status','observacoes','obs',
  'area','tipo','gravidade','ativo'
]);

function filtro(dados,chaves) {
  const out={};
  if(!dados || typeof dados!=='object' || Array.isArray(dados))return out;
  for(const chave of chaves)if(Object.hasOwn(dados,chave)){
    const valor=dados[chave];
    if(valor!==undefined)out[chave]=JSON.parse(JSON.stringify(valor));
  }
  return out;
}
const lista = (dados,chaves) => Array.isArray(dados)
  ? dados.filter(x=>x&&typeof x==='object'&&!Array.isArray(x)).map(x=>filtro(x,chaves))
  : [];

function sanitizarEtapa(etapa) {
  if(!etapa || typeof etapa!=='object')return null;
  const clean=filtro(etapa,CAMPOS_ETAPA);
  if('marcacoes' in clean)clean.marcacoes=lista(clean.marcacoes,CAMPOS_MARCACAO);
  if('itens' in clean)clean.itens=lista(clean.itens,CAMPOS_ITEM);
  return clean;
}

export function sanitizarOrdemTecnica(ordem, dados={}) {
  if(!ordem || !ordem.id)throw new Error('Ordem precisa ter ID antes da projeção');
  const clean=filtro(ordem,CAMPOS_TECNICOS);
  clean.id=String(ordem.id);
  clean.versaoProjecao=1;
  clean.diagnosticoOrigem=String(ordem.diagnostico||'');
  clean.clienteResumo={
    nome:String(dados.clienteNome||''),
  };
  clean.veiculoResumo={
    marca:String(dados.marca||''),
    modelo:String(dados.modelo||''),
    placa:String(dados.placa||''),
  };
  clean.mecanicosIds=[...new Set(
    (ordem.servicos||[]).map(s=>String(s?.mecanicoId||''))
      .filter(Boolean)
  )];
  if('checklist' in clean){
    const cp=filtro(clean.checklist,CAMPOS_CHECKLIST);
    for(const key of CAMPOS_CHECKLIST)if(key in cp)cp[key]=sanitizarEtapa(cp[key]);
    clean.checklist=cp;
  }
  if('inspecaoTecnica' in clean){
    const it=filtro(clean.inspecaoTecnica,CAMPOS_INSPECAO);
    if('partes' in it)it.partes=lista(it.partes,CAMPOS_MARCACAO);
    clean.inspecaoTecnica=it;
  }
  return clean;
}

const CAMPOS_COMERCIAIS = Object.freeze([
  'id','numero','status','clienteId','veiculoId',
  'servicos','pecas','garantia','aprovadoEm','faturadoEm',
  'dataFechamento','statusMotivo','previsaoEntrega',
  'dataAbertura','criadoPor','assinaturaCliente'
]);

export function extrairOrdemComercial(ordem) {
  if(!ordem||!ordem.id)throw new Error('Ordem comercial sem ID');
  return filtro(ordem,CAMPOS_COMERCIAIS);
}

export function validarProjecaoTecnica(projecao) {
  const out = Object.keys(projecao||{});
  const permitidos=new Set([...CAMPOS_TECNICOS,'versaoProjecao',
    'clienteResumo','veiculoResumo','mecanicosIds','diagnosticoOrigem']);
  const keysValidos=(obj,chaves)=>obj&&typeof obj==='object'
    && !Array.isArray(obj)&&Object.keys(obj).every(k=>chaves.includes(k));
  const etapaValida=etapa=>etapa==null || (
    keysValidos(etapa,CAMPOS_ETAPA)
    && (!('marcacoes' in etapa) || Array.isArray(etapa.marcacoes)
      && etapa.marcacoes.every(x=>keysValidos(x,CAMPOS_MARCACAO)))
    && (!('itens' in etapa) || Array.isArray(etapa.itens)
      && etapa.itens.every(x=>keysValidos(x,CAMPOS_ITEM)))
  );
  const checklistValido=!('checklist' in (projecao||{}))
    || (keysValidos(projecao.checklist,CAMPOS_CHECKLIST)
      && etapaValida(projecao.checklist.entrada)
      && etapaValida(projecao.checklist.saida));
  const inspecao=projecao?.inspecaoTecnica;
  const inspecaoValida=inspecao===undefined || (
    keysValidos(inspecao,CAMPOS_INSPECAO)
    && (!('partes' in inspecao) || Array.isArray(inspecao.partes)
      && inspecao.partes.every(x=>keysValidos(x,CAMPOS_MARCACAO)))
  );
  return out.every(x=>permitidos.has(x))
    && typeof projecao?.id==='string' && Boolean(projecao.id)
    && projecao.versaoProjecao===1
    && typeof projecao?.diagnosticoOrigem==='string'
    && keysValidos(projecao?.clienteResumo,['nome'])
    && keysValidos(projecao?.veiculoResumo,['marca','modelo','placa'])
    && Array.isArray(projecao.mecanicosIds)
    && projecao.mecanicosIds.every(x=>typeof x==='string'&&x.trim())
    && checklistValido
    && inspecaoValida;
}

export const PROJECAO_TECNICA_VERSAO=1;
