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
