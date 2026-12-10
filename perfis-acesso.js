// Perfil visual do sistema. Segurança definitiva exige regras Firestore equivalentes.
export const PERFIS = Object.freeze({
  ADMIN: ['dashboard','ordens','clientes','veiculos','servicos','pecas','comissoes','logs','usuarios','config'],
  GESTOR: ['dashboard','ordens','clientes','veiculos','servicos','pecas','comissoes','logs','config'],
  ATENDENTE: ['ordens','clientes','veiculos','servicos','pecas'],
  MECANICO: ['ordens','veiculos','servicos'],
  FINANCEIRO: ['dashboard','ordens','comissoes']
});
export function podeVerAba(perfil,aba) {
  return (PERFIS[perfil]||[]).includes(aba);
}
export function abasPerfil(perfil) {
  return [...(PERFIS[perfil]||[])];
}
export function podeExcluir(perfil) {
  return ['ADMIN','GESTOR'].includes(perfil);
}

const ESCRITA = Object.freeze({
  ADMIN:['ordens','clientes','veiculos','servicos','pecas','config'],
  GESTOR:['ordens','clientes','veiculos','servicos','pecas','config'],
  ATENDENTE:['ordens','clientes','veiculos'],
  MECANICO:[],
  FINANCEIRO:[]
});
export function podeCriar(perfil,colecao) {
  return (ESCRITA[perfil]||[]).includes(colecao);
}
export function podeEditarItensOs(perfil) {
  return ['ADMIN','GESTOR'].includes(perfil);
}
export function podeAlterarStatus(perfil) {
  return ['ADMIN','GESTOR','ATENDENTE','MECANICO'].includes(perfil);
}
export function statusPermitidos(perfil, atual='') {
  if (perfil==='MECANICO') {
    const opcoes=['ABERTA','DIAGNOSTICO','EM_EXECUCAO','AGUARDANDO_PECAS','FINALIZADA'];
    if (atual === 'APROVADA') opcoes.push('APROVADA');
    return opcoes;
  }
  return null;
}
