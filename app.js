/* OficinaPro OS - MVP PWA
   Persistência principal: Firebase Cloud Firestore quando configurado.
   Fallback: localStorage para desenvolvimento sem Firebase.
   Sem integração SENATRAN nesta versão. Estrutura preparada para API futura. */

import { firebaseStore } from './firebase-db.js';
import { mountFotosOS } from './fotos-os.js';
import { validarIdentificacaoVeicular } from './senatran-adapter.js';
import { loginFirebase, restoreFirebase, logoutFirebase, recuperarSenhaFirebase } from './auth-firebase.js';
import { meuVinculo, listMembros, cadastrarMembro, alterarStatusMembro, membrosRoles } from './usuarios-firebase.js';
import { podeVerAba, abasPerfil, podeExcluir, podeCriar, podeEditarItensOs, podeAlterarStatus, statusPermitidos } from './perfis-acesso.js';

const STORAGE_KEY = 'oficinapro_os_mvp_v1';

const statusLabels = {
  ABERTA: 'Aberta',
  DIAGNOSTICO: 'Em diagnóstico',
  AGUARDANDO_APROVACAO: 'Aguardando aprovação',
  APROVADA: 'Aprovada',
  EM_EXECUCAO: 'Em execução',
  AGUARDANDO_PECAS: 'Aguardando peças',
  FINALIZADA: 'Finalizada',
  FATURADA: 'Faturada',
  CANCELADA: 'Cancelada'
};

let db = null;
let currentUser = null;
let activeTab = 'dashboard';
let signatureCanvasState = null;
let deferredInstallPrompt = null;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

document.addEventListener('DOMContentLoaded', async () => {
  $('#loginView')?.classList.remove('hidden');
  bindGlobalEvents();
  window.__gestaoLoginInitialized = true;
  registerServiceWorker();
  bindInstallPrompt();
  try {
    const user = await restoreFirebase();
    if (user) await openAuthenticatedApp(user);
  } catch (err) {
    console.error('Erro ao restaurar sessão Firebase:', err);
    toast('Não foi possível recuperar o acesso. Entre novamente.');
  }
});

function uuid() {
  return 'id-' + crypto.getRandomValues(new Uint32Array(4)).join('-') + '-' + Date.now();
}

function nowIso() {
  return new Date().toISOString();
}

function formatDate(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('pt-BR');
}

function formatDateShort(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString('pt-BR');
}

function money(v) {
  const n = Number(v || 0);
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function number(v) {
  return Number(v || 0);
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => el.classList.add('hidden'), 2600);
}

const DEFECT_AREAS = [
  'Dianteira', 'Capô', 'Para-brisa', 'Teto', 'Porta dianteira esquerda',
  'Porta traseira esquerda', 'Lateral esquerda', 'Porta dianteira direita',
  'Porta traseira direita', 'Lateral direita', 'Para-lama dianteiro',
  'Para-lama traseiro', 'Traseira', 'Porta-malas', 'Lanterna/farol',
  'Roda/pneu', 'Interior', 'Motor', 'Suspensão', 'Freios', 'Elétrica'
];

const DEFECT_TYPES = [
  'Risco', 'Amassado', 'Quebrado', 'Pintura descascada', 'Vidro trincado',
  'Pneu danificado', 'Vazamento', 'Barulho', 'Falha elétrica', 'Falha mecânica',
  'Peça ausente', 'Desgaste', 'Folga', 'Superaquecimento', 'Outro'
];

const VEHICLE_TYPE_LABELS = {
  MOTO: 'Moto',
  AUTOMOVEL: 'Automóvel',
  SUV: 'SUV',
  CAMINHONETE: 'Caminhonete',
  CAMINHAO_TOCO: 'Caminhão toco',
  CAMINHAO_BAU: 'Caminhão baú',
  ONIBUS: 'Ônibus'
};

const VEHICLE_TYPE_HINTS = {
  MOTO: 'Checklist compacto para guidão, rodas, motor, relação e carenagens.',
  AUTOMOVEL: 'Carro de passeio com lataria, iluminação, motor, freios, suspensão e interior.',
  SUV: 'Utilitário esportivo com análise de carroceria alta, suspensão, porta-malas e transmissão.',
  CAMINHONETE: 'Picape/caminhonete com caçamba, suspensão reforçada, diferencial e cabine.',
  CAMINHAO_TOCO: 'Caminhão rígido/toco com cabine, chassi, eixo, freios pneumáticos e carga.',
  CAMINHAO_BAU: 'Caminhão baú com inspeção adicional de baú, portas, vedação e estrutura.',
  ONIBUS: 'Ônibus com foco em portas, carroceria, bancos, freios, elétrica e segurança.'
};


const VEHICLE_ASSETS = {
  MOTO: 'assets/vehicles/moto.svg',
  AUTOMOVEL: 'assets/vehicles/automovel.png',
  SUV: 'assets/vehicles/suv.png',
  CAMINHONETE: 'assets/vehicles/caminhonete.jpg',
  CAMINHAO_TOCO: 'assets/vehicles/caminhao-toco.jpg',
  CAMINHAO_BAU: 'assets/vehicles/caminhao-bau.svg',
  ONIBUS: 'assets/vehicles/onibus.jpg'
};

const VEHICLE_THUMB_ORDER = ['MOTO', 'AUTOMOVEL', 'SUV', 'CAMINHONETE', 'CAMINHAO_TOCO', 'CAMINHAO_BAU', 'ONIBUS'];

function vehicleAsset(tipoVeiculo) {
  return VEHICLE_ASSETS[tipoVeiculo] || VEHICLE_ASSETS.AUTOMOVEL;
}

function vehicleAssetAlt(tipoVeiculo) {
  return `${VEHICLE_TYPE_LABELS[tipoVeiculo] || 'Veículo'} sem marca para inspeção`;
}

function vehicleTypeCardHtml(tipoVeiculo, selectedTipo, options = {}) {
  const attr = options.attr || 'data-checklist-tipo';
  const count = options.count;
  const pct = options.pct;
  return `
    <button class="vehicle-type-card ${tipoVeiculo === selectedTipo ? 'selected' : ''}" type="button" ${attr}="${tipoVeiculo}">
      <span class="vehicle-type-image-wrap">
        <img src="${vehicleAsset(tipoVeiculo)}" alt="${escapeHtml(vehicleAssetAlt(tipoVeiculo))}" loading="lazy">
      </span>
      <b>${escapeHtml(VEHICLE_TYPE_LABELS[tipoVeiculo] || tipoVeiculo)}</b>
      ${typeof count === 'number' ? `<small>${count} inspeções</small>` : ''}
      ${typeof pct === 'number' ? `<i style="width:${Math.min(100, Math.max(5, pct))}%"></i>` : ''}
    </button>`;
}

function vehicleTypeGalleryHtml(selectedTipo, options = {}) {
  return VEHICLE_THUMB_ORDER.map(tipo => vehicleTypeCardHtml(tipo, selectedTipo, options)).join('');
}

function vehiclePhotoPanelHtml(tipoVeiculo, vehicle = null) {
  const label = VEHICLE_TYPE_LABELS[tipoVeiculo] || 'Veículo';
  const asset = vehicleAsset(tipoVeiculo);
  const name = vehicle ? buildVehicleName(vehicle) : label;
  return `
    <div class="vehicle-photo-panel">
      <div class="vehicle-photo-head">
        <div>
          <b>${escapeHtml(label)}</b>
          <span>${escapeHtml(name || label)}${vehicle?.placa ? ` · ${escapeHtml(vehicle.placa)}` : ''}</span>
        </div>
        <em>Imagem ilustrativa sem marca para inspeção</em>
      </div>
      <div class="vehicle-photo-main">
        <img src="${asset}" alt="${escapeHtml(vehicleAssetAlt(tipoVeiculo))}" loading="lazy">
      </div>
      <div class="vehicle-view-thumbs">
        <span class="active"><img src="${asset}" alt="Vista principal"><small>Principal</small></span>
        <span><img src="${asset}" alt="Vista lateral"><small>Lateral</small></span>
        <span><img src="${asset}" alt="Vista traseira"><small>Traseira</small></span>
        <span><img src="${asset}" alt="Vista superior"><small>Referência</small></span>
      </div>
    </div>`;
}


const PART_POSITIONS = {
  dianteira: [15, 54], parachoque_dianteiro: [15, 64], capo: [28, 43], farol_esquerdo: [18, 38], farol_direito: [18, 68],
  parabrisa: [38, 35], teto: [52, 25], porta_dianteira_esquerda: [48, 50], porta_traseira_esquerda: [60, 50],
  porta_dianteira_direita: [48, 69], porta_traseira_direita: [60, 69], retrovisor_esquerdo: [40, 43], retrovisor_direito: [40, 74],
  lateral_esquerda: [55, 45], lateral_direita: [55, 75], traseira: [84, 55], tampa_traseira: [80, 45], parachoque_traseiro: [86, 67],
  roda_dianteira: [28, 80], roda_traseira: [72, 80], pneus: [50, 83], suspensao_dianteira: [30, 88], suspensao_traseira: [73, 88],
  freios: [49, 88], motor: [27, 54], cambio: [43, 57], escapamento: [69, 92], bateria: [25, 34], radiador: [18, 50],
  ar_condicionado: [40, 30], interior: [55, 37], painel: [42, 38], sistema_eletrico: [50, 58],
  guidao: [26, 35], tanque: [46, 42], banco: [61, 40], carenagem: [46, 60], relacao: [66, 76], escapamento_moto: [62, 68],
  cabine: [30, 45], bau: [66, 40], carroceria: [67, 55], chassi: [54, 78], eixo_dianteiro: [35, 83], eixo_traseiro: [72, 83],
  diferencial: [66, 78], sistema_pneumatico: [50, 84], embreagem: [39, 62], direcao: [31, 56],
  portas_onibus: [38, 60], bancos: [58, 42], saida_emergencia: [70, 35], iluminacao: [21, 45], arrefecimento: [24, 58]
};

function makePart(key, nome, grupo, pecas = [], servicos = []) {
  return { key, nome, grupo, pecas, servicos };
}

function inspectionCatalogByType() {
  const auto = [
    makePart('parachoque_dianteiro', 'Para-choque dianteiro', 'Lataria', ['Capa do para-choque', 'Grade frontal', 'Suporte do para-choque'], ['Reparar para-choque dianteiro', 'Substituir suporte do para-choque']),
    makePart('capo', 'Capô', 'Lataria', ['Capô', 'Dobradiça do capô', 'Fechadura do capô'], ['Regular capô', 'Reparar amassado no capô']),
    makePart('farol_esquerdo', 'Farol esquerdo', 'Iluminação', ['Farol esquerdo', 'Lâmpada farol esquerdo', 'Chicote do farol'], ['Substituir farol esquerdo', 'Revisar chicote do farol esquerdo']),
    makePart('farol_direito', 'Farol direito', 'Iluminação', ['Farol direito', 'Lâmpada farol direito', 'Chicote do farol'], ['Substituir farol direito', 'Revisar chicote do farol direito']),
    makePart('parabrisa', 'Para-brisa', 'Vidros', ['Para-brisa', 'Guarnição do para-brisa', 'Palheta do limpador'], ['Substituir para-brisa', 'Regular limpador de para-brisa']),
    makePart('teto', 'Teto', 'Lataria', ['Forro do teto', 'Longarina superior', 'Borracha de vedação'], ['Reparar teto', 'Revisar vedação do teto']),
    makePart('porta_dianteira_esquerda', 'Porta dianteira esquerda', 'Portas', ['Porta dianteira esquerda', 'Maçaneta', 'Máquina de vidro', 'Fechadura'], ['Regular porta dianteira esquerda', 'Substituir máquina de vidro']),
    makePart('porta_dianteira_direita', 'Porta dianteira direita', 'Portas', ['Porta dianteira direita', 'Maçaneta', 'Máquina de vidro', 'Fechadura'], ['Regular porta dianteira direita', 'Substituir máquina de vidro']),
    makePart('porta_traseira_esquerda', 'Porta traseira esquerda', 'Portas', ['Porta traseira esquerda', 'Maçaneta', 'Máquina de vidro'], ['Regular porta traseira esquerda']),
    makePart('porta_traseira_direita', 'Porta traseira direita', 'Portas', ['Porta traseira direita', 'Maçaneta', 'Máquina de vidro'], ['Regular porta traseira direita']),
    makePart('retrovisor_esquerdo', 'Retrovisor esquerdo', 'Acessórios', ['Retrovisor esquerdo', 'Capa do retrovisor', 'Pisca do retrovisor'], ['Substituir retrovisor esquerdo']),
    makePart('retrovisor_direito', 'Retrovisor direito', 'Acessórios', ['Retrovisor direito', 'Capa do retrovisor', 'Pisca do retrovisor'], ['Substituir retrovisor direito']),
    makePart('tampa_traseira', 'Tampa traseira / porta-malas', 'Lataria', ['Tampa traseira', 'Amortecedor da tampa', 'Fechadura do porta-malas'], ['Regular tampa traseira', 'Substituir amortecedor da tampa']),
    makePart('parachoque_traseiro', 'Para-choque traseiro', 'Lataria', ['Capa do para-choque traseiro', 'Sensor de estacionamento', 'Suporte traseiro'], ['Reparar para-choque traseiro']),
    makePart('pneus', 'Pneus e rodas', 'Rodagem', ['Pneu', 'Roda', 'Bico da roda', 'Calota'], ['Balanceamento', 'Alinhamento', 'Substituir pneu']),
    makePart('suspensao_dianteira', 'Suspensão dianteira', 'Suspensão', ['Amortecedor dianteiro', 'Bieleta', 'Bucha da bandeja', 'Pivô'], ['Revisar suspensão dianteira', 'Substituir amortecedor dianteiro']),
    makePart('suspensao_traseira', 'Suspensão traseira', 'Suspensão', ['Amortecedor traseiro', 'Mola traseira', 'Bucha do eixo'], ['Revisar suspensão traseira']),
    makePart('freios', 'Freios', 'Segurança', ['Pastilha de freio', 'Disco de freio', 'Fluido de freio', 'Cilindro mestre'], ['Revisar sistema de freios', 'Substituir pastilhas de freio']),
    makePart('motor', 'Motor', 'Mecânica', ['Velas', 'Correia', 'Bomba d’água', 'Junta', 'Coxim do motor'], ['Diagnóstico do motor', 'Corrigir vazamento do motor']),
    makePart('cambio', 'Câmbio / transmissão', 'Mecânica', ['Óleo de câmbio', 'Embreagem', 'Semi-eixo', 'Trambulador'], ['Diagnóstico de transmissão', 'Substituir kit de embreagem']),
    makePart('bateria', 'Bateria / elétrica', 'Elétrica', ['Bateria', 'Alternador', 'Motor de partida', 'Fusíveis'], ['Teste de carga da bateria', 'Revisão elétrica']),
    makePart('radiador', 'Radiador / arrefecimento', 'Arrefecimento', ['Radiador', 'Mangueira', 'Aditivo', 'Válvula termostática'], ['Revisar arrefecimento', 'Substituir radiador']),
    makePart('ar_condicionado', 'Ar-condicionado', 'Conforto', ['Filtro cabine', 'Compressor', 'Gás refrigerante', 'Condensador'], ['Higienização do ar', 'Diagnóstico do ar-condicionado']),
    makePart('interior', 'Interior / acabamento', 'Interior', ['Banco', 'Painel', 'Forração', 'Cinto de segurança'], ['Reparar acabamento interno', 'Revisar cinto de segurança'])
  ];

  const moto = [
    makePart('guidao', 'Guidão e comandos', 'Direção', ['Guidão', 'Manete', 'Cabo de acelerador', 'Retrovisor'], ['Regular guidão', 'Substituir manete']),
    makePart('farol_esquerdo', 'Farol / iluminação', 'Iluminação', ['Farol', 'Lâmpada', 'Chicote'], ['Revisar iluminação', 'Substituir farol']),
    makePart('painel', 'Painel', 'Elétrica', ['Painel', 'Sensor de velocidade', 'Chicote'], ['Diagnosticar painel']),
    makePart('tanque', 'Tanque', 'Carroceria', ['Tanque', 'Tampa do tanque', 'Mangueira'], ['Reparar tanque', 'Corrigir vazamento']),
    makePart('banco', 'Banco', 'Conforto', ['Banco', 'Trava do banco', 'Capa do banco'], ['Reparar banco']),
    makePart('carenagem', 'Carenagens', 'Acabamento', ['Carenagem lateral', 'Paralama', 'Suporte'], ['Reparar carenagem', 'Substituir carenagem']),
    makePart('motor', 'Motor', 'Mecânica', ['Vela', 'Filtro de ar', 'Óleo', 'Junta'], ['Revisão do motor', 'Troca de óleo']),
    makePart('relacao', 'Relação', 'Transmissão', ['Corrente', 'Coroa', 'Pinhão'], ['Ajustar relação', 'Substituir kit relação']),
    makePart('freios', 'Freios', 'Segurança', ['Pastilha', 'Lona', 'Disco', 'Fluido'], ['Revisar freios', 'Substituir pastilhas']),
    makePart('roda_dianteira', 'Pneu/roda dianteira', 'Rodagem', ['Pneu dianteiro', 'Roda dianteira', 'Raio'], ['Substituir pneu dianteiro']),
    makePart('roda_traseira', 'Pneu/roda traseira', 'Rodagem', ['Pneu traseiro', 'Roda traseira', 'Raio'], ['Substituir pneu traseiro']),
    makePart('suspensao_dianteira', 'Suspensão dianteira', 'Suspensão', ['Bengala', 'Retentor', 'Óleo da suspensão'], ['Revisar bengalas']),
    makePart('suspensao_traseira', 'Suspensão traseira', 'Suspensão', ['Amortecedor traseiro', 'Balança', 'Bucha'], ['Revisar suspensão traseira']),
    makePart('escapamento_moto', 'Escapamento', 'Exaustão', ['Escapamento', 'Junta', 'Protetor térmico'], ['Reparar escapamento'])
  ];

  const pesado = [
    makePart('cabine', 'Cabine', 'Estrutura', ['Cabine', 'Fechadura', 'Maçaneta', 'Amortecedor da cabine'], ['Revisar cabine', 'Regular fechamento da cabine']),
    makePart('parabrisa', 'Para-brisa', 'Vidros', ['Para-brisa', 'Borracha', 'Palhetas'], ['Substituir para-brisa']),
    makePart('portas_onibus', 'Portas / acesso', 'Acesso', ['Porta', 'Dobradiça', 'Sistema pneumático da porta'], ['Regular portas', 'Revisar acionamento pneumático']),
    makePart('retrovisor_esquerdo', 'Retrovisores', 'Segurança', ['Retrovisor', 'Suporte do retrovisor', 'Lente'], ['Substituir retrovisor']),
    makePart('motor', 'Motor diesel', 'Mecânica', ['Filtro diesel', 'Correia', 'Bomba', 'Mangueira', 'Coxim'], ['Diagnóstico do motor diesel', 'Revisão preventiva']),
    makePart('cambio', 'Câmbio', 'Mecânica', ['Óleo de câmbio', 'Embreagem', 'Cardan'], ['Diagnosticar câmbio', 'Revisar transmissão']),
    makePart('eixo_dianteiro', 'Eixo dianteiro', 'Chassi', ['Eixo dianteiro', 'Rolamento', 'Manga de eixo'], ['Revisar eixo dianteiro']),
    makePart('eixo_traseiro', 'Eixo traseiro', 'Chassi', ['Eixo traseiro', 'Rolamento', 'Diferencial'], ['Revisar eixo traseiro']),
    makePart('diferencial', 'Diferencial', 'Transmissão', ['Diferencial', 'Óleo diferencial', 'Retentor'], ['Revisar diferencial']),
    makePart('suspensao_dianteira', 'Suspensão', 'Suspensão', ['Mola', 'Amortecedor', 'Bucha', 'Barra estabilizadora'], ['Revisar suspensão pesada']),
    makePart('freios', 'Freios pneumáticos', 'Segurança', ['Lona', 'Cuíca', 'Válvula', 'Tambor', 'Reservatório de ar'], ['Revisar freio pneumático', 'Substituir lonas de freio']),
    makePart('pneus', 'Pneus', 'Rodagem', ['Pneu', 'Roda', 'Porca', 'Cubo'], ['Inspecionar pneus', 'Rodízio de pneus']),
    makePart('sistema_eletrico', 'Sistema elétrico', 'Elétrica', ['Bateria', 'Alternador', 'Chicote', 'Fusíveis'], ['Revisão elétrica pesada']),
    makePart('iluminacao', 'Iluminação externa', 'Elétrica', ['Farol', 'Lanterna', 'Lâmpada', 'Chicote'], ['Revisar iluminação']),
    makePart('sistema_pneumatico', 'Sistema pneumático', 'Pneumático', ['Mangueira de ar', 'Compressor', 'Válvula', 'Reservatório'], ['Teste de vazamento pneumático']),
    makePart('direcao', 'Direção', 'Segurança', ['Caixa de direção', 'Terminal', 'Barra de direção'], ['Revisar direção']),
    makePart('arrefecimento', 'Arrefecimento', 'Arrefecimento', ['Radiador', 'Mangueira', 'Aditivo', 'Ventoinha'], ['Revisar arrefecimento'])
  ];

  return {
    MOTO: moto,
    AUTOMOVEL: auto,
    SUV: auto,
    CAMINHONETE: [
      ...auto,
      makePart('carroceria', 'Caçamba / carroceria', 'Carga', ['Tampa da caçamba', 'Protetor de caçamba', 'Santo Antônio'], ['Reparar caçamba', 'Regular tampa da caçamba']),
      makePart('diferencial', 'Diferencial', 'Transmissão', ['Diferencial', 'Óleo diferencial', 'Retentor'], ['Revisar diferencial'])
    ],
    CAMINHAO_TOCO: pesado,
    CAMINHAO_BAU: [
      ...pesado,
      makePart('bau', 'Baú / compartimento de carga', 'Carga', ['Porta do baú', 'Vedação do baú', 'Assoalho', 'Dobradiça'], ['Reparar baú', 'Trocar vedação do baú'])
    ],
    ONIBUS: [
      ...pesado,
      makePart('bancos', 'Bancos passageiros', 'Interior', ['Banco passageiro', 'Cinto', 'Fixação'], ['Reparar banco de passageiros']),
      makePart('saida_emergencia', 'Saídas de emergência', 'Segurança', ['Martelo emergência', 'Janela emergência', 'Sinalização'], ['Revisar saídas de emergência'])
    ]
  };
}

function vehicleTypeOptions(selected = '') {
  return Object.entries(VEHICLE_TYPE_LABELS)
    .map(([key, label]) => `<option value="${key}" ${selected === key ? 'selected' : ''}>${label}</option>`)
    .join('');
}

function inferVehicleType(vOrCatalog = {}) {
  if (!vOrCatalog) return 'AUTOMOVEL';
  if (vOrCatalog.tipoVeiculo && VEHICLE_TYPE_LABELS[vOrCatalog.tipoVeiculo]) return vOrCatalog.tipoVeiculo;
  const text = `${vOrCatalog.carroceria || ''} ${vOrCatalog.modelo || ''} ${vOrCatalog.marca || ''}`.toLowerCase();
  if (text.includes('moto') || text.includes('cg ') || text.includes('biz') || text.includes('factor') || text.includes('fan')) return 'MOTO';
  if (text.includes('ônibus') || text.includes('onibus') || text.includes('bus')) return 'ONIBUS';
  if (text.includes('baú') || text.includes('bau')) return 'CAMINHAO_BAU';
  if (text.includes('caminhão') || text.includes('caminhao') || text.includes('truck') || text.includes('toco') || text.includes('accelo') || text.includes('delivery')) return 'CAMINHAO_TOCO';
  if (text.includes('picape') || text.includes('pickup') || text.includes('hilux') || text.includes('ranger') || text.includes('s10') || text.includes('strada') || text.includes('toro')) return 'CAMINHONETE';
  if (text.includes('suv') || text.includes('sw4') || text.includes('tracker') || text.includes('compass') || text.includes('hr-v') || text.includes('renegade')) return 'SUV';
  return 'AUTOMOVEL';
}

function getInspectionParts(tipoVeiculo) {
  const catalog = inspectionCatalogByType();
  return catalog[tipoVeiculo] || catalog.AUTOMOVEL;
}

function getPartByKey(tipoVeiculo, key) {
  return getInspectionParts(tipoVeiculo).find(p => p.key === key);
}

function additionalVehicleCatalog() {
  return [
    { id: 'honda-cg160', marca: 'Honda', modelo: 'CG 160', carroceria: 'Moto', tipoVeiculo: 'MOTO', anos: years(2016, 2026), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'honda-biz125', marca: 'Honda', modelo: 'Biz 125', carroceria: 'Moto', tipoVeiculo: 'MOTO', anos: years(2006, 2026), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'yamaha-factor150', marca: 'Yamaha', modelo: 'Factor 150', carroceria: 'Moto', tipoVeiculo: 'MOTO', anos: years(2016, 2026), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'yamaha-fazer250', marca: 'Yamaha', modelo: 'Fazer 250', carroceria: 'Moto', tipoVeiculo: 'MOTO', anos: years(2005, 2026), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'mercedes-accelo815', marca: 'Mercedes-Benz', modelo: 'Accelo 815', carroceria: 'Caminhão toco', tipoVeiculo: 'CAMINHAO_TOCO', anos: years(2004, 2026), combustiveis: ['Diesel'] },
    { id: 'vw-delivery11180', marca: 'Volkswagen', modelo: 'Delivery 11.180', carroceria: 'Caminhão toco', tipoVeiculo: 'CAMINHAO_TOCO', anos: years(2018, 2026), combustiveis: ['Diesel'] },
    { id: 'iveco-daily-bau', marca: 'Iveco', modelo: 'Daily Baú', carroceria: 'Caminhão baú', tipoVeiculo: 'CAMINHAO_BAU', anos: years(2008, 2026), combustiveis: ['Diesel'] },
    { id: 'ford-cargo-bau', marca: 'Ford', modelo: 'Cargo Baú', carroceria: 'Caminhão baú', tipoVeiculo: 'CAMINHAO_BAU', anos: years(1998, 2019), combustiveis: ['Diesel'] },
    { id: 'marcopolo-volare', marca: 'Marcopolo', modelo: 'Volare', carroceria: 'Ônibus', tipoVeiculo: 'ONIBUS', anos: years(1998, 2026), combustiveis: ['Diesel'] },
    { id: 'mercedes-of1721', marca: 'Mercedes-Benz', modelo: 'OF 1721', carroceria: 'Ônibus', tipoVeiculo: 'ONIBUS', anos: years(2000, 2026), combustiveis: ['Diesel'] }
  ];
}

function mergeCatalogs(base = []) {
  const all = [...base, ...additionalVehicleCatalog()];
  const map = new Map();
  all.forEach(item => map.set(item.id, { ...item, tipoVeiculo: item.tipoVeiculo || inferVehicleType(item) }));
  return [...map.values()].sort((a,b) => `${a.marca} ${a.modelo}`.localeCompare(`${b.marca} ${b.modelo}`, 'pt-BR'));
}

function years(from, to = 2026) {
  const out = [];
  for (let y = to; y >= from; y--) out.push(y);
  return out;
}

function vehicleCatalog() {
  return [
    { id: 'vw-gol', marca: 'Volkswagen', modelo: 'Gol', carroceria: 'Hatch', anos: years(1995, 2023), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'vw-voyage', marca: 'Volkswagen', modelo: 'Voyage', carroceria: 'Sedã', anos: years(2009, 2023), combustiveis: ['Flex'] },
    { id: 'vw-polo', marca: 'Volkswagen', modelo: 'Polo', carroceria: 'Hatch', anos: years(2003, 2026), combustiveis: ['Flex'] },
    { id: 'vw-virtus', marca: 'Volkswagen', modelo: 'Virtus', carroceria: 'Sedã', anos: years(2018, 2026), combustiveis: ['Flex'] },
    { id: 'vw-tcross', marca: 'Volkswagen', modelo: 'T-Cross', carroceria: 'SUV', anos: years(2019, 2026), combustiveis: ['Flex'] },

    { id: 'fiat-uno', marca: 'Fiat', modelo: 'Uno', carroceria: 'Hatch', anos: years(1995, 2021), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'fiat-palio', marca: 'Fiat', modelo: 'Palio', carroceria: 'Hatch', anos: years(1996, 2017), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'fiat-argo', marca: 'Fiat', modelo: 'Argo', carroceria: 'Hatch', anos: years(2018, 2026), combustiveis: ['Flex'] },
    { id: 'fiat-cronos', marca: 'Fiat', modelo: 'Cronos', carroceria: 'Sedã', anos: years(2018, 2026), combustiveis: ['Flex'] },
    { id: 'fiat-strada', marca: 'Fiat', modelo: 'Strada', carroceria: 'Picape', anos: years(1998, 2026), combustiveis: ['Flex', 'Diesel'] },
    { id: 'fiat-toro', marca: 'Fiat', modelo: 'Toro', carroceria: 'Picape', anos: years(2016, 2026), combustiveis: ['Flex', 'Diesel'] },

    { id: 'gm-celta', marca: 'Chevrolet', modelo: 'Celta', carroceria: 'Hatch', anos: years(2001, 2016), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'gm-onix', marca: 'Chevrolet', modelo: 'Onix', carroceria: 'Hatch', anos: years(2013, 2026), combustiveis: ['Flex'] },
    { id: 'gm-onix-plus', marca: 'Chevrolet', modelo: 'Onix Plus', carroceria: 'Sedã', anos: years(2020, 2026), combustiveis: ['Flex'] },
    { id: 'gm-prisma', marca: 'Chevrolet', modelo: 'Prisma', carroceria: 'Sedã', anos: years(2007, 2019), combustiveis: ['Flex'] },
    { id: 'gm-cruze', marca: 'Chevrolet', modelo: 'Cruze', carroceria: 'Sedã/Hatch', anos: years(2012, 2023), combustiveis: ['Flex'] },
    { id: 'gm-s10', marca: 'Chevrolet', modelo: 'S10', carroceria: 'Picape', anos: years(1995, 2026), combustiveis: ['Flex', 'Diesel'] },
    { id: 'gm-tracker', marca: 'Chevrolet', modelo: 'Tracker', carroceria: 'SUV', anos: years(2014, 2026), combustiveis: ['Flex'] },

    { id: 'ford-ka', marca: 'Ford', modelo: 'Ka', carroceria: 'Hatch', anos: years(1997, 2021), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'ford-fiesta', marca: 'Ford', modelo: 'Fiesta', carroceria: 'Hatch/Sedã', anos: years(1996, 2019), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'ford-ecosport', marca: 'Ford', modelo: 'EcoSport', carroceria: 'SUV', anos: years(2003, 2021), combustiveis: ['Flex'] },
    { id: 'ford-ranger', marca: 'Ford', modelo: 'Ranger', carroceria: 'Picape', anos: years(1995, 2026), combustiveis: ['Diesel', 'Flex'] },

    { id: 'toyota-corolla', marca: 'Toyota', modelo: 'Corolla', carroceria: 'Sedã', anos: years(1998, 2026), combustiveis: ['Flex', 'Híbrido', 'Gasolina'] },
    { id: 'toyota-etios', marca: 'Toyota', modelo: 'Etios', carroceria: 'Hatch/Sedã', anos: years(2013, 2021), combustiveis: ['Flex'] },
    { id: 'toyota-yaris', marca: 'Toyota', modelo: 'Yaris', carroceria: 'Hatch/Sedã', anos: years(2018, 2026), combustiveis: ['Flex'] },
    { id: 'toyota-hilux', marca: 'Toyota', modelo: 'Hilux', carroceria: 'Picape', anos: years(1995, 2026), combustiveis: ['Diesel', 'Flex'] },
    { id: 'toyota-sw4', marca: 'Toyota', modelo: 'SW4', carroceria: 'SUV', anos: years(1995, 2026), combustiveis: ['Diesel', 'Flex'] },

    { id: 'honda-civic', marca: 'Honda', modelo: 'Civic', carroceria: 'Sedã', anos: years(1995, 2026), combustiveis: ['Flex', 'Gasolina', 'Híbrido'] },
    { id: 'honda-fit', marca: 'Honda', modelo: 'Fit', carroceria: 'Monovolume/Hatch', anos: years(2004, 2021), combustiveis: ['Flex', 'Gasolina'] },
    { id: 'honda-city', marca: 'Honda', modelo: 'City', carroceria: 'Hatch/Sedã', anos: years(2010, 2026), combustiveis: ['Flex'] },
    { id: 'honda-hrv', marca: 'Honda', modelo: 'HR-V', carroceria: 'SUV', anos: years(2016, 2026), combustiveis: ['Flex'] },

    { id: 'hyundai-hb20', marca: 'Hyundai', modelo: 'HB20', carroceria: 'Hatch', anos: years(2013, 2026), combustiveis: ['Flex'] },
    { id: 'hyundai-hb20s', marca: 'Hyundai', modelo: 'HB20S', carroceria: 'Sedã', anos: years(2013, 2026), combustiveis: ['Flex'] },
    { id: 'hyundai-creta', marca: 'Hyundai', modelo: 'Creta', carroceria: 'SUV', anos: years(2017, 2026), combustiveis: ['Flex'] },
    { id: 'hyundai-tucson', marca: 'Hyundai', modelo: 'Tucson', carroceria: 'SUV', anos: years(2005, 2026), combustiveis: ['Flex', 'Gasolina'] },

    { id: 'renault-kwid', marca: 'Renault', modelo: 'Kwid', carroceria: 'Hatch', anos: years(2018, 2026), combustiveis: ['Flex'] },
    { id: 'renault-sandero', marca: 'Renault', modelo: 'Sandero', carroceria: 'Hatch', anos: years(2008, 2024), combustiveis: ['Flex'] },
    { id: 'renault-logan', marca: 'Renault', modelo: 'Logan', carroceria: 'Sedã', anos: years(2008, 2024), combustiveis: ['Flex'] },
    { id: 'renault-duster', marca: 'Renault', modelo: 'Duster', carroceria: 'SUV', anos: years(2012, 2026), combustiveis: ['Flex'] },
    { id: 'renault-oroch', marca: 'Renault', modelo: 'Oroch', carroceria: 'Picape', anos: years(2016, 2026), combustiveis: ['Flex'] },

    { id: 'jeep-renegade', marca: 'Jeep', modelo: 'Renegade', carroceria: 'SUV', anos: years(2015, 2026), combustiveis: ['Flex', 'Diesel'] },
    { id: 'jeep-compass', marca: 'Jeep', modelo: 'Compass', carroceria: 'SUV', anos: years(2017, 2026), combustiveis: ['Flex', 'Diesel', 'Híbrido'] },
    { id: 'jeep-commander', marca: 'Jeep', modelo: 'Commander', carroceria: 'SUV', anos: years(2022, 2026), combustiveis: ['Flex', 'Diesel'] },

    { id: 'nissan-march', marca: 'Nissan', modelo: 'March', carroceria: 'Hatch', anos: years(2012, 2021), combustiveis: ['Flex'] },
    { id: 'nissan-versa', marca: 'Nissan', modelo: 'Versa', carroceria: 'Sedã', anos: years(2012, 2026), combustiveis: ['Flex'] },
    { id: 'nissan-kicks', marca: 'Nissan', modelo: 'Kicks', carroceria: 'SUV', anos: years(2017, 2026), combustiveis: ['Flex'] },
    { id: 'nissan-frontier', marca: 'Nissan', modelo: 'Frontier', carroceria: 'Picape', anos: years(2003, 2026), combustiveis: ['Diesel'] },

    { id: 'peugeot-208', marca: 'Peugeot', modelo: '208', carroceria: 'Hatch', anos: years(2014, 2026), combustiveis: ['Flex', 'Elétrico'] },
    { id: 'peugeot-2008', marca: 'Peugeot', modelo: '2008', carroceria: 'SUV', anos: years(2016, 2026), combustiveis: ['Flex', 'Elétrico'] },
    { id: 'citroen-c3', marca: 'Citroën', modelo: 'C3', carroceria: 'Hatch', anos: years(2003, 2026), combustiveis: ['Flex'] },
    { id: 'citroen-aircross', marca: 'Citroën', modelo: 'Aircross', carroceria: 'SUV/Minivan', anos: years(2011, 2026), combustiveis: ['Flex'] },

    { id: 'mitsubishi-l200', marca: 'Mitsubishi', modelo: 'L200 Triton', carroceria: 'Picape', anos: years(2003, 2026), combustiveis: ['Diesel'] },
    { id: 'mitsubishi-asx', marca: 'Mitsubishi', modelo: 'ASX', carroceria: 'SUV', anos: years(2011, 2022), combustiveis: ['Gasolina', 'Flex'] },
    { id: 'kia-sportage', marca: 'Kia', modelo: 'Sportage', carroceria: 'SUV', anos: years(1998, 2026), combustiveis: ['Gasolina', 'Flex', 'Híbrido'] }
  ];
}

function normalizeDb(database) {
  const d = database || demoDb();
  d.config = d.config || {};
  d.config.licencaStatus = d.config.licencaStatus || 'DEMO';
  d.config.licencaTenant = d.config.licencaTenant || 'oficina_demo';
  d.config.licencaDeviceId = d.config.licencaDeviceId || getDeviceId();
  d.users = Array.isArray(d.users) ? d.users : [];
  d.clientes = Array.isArray(d.clientes) ? d.clientes : [];
  d.veiculos = Array.isArray(d.veiculos) ? d.veiculos : [];
  d.servicos = Array.isArray(d.servicos) ? d.servicos : [];
  d.pecas = Array.isArray(d.pecas) ? d.pecas : [];
  d.ordens = Array.isArray(d.ordens) ? d.ordens : [];
  d.ordensTecnicas = Array.isArray(d.ordensTecnicas) ? d.ordensTecnicas : [];
  d.logs = Array.isArray(d.logs) ? d.logs : [];
  d.catalogoVeiculos = mergeCatalogs(Array.isArray(d.catalogoVeiculos) && d.catalogoVeiculos.length ? d.catalogoVeiculos : vehicleCatalog());
  const defaultPartCatalog = Object.entries(inspectionCatalogByType()).flatMap(([tipoVeiculo, partes]) => partes.map(p => ({ ...p, tipoVeiculo, id: `${tipoVeiculo}-${p.key}` })));
  d.catalogoPartes = Array.isArray(d.catalogoPartes) && d.catalogoPartes.length ? d.catalogoPartes : defaultPartCatalog;
  d.catalogoPecas = Array.isArray(d.catalogoPecas) ? d.catalogoPecas : [];
  d.servicosCatalogo = Array.isArray(d.servicosCatalogo) ? d.servicosCatalogo : [];

  d.veiculos.forEach(v => {
    v.origemDados = v.origemDados || 'MANUAL';
    v.catalogoId = v.catalogoId || '';
    v.tipoVeiculo = v.tipoVeiculo || inferVehicleType(v);
  });

  d.ordens.forEach(o => {
    o.servicos = Array.isArray(o.servicos) ? o.servicos : [];
    o.pecas = Array.isArray(o.pecas) ? o.pecas : [];
    o.checklist = o.checklist || { entrada: null, saida: null };
    if (o.checklist.entrada) {
      o.checklist.entrada.marcacoes = Array.isArray(o.checklist.entrada.marcacoes) ? o.checklist.entrada.marcacoes : [];
      o.checklist.entrada.marcacoes.forEach(m => {
        m.area = m.area || 'Diagrama';
        m.tipo = m.tipo || 'Outro';
        m.gravidade = m.gravidade || 'Leve';
        m.status = m.status || 'Pendente';
        m.fotoUrl = m.fotoUrl || '';
        m.parteKey = m.parteKey || '';
        m.pecasSelecionadas = Array.isArray(m.pecasSelecionadas) ? m.pecasSelecionadas : [];
        m.servicoSelecionado = m.servicoSelecionado || '';
        m.servicoCustomizado = m.servicoCustomizado || '';
        m.statusServico = m.statusServico || 'A executar';
      });
    }
  });

  return d;
}

function getVehicleCatalog() {
  return mergeCatalogs(Array.isArray(db?.catalogoVeiculos) && db.catalogoVeiculos.length ? db.catalogoVeiculos : vehicleCatalog());
}

function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));
}

function getCatalogMarcas(tipoVeiculo = '') {
  return uniqueSorted(getVehicleCatalog()
    .filter(v => !tipoVeiculo || inferVehicleType(v) === tipoVeiculo)
    .map(v => v.marca));
}

function getCatalogModelos(marca, tipoVeiculo = '') {
  return getVehicleCatalog()
    .filter(v => (!marca || v.marca === marca) && (!tipoVeiculo || inferVehicleType(v) === tipoVeiculo))
    .sort((a, b) => `${a.marca} ${a.modelo}`.localeCompare(`${b.marca} ${b.modelo}`, 'pt-BR'));
}

function getCatalogItem(id) {
  return getVehicleCatalog().find(v => v.id === id);
}

function buildVehicleName(v) {
  if (!v) return '-';
  const ano = v.anoModelo || v.anoFabricacao || '';
  return `${v.marca || ''} ${v.modelo || ''}${ano ? ` ${ano}` : ''}`.trim() || '-';
}

function detectAreaByPoint(x, y) {
  const nx = Number(x);
  const ny = Number(y);

  if (ny < 24) return 'Teto';
  if (nx < 20 && ny < 65) return 'Dianteira';
  if (nx > 80 && ny < 65) return 'Traseira';
  if (ny > 68 && (nx < 34 || nx > 66)) return 'Roda/pneu';
  if (ny > 68) return 'Suspensão';
  if (nx < 43) return 'Lateral esquerda';
  if (nx > 57) return 'Lateral direita';
  return 'Porta/centro do veículo';
}

function defectSeverityClass(gravidade) {
  const g = String(gravidade || '').toLowerCase();
  if (g.includes('grave')) return 'grave';
  if (g.includes('média') || g.includes('media')) return 'media';
  return 'leve';
}


function demoDb() {
  const adminId = uuid();
  const mecId = uuid();
  const cli1 = uuid();
  const cli2 = uuid();
  const vei1 = uuid();
  const vei2 = uuid();
  const serv1 = uuid();
  const serv2 = uuid();
  const peca1 = uuid();
  const peca2 = uuid();
  const os1 = uuid();

  return {
    config: {
      nomeFantasia: 'Oficina Modelo',
      cnpj: '00000000000000',
      telefone: '(11) 99999-0000',
      email: 'contato@oficina.com',
      endereco: 'Rua Exemplo, 100 - Centro',
      garantiaPadraoDias: 90,
      comissaoPadrao: 10,
      licencaChave: '',
      licencaStatus: 'DEMO',
      licencaApiUrl: '',
      licencaTenant: 'oficina_demo',
      licencaValidaAte: '',
      licencaUltimaValidacao: '',
      licencaDeviceId: ''
    },
    session: null,
    catalogoVeiculos: mergeCatalogs(vehicleCatalog()),
    catalogoPartes: Object.entries(inspectionCatalogByType()).flatMap(([tipoVeiculo, partes]) => partes.map(p => ({ ...p, tipoVeiculo, id: `${tipoVeiculo}-${p.key}` }))),
    catalogoPecas: [],
    servicosCatalogo: [],
    users: [
      { id: adminId, nome: 'Administrador', email: 'admin@oficina.com', senha: 'admin123', perfil: 'ADMIN', ativo: true, criadoEm: nowIso() },
      { id: mecId, nome: 'João Mecânico', email: 'mecanico@oficina.com', senha: '123456', perfil: 'MECANICO', ativo: true, criadoEm: nowIso() }
    ],
    clientes: [
      { id: cli1, tipoPessoa: 'F', nome: 'Carlos Silva', cpfCnpj: '12345678900', telefone: '(11) 98888-1000', whatsapp: '(11) 98888-1000', email: 'carlos@email.com', endereco: 'Rua A, 10', consentimentoLgpd: true, criadoEm: nowIso() },
      { id: cli2, tipoPessoa: 'F', nome: 'Mariana Costa', cpfCnpj: '22233344455', telefone: '(11) 97777-2000', whatsapp: '(11) 97777-2000', email: 'mariana@email.com', endereco: 'Rua B, 20', consentimentoLgpd: true, criadoEm: nowIso() }
    ],
    veiculos: [
      { id: vei1, clienteId: cli1, placa: 'ABC1D23', chassi: '', renavam: '', catalogoId: 'toyota-corolla', marca: 'Toyota', modelo: 'Corolla', anoFabricacao: 2019, anoModelo: 2020, cor: 'Prata', combustivel: 'Flex', kmAtual: 65800, origemDados: 'MANUAL', tipoVeiculo: 'AUTOMOVEL', criadoEm: nowIso() },
      { id: vei2, clienteId: cli2, placa: 'XYZ9A87', chassi: '', renavam: '', catalogoId: 'honda-civic', marca: 'Honda', modelo: 'Civic', anoFabricacao: 2018, anoModelo: 2018, cor: 'Preto', combustivel: 'Flex', kmAtual: 82500, origemDados: 'MANUAL', tipoVeiculo: 'AUTOMOVEL', criadoEm: nowIso() }
    ],
    servicos: [
      { id: serv1, descricao: 'Troca de óleo e filtro', valorPadrao: 120, garantiaDias: 30, comissaoPercentual: 5, ativo: true },
      { id: serv2, descricao: 'Diagnóstico eletrônico', valorPadrao: 180, garantiaDias: 15, comissaoPercentual: 10, ativo: true }
    ],
    pecas: [
      { id: peca1, sku: 'OLEO-5W30', descricao: 'Óleo 5W30 sintético 1L', custo: 32, precoVenda: 52, estoqueAtual: 12, estoqueMinimo: 5, ativo: true },
      { id: peca2, sku: 'FILT-OLEO-001', descricao: 'Filtro de óleo', custo: 25, precoVenda: 45, estoqueAtual: 3, estoqueMinimo: 5, ativo: true }
    ],
    ordens: [
      {
        id: os1,
        numero: 1001,
        clienteId: cli1,
        veiculoId: vei1,
        status: 'AGUARDANDO_APROVACAO',
        kmEntrada: 65820,
        reclamacao: 'Cliente relata barulho na suspensão e solicita revisão geral.',
        diagnostico: 'Necessário verificar buchas, bieletas e amortecedores.',
        previsaoEntrega: '',
        criadoPor: adminId,
        dataAbertura: nowIso(),
        dataFechamento: '',
        servicos: [{ id: uuid(), servicoId: serv2, mecanicoId: mecId, descricao: 'Diagnóstico eletrônico', quantidade: 1, valorUnitario: 180, comissaoPercentual: 10 }],
        pecas: [],
        checklist: { entrada: { combustivel: 50, estepe: true, macaco: true, chaveRoda: true, observacoes: 'Veículo com pequenos riscos laterais.', marcacoes: [{ id: uuid(), area: 'Lateral esquerda', tipo: 'Risco', x: 36, y: 44, obs: 'Risco superficial', fotoUrl: '' }], assinatura: '' }, saida: null },
        garantia: null,
        aprovadoEm: '',
        faturadoEm: ''
      }
    ],
    logs: []
  };
}

async function loadDb() {
  // Nunca abrir uma base demonstrativa como se fossem os dados do Firebase.
  const ok = await firebaseStore.init();
  if (!ok) throw new Error('Firebase não configurado para esta oficina.');
  const cloud = await firebaseStore.loadOrSeed(null);
  return normalizeDb(cloud);
}

function saveDb() {
  if (!db) return Promise.resolve(false);

  if (firebaseStore.enabled) {
    const snapshot = JSON.parse(JSON.stringify({ ...db, session: null }));
    // Evita manter uma cópia nova dos dados de clientes em cache local.
    return firebaseStore.save(snapshot).catch(err => {
      console.error('Falha ao gravar dados da oficina:', err);
      const message = String(err?.message || '');
      const critical = message.includes('CONFLITO_DE_EDICAO') || message.includes('Gravação suspensa');
      const notice = critical
        ? 'Conflito de edição: outra pessoa alterou dados nesta oficina. Não foi gravado. Recarregue o sistema para obter os dados atuais.'
        : 'Falha ao salvar dados no Firestore. Não continue editando até recuperar a conexão e atualizar a página.';
      toast(notice);
      exibirErroPersistencia(notice);
      return false;
    });
  }

  return Promise.reject(new Error('Banco de dados remoto não disponível.'));
}

function exibirErroPersistencia(message) {
  let element = document.getElementById('erroPersistencia');
  if (!element) {
    element = document.createElement('div');
    element.id = 'erroPersistencia';
    element.setAttribute('role','alert');
    element.style.cssText = 'position:fixed;bottom:12px;left:12px;right:12px;z-index:99999;background:#7f1d1d;color:white;border-radius:12px;padding:14px 18px;box-shadow:0 8px 30px #0004';
    document.body.appendChild(element);
  }
  element.textContent = message + ' Use o botão Recarregar para obter a versão mais recente.';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Recarregar agora';
  button.className = 'btn';
  button.style.marginLeft = '12px';
  button.addEventListener('click',()=>window.location.reload());
  element.appendChild(button);
}

async function persistDb() {
  const saved = await saveDb();
  if (saved !== true) throw new Error('Os dados ainda não foram confirmados pelo Firebase. Atualize a página antes de continuar.');
  return true;
}

async function tentarConfirmarEdicao() {
  try {
    await persistDb();
    return true;
  } catch(error) {
    exibirErroPersistencia('Não foi possível confirmar esta alteração. Recarregue a página para obter os dados atuais.');
    return false;
  }
}

async function confirmarEFechar(mensagem) {
  try {
    await persistDb();
    closeModal();
    renderAll();
    toast(mensagem);
    return true;
  } catch (err) {
    console.error('Falha ao confirmar operação:', err);
    exibirErroPersistencia('A operação não foi confirmada no servidor. Recarregue a página antes de editar novamente.');
    return false;
  }
}

function syncInspectionToOs(os, entrada) {
  const marcacoes = Array.isArray(entrada?.marcacoes) ? entrada.marcacoes : [];
  const atualizadoEm = nowIso();

  os.tipoVeiculo = entrada?.tipoVeiculo || os.tipoVeiculo || '';
  os.checklist = os.checklist || { entrada: null, saida: null };
  os.checklist.entrada = entrada;
  os.checklist.entrada.atualizadoEm = atualizadoEm;
  os.checklist.entrada.atualizadoPor = currentUser?.id || '';

  // Espelho direto no documento da OS para facilitar consulta no Firestore,
  // relatórios e conferência rápida sem precisar abrir checklist.entrada.
  os.inspecaoTecnica = {
    tipoVeiculo: os.checklist.entrada.tipoVeiculo || os.tipoVeiculo || '',
    combustivel: Number(os.checklist.entrada.combustivel || 0),
    observacoes: os.checklist.entrada.observacoes || '',
    fotoUrl: os.checklist.entrada.fotoUrl || '',
    partes: marcacoes,
    totalPartes: marcacoes.length,
    pendencias: marcacoes.filter(m => String(m.status || '').toLowerCase() !== 'resolvido').length,
    servicosAExecutar: marcacoes.filter(m => String(m.statusServico || '').toLowerCase() !== 'concluído').length,
    atualizadoEm,
    atualizadoPor: currentUser?.id || '',
    atualizadoPorNome: currentUser?.nome || ''
  };

  return os.inspecaoTecnica;
}

function updateStorageStatus() {
  const el = $('#storageStatus');
  if (!el) return;
  if (firebaseStore.enabled) {
    el.innerHTML = `<b>Banco atual:</b> Firebase Cloud Firestore · Tenant: <code>${escapeHtml(firebaseStore.tenantId)}</code>`;
  } else if (firebaseStore.permissionError) {
    el.innerHTML = `<b>Banco atual:</b> LocalStorage/cache. O Firestore recusou acesso por regras. Publique <code>firebase/firestore.dev.rules</code> para testar.`;
  } else {
    el.innerHTML = `<b>Banco atual:</b> LocalStorage. Configure <code>firebase-config.js</code> para usar Firebase.`;
  }
}

function logAction(entidade, idEntidade, acao, dadosAntes, dadosDepois) {
  // UID no ID permite que o funcionário consulte somente o próprio documento
  // para a transação, sem autorizar listagem de logs de colegas.
  db.logs.unshift({
    id: (currentUser?.id || 'sistema') + '__' + uuid(),
    entidade,
    idEntidade,
    acao,
    usuarioId: currentUser?.id || null,
    usuarioNome: currentUser?.nome || 'Sistema',
    dadosAntes: dadosAntes ? JSON.parse(JSON.stringify(dadosAntes)) : null,
    dadosDepois: dadosDepois ? JSON.parse(JSON.stringify(dadosDepois)) : null,
    data: nowIso()
  });
  // Quem realizou a alteração confirma os dados; sem gravações paralelas.
}

async function openAuthenticatedApp(firebaseUser) {
  // A permissão em membros/{uid} é verificada antes de carregar dados da oficina.
  const vinculo = await meuVinculo();
  db = await loadDb();
  currentUser = {
    id: firebaseUser.uid,
    nome: vinculo.nome || firebaseUser.displayName || firebaseUser.email || 'Usuário',
    email: firebaseUser.email,
    perfil: vinculo.perfil,
    ativo: vinculo.ativo === true
  };
  updateStorageStatus();
  showMain();
}

function bindGlobalEvents() {
  $('#loginForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const btn = $('#loginForm button[type="submit"]');
    const notice = $('#loginMensagem');
    btn.disabled = true;
    notice.textContent = '';
    let authCompleted = false;
    try {
      const user = await loginFirebase($('#loginEmail').value.trim(), $('#loginSenha').value);
      authCompleted = true;
      await openAuthenticatedApp(user);
      toast('Login realizado pelo Firebase.');
    } catch (err) {
      console.error('Falha no login Firebase:', err?.code || err?.message);
      const code = String(err?.code || '');
      let message;
      if (!authCompleted && (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found'))) {
        message = 'O Firebase não reconheceu este login ou esta senha. Use Esqueci minha senha para definir uma nova.';
      } else if (!authCompleted && code.includes('too-many-requests')) {
        message = 'Muitas tentativas de login. Faça a recuperação da senha e tente novamente mais tarde.';
      } else if (!authCompleted && code.includes('operation-not-allowed')) {
        message = 'O provedor de login E-mail/Senha não está habilitado no Firebase.';
      } else if (authCompleted && (code.includes('permission-denied') || String(err?.message||'').includes('Missing or insufficient permissions'))) {
        message = 'Login aceito pelo Firebase, mas o acesso aos dados da oficina foi negado. Confirme o e-mail de verificação e o vínculo em Usuários.';
      } else if (authCompleted && String(err?.message || '').includes('não está vinculado')) {
        message = 'Login aceito, mas este usuário não possui autorização ativa para a oficina.';
      } else if (authCompleted) {
        message = 'Senha aceita, mas não foi possível abrir a oficina: ' + String(err?.message || 'Verifique sua conexão.');
      } else {
        message = 'Falha ao autenticar: ' + String(err?.message || 'Verifique os dados e a conexão.');
      }
      notice.textContent = message;
      toast(message);
    } finally {
      $('#loginSenha').value = '';
      btn.disabled = false;
    }
  });

  $('#btnEsqueciSenha')?.addEventListener('click', async () => {
    const input = $('#loginEmail');
    const notice = $('#loginMensagem');
    const email = String(input.value || '').trim();
    if (!email) {
      notice.textContent = 'Informe o e-mail cadastrado no campo acima antes de recuperar a senha.';
      input.focus();
      return;
    }
    const button = $('#btnEsqueciSenha');
    button.disabled = true;
    try {
      await recuperarSenhaFirebase(email);
      notice.textContent = 'Solicitação enviada. Se o e-mail estiver cadastrado, você receberá um link para definir uma nova senha. Confira a caixa de spam.';
    } catch(err) {
      const code = String(err?.code || '');
      notice.textContent = code.includes('too-many-requests')
        ? 'Muitas solicitações. Tente mais tarde.'
        : code.includes('invalid-email') ? 'Digite um e-mail válido.'
        : 'Não foi possível enviar a recuperação. Verifique o e-mail, a conexão e tente novamente.';
    } finally { button.disabled = false; }
  });

  $('#btnLogout').addEventListener('click', async () => {
    try { await logoutFirebase(); } catch (err) { return toast('Não foi possível encerrar o login.'); }
    currentUser = null;
    db = null;
    localStorage.removeItem(`${STORAGE_KEY}_session`);
    $('#loginView').classList.remove('hidden');
    $('#mainView').classList.add('hidden');
  });

  $('#navTabs').addEventListener('click', ev => {
    const btn = ev.target.closest('button[data-tab]');
    if (btn) selectTab(btn.dataset.tab);
  });

  document.body.addEventListener('click', ev => {
    const shortcut = ev.target.closest('[data-tab-shortcut]');
    if (shortcut) selectTab(shortcut.dataset.tabShortcut);
  });

  $('#mobileMenu').addEventListener('click', () => $('.sidebar').classList.toggle('open'));

  $('#modalClose').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', ev => {
    if (ev.target.id === 'modal') closeModal();
  });

  bindCrudButtons();
  bindFilters();
  bindConfig();
}

function showMain() {
  $('#loginView').classList.add('hidden');
  $('#mainView').classList.remove('hidden');
  $('#empresaNome').textContent = db.config.nomeFantasia;
  $('#currentUserBadge').textContent = `${currentUser.nome} · ${currentUser.perfil}`;
  $$('#navTabs button[data-tab]').forEach(button => {
    const bloqueado = !podeVerAba(currentUser.perfil, button.dataset.tab);
    button.hidden = bloqueado;
    button.classList.toggle('hidden', bloqueado);
  });
  for(const [id,colecao] of [
    ['btnNovaOs','ordens'],['btnNovoCliente','clientes'],
    ['btnNovoVeiculo','veiculos'],['btnNovoServico','servicos'],
    ['btnNovaPeca','pecas']]) {
    const button = $('#'+id);
    if (button) {
      const bloqueado = !podeCriar(currentUser.perfil,colecao);
      button.hidden = bloqueado;
      button.classList.toggle('hidden', bloqueado);
    }
  }
  const initial = podeVerAba(currentUser.perfil, activeTab)
    ? activeTab : abasPerfil(currentUser.perfil)[0];
  if (!initial) {
    toast('Perfil sem permissões de acesso. Solicite a revisão ao administrador.');
    return;
  }
  selectTab(initial);
}

function selectTab(tab) {
  if (!podeVerAba(currentUser?.perfil, tab)) return;
  activeTab = tab;
  $$('#navTabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.tab').forEach(t => t.classList.remove('active'));
  $(`#tab-${tab}`).classList.add('active');
  const titles = {
    dashboard: ['Dashboard', 'Visão geral da oficina'],
    ordens: ['Ordens de Serviço', 'Abertura, orçamento, checklist e faturamento'],
    clientes: ['Clientes', 'Cadastro e histórico'],
    veiculos: ['Veículos', 'Cadastro manual preparado para integração futura'],
    servicos: ['Serviços', 'Tabela de mão de obra e garantias'],
    pecas: ['Peças / Estoque', 'Controle simples de estoque'],
    comissoes: ['Comissões', 'Apuração por mecânico'],
    logs: ['Logs', 'Auditoria de ações do sistema'],
    usuarios: ['Usuários', 'Acessos e perfis'],
    config: ['Configurações', 'Dados da oficina e backup']
  };
  $('#screenTitle').textContent = titles[tab][0];
  $('#screenSubtitle').textContent = titles[tab][1];
  $('.sidebar').classList.remove('open');
  renderAll();
}

function bindFilters() {
  ['filtroOs','filtroCliente','filtroVeiculo','filtroServico','filtroPeca','filtroLog','filtroUsuario'].forEach(id => {
    const el = $('#' + id);
    if (el) el.addEventListener('input', renderAll);
  });
  $('#filtroMesComissao').addEventListener('change', renderComissoes);
}

function bindCrudButtons() {
  $('#btnNovaOs').addEventListener('click', () => openOsForm());
  $('#btnNovoCliente').addEventListener('click', () => openClienteForm());
  $('#btnNovoVeiculo').addEventListener('click', () => openVeiculoForm());
  $('#btnNovoServico').addEventListener('click', () => openServicoForm());
  $('#btnNovaPeca').addEventListener('click', () => openPecaForm());
  $('#btnNovoUsuario').addEventListener('click', () => { if (currentUser?.perfil === 'ADMIN') openUsuarioForm(); });
  $('#btnLimparLogs').addEventListener('click', () => {
    toast('Exclusão de logs desativada para preservar a auditoria da oficina.');
  });
  $('#btnExportComissao').addEventListener('click', exportComissoesCsv);
}

function bindConfig() {
  $('#formConfig').addEventListener('submit', async ev => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const before = { ...db.config };
    db.config = {
      ...db.config,
      nomeFantasia: fd.get('nomeFantasia'),
      cnpj: fd.get('cnpj'),
      telefone: fd.get('telefone'),
      email: fd.get('email'),
      endereco: fd.get('endereco'),
      garantiaPadraoDias: Number(fd.get('garantiaPadraoDias') || 0),
      comissaoPadrao: Number(fd.get('comissaoPadrao') || 0)
    };
    logAction('config', null, 'ALTERAR', before, db.config);
    if (!await tentarConfirmarEdicao()) return;
    $('#empresaNome').textContent = db.config.nomeFantasia;
    toast('Configurações salvas no Firestore.');
  });

  const formLicenca = $('#formLicenca');
  if (formLicenca) {
    formLicenca.addEventListener('submit', async ev => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const before = { ...db.config };
      db.config = {
        ...db.config,
        licencaChave: String(fd.get('licencaChave') || '').trim(),
        licencaApiUrl: String(fd.get('licencaApiUrl') || '').trim().replace(/\/$/, ''),
        licencaTenant: String(fd.get('licencaTenant') || 'oficina_demo').trim(),
        licencaDeviceId: String(fd.get('licencaDeviceId') || getDeviceId()).trim()
      };
      logAction('licenciamento', null, 'SALVAR_CONFIG_LICENCA', before, db.config);
      if (!await tentarConfirmarEdicao()) return;
      renderLicencaStatus();
      toast('Configuração de licenciamento salva no Firestore.');
    });

    const btnValidar = $('#btnValidarLicenca');
    if (btnValidar) btnValidar.addEventListener('click', validarLicencaProduto);
  }

  $('#btnExportBackup').addEventListener('click', () => {
    downloadText(`backup-oficinapro-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify(db, null, 2), 'application/json');
  });

  // Importação manual por navegador e restauração da demo bloqueadas.
  // A migração de contas requer backup e fluxo administrativo auditado.
  const importBackup = $('#inputImportBackup');
  if (importBackup) importBackup.disabled = true;
  const resetDemo = $('#btnResetDemo');
  if (resetDemo) {
    resetDemo.disabled = true;
    resetDemo.hidden = true;
  }

}

function renderAll() {
  if (!currentUser) return;
  if (activeTab === 'dashboard') renderDashboard();
  if (activeTab === 'ordens') renderOrdens();
  if (activeTab === 'clientes') renderClientes();
  if (activeTab === 'veiculos') renderVeiculos();
  if (activeTab === 'servicos') renderServicos();
  if (activeTab === 'pecas') renderPecas();
  if (activeTab === 'comissoes') renderComissoes();
  if (activeTab === 'logs') renderLogs();
  if (activeTab === 'usuarios') renderUsuarios();
  if (activeTab === 'config') renderConfig();
}

function getCliente(id) { return db.clientes.find(c => c.id === id); }
function getVeiculo(id) { return db.veiculos.find(v => v.id === id); }
function getUser(id) { return db.users.find(u => u.id === id); }
function getServico(id) { return db.servicos.find(s => s.id === id); }
function getPeca(id) { return db.pecas.find(p => p.id === id); }

function calcOs(os) {
  const totalServ = (os.servicos || []).reduce((a, s) => a + number(s.quantidade) * number(s.valorUnitario), 0);
  const totalPecas = (os.pecas || []).reduce((a, p) => a + number(p.quantidade) * number(p.valorUnitario), 0);
  return { totalServ, totalPecas, total: totalServ + totalPecas };
}

function nextOsNumber() {
  return Math.max(1000, ...db.ordens.map(o => Number(o.numero || 0))) + 1;
}

function renderDashboard() {
  const abertas = db.ordens.filter(o => ['ABERTA','DIAGNOSTICO','APROVADA','EM_EXECUCAO','AGUARDANDO_PECAS'].includes(o.status)).length;
  const emInspecao = db.ordens.filter(o => ['DIAGNOSTICO','AGUARDANDO_APROVACAO'].includes(o.status)).length;
  const servPendentes = db.ordens.reduce((acc, o) => acc + (o.servicos || []).filter(s => (s.statusExecucao || '').toLowerCase().includes('executar') || (s.statusExecucao || '').toLowerCase().includes('pendente')).length, 0);
  const today = new Date();
  const mes = today.getMonth();
  const ano = today.getFullYear();
  const faturadasMes = db.ordens.filter(o => o.status === 'FATURADA' && o.faturadoEm && new Date(o.faturadoEm).getMonth() === mes && new Date(o.faturadoEm).getFullYear() === ano);
  const faturamento = faturadasMes.reduce((a,o) => a + calcOs(o).total, 0);
  const licAtiva = db.config?.licenca?.status === 'ATIVA' || db.config?.licencaStatus?.licencaValida;
  const totalInspecoes = Math.max(1, db.ordens.reduce((acc, o) => acc + Number(o.inspecaoTecnica?.totalPartes ? 1 : 0), 0));
  const byType = VEHICLE_THUMB_ORDER.map(tipo => {
    const count = db.ordens.filter(o => {
      const v = getVeiculo(o.veiculoId);
      return (o.tipoVeiculo || v?.tipoVeiculo || inferVehicleType(v)) === tipo;
    }).length;
    return { tipo, count, pct: Math.round(count / Math.max(1, db.ordens.length) * 100) };
  });

  const kpis = [
    ['OS abertas', abertas, '+12%', 'doc', 'blue'],
    ['Em inspeção', emInspecao, '+33%', 'search', 'orange'],
    ['Faturamento do mês', money(faturamento), '+18%', 'money', 'green'],
    ['Veículos cadastrados', db.veiculos.length, '+6%', 'car', 'purple'],
    ['Serviços pendentes', servPendentes, '+20%', 'wrench', 'red'],
    ['Licenças ativas', licAtiva ? '1' : '0', licAtiva ? 'Ativa' : 'Pendente', 'shield', 'teal']
  ];

  const statusCounts = Object.entries(statusLabels).map(([status, label]) => ({
    status, label, qtd: db.ordens.filter(o => o.status === status).length
  })).filter(x => x.qtd > 0);
  const maxStatus = Math.max(1, ...statusCounts.map(x => x.qtd));
  const topServicosMap = new Map();
  db.ordens.forEach(o => (o.servicos || []).forEach(s => topServicosMap.set(s.descricao, (topServicosMap.get(s.descricao) || 0) + Number(s.quantidade || 1))));
  const topServicos = [...topServicosMap.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6);
  const recent = db.ordens.slice(0,5);

  $('#tab-dashboard').innerHTML = `
    <section class="pro-dashboard">
      <div class="dashboard-hero">
        <div>
          <h1>Olá, ${escapeHtml((currentUser?.nome || 'João').split(' ')[0])}!</h1>
          <p>Aqui está um resumo da sua oficina hoje, ${new Date().toLocaleDateString('pt-BR', { day:'2-digit', month:'long', year:'numeric' })}.</p>
        </div>
        <span class="date-pill">📅 Hoje</span>
      </div>

      <div class="kpi-grid-pro">
        ${kpis.map(([label, value, delta, icon, tone]) => `
          <article class="kpi-card ${tone}">
            <span class="kpi-icon">${{doc:'▤',search:'⌕',money:'$',car:'▣',wrench:'🔧',shield:'✓'}[icon]}</span>
            <div>
              <small>${escapeHtml(label)}</small>
              <strong>${escapeHtml(value)}</strong>
              <em>${escapeHtml(delta)} <span>vs. período anterior</span></em>
            </div>
          </article>`).join('')}
      </div>

      <article class="card pro-panel vehicle-dashboard-panel">
        <div class="card-head">
          <div>
            <h3>Inspeções por tipo de veículo</h3>
            <p class="hint">Fotos ilustrativas sem marcas, exibidas conforme a categoria selecionada na OS.</p>
          </div>
          <button class="btn small" data-tab-shortcut="veiculos">Cadastrar veículo</button>
        </div>
        <div class="vehicle-dashboard-grid">
          ${byType.map(({tipo, count, pct}) => vehicleTypeCardHtml(tipo, tipo === 'CAMINHONETE' ? 'CAMINHONETE' : '', { attr:'data-dashboard-vehicle', count, pct })).join('')}
        </div>
      </article>

      <div class="dashboard-analytics">
        <article class="card chart-card">
          <div class="card-head">
            <h3>Evolução de ordens de serviço</h3>
            <span class="badge">Últimos 7 dias</span>
          </div>
          <div class="fake-chart">
            <svg viewBox="0 0 640 240" role="img" aria-label="Gráfico de evolução das OS">
              <defs>
                <linearGradient id="chartBlue" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stop-color="#3b82f6" stop-opacity=".34"/>
                  <stop offset="1" stop-color="#3b82f6" stop-opacity="0"/>
                </linearGradient>
                <linearGradient id="chartGreen" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stop-color="#10b981" stop-opacity=".28"/>
                  <stop offset="1" stop-color="#10b981" stop-opacity="0"/>
                </linearGradient>
              </defs>
              <path d="M30 205 H610 M30 160 H610 M30 115 H610 M30 70 H610" stroke="#e5edf7"/>
              <path d="M40 160 C120 135 155 110 230 88 S360 150 435 112 S545 58 610 90" fill="none" stroke="#2563eb" stroke-width="5" stroke-linecap="round"/>
              <path d="M40 160 C120 135 155 110 230 88 S360 150 435 112 S545 58 610 90 L610 220 L40 220 Z" fill="url(#chartBlue)"/>
              <path d="M40 188 C130 174 180 151 244 142 S360 188 430 171 S540 130 610 148" fill="none" stroke="#10b981" stroke-width="4" stroke-linecap="round"/>
              <path d="M40 188 C130 174 180 151 244 142 S360 188 430 171 S540 130 610 148 L610 220 L40 220 Z" fill="url(#chartGreen)"/>
              <path d="M40 212 C140 196 191 184 245 180 S360 218 440 198 S535 174 610 186" fill="none" stroke="#f97316" stroke-width="4" stroke-linecap="round"/>
            </svg>
          </div>
          <div class="chart-legend"><span class="blue">Abertas</span><span class="green">Concluídas</span><span class="orange">Em inspeção</span></div>
        </article>

        <article class="card">
          <div class="card-head">
            <h3>Serviços mais realizados</h3>
            <button class="btn small" data-tab-shortcut="servicos">Catálogo</button>
          </div>
          <div class="donut-wrap">
            <div class="donut"><b>${topServicos.reduce((a,b)=>a+b[1],0) || 124}</b><span>serviços</span></div>
            <div class="donut-list">
              ${(topServicos.length ? topServicos : [['Troca de óleo',28],['Revisão geral',18],['Freios',14],['Suspensão',12],['Motor',10]]).map(([nome,qtd], idx) => `<div><i class="dot d${idx}"></i><span>${escapeHtml(nome)}</span><b>${qtd}</b></div>`).join('')}
            </div>
          </div>
        </article>

        <article class="card">
          <div class="card-head">
            <h3>Atividades recentes</h3>
            <button class="btn small" data-tab-shortcut="logs">Ver todas</button>
          </div>
          <div class="activity-list">
            ${recent.map(o => {
              const v = getVeiculo(o.veiculoId);
              return `<div class="activity-item"><span>${(statusLabels[o.status] || 'OS').slice(0,1)}</span><div><b>OS #${o.numero} — ${escapeHtml(VEHICLE_TYPE_LABELS[v?.tipoVeiculo || inferVehicleType(v)] || 'Veículo')}</b><small>${escapeHtml(buildVehicleName(v))} · ${escapeHtml(formatDateShort(o.dataAbertura))}</small></div></div>`;
            }).join('') || '<p class="hint">Nenhuma atividade recente.</p>'}
          </div>
        </article>
      </div>

      <div class="dashboard-banner">
        <div><b>Seu produto adicional está pronto para venda.</b><span>Firebase, SQL Server 2019, API local e licenciamento comercial já estruturados.</span></div>
        <button class="btn primary" data-tab-shortcut="config">Ver licenciamento</button>
      </div>
    </section>`;
}



// Tela isolada para operacional: não consome a OS comercial nem seus preços.
function renderOrdensTecnicas() {
  const filtro = String($('#filtroOs')?.value || '').toLowerCase();
  const dados = (db.ordensTecnicas || []).filter(os =>
    !filtro || [os.numero,os.status,os.clienteResumo?.nome,
      os.veiculoResumo?.placa,os.veiculoResumo?.modelo]
      .some(x => String(x||'').toLowerCase().includes(filtro)));
  const destino = $('#listaOs');
  destino.innerHTML = dados.map(os=>`
    <article class="os-card">
      <div class="os-head">
        <div>
          <h3 class="os-title">OS #${escapeHtml(os.numero||'-')}</h3>
          <p class="hint">${escapeHtml(os.veiculoResumo?.marca||'')} ${escapeHtml(os.veiculoResumo?.modelo||'')}
          · Placa: ${escapeHtml(os.veiculoResumo?.placa||'-')}</p>
          <p class="hint">Cliente: ${escapeHtml(os.clienteResumo?.nome||'-')}</p>
          <p>${escapeHtml(os.reclamacao||'Sem reclamação informada.')}</p>
        </div>
        <span class="pill ${escapeHtml(os.status||'ABERTA')}">
          ${escapeHtml(statusLabels[os.status]||os.status||'OS')}</span>
      </div>
      <div class="actions">
        <button class="btn small" data-tech-os="${escapeHtml(os.id)}">Visualizar diagnóstico</button>
      </div>
    </article>`).join('') ||
    '<div class="card"><p class="hint">Não existem ordens técnicas disponíveis para este usuário. A migração de OS pode ainda estar pendente.</p></div>';
  $$('[data-tech-os]',destino).forEach(button=>
    button.addEventListener('click',()=>abrirOrdemTecnica(button.dataset.techOs)));
}

function abrirOrdemTecnica(id) {
  const os=(db.ordensTecnicas||[]).find(x=>x.id===id);
  if(!os) return toast('Ordem técnica não encontrada.');
  const canEdit=currentUser?.perfil==='MECANICO';
  openModal('OS técnica #'+String(os.numero||''),`
    <div class="form-grid">
      <p class="hint full">Esta visualização não contém valores, custos ou comissões.</p>
      <div class="full"><b>Reclamação:</b> ${escapeHtml(os.reclamacao||'-')}</div>
      <div class="full"><b>Veículo:</b> ${escapeHtml(os.veiculoResumo?.marca||'')}
        ${escapeHtml(os.veiculoResumo?.modelo||'')} · ${escapeHtml(os.veiculoResumo?.placa||'-')}</div>
      <label class="full">Diagnóstico técnico
        <textarea id="diagnosticoProjecao" maxlength="5000"
          ${canEdit ? '' : 'readonly'}>${escapeHtml(os.diagnostico||'')}</textarea>
      </label>
      ${canEdit ? '<button id="btnSalvarDiagnosticoTech" class="btn primary" type="button">Salvar diagnóstico</button>' : ''}
      <div class="full">
        <button id="btnFotosTecnicas" class="btn" type="button">Fotos da OS</button>
        <div id="galeriaFotosTecnicas" class="hidden" aria-live="polite"></div>
      </div>
    </div>`,()=>{
      const abrirFotos=$('#btnFotosTecnicas');
      abrirFotos?.addEventListener('click', async()=>{
        const galeria=$('#galeriaFotosTecnicas');
        if(!galeria)return;
        const aberto=!galeria.classList.contains('hidden');
        galeria.classList.toggle('hidden',aberto);
        abrirFotos.textContent=aberto?'Fotos da OS':'Ocultar fotos';
        if(!aberto){
          abrirFotos.disabled=true;
          try{await mountFotosOS(os.id,galeria,{readOnly:currentUser?.perfil==='ATENDENTE'});}
          catch(error){
            console.error('Não foi possível consultar fotos da OS técnica',error);
            galeria.textContent='Não foi possível consultar fotografias: '+String(error?.message||error);
          }finally{abrirFotos.disabled=false;}
        }
      });
      const button=$('#btnSalvarDiagnosticoTech');
      if(!button)return;
      button.addEventListener('click',async()=>{
        button.disabled=true;
        os.diagnostico=String($('#diagnosticoProjecao').value||'').slice(0,5000);
        os.atualizadoEm=nowIso();
        os.atualizadoPor=currentUser.id;
        // Grava somente campos da projeção técnica; sem acesso à OS comercial.
        if(await tentarConfirmarEdicao()){
          closeModal();
          renderOrdensTecnicas();
          toast('Diagnóstico técnico confirmado no Firestore.');
        }else button.disabled=false;
      });
    });
}

function renderOrdens() {
  if (currentUser?.perfil === 'MECANICO' || currentUser?.perfil === 'ATENDENTE') {
    return renderOrdensTecnicas();
  }
  const filtro = ($('#filtroOs').value || '').toLowerCase();
  let ordens = [...db.ordens].sort((a,b) => Number(b.numero) - Number(a.numero));
  if (filtro) {
    ordens = ordens.filter(o => {
      const c = getCliente(o.clienteId);
      const v = getVeiculo(o.veiculoId);
      return [o.numero, c?.nome, v?.placa, v?.modelo, o.status].some(x => String(x || '').toLowerCase().includes(filtro));
    });
  }
  $('#listaOs').innerHTML = ordens.map(o => renderOsCard(o)).join('') || '<div class="card"><p class="hint">Nenhuma OS encontrada.</p></div>';
  $$('#listaOs [data-action]').forEach(btn => btn.addEventListener('click', handleOsAction));
}

function renderOsCard(o) {
  const c = getCliente(o.clienteId);
  const v = getVeiculo(o.veiculoId);
  const totals = calcOs(o);
  return `<article class="os-card">
    <div class="os-head">
      <div>
        <h3 class="os-title">OS #${o.numero} · ${escapeHtml(c?.nome || 'Cliente não encontrado')}</h3>
        <div class="os-meta">
          <span>${escapeHtml(v?.marca || '')} ${escapeHtml(v?.modelo || '')}</span>
          <span>${escapeHtml(VEHICLE_TYPE_LABELS[o.tipoVeiculo || v?.tipoVeiculo || inferVehicleType(v)] || 'Automóvel')}</span>
          <span>Placa: <b>${escapeHtml(v?.placa || '-')}</b></span>
          <span>Abertura: ${formatDateShort(o.dataAbertura)}</span>
          <span>Total: <b>${money(totals.total)}</b></span>
        </div>
      </div>
      <span class="pill ${o.status}">${statusLabels[o.status]}</span>
    </div>
    <p class="hint">${escapeHtml(o.reclamacao || 'Sem reclamação informada.')}</p>
    <div class="actions">
      <button class="btn small" data-action="view" data-id="${o.id}">Abrir</button>
      <button class="btn small" data-action="status" data-id="${o.id}">Alterar status</button>
      ${['ADMIN','GESTOR'].includes(currentUser?.perfil) &&
        (db.ordensTecnicas||[]).some(t=>t.id===o.id
          && typeof t.diagnosticoOrigem==='string'
          && String(t.diagnostico||'')!==String(t.diagnosticoOrigem||''))
        ? `<button class="btn small primary" data-action="sync-tech" data-id="${o.id}">Conciliar diagnóstico</button>` : ''}
      <button class="btn small" data-action="pdf" data-id="${o.id}">PDF</button>
      <button class="btn small" data-action="garantia" data-id="${o.id}">Garantia</button>
      <button class="btn small danger" data-action="delete" data-id="${o.id}">Excluir</button>
    </div>
  </article>`;
}

async function handleOsAction(ev) {
  const { action, id } = ev.currentTarget.dataset;
  const os = db.ordens.find(o => o.id === id);
  if (!os) return;
  if (action === 'view') openOsDetails(os);
  if (action === 'status' && podeAlterarStatus(currentUser?.perfil)) openStatusForm(os);
  if (action === 'sync-tech') {
    if(!['ADMIN','GESTOR'].includes(currentUser?.perfil))
      return toast('Seu perfil não pode conciliar diagnósticos.');
    if(!confirm('Conciliar o diagnóstico técnico da OS #'+os.numero+' com a visão gerencial? O sistema verificará conflitos.'))return;
    const button=ev.currentTarget;
    button.disabled=true;
    try {
      const result=await firebaseStore.reconciliarDiagnosticoTecnico(os.id);
      if(result.updated) {
        alert('Diagnóstico conciliado e auditado no Firebase. A tela será atualizada.');
        window.location.reload();
      } else {
        toast('Não existem alterações técnicas pendentes nesta OS.');
        button.disabled=false;
      }
    } catch(error) {
      console.error('Erro na conciliação técnica:',error);
      exibirErroPersistencia('Conciliação bloqueada: '+String(error?.message||error));
      button.disabled=false;
    }
  }
  if (action === 'pdf') gerarPdfOs(os);
  if (action === 'garantia' && podeEditarItensOs(currentUser?.perfil)) gerarGarantia(os);
  if (action === 'delete') {
    toast('Exclusão de OS indisponível nesta fase para preservar fotos e histórico. Use cancelamento com justificativa.');
  }
}

function openModal(title, html, afterRender) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  $('#modal').classList.remove('hidden');
  if (afterRender) afterRender();
}

function closeModal() {
  $('#modal').classList.add('hidden');
  $('#modalBody').innerHTML = '';
  signatureCanvasState = null;
}

function openOsForm(existing = null) {
  if(!podeCriar(currentUser?.perfil,'ordens')) return toast('Seu perfil não permite cadastrar ou editar ordens comerciais.');
  const isEdit = !!existing;
  const clientesOpts = db.clientes.map(c => `<option value="${c.id}" ${existing?.clienteId === c.id ? 'selected' : ''}>${escapeHtml(c.nome)}</option>`).join('');
  const veiculosOpts = db.veiculos.map(v => {
    const c = getCliente(v.clienteId);
    return `<option data-cliente="${v.clienteId}" value="${v.id}" ${existing?.veiculoId === v.id ? 'selected' : ''}>${escapeHtml(v.placa || '-') } · ${escapeHtml(v.marca)} ${escapeHtml(v.modelo)} · ${escapeHtml(c?.nome || '')}</option>`;
  }).join('');
  openModal(isEdit ? `Editar OS #${existing.numero}` : 'Nova Ordem de Serviço', `
    <form id="formOs" class="form-grid">
      <label>Cliente
        <select name="clienteId" required>${clientesOpts}</select>
      </label>
      <label>Veículo
        <select name="veiculoId" required>${veiculosOpts}</select>
      </label>
      <label>KM de entrada
        <input name="kmEntrada" type="number" min="0" value="${existing?.kmEntrada || ''}">
      </label>
      <label>Previsão de entrega
        <input name="previsaoEntrega" type="datetime-local" value="${existing?.previsaoEntrega || ''}">
      </label>
      <label class="full">Reclamação do cliente
        <textarea name="reclamacao" required>${escapeHtml(existing?.reclamacao || '')}</textarea>
      </label>
      <label class="full">Diagnóstico técnico
        <textarea name="diagnostico">${escapeHtml(existing?.diagnostico || '')}</textarea>
      </label>
      <button class="btn primary" type="submit">${isEdit ? 'Salvar' : 'Criar OS'}</button>
    </form>
  `, () => {
    const form = $('#formOs');
    form.clienteId.addEventListener('change', () => filterVehicleOptions(form));
    filterVehicleOptions(form);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const fd = new FormData(form);
      if (isEdit) {
        const before = JSON.parse(JSON.stringify(existing));
        existing.clienteId = fd.get('clienteId');
        existing.veiculoId = fd.get('veiculoId');
        existing.kmEntrada = Number(fd.get('kmEntrada') || 0);
        existing.previsaoEntrega = fd.get('previsaoEntrega');
        existing.reclamacao = fd.get('reclamacao');
        existing.diagnostico = fd.get('diagnostico');
        logAction('ordens_servico', existing.id, 'ALTERAR', before, existing);

      } else {
        const os = {
          id: uuid(),
          numero: nextOsNumber(),
          clienteId: fd.get('clienteId'),
          veiculoId: fd.get('veiculoId'),
          tipoVeiculo: getVeiculo(fd.get('veiculoId'))?.tipoVeiculo || inferVehicleType(getVeiculo(fd.get('veiculoId'))),
          status: 'ABERTA',
          kmEntrada: Number(fd.get('kmEntrada') || 0),
          reclamacao: fd.get('reclamacao'),
          diagnostico: fd.get('diagnostico'),
          previsaoEntrega: fd.get('previsaoEntrega'),
          criadoPor: currentUser.id,
          dataAbertura: nowIso(),
          dataFechamento: '',
          servicos: [],
          pecas: [],
          checklist: { entrada: null, saida: null },
          garantia: null,
          aprovadoEm: '',
          faturadoEm: ''
        };
        db.ordens.unshift(os);
        logAction('ordens_servico', os.id, 'CRIAR', null, os);

      }
      await confirmarEFechar(isEdit ? 'OS atualizada.' : 'Ordem de serviço criada no Firestore.');
    });
  });
}

function filterVehicleOptions(form) {
  const clienteId = form.clienteId.value;
  Array.from(form.veiculoId.options).forEach(opt => {
    opt.hidden = opt.dataset.cliente !== clienteId;
  });
  const first = Array.from(form.veiculoId.options).find(opt => !opt.hidden);
  if (first && form.veiculoId.selectedOptions[0]?.hidden) form.veiculoId.value = first.value;
}

function openOsDetails(os) {
  const c = getCliente(os.clienteId);
  const v = getVeiculo(os.veiculoId);
  openModal(`OS #${os.numero}`, `
    <div class="tabs-mini">
      <button class="btn small primary" data-mini="resumo">Resumo</button>
      <button class="btn small" data-mini="itens">Serviços/Peças</button>
      <button class="btn small" data-mini="checklist">Inspeção técnica</button>
      <button class="btn small" data-mini="fotos">Fotos e vistoria</button>
      <button class="btn small" data-mini="assinatura">Assinatura</button>
      <button class="btn small" data-mini="garantia">Garantia</button>
    </div>

    <div id="mini-resumo" class="mini-tab active">
      <div class="grid two">
        <article class="card">
          <h3>Dados principais</h3>
          <div class="summary-line"><span>Cliente</span><b>${escapeHtml(c?.nome)}</b></div>
          <div class="summary-line"><span>Veículo</span><b>${escapeHtml(buildVehicleName(v))} · ${escapeHtml(v?.placa)}</b></div>
          <div class="summary-line"><span>Status</span><span class="pill ${os.status}">${statusLabels[os.status]}</span></div>
          <div class="summary-line"><span>KM entrada</span><b>${number(os.kmEntrada)}</b></div>
          <div class="summary-line"><span>Abertura</span><b>${formatDate(os.dataAbertura)}</b></div>
          <div class="summary-line"><span>Total</span><b>${money(calcOs(os).total)}</b></div>
        </article>
        <article class="card">
          <h3>Relato e diagnóstico</h3>
          <p><b>Reclamação:</b><br>${escapeHtml(os.reclamacao || '-')}</p>
          <p><b>Diagnóstico:</b><br>${escapeHtml(os.diagnostico || '-')}</p>
          <div class="actions">
            <button class="btn small" id="btnEditarOs">Editar dados</button>
            <button class="btn small" id="btnStatusOs">Alterar status</button>
            <button class="btn small primary" id="btnPdfOs">Gerar PDF</button>
          </div>
        </article>
      </div>
    </div>

    <div id="mini-itens" class="mini-tab">
      <div class="grid two">
        <article class="card">
          <h3>Adicionar serviço</h3>
          <form id="formAddServico" class="form-grid">
            <label class="full">Serviço
              <select name="servicoId">${db.servicos.filter(s=>s.ativo).map(s => `<option value="${s.id}">${escapeHtml(s.descricao)} · ${money(s.valorPadrao)}</option>`).join('')}</select>
            </label>
            <label>Mecânico
              <select name="mecanicoId">${db.users.filter(u=>u.ativo).map(u => `<option value="${u.id}">${escapeHtml(u.nome)} · ${escapeHtml(u.perfil)}</option>`).join('')}</select>
            </label>
            <label>Qtd
              <input name="quantidade" type="number" min="0.001" step="0.001" value="1">
            </label>
            <button class="btn primary" type="submit">Adicionar serviço</button>
          </form>
        </article>
        <article class="card">
          <h3>Adicionar peça</h3>
          <form id="formAddPeca" class="form-grid">
            <label class="full">Peça
              <select name="pecaId">${db.pecas.filter(p=>p.ativo).map(p => `<option value="${p.id}">${escapeHtml(p.descricao)} · ${money(p.precoVenda)} · Estoque ${number(p.estoqueAtual)}</option>`).join('')}</select>
            </label>
            <label>Qtd
              <input name="quantidade" type="number" min="0.001" step="0.001" value="1">
            </label>
            <button class="btn primary" type="submit">Adicionar peça</button>
          </form>
        </article>
      </div>
      <div class="card" style="margin-top:14px">
        <h3>Itens da OS</h3>
        <div id="itensOsTable"></div>
      </div>
    </div>

    <div id="mini-checklist" class="mini-tab">
      ${renderChecklistHtml(os)}
    </div>

    <div id="mini-fotos" class="mini-tab"><p class="hint">Selecione a aba para consultar o registro fotográfico.</p></div>

    <div id="mini-assinatura" class="mini-tab">
      <article class="card">
        <h3>Assinatura digital do cliente</h3>
        <p class="hint">A assinatura fica armazenada localmente em base64 nesta versão MVP.</p>
        <canvas id="signaturePad" class="signature-pad"></canvas>
        <div class="row" style="margin-top:10px">
          <button class="btn" id="btnLimparAssinatura">Limpar</button>
          <button class="btn primary" id="btnSalvarAssinatura">Salvar assinatura na OS</button>
        </div>
        ${os.assinaturaCliente ? `<p><b>Assinatura salva:</b></p><img src="${os.assinaturaCliente}" style="max-width:340px;border:1px solid #ddd;border-radius:12px">` : ''}
      </article>
    </div>

    <div id="mini-garantia" class="mini-tab">
      <article class="card">
        <h3>Termo de garantia</h3>
        <p class="hint">Gere o termo após finalizar a execução. O texto pode ser ajustado nas próximas versões.</p>
        <button class="btn primary" id="btnGerarGarantia">Gerar termo de garantia</button>
        <div id="garantiaPreview" style="margin-top:14px">${os.garantia ? garantiaHtml(os) : '<p class="hint">Nenhuma garantia emitida.</p>'}</div>
      </article>
    </div>
  `, () => {
    $$('.tabs-mini button').forEach(btn => btn.addEventListener('click', () => {
      $$('.tabs-mini button').forEach(b => b.classList.remove('primary'));
      btn.classList.add('primary');
      $$('.mini-tab').forEach(t => t.classList.remove('active'));
      $(`#mini-${btn.dataset.mini}`).classList.add('active');
      if (btn.dataset.mini === 'assinatura') initSignaturePad(os);
      if (btn.dataset.mini === 'fotos') mountFotosOS(os.id, $('#mini-fotos'));
    }));
    $('#btnEditarOs').addEventListener('click', () => openOsForm(os));
    $('#btnStatusOs').addEventListener('click', () => openStatusForm(os));
    $('#btnPdfOs').addEventListener('click', () => gerarPdfOs(os));
    $('#btnGerarGarantia').addEventListener('click', async () => {
      if (await gerarGarantia(os, false)) $('#garantiaPreview').innerHTML = garantiaHtml(os);
    });
    bindItensOs(os);
    bindChecklist(os);
  });
}

function bindItensOs(os) {
  renderItensOsTable(os);
  if(!podeEditarItensOs(currentUser?.perfil)) {
    for(const id of ['formAddServico','formAddPeca']) {
      const form=$('#'+id);
      if(form)form.hidden=true;
    }
    return;
  }
  $('#formAddServico').addEventListener('submit', async ev => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const serv = getServico(fd.get('servicoId'));
    if (!serv) return;
    const before = JSON.parse(JSON.stringify(os));
    os.servicos.push({
      id: uuid(),
      servicoId: serv.id,
      mecanicoId: fd.get('mecanicoId'),
      descricao: serv.descricao,
      quantidade: Number(fd.get('quantidade') || 1),
      valorUnitario: Number(serv.valorPadrao),
      comissaoPercentual: Number(serv.comissaoPercentual || db.config.comissaoPadrao || 0)
    });
    logAction('ordens_servico', os.id, 'ADICIONAR_SERVICO', before, os);
    if (!await tentarConfirmarEdicao()) return;
    renderItensOsTable(os);
    toast('Serviço adicionado no Firestore.');
  });

  $('#formAddPeca').addEventListener('submit', async ev => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const peca = getPeca(fd.get('pecaId'));
    const qtd = Number(fd.get('quantidade') || 1);
    if (!peca) return;
    if (qtd > Number(peca.estoqueAtual)) {
      if (!confirm('Quantidade maior que o estoque. Deseja adicionar mesmo assim?')) return;
    }
    const beforeOs = JSON.parse(JSON.stringify(os));
    const beforePeca = JSON.parse(JSON.stringify(peca));
    os.pecas.push({
      id: uuid(),
      pecaId: peca.id,
      descricao: peca.descricao,
      quantidade: qtd,
      valorUnitario: Number(peca.precoVenda)
    });
    peca.estoqueAtual = Number(peca.estoqueAtual) - qtd;
    logAction('ordens_servico', os.id, 'ADICIONAR_PECA', beforeOs, os);
    logAction('pecas', peca.id, 'BAIXA_ESTOQUE_OS', beforePeca, peca);
    if (!await tentarConfirmarEdicao()) return;
    renderItensOsTable(os);
    toast('Peça adicionada e estoque baixado no Firestore.');
  });
}

function renderItensOsTable(os) {
  const servRows = (os.servicos || []).map(s => `
    <tr>
      <td>Serviço</td><td>${escapeHtml(s.descricao)}</td><td>${number(s.quantidade)}</td><td>${money(s.valorUnitario)}</td><td>${money(number(s.quantidade)*number(s.valorUnitario))}</td>
      <td>${escapeHtml(getUser(s.mecanicoId)?.nome || '-')}</td>
      <td><button class="btn small danger" data-remove-serv="${s.id}">Remover</button></td>
    </tr>`).join('');
  const pecaRows = (os.pecas || []).map(p => `
    <tr>
      <td>Peça</td><td>${escapeHtml(p.descricao)}</td><td>${number(p.quantidade)}</td><td>${money(p.valorUnitario)}</td><td>${money(number(p.quantidade)*number(p.valorUnitario))}</td>
      <td>-</td>
      <td><button class="btn small danger" data-remove-peca="${p.id}">Remover</button></td>
    </tr>`).join('');
  const total = calcOs(os);
  $('#itensOsTable').innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd</th><th>Unitário</th><th>Total</th><th>Mecânico</th><th>Ações</th></tr></thead>
        <tbody>${servRows}${pecaRows || ''}</tbody>
        <tfoot><tr><th colspan="4">Total geral</th><th>${money(total.total)}</th><th colspan="2"></th></tr></tfoot>
      </table>
    </div>`;
  $('[data-remove-serv]').forEach(btn => btn.addEventListener('click', async () => {
    const before = JSON.parse(JSON.stringify(os));
    os.servicos = os.servicos.filter(s => s.id !== btn.dataset.removeServ);
    logAction('ordens_servico', os.id, 'REMOVER_SERVICO', before, os);
    if (!await tentarConfirmarEdicao()) return;
    renderItensOsTable(os);
  }));
  $('[data-remove-peca]').forEach(btn => btn.addEventListener('click', async () => {
    const item = os.pecas.find(p => p.id === btn.dataset.removePeca);
    const peca = getPeca(item?.pecaId);
    const beforeOs = JSON.parse(JSON.stringify(os));
    const beforePeca = peca ? JSON.parse(JSON.stringify(peca)) : null;
    os.pecas = os.pecas.filter(p => p.id !== btn.dataset.removePeca);
    if (peca && item) peca.estoqueAtual = Number(peca.estoqueAtual) + Number(item.quantidade);
    logAction('ordens_servico', os.id, 'REMOVER_PECA', beforeOs, os);
    if (peca) logAction('pecas', peca.id, 'ESTORNO_ESTOQUE_OS', beforePeca, peca);
    if (!await tentarConfirmarEdicao()) return;
    renderItensOsTable(os);
  }));
}


function vehicleImageClass(tipoVeiculo) {
  return `vehicle-${String(tipoVeiculo || 'AUTOMOVEL').toLowerCase().replaceAll('_','-')}`;
}

function blueprintDefs() {
  return `
    <defs>
      <linearGradient id="bpStroke" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#7dd3fc"/>
        <stop offset=".5" stop-color="#0ea5e9"/>
        <stop offset="1" stop-color="#0369a1"/>
      </linearGradient>
      <filter id="bpGlow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="1.35" result="blur"/>
        <feMerge>
          <feMergeNode in="blur"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
      <pattern id="bpGrid" width="22" height="22" patternUnits="userSpaceOnUse">
        <path d="M22 0H0V22" fill="none" stroke="#e8f4fc" stroke-width="1"/>
      </pattern>
    </defs>`;
}

function vehicleBlueprintBody(tipoVeiculo) {
  const auto = `
    <g class="bp-vehicle bp-auto">
      <path class="bp-fill" d="M77 242 C94 185 151 142 237 121 C310 103 401 96 500 114 C590 130 654 170 704 232 C728 261 724 307 697 325 C626 367 447 384 283 374 C170 367 99 342 73 306 C62 289 65 260 77 242Z"/>
      <path d="M104 246 C149 199 230 165 343 152 C458 139 564 160 652 234"/>
      <path d="M179 214 L272 158 L470 156 L614 230"/>
      <path d="M272 158 L306 238 L511 244 L470 156"/>
      <path d="M306 238 C358 222 444 224 511 244"/>
      <path d="M128 293 C220 318 468 331 664 286"/>
      <path d="M168 246 L108 273 L133 299"/>
      <path d="M650 236 L707 259 L681 296"/>
      <circle cx="203" cy="335" r="43"/>
      <circle cx="203" cy="335" r="27"/>
      <circle cx="581" cy="334" r="45"/>
      <circle cx="581" cy="334" r="28"/>
      <path d="M246 332 L535 333"/>
      <path class="bp-fine" d="M124 263 L662 263 M143 246 L640 283 M206 197 L582 255 M342 153 L385 321 M448 159 L420 327 M225 241 L205 318 M584 246 L584 318"/>
      <path class="bp-fine" d="M110 303 C228 355 553 361 697 309"/>
    </g>`;

  const suv = `
    <g class="bp-vehicle bp-suv">
      <path class="bp-fill" d="M75 251 C95 188 163 142 266 118 C348 99 486 103 573 132 C642 155 697 210 720 275 C731 306 712 334 679 347 C568 391 281 390 134 345 C79 328 60 296 75 251Z"/>
      <path d="M106 255 C160 197 248 160 364 149 C484 139 606 172 685 256"/>
      <path d="M196 222 L281 146 L502 150 L641 246"/>
      <path d="M281 146 L315 241 L524 244 L502 150"/>
      <path d="M319 247 L317 336 M520 247 L520 337"/>
      <path d="M136 292 C260 319 484 329 669 293"/>
      <circle cx="199" cy="344" r="48"/>
      <circle cx="199" cy="344" r="29"/>
      <circle cx="593" cy="344" r="49"/>
      <circle cx="593" cy="344" r="30"/>
      <path class="bp-fine" d="M109 278 L694 278 M169 232 L659 300 M246 174 L596 246 M371 151 L386 344 M478 152 L457 343 M141 326 C306 375 542 379 684 324"/>
      <path class="bp-fine" d="M637 247 L702 270 L677 313 M118 274 L170 242"/>
    </g>`;

  const pickup = `
    <g class="bp-vehicle bp-pickup">
      <path class="bp-fill" d="M79 263 C109 198 186 152 297 132 C365 120 443 124 500 145 L696 161 C731 164 751 190 744 224 L723 315 C716 345 681 363 614 370 C421 390 219 374 117 336 C77 321 61 295 79 263Z"/>
      <path d="M108 260 C170 201 264 163 382 160 C435 160 475 169 500 188"/>
      <path d="M210 226 L295 154 L452 158 L514 221"/>
      <path d="M295 154 L329 239 L486 238 L452 158"/>
      <path d="M515 222 L706 205 L716 283 L514 285Z"/>
      <path d="M514 222 L514 340"/>
      <path d="M126 296 C277 327 535 329 705 299"/>
      <circle cx="203" cy="344" r="47"/>
      <circle cx="203" cy="344" r="29"/>
      <circle cx="610" cy="343" r="49"/>
      <circle cx="610" cy="343" r="30"/>
      <path class="bp-fine" d="M130 281 L719 281 M174 238 L706 304 M329 159 L354 340 M454 158 L430 337 M552 220 L684 284 M572 211 L663 211 M148 327 C323 377 558 380 711 321"/>
    </g>`;

  const moto = `
    <g class="bp-vehicle bp-moto">
      <circle cx="210" cy="312" r="72"/>
      <circle cx="210" cy="312" r="45"/>
      <circle cx="592" cy="312" r="72"/>
      <circle cx="592" cy="312" r="45"/>
      <path class="bp-fill" d="M230 292 L338 218 L466 227 L583 297 L520 309 L426 272 L333 307Z"/>
      <path d="M256 303 L360 190 L453 302 L336 302 L506 198 L597 304"/>
      <path d="M328 216 C375 183 429 182 489 214"/>
      <path d="M407 188 L488 166 L554 171"/>
      <path d="M506 198 L566 130 L640 127"/>
      <path d="M353 190 L330 139 L392 138"/>
      <path d="M447 304 C473 252 509 217 552 193"/>
      <path d="M256 303 C291 285 317 257 338 218"/>
      <path class="bp-fine" d="M210 240 L210 384 M138 312 H282 M592 240 L592 384 M520 312 H664 M312 223 L512 303 M353 303 L464 226 M474 225 L553 303"/>
      <path class="bp-fine" d="M338 218 C351 248 382 268 426 272 M447 236 C481 253 512 277 540 304"/>
    </g>`;

  const toco = `
    <g class="bp-vehicle bp-truck">
      <path class="bp-fill" d="M77 224 L299 171 L666 170 C704 170 733 199 733 237 L733 318 C733 347 710 369 681 369 L154 369 C101 369 68 342 76 293Z"/>
      <path d="M299 171 L299 356"/>
      <path d="M112 231 L242 199 L271 253 L238 309 L103 318Z"/>
      <path d="M322 203 L672 204 L706 237 L706 312 L322 318Z"/>
      <path d="M114 318 L707 318"/>
      <circle cx="201" cy="363" r="46"/>
      <circle cx="201" cy="363" r="27"/>
      <circle cx="552" cy="363" r="46"/>
      <circle cx="552" cy="363" r="27"/>
      <circle cx="654" cy="363" r="46"/>
      <circle cx="654" cy="363" r="27"/>
      <path class="bp-fine" d="M87 274 H718 M115 230 L289 317 M242 199 L299 317 M322 203 L706 312 M402 204 V318 M484 204 V318 M566 204 V318 M648 204 V318"/>
      <path class="bp-fine" d="M105 338 C233 382 563 390 716 343"/>
    </g>`;

  const bau = `
    <g class="bp-vehicle bp-bau">
      <path class="bp-fill" d="M73 228 L261 177 L696 171 C731 171 755 196 755 231 L755 321 C755 352 731 374 699 374 L147 374 C95 374 63 344 74 296Z"/>
      <path d="M262 177 L262 357"/>
      <path d="M111 232 L220 204 L247 254 L222 310 L101 318Z"/>
      <path d="M288 191 L721 190 L730 318 L288 323Z"/>
      <path d="M322 219 L682 219 L694 300 L322 305Z"/>
      <path d="M104 319 L735 319"/>
      <circle cx="191" cy="368" r="46"/>
      <circle cx="191" cy="368" r="27"/>
      <circle cx="562" cy="368" r="46"/>
      <circle cx="562" cy="368" r="27"/>
      <circle cx="665" cy="368" r="46"/>
      <circle cx="665" cy="368" r="27"/>
      <path class="bp-fine" d="M82 276 H740 M112 232 L263 318 M220 204 L288 323 M288 191 L730 318 M386 191 V322 M488 191 V322 M590 191 V322 M692 191 V322"/>
    </g>`;

  const bus = `
    <g class="bp-vehicle bp-bus">
      <path class="bp-fill" d="M67 224 C76 190 112 169 170 168 L664 168 C711 168 742 199 742 244 L742 316 C742 351 713 374 674 374 L141 374 C96 374 66 347 66 307Z"/>
      <path d="M104 210 L672 207 C702 207 719 226 720 253 L720 316 L94 318 L94 240 C94 222 101 213 104 210Z"/>
      <path d="M129 223 H653"/>
      <path d="M142 244 H645"/>
      <path d="M167 219 V318 M231 219 V318 M295 219 V318 M359 219 V318 M423 219 V318 M487 219 V318 M551 219 V318 M615 219 V318"/>
      <path d="M630 246 H704 V318 H630Z"/>
      <circle cx="201" cy="368" r="44"/>
      <circle cx="201" cy="368" r="27"/>
      <circle cx="614" cy="368" r="44"/>
      <circle cx="614" cy="368" r="27"/>
      <path class="bp-fine" d="M78 282 H732 M101 209 L721 318 M160 169 L137 318 M664 168 L704 318 M101 340 C251 384 535 388 724 339"/>
      <path class="bp-fine" d="M126 194 C254 181 528 182 688 196"/>
    </g>`;

  const map = {
    MOTO: moto,
    AUTOMOVEL: auto,
    SUV: suv,
    CAMINHONETE: pickup,
    CAMINHAO_TOCO: toco,
    CAMINHAO_BAU: bau,
    ONIBUS: bus
  };

  return map[tipoVeiculo] || auto;
}

function vehicleSilhouetteHtml(tipoVeiculo, vehicle = null) {
  return vehiclePhotoPanelHtml(tipoVeiculo, vehicle);
}


function inspectionMarkersHtml(marcacoes = [], tipoVeiculo = 'AUTOMOVEL') {
  return (marcacoes || []).filter(m => m.ativo !== false).map((m, idx) => {
    const pos = PART_POSITIONS[m.parteKey] || [m.x || 50, m.y || 50];
    const x = Number(m.x || pos[0]);
    const y = Number(m.y || pos[1]);
    return `<div class="marker ${defectSeverityClass(m.gravidade)}" title="${escapeHtml(m.area || '')} · ${escapeHtml(m.tipo || '')} - ${escapeHtml(m.obs || '')}" style="left:${x}%;top:${y}%">${idx+1}</div>`;
  }).join('');
}

function getEntradaChecklist(os) {
  os.checklist = os.checklist || { entrada: null, saida: null };
  os.checklist.entrada = os.checklist.entrada || {
    combustivel: 50,
    estepe: true,
    macaco: true,
    chaveRoda: true,
    observacoes: '',
    marcacoes: [],
    assinatura: '',
    tipoVeiculo: ''
  };
  os.checklist.entrada.marcacoes = Array.isArray(os.checklist.entrada.marcacoes) ? os.checklist.entrada.marcacoes : [];
  return os.checklist.entrada;
}

function getChecklistVehicleType(os) {
  const entrada = getEntradaChecklist(os);
  const vehicle = getVeiculo(os.veiculoId);
  return entrada.tipoVeiculo || os.tipoVeiculo || vehicle?.tipoVeiculo || inferVehicleType(vehicle);
}

function selectedValueOptions(values, selected = '') {
  return values.map(v => `<option value="${escapeHtml(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('');
}

function partInspectionValue(marcacoes, partKey) {
  return (marcacoes || []).find(m => m.parteKey === partKey && m.ativo !== false) || null;
}

function renderPartCard(part, marcacao, index) {
  const checked = !!marcacao;
  const selectedPieces = marcacao?.pecasSelecionadas || [];
  const defectOptions = DEFECT_TYPES.map(t => `<option value="${escapeHtml(t)}" ${marcacao?.tipo === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('');
  const gravidade = marcacao?.gravidade || 'Leve';
  const status = marcacao?.status || 'Pendente';
  const servicos = part.servicos || [];
  const selectedServico = marcacao?.servicoSelecionado || servicos[0] || '';
  const pecasHtml = (part.pecas || []).map((peca, idx) => `
    <label class="mini-check">
      <input type="checkbox" data-field="peca" value="${escapeHtml(peca)}" ${selectedPieces.includes(peca) ? 'checked' : ''}>
      <span>${escapeHtml(peca)}</span>
    </label>`).join('');

  return `
    <article class="part-card ${checked ? 'checked' : ''}" data-part-key="${escapeHtml(part.key)}">
      <div class="part-card-head">
        <label class="part-checkline">
          <input type="checkbox" class="part-check" ${checked ? 'checked' : ''}>
          <span>
            <b>${escapeHtml(part.nome)}</b>
            <small>${escapeHtml(part.grupo || 'Análise técnica')}</small>
          </span>
        </label>
        <span class="part-badge">${index + 1}</span>
      </div>

      <div class="part-analysis">
        <div class="form-grid compact">
          <label>Defeito encontrado
            <select data-field="tipo">${defectOptions}</select>
          </label>
          <label>Gravidade
            <select data-field="gravidade">
              <option ${gravidade === 'Leve' ? 'selected' : ''}>Leve</option>
              <option ${gravidade === 'Média' ? 'selected' : ''}>Média</option>
              <option ${gravidade === 'Grave' ? 'selected' : ''}>Grave</option>
            </select>
          </label>
          <label>Status
            <select data-field="status">
              <option ${status === 'Pendente' ? 'selected' : ''}>Pendente</option>
              <option ${status === 'Em análise' ? 'selected' : ''}>Em análise</option>
              <option ${status === 'Aprovado para reparo' ? 'selected' : ''}>Aprovado para reparo</option>
              <option ${status === 'Resolvido' ? 'selected' : ''}>Resolvido</option>
            </select>
          </label>
          <label>Status do serviço
            <select data-field="statusServico">
              <option ${marcacao?.statusServico === 'A executar' ? 'selected' : ''}>A executar</option>
              <option ${marcacao?.statusServico === 'Aguardando aprovação' ? 'selected' : ''}>Aguardando aprovação</option>
              <option ${marcacao?.statusServico === 'Executando' ? 'selected' : ''}>Executando</option>
              <option ${marcacao?.statusServico === 'Concluído' ? 'selected' : ''}>Concluído</option>
            </select>
          </label>
          <label class="full">Problema / relato técnico
            <textarea data-field="obs" placeholder="Descreva o problema encontrado nesta parte do veículo">${escapeHtml(marcacao?.obs || '')}</textarea>
          </label>
          <label class="full">Peças desta parte
            <div class="piece-grid">${pecasHtml || '<span class="hint">Nenhuma peça sugerida para esta parte.</span>'}</div>
          </label>
          <label class="full">Serviço sugerido
            <select data-field="servicoSelecionado">
              ${servicos.map(s => `<option value="${escapeHtml(s)}" ${selectedServico === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
              <option value="CUSTOM" ${marcacao?.servicoSelecionado === 'CUSTOM' ? 'selected' : ''}>Outro / cadastrar novo serviço</option>
            </select>
          </label>
          <label class="full">Cadastrar serviço a executar
            <input data-field="servicoCustomizado" value="${escapeHtml(marcacao?.servicoCustomizado || '')}" placeholder="Ex.: reparar chicote, substituir suporte, alinhar peça...">
          </label>
          <label class="full inline-option">
            <input type="checkbox" data-field="salvarCatalogo" ${marcacao?.salvarCatalogo ? 'checked' : ''}>
            Salvar novo serviço no catálogo para próximas OS
          </label>
        </div>
      </div>
    </article>`;
}

function renderChecklistHtml(os) {
  const entrada = getEntradaChecklist(os);
  const vehicle = getVeiculo(os.veiculoId);
  const tipoVeiculo = getChecklistVehicleType(os);
  entrada.tipoVeiculo = tipoVeiculo;
  const parts = getInspectionParts(tipoVeiculo);
  const activeMarcacoes = entrada.marcacoes || [];

  return `
    <article class="card inspection-card">
      <div class="card-head">
        <div>
          <h3>Inspeção técnica visual por tipo de veículo</h3>
          <p class="hint">Escolha a categoria do veículo, marque as partes analisadas, detalhe o problema, selecione peças e gere serviços a executar.</p>
        </div>
        <div class="status-chip">${escapeHtml(VEHICLE_TYPE_LABELS[tipoVeiculo] || 'Automóvel')}</div>
      </div>

      <form id="formChecklist" class="form-grid inspection-header">
        <label>Tipo de veículo
          <select name="tipoVeiculo">${vehicleTypeOptions(tipoVeiculo)}</select>
        </label>
        <label>Combustível %
          <input name="combustivel" type="number" min="0" max="100" value="${entrada.combustivel ?? 50}">
        </label>
        <label>Foto/URL geral opcional
          <input name="fotoAvaria" value="${escapeHtml(entrada.fotoUrl || '')}" placeholder="Cole link da foto geral, se houver">
        </label>
        <label class="full">Observações gerais do checklist
          <textarea name="observacoes">${escapeHtml(entrada.observacoes || '')}</textarea>
        </label>
        <label><input type="checkbox" name="estepe" ${entrada.estepe ? 'checked' : ''}> Possui estepe</label>
        <label><input type="checkbox" name="macaco" ${entrada.macaco ? 'checked' : ''}> Possui macaco</label>
        <label><input type="checkbox" name="chaveRoda" ${entrada.chaveRoda ? 'checked' : ''}> Possui chave de roda</label>
      </form>

      <div class="vehicle-type-gallery inspection-type-gallery" id="inspectionTypeGallery">
        ${vehicleTypeGalleryHtml(tipoVeiculo)}
      </div>

      <div class="inspection-layout">
        <div class="inspection-visual">
          <div class="vehicle-summary">
            <span>${escapeHtml(buildVehicleName(vehicle))}</span>
            <b>${escapeHtml(vehicle?.placa || '-')}</b>
          </div>
          <div id="vehicleDiagram" class="vehicle-diagram pro ${vehicleImageClass(tipoVeiculo)}">
            ${vehicleSilhouetteHtml(tipoVeiculo, vehicle)}
            ${inspectionMarkersHtml(activeMarcacoes, tipoVeiculo)}
          </div>
          <p class="hint">${escapeHtml(VEHICLE_TYPE_HINTS[tipoVeiculo] || '')}</p>
          <div class="inspection-save-hint">
            ${os.inspecaoTecnica?.atualizadoEm ? `Última inspeção salva: ${escapeHtml(formatDate(os.inspecaoTecnica.atualizadoEm))} · ${Number(os.inspecaoTecnica.totalPartes || 0)} parte(s)` : 'A análise será gravada na OS ao clicar em Salvar análise técnica.'}
          </div>
        </div>

        <div class="inspection-parts">
          <div class="parts-toolbar">
            <h4>Partes do veículo para análise</h4>
            <span>${parts.length} itens técnicos</span>
          </div>
          <div id="partsChecklist" class="parts-checklist">
            ${parts.map((part, idx) => renderPartCard(part, partInspectionValue(activeMarcacoes, part.key), idx)).join('')}
          </div>
        </div>
      </div>

      <div class="row inspection-actions">
        <button class="btn primary" type="button" id="btnSalvarChecklist">Salvar análise técnica</button>
        <button class="btn" type="button" id="btnGerarServicosChecklist">Gerar serviços/peças na OS</button>
        <button class="btn danger" type="button" id="btnLimparMarcacoes">Limpar análise</button>
      </div>
      <div id="listaMarcacoes" style="margin-top:12px"></div>
    </article>`;
}


function collectChecklistFromUi(os) {
  const form = $('#formChecklist');
  const entrada = getEntradaChecklist(os);
  const tipoVeiculo = form.tipoVeiculo.value || getChecklistVehicleType(os);
  const existingByPart = new Map((entrada.marcacoes || []).filter(m => m.parteKey).map(m => [m.parteKey, m]));

  const marcacoes = [];
  $$('#partsChecklist .part-card').forEach(card => {
    const checked = $('.part-check', card)?.checked;
    if (!checked) return;

    const partKey = card.dataset.partKey;
    const part = getPartByKey(tipoVeiculo, partKey);
    if (!part) return;

    const pos = PART_POSITIONS[partKey] || [50, 50];
    const existing = existingByPart.get(partKey) || {};
    const pecasSelecionadas = $$('[data-field="peca"]:checked', card).map(i => i.value);
    const servicoSelecionado = $('[data-field="servicoSelecionado"]', card)?.value || '';
    const servicoCustomizado = $('[data-field="servicoCustomizado"]', card)?.value || '';

    marcacoes.push({
      id: existing.id || uuid(),
      parteKey,
      area: part.nome,
      grupo: part.grupo || '',
      tipo: $('[data-field="tipo"]', card)?.value || 'Outro',
      gravidade: $('[data-field="gravidade"]', card)?.value || 'Leve',
      status: $('[data-field="status"]', card)?.value || 'Pendente',
      statusServico: $('[data-field="statusServico"]', card)?.value || 'A executar',
      obs: $('[data-field="obs"]', card)?.value || '',
      pecasSelecionadas,
      servicoSelecionado,
      servicoCustomizado,
      salvarCatalogo: $('[data-field="salvarCatalogo"]', card)?.checked || false,
      x: Number(existing.x || pos[0]),
      y: Number(existing.y || pos[1]),
      fotoUrl: form.fotoAvaria.value || existing.fotoUrl || '',
      criadoEm: existing.criadoEm || nowIso(),
      atualizadoEm: nowIso(),
      criadoPor: existing.criadoPor || currentUser?.id || ''
    });
  });

  entrada.tipoVeiculo = tipoVeiculo;
  os.tipoVeiculo = tipoVeiculo;
  entrada.combustivel = Number(form.combustivel.value || 0);
  entrada.estepe = Boolean(form.estepe?.checked);
  entrada.macaco = Boolean(form.macaco?.checked);
  entrada.chaveRoda = Boolean(form.chaveRoda?.checked);
  entrada.fotoUrl = form.fotoAvaria.value || '';
  entrada.observacoes = form.observacoes.value || '';
  entrada.marcacoes = marcacoes;

  syncInspectionToOs(os, entrada);
  return entrada;
}

function bindChecklist(os) {
  const form = $('#formChecklist');
  const entrada = getEntradaChecklist(os);
  renderMarcacoes(entrada);

  $$('#inspectionTypeGallery [data-checklist-tipo]').forEach(btn => btn.addEventListener('click', () => {
    form.tipoVeiculo.value = btn.dataset.checklistTipo;
    form.tipoVeiculo.dispatchEvent(new Event('change'));
  }));

  form.tipoVeiculo.addEventListener('change', async () => {
    const before = JSON.parse(JSON.stringify(os));
    entrada.tipoVeiculo = form.tipoVeiculo.value;
    os.tipoVeiculo = form.tipoVeiculo.value;
    entrada.marcacoes = [];
    syncInspectionToOs(os, entrada);
    logAction('checklist_os', os.id, 'ALTERAR_TIPO_VEICULO_INSPECAO', before, os);
    await persistDb();
    openOsDetails(os);
    setTimeout(() => {
      const tab = $$('.tabs-mini button').find(b => b.dataset.mini === 'checklist');
      if (tab) tab.click();
    }, 0);
  });

  $('#partsChecklist').addEventListener('change', ev => {
    const card = ev.target.closest('.part-card');
    if (!card) return;
    if (ev.target.classList.contains('part-check')) {
      card.classList.toggle('checked', ev.target.checked);
      const firstText = $('[data-field="obs"]', card);
      if (ev.target.checked && firstText && !firstText.value) {
        const part = getPartByKey(form.tipoVeiculo.value, card.dataset.partKey);
        const defect = $('[data-field="tipo"]', card)?.value || 'Outro';
        firstText.value = `${defect} em ${part?.nome || 'parte selecionada'}.`;
      }
    }
  });

  $('#btnSalvarChecklist').addEventListener('click', async ev => {
    ev.preventDefault();
    const btn = ev.currentTarget;
    btn.disabled = true;
    const before = JSON.parse(JSON.stringify(os));
    collectChecklistFromUi(os);
    logAction('checklist_os', os.id, 'SALVAR_INSPECAO_TECNICA', before, os);
    await persistDb();
    toast(`Inspeção técnica salva com ${os.inspecaoTecnica?.totalPartes || 0} parte(s) analisada(s).`);
    openOsDetails(os);
    setTimeout(() => {
      const tab = $$('.tabs-mini button').find(b => b.dataset.mini === 'checklist');
      if (tab) tab.click();
    }, 0);
  });

  $('#btnGerarServicosChecklist').addEventListener('click', async ev => {
    ev.preventDefault();
    const btn = ev.currentTarget;
    btn.disabled = true;
    const before = JSON.parse(JSON.stringify(os));
    const entrada = collectChecklistFromUi(os);
    let servicosCriados = 0;
    let pecasCriadas = 0;

    entrada.marcacoes.forEach(m => {
      const custom = String(m.servicoCustomizado || '').trim();
      const servDesc = custom || (m.servicoSelecionado && m.servicoSelecionado !== 'CUSTOM' ? m.servicoSelecionado : '');
      if (servDesc) {
        let catalogServico = db.servicos.find(s => s.descricao.toLowerCase() === servDesc.toLowerCase());
        if (!catalogServico && m.salvarCatalogo) {
          catalogServico = {
            id: uuid(),
            descricao: servDesc,
            valorPadrao: 0,
            garantiaDias: db.config.garantiaPadraoDias || 90,
            comissaoPercentual: db.config.comissaoPadrao || 0,
            ativo: true,
            criadoEm: nowIso(),
            origem: 'INSPECAO_TECNICA',
            tipoVeiculo: entrada.tipoVeiculo,
            parteKey: m.parteKey
          };
          db.servicos.push(catalogServico);
        }

        const already = (os.servicos || []).some(s => s.origemMarcacaoId === m.id && s.descricao === servDesc);
        if (!already) {
          os.servicos.push({
            id: uuid(),
            servicoId: catalogServico?.id || '',
            mecanicoId: currentUser?.id || '',
            descricao: servDesc,
            quantidade: 1,
            valorUnitario: Number(catalogServico?.valorPadrao || 0),
            comissaoPercentual: Number(catalogServico?.comissaoPercentual || db.config.comissaoPadrao || 0),
            origemMarcacaoId: m.id,
            parteVeiculo: m.area,
            defeitoEncontrado: m.tipo,
            statusExecucao: m.statusServico || 'A executar'
          });
          servicosCriados++;
        }
      }

      (m.pecasSelecionadas || []).forEach(pecaDesc => {
        const already = (os.pecas || []).some(p => p.origemMarcacaoId === m.id && p.descricao === pecaDesc);
        if (!already) {
          os.pecas.push({
            id: uuid(),
            pecaId: '',
            descricao: pecaDesc,
            quantidade: 1,
            valorUnitario: 0,
            origemMarcacaoId: m.id,
            parteVeiculo: m.area,
            defeitoEncontrado: m.tipo,
            statusCotacao: 'A cotar'
          });
          pecasCriadas++;
        }
      });
    });

    logAction('ordens_servico', os.id, 'GERAR_SERVICOS_PELA_INSPECAO', before, os);
    await persistDb();
    toast(`${servicosCriados} serviço(s) e ${pecasCriadas} peça(s) lançados na OS.`);
    openOsDetails(os);
    setTimeout(() => {
      const tab = $$('.tabs-mini button').find(b => b.dataset.mini === 'itens');
      if (tab) tab.click();
    }, 0);
  });

  $('#btnLimparMarcacoes').addEventListener('click', async ev => {
    ev.preventDefault();
    if (!confirm('Limpar toda a análise técnica desta OS?')) return;
    const before = JSON.parse(JSON.stringify(os));
    entrada.marcacoes = [];
    syncInspectionToOs(os, entrada);
    logAction('checklist_os', os.id, 'LIMPAR_INSPECAO_TECNICA', before, os);
    await persistDb();
    openOsDetails(os);
    setTimeout(() => {
      const tab = $$('.tabs-mini button').find(b => b.dataset.mini === 'checklist');
      if (tab) tab.click();
    }, 0);
  });
}

function renderMarcacoes(entrada) {
  const marcacoes = (entrada.marcacoes || []).filter(m => m.ativo !== false);
  $('#listaMarcacoes').innerHTML = marcacoes.map((m, i) => `
    <div class="defect-line">
      <div class="defect-index">${i+1}</div>
      <div>
        <b>${escapeHtml(m.area || '-')} · ${escapeHtml(m.tipo || '-')}</b>
        <p>${escapeHtml(m.obs || '')}</p>
        <span class="hint">
          ${escapeHtml(m.grupo || '')}
          ${m.pecasSelecionadas?.length ? ` · Peças: ${escapeHtml(m.pecasSelecionadas.join(', '))}` : ''}
          ${m.servicoCustomizado || m.servicoSelecionado ? ` · Serviço: ${escapeHtml(m.servicoCustomizado || m.servicoSelecionado)}` : ''}
        </span>
      </div>
      <div class="defect-actions">
        <span class="pill ${defectSeverityClass(m.gravidade)}">${escapeHtml(m.gravidade || 'Leve')}</span>
        <span class="pill">${escapeHtml(m.status || 'Pendente')}</span>
        <span class="pill">${escapeHtml(m.statusServico || 'A executar')}</span>
      </div>
    </div>`).join('') || '<p class="hint">Marque uma ou mais partes do veículo para criar a análise técnica.</p>';
}

function initSignaturePad(os) {
  const canvas = $('#signaturePad');
  if (!canvas || signatureCanvasState) return;
  const ctx = canvas.getContext('2d');
  const resize = () => {
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111827';
  };
  resize();
  let drawing = false;
  const pos = e => {
    const rect = canvas.getBoundingClientRect();
    const t = e.touches?.[0] || e;
    return { x: t.clientX - rect.left, y: t.clientY - rect.top };
  };
  const start = e => { drawing = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x,p.y); e.preventDefault(); };
  const move = e => { if (!drawing) return; const p = pos(e); ctx.lineTo(p.x,p.y); ctx.stroke(); e.preventDefault(); };
  const end = () => { drawing = false; };
  canvas.addEventListener('mousedown', start);
  canvas.addEventListener('mousemove', move);
  canvas.addEventListener('mouseup', end);
  canvas.addEventListener('mouseleave', end);
  canvas.addEventListener('touchstart', start, { passive:false });
  canvas.addEventListener('touchmove', move, { passive:false });
  canvas.addEventListener('touchend', end);
  $('#btnLimparAssinatura').addEventListener('click', () => ctx.clearRect(0,0,canvas.width,canvas.height));
  $('#btnSalvarAssinatura').addEventListener('click', async () => {
    const before = JSON.parse(JSON.stringify(os));
    os.assinaturaCliente = canvas.toDataURL('image/png');
    logAction('ordens_servico', os.id, 'ASSINATURA_CLIENTE', before, os);
    if (!await tentarConfirmarEdicao()) return;
    toast('Assinatura salva no Firestore.');
    openOsDetails(os);
  });
  signatureCanvasState = { canvas, ctx };
}

function openStatusForm(os) {
  if (!podeAlterarStatus(currentUser?.perfil)) return toast('Seu perfil não permite alterar status.');
  if (currentUser?.perfil === 'MECANICO' && ['FATURADA','CANCELADA'].includes(os.status))
    return toast('OS encerrada administrativamente: apenas gestor pode alterar esse registro.');
  const permitidos = statusPermitidos(currentUser.perfil,os.status);
  openModal(`Alterar status da OS #${os.numero}`, `
    <form id="formStatus" class="form-grid">
      <label class="full">Status
        <select name="status">
          ${Object.entries(statusLabels).filter(([key]) => !permitidos || permitidos.includes(key)).map(([key,label]) => `<option value="${key}" ${os.status === key ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
      <label class="full">Motivo/observação
        <textarea name="motivo" placeholder="Obrigatório para cancelamento e recomendado para mudanças críticas"></textarea>
      </label>
      <button class="btn primary" type="submit">Salvar status</button>
    </form>
  `, () => {
    $('#formStatus').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const novo = fd.get('status');
      const motivo = fd.get('motivo');
      if (novo === 'CANCELADA' && !motivo.trim()) return toast('Informe o motivo do cancelamento.');
      const before = JSON.parse(JSON.stringify(os));
      os.status = novo;
      os.statusMotivo = motivo;
      if (novo === 'FINALIZADA') os.dataFechamento = nowIso();
      if (novo === 'FATURADA') os.faturadoEm = nowIso();
      if (novo === 'APROVADA') os.aprovadoEm = nowIso();
      logAction('ordens_servico', os.id, 'ALTERAR_STATUS', before, os);
      await confirmarEFechar('Status alterado no Firestore.');
    });
  });
}

async function gerarGarantia(os, openAfter = true) {
  const before = JSON.parse(JSON.stringify(os));
  const dias = Math.max(...(os.servicos || []).map(s => number(getServico(s.servicoId)?.garantiaDias || db.config.garantiaPadraoDias)), db.config.garantiaPadraoDias);
  const inicio = new Date();
  const fim = new Date();
  fim.setDate(fim.getDate() + dias);
  os.garantia = {
    id: uuid(),
    emitidaEm: nowIso(),
    validadeInicio: inicio.toISOString().slice(0,10),
    validadeFim: fim.toISOString().slice(0,10),
    dias,
    termo: termoGarantiaTexto(os, dias, fim)
  };
  logAction('garantias', os.id, 'EMITIR_TERMO', before, os);
  if (!await tentarConfirmarEdicao()) return false;
  toast('Termo de garantia gerado no Firestore.');
  if (openAfter) {
    openModal(`Garantia OS #${os.numero}`, garantiaHtml(os), () => {});
  }
  return true;
}

function termoGarantiaTexto(os, dias, fim) {
  const c = getCliente(os.clienteId);
  const v = getVeiculo(os.veiculoId);
  return `A ${db.config.nomeFantasia} concede garantia dos serviços executados na OS #${os.numero} pelo prazo de ${dias} dias, com validade até ${fim.toLocaleDateString('pt-BR')}. A garantia cobre exclusivamente defeitos relacionados à execução dos serviços descritos nesta ordem de serviço. A garantia não cobre mau uso, colisões, alterações por terceiros, falta de manutenção preventiva, uso de peças fornecidas pelo cliente sem validação técnica ou defeitos não relacionados aos serviços executados. Cliente: ${c?.nome || ''}. Veículo: ${v?.marca || ''} ${v?.modelo || ''}, placa ${v?.placa || ''}.`;
}

function garantiaHtml(os) {
  return `<div class="notice"><b>Validade:</b> ${formatDateShort(os.garantia.validadeInicio)} até ${formatDateShort(os.garantia.validadeFim)}</div>
    <p style="line-height:1.7">${escapeHtml(os.garantia.termo)}</p>
    <button class="btn" onclick="window.print()">Imprimir termo</button>`;
}

function gerarPdfOs(os) {
  const c = getCliente(os.clienteId);
  const v = getVeiculo(os.veiculoId);
  const totals = calcOs(os);
  const servRows = (os.servicos || []).map(s => `<tr><td>Serviço</td><td>${escapeHtml(s.descricao)}</td><td>${number(s.quantidade)}</td><td>${money(s.valorUnitario)}</td><td>${money(number(s.quantidade)*number(s.valorUnitario))}</td></tr>`).join('');
  const pecaRows = (os.pecas || []).map(p => `<tr><td>Peça</td><td>${escapeHtml(p.descricao)}</td><td>${number(p.quantidade)}</td><td>${money(p.valorUnitario)}</td><td>${money(number(p.quantidade)*number(p.valorUnitario))}</td></tr>`).join('');
  const marks = os.checklist?.entrada?.marcacoes || [];
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>OS ${os.numero}</title><style>${document.querySelector('style')?.innerHTML || ''} body{background:#fff}.print-doc table{width:100%;border-collapse:collapse}.print-doc th,.print-doc td{padding:8px;border:1px solid #ddd;text-align:left}.sign{height:70px;border-bottom:1px solid #000;width:300px}</style></head>
  <body><div class="print-doc">
    <h1>${escapeHtml(db.config.nomeFantasia)} - Ordem de Serviço #${os.numero}</h1>
    <p>${escapeHtml(db.config.endereco || '')} · ${escapeHtml(db.config.telefone || '')} · ${escapeHtml(db.config.email || '')}</p>
    <hr>
    <h2>Cliente e veículo</h2>
    <p><b>Cliente:</b> ${escapeHtml(c?.nome)} · <b>Telefone:</b> ${escapeHtml(c?.telefone || '')}</p>
    <p><b>Veículo:</b> ${escapeHtml(buildVehicleName(v))} · <b>Placa:</b> ${escapeHtml(v?.placa || '')} · <b>KM:</b> ${number(os.kmEntrada)}</p>
    <p><b>Status:</b> ${statusLabels[os.status]} · <b>Abertura:</b> ${formatDate(os.dataAbertura)}</p>
    <h2>Relato e diagnóstico</h2>
    <p><b>Reclamação:</b> ${escapeHtml(os.reclamacao || '-')}</p>
    <p><b>Diagnóstico:</b> ${escapeHtml(os.diagnostico || '-')}</p>
    <h2>Serviços e peças</h2>
    <table><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd</th><th>Unitário</th><th>Total</th></tr></thead><tbody>${servRows}${pecaRows}</tbody><tfoot><tr><th colspan="4">Total</th><th>${money(totals.total)}</th></tr></tfoot></table>
    <h2>Checklist</h2>
    <p><b>Combustível:</b> ${os.checklist?.entrada?.combustivel ?? '-'}% · <b>Estepe:</b> ${os.checklist?.entrada?.estepe ? 'Sim' : 'Não'} · <b>Macaco:</b> ${os.checklist?.entrada?.macaco ? 'Sim' : 'Não'} · <b>Chave de roda:</b> ${os.checklist?.entrada?.chaveRoda ? 'Sim' : 'Não'}</p>
    <p><b>Observações:</b> ${escapeHtml(os.checklist?.entrada?.observacoes || '-')}</p>
    <ul>${marks.map((m,i) => `<li>${i+1}. ${escapeHtml(m.area || '-')} · ${escapeHtml(m.tipo)} · ${escapeHtml(m.gravidade || 'Leve')} · ${escapeHtml(m.status || 'Pendente')} - ${escapeHtml(m.obs || '')}</li>`).join('')}</ul>
    ${os.garantia ? `<h2>Garantia</h2><p>${escapeHtml(os.garantia.termo)}</p>` : ''}
    ${os.assinaturaCliente ? `<h2>Assinatura digital</h2><img src="${os.assinaturaCliente}" style="max-width:300px;border:1px solid #ccc">` : '<br><br><div class="sign"></div><p>Assinatura do cliente</p>'}
  </div><script>window.onload=()=>window.print();<\/script></body></html>`;
  const w = window.open('', '_blank');
  w.document.write(html);
  w.document.close();
  logAction('ordens_servico', os.id, 'GERAR_PDF', null, { numero: os.numero });
}

function renderClientes() {
  const filtro = ($('#filtroCliente').value || '').toLowerCase();
  const rows = db.clientes.filter(c => !filtro || [c.nome,c.cpfCnpj,c.telefone,c.email].some(x => String(x||'').toLowerCase().includes(filtro))).map(c => `
    <tr>
      <td>${escapeHtml(c.nome)}</td><td>${c.tipoPessoa}</td><td>${maskDoc(c.cpfCnpj)}</td><td>${escapeHtml(c.telefone || '')}</td><td>${escapeHtml(c.email || '')}</td>
      <td>${c.consentimentoLgpd ? 'Sim' : 'Não'}</td>
      <td class="actions"><button class="btn small" data-edit-cliente="${c.id}">Editar</button><button class="btn small danger" data-del-cliente="${c.id}">Excluir</button></td>
    </tr>`).join('');
  $('#listaClientes').innerHTML = `<table><thead><tr><th>Nome</th><th>Tipo</th><th>CPF/CNPJ</th><th>Telefone</th><th>E-mail</th><th>LGPD</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table>`;
  $$('[data-edit-cliente]').forEach(b => b.addEventListener('click', () => openClienteForm(db.clientes.find(c=>c.id===b.dataset.editCliente))));
  $$('[data-del-cliente]').forEach(b => b.addEventListener('click', () => deleteEntity('clientes', b.dataset.delCliente, renderClientes)));
}

function openClienteForm(c = null) {
  openModal(c ? 'Editar cliente' : 'Novo cliente', `
    <form id="formCliente" class="form-grid">
      <label>Tipo pessoa<select name="tipoPessoa"><option value="F" ${c?.tipoPessoa==='F'?'selected':''}>Física</option><option value="J" ${c?.tipoPessoa==='J'?'selected':''}>Jurídica</option></select></label>
      <label>CPF/CNPJ<input name="cpfCnpj" value="${escapeHtml(c?.cpfCnpj || '')}"></label>
      <label class="full">Nome/Razão social<input name="nome" required value="${escapeHtml(c?.nome || '')}"></label>
      <label>Telefone<input name="telefone" value="${escapeHtml(c?.telefone || '')}"></label>
      <label>WhatsApp<input name="whatsapp" value="${escapeHtml(c?.whatsapp || '')}"></label>
      <label>E-mail<input name="email" type="email" value="${escapeHtml(c?.email || '')}"></label>
      <label class="full">Endereço<input name="endereco" value="${escapeHtml(c?.endereco || '')}"></label>
      <label class="full"><input type="checkbox" name="consentimentoLgpd" ${c?.consentimentoLgpd ? 'checked' : ''}> Cliente autorizou armazenamento dos dados e contato</label>
      <button class="btn primary" type="submit">Salvar</button>
    </form>`, () => {
    $('#formCliente').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const obj = {
        tipoPessoa: fd.get('tipoPessoa'),
        cpfCnpj: onlyDigits(fd.get('cpfCnpj')),
        nome: fd.get('nome'),
        telefone: fd.get('telefone'),
        whatsapp: fd.get('whatsapp'),
        email: fd.get('email'),
        endereco: fd.get('endereco'),
        consentimentoLgpd: fd.get('consentimentoLgpd') === 'on'
      };
      if (c) {
        const before = JSON.parse(JSON.stringify(c));
        Object.assign(c, obj);
        logAction('clientes', c.id, 'ALTERAR', before, c);
      } else {
        obj.id = uuid(); obj.criadoEm = nowIso();
        db.clientes.push(obj);
        logAction('clientes', obj.id, 'CRIAR', null, obj);
      }
      await confirmarEFechar('Cliente salvo.');
    });
  });
}

function renderVeiculos() {
  renderVehicleLookup();
  const filtro = ($('#filtroVeiculo').value || '').toLowerCase();
  const rows = db.veiculos.filter(v => {
    const c = getCliente(v.clienteId);
    return !filtro || [v.placa,v.marca,v.modelo,c?.nome,v.chassi,v.renavam,v.anoModelo,v.anoFabricacao].some(x => String(x||'').toLowerCase().includes(filtro));
  }).map(v => {
    const c = getCliente(v.clienteId);
    return `<tr><td><b>${escapeHtml(v.placa || '-')}</b></td><td>${escapeHtml(buildVehicleName(v))}</td><td>${escapeHtml(VEHICLE_TYPE_LABELS[v.tipoVeiculo || inferVehicleType(v)] || '-')}</td><td>${escapeHtml(v.cor || '')}</td><td>${escapeHtml(c?.nome || '')}</td><td>${number(v.kmAtual)}</td><td>${escapeHtml(v.origemDados || 'MANUAL')}</td><td class="actions"><button class="btn small" data-edit-veiculo="${v.id}">Editar</button><button class="btn small danger" data-del-veiculo="${v.id}">Excluir</button></td></tr>`;
  }).join('');
  $('#listaVeiculos').innerHTML = `<table><thead><tr><th>Placa</th><th>Marca / modelo / ano</th><th>Tipo</th><th>Cor</th><th>Cliente</th><th>KM</th><th>Origem</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table>`;
  $$('[data-edit-veiculo]').forEach(b => b.addEventListener('click', () => openVeiculoForm(db.veiculos.find(v=>v.id===b.dataset.editVeiculo))));
  $$('[data-del-veiculo]').forEach(b => b.addEventListener('click', () => deleteEntity('veiculos', b.dataset.delVeiculo, renderVeiculos)));
}


function renderVehicleLookup() {
  const form = $('#formIdentificaVeiculo');
  if (!form || form.dataset.bound === '1') {
    if (form) updateVehicleLookupPreview(form);
    return;
  }

  form.dataset.bound = '1';
  form.tipoVeiculo.innerHTML = vehicleTypeOptions(form.tipoVeiculo.value || 'AUTOMOVEL');
  updateVehicleLookupMarcas(form);

  form.tipoVeiculo.addEventListener('change', () => {
    updateVehicleLookupMarcas(form);
    updateVehicleLookupPreview(form);
  });
  form.marca.addEventListener('change', () => {
    updateVehicleLookupModelos(form);
    updateVehicleLookupPreview(form);
  });
  form.modelo.addEventListener('change', () => {
    updateVehicleLookupAnos(form);
    updateVehicleLookupPreview(form);
  });
  form.anoModelo.addEventListener('change', () => updateVehicleLookupPreview(form));
  ['placa','cor','kmAtual'].forEach(name => form[name].addEventListener('input', () => updateVehicleLookupPreview(form)));

  $('#btnUsarIdentificacaoVeiculo').addEventListener('click', () => {
    const item = getCatalogItem(form.modelo.value);
    openVeiculoForm(null, {
      placa: form.placa.value,
      tipoVeiculo: form.tipoVeiculo.value,
      marca: item?.marca || form.marca.value,
      modelo: item?.modelo || '',
      anoFabricacao: Number(form.anoModelo.value || 0),
      anoModelo: Number(form.anoModelo.value || 0),
      cor: form.cor.value,
      combustivel: item?.combustiveis?.[0] || 'Flex',
      kmAtual: Number(form.kmAtual.value || 0),
      catalogoId: item?.id || '',
      origemDados: 'CATALOGO_LOCAL'
    });
  });

  updateVehicleLookupPreview(form);
}

function updateVehicleLookupMarcas(form) {
  const marcas = getCatalogMarcas(form.tipoVeiculo.value);
  form.marca.innerHTML = marcas.map(m => `<option>${escapeHtml(m)}</option>`).join('');
  updateVehicleLookupModelos(form);
}

function updateVehicleLookupModelos(form) {
  const modelos = getCatalogModelos(form.marca.value, form.tipoVeiculo.value);
  form.modelo.innerHTML = modelos.map(m => `<option value="${m.id}">${escapeHtml(m.modelo)} · ${escapeHtml(m.carroceria || VEHICLE_TYPE_LABELS[inferVehicleType(m)] || '')}</option>`).join('');
  updateVehicleLookupAnos(form);
}

function updateVehicleLookupAnos(form) {
  const item = getCatalogItem(form.modelo.value);
  const anos = item?.anos?.length ? item.anos : years(2000, 2026);
  form.anoModelo.innerHTML = anos.map(a => `<option>${a}</option>`).join('');
}

function updateVehicleLookupPreview(form) {
  const item = getCatalogItem(form.modelo.value);
  const placa = String(form.placa.value || '').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const ano = form.anoModelo.value || '';
  const tipo = form.tipoVeiculo?.value || inferVehicleType(item);
  const nome = item ? `${item.marca} ${item.modelo} ${ano}` : 'Selecione marca/modelo';
  $('#vehicleLookupPreview').innerHTML = `
    <div class="vehicle-preview vehicle-preview-pro">
      <div class="vehicle-preview-media">
        <img src="${vehicleAsset(tipo)}" alt="${escapeHtml(vehicleAssetAlt(tipo))}" loading="lazy">
      </div>
      <div class="vehicle-preview-info">
        <div><span class="hint">Identificação</span><strong>${escapeHtml(nome)}</strong></div>
        <div><span class="hint">Tipo</span><strong>${escapeHtml(VEHICLE_TYPE_LABELS[tipo] || '-')}</strong></div>
        <div><span class="hint">Placa</span><strong>${escapeHtml(placa || '-')}</strong></div>
        <div><span class="hint">Combustível base</span><strong>${escapeHtml(item?.combustiveis?.join(' / ') || '-')}</strong></div>
        <div><span class="hint">Carroceria</span><strong>${escapeHtml(item?.carroceria || '-')}</strong></div>
      </div>
    </div>`;
}



function openVeiculoForm(v = null, prefill = null) {
  const data = { ...(prefill || {}), ...(v || {}) };
  const opts = db.clientes.map(c => `<option value="${c.id}" ${data?.clienteId===c.id?'selected':''}>${escapeHtml(c.nome)}</option>`).join('');
  const selectedTipo = data.tipoVeiculo || inferVehicleType(data);
  const marcas = getCatalogMarcas(selectedTipo);
  const selectedMarca = data.marca || marcas[0] || '';
  const modelos = getCatalogModelos(selectedMarca, selectedTipo);
  const selectedCatalogId = data.catalogoId || modelos.find(m => m.modelo === data.modelo)?.id || modelos[0]?.id || '';
  const selectedCatalog = getCatalogItem(selectedCatalogId);
  const anos = selectedCatalog?.anos?.length ? selectedCatalog.anos : years(2000, 2026);

  openModal(v ? 'Editar veículo' : 'Novo veículo', `
    <form id="formVeiculo" class="form-grid">
      <label class="full">Cliente<select name="clienteId" required>${opts}</select></label>
      <label>Tipo de veículo
        <select name="tipoVeiculo">${vehicleTypeOptions(selectedTipo)}</select>
      </label>
      <label>Placa<input name="placa" maxlength="8" value="${escapeHtml(data?.placa || '')}"></label>
      <label>Renavam<input name="renavam" value="${escapeHtml(data?.renavam || '')}"></label>
      <label class="full">Chassi<input name="chassi" value="${escapeHtml(data?.chassi || '')}"></label>

      <label>Marca
        <select name="marcaCatalogo">${marcas.map(m => `<option ${m === selectedMarca ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}</select>
      </label>
      <label>Modelo
        <select name="catalogoId">${modelos.map(m => `<option value="${m.id}" ${m.id === selectedCatalogId ? 'selected' : ''}>${escapeHtml(m.modelo)} · ${escapeHtml(m.carroceria || '')}</option>`).join('')}</select>
      </label>
      <label>Ano fabricação
        <input name="anoFabricacao" type="number" value="${data?.anoFabricacao || data?.anoModelo || ''}">
      </label>
      <label>Ano modelo
        <select name="anoModelo">${anos.map(a => `<option ${Number(data?.anoModelo || data?.anoFabricacao || anos[0]) === Number(a) ? 'selected' : ''}>${a}</option>`).join('')}</select>
      </label>
      <label>Marca manual / ajuste
        <input name="marca" value="${escapeHtml(data?.marca || selectedCatalog?.marca || '')}">
      </label>
      <label>Modelo manual / ajuste
        <input name="modelo" value="${escapeHtml(data?.modelo || selectedCatalog?.modelo || '')}">
      </label>
      <label>Cor<input name="cor" value="${escapeHtml(data?.cor || '')}"></label>
      <label>Combustível<input name="combustivel" value="${escapeHtml(data?.combustivel || selectedCatalog?.combustiveis?.[0] || '')}"></label>
      <label>KM atual<input name="kmAtual" type="number" value="${data?.kmAtual || ''}"></label>
      <label class="full">Prévia do veículo
        <div id="formVeiculoPreview" class="notice"></div>
      </label>
      <button class="btn primary" type="submit">Salvar</button>
    </form>`, () => {
    const form = $('#formVeiculo');

    function syncCatalogFields() {
      const item = getCatalogItem(form.catalogoId.value);
      if (!item) return;
      form.marca.value = item.marca;
      form.modelo.value = item.modelo;
      if (!form.combustivel.value) form.combustivel.value = item.combustiveis?.[0] || '';
      $('#formVeiculoPreview').innerHTML = `<b>${escapeHtml(item.marca)} ${escapeHtml(item.modelo)} ${escapeHtml(form.anoModelo.value || '')}</b> · ${escapeHtml(VEHICLE_TYPE_LABELS[form.tipoVeiculo.value] || '')} · ${escapeHtml(item.carroceria || '-')} · ${escapeHtml(item.combustiveis?.join(' / ') || '-')}`;
    }

    function reloadMarcas() {
      const marcas = getCatalogMarcas(form.tipoVeiculo.value);
      form.marcaCatalogo.innerHTML = marcas.map(m => `<option>${escapeHtml(m)}</option>`).join('');
      reloadModelos();
    }

    function reloadModelos() {
      const modelos = getCatalogModelos(form.marcaCatalogo.value, form.tipoVeiculo.value);
      form.catalogoId.innerHTML = modelos.map(m => `<option value="${m.id}">${escapeHtml(m.modelo)} · ${escapeHtml(m.carroceria || '')}</option>`).join('');
      reloadAnos();
      syncCatalogFields();
    }

    function reloadAnos() {
      const item = getCatalogItem(form.catalogoId.value);
      const anos = item?.anos?.length ? item.anos : years(2000, 2026);
      const current = form.anoModelo.value;
      form.anoModelo.innerHTML = anos.map(a => `<option ${String(current || data?.anoModelo || data?.anoFabricacao || anos[0]) === String(a) ? 'selected' : ''}>${a}</option>`).join('');
    }

    form.tipoVeiculo.addEventListener('change', reloadMarcas);
    form.marcaCatalogo.addEventListener('change', reloadModelos);
    form.catalogoId.addEventListener('change', () => { reloadAnos(); syncCatalogFields(); });
    form.anoModelo.addEventListener('change', syncCatalogFields);
    syncCatalogFields();

    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const cat = getCatalogItem(fd.get('catalogoId'));
      const obj = {
        clienteId: fd.get('clienteId'),
        tipoVeiculo: fd.get('tipoVeiculo') || inferVehicleType(cat),
        placa: String(fd.get('placa') || '').toUpperCase().replace(/[^A-Z0-9]/g,''),
        renavam: onlyDigits(fd.get('renavam')),
        chassi: String(fd.get('chassi') || '').toUpperCase(),
        catalogoId: fd.get('catalogoId') || '',
        marca: fd.get('marca') || cat?.marca || '',
        modelo: fd.get('modelo') || cat?.modelo || '',
        anoFabricacao: Number(fd.get('anoFabricacao') || fd.get('anoModelo') || 0),
        anoModelo: Number(fd.get('anoModelo') || 0),
        cor: fd.get('cor'),
        combustivel: fd.get('combustivel'),
        kmAtual: Number(fd.get('kmAtual') || 0),
        origemDados: cat ? 'CATALOGO_LOCAL' : 'MANUAL'
      };
      const identificacao = validarIdentificacaoVeicular(obj);
      if (identificacao.erros.length) return toast(identificacao.erros.join(' | '));
      obj.placa = identificacao.placa;
      obj.chassi = identificacao.chassi;
      obj.renavam = identificacao.renavam;
      if (v) {
        const before = JSON.parse(JSON.stringify(v));
        Object.assign(v, obj);
        logAction('veiculos', v.id, 'ALTERAR', before, v);
      } else {
        obj.id = uuid(); obj.criadoEm = nowIso();
        db.veiculos.push(obj);
        logAction('veiculos', obj.id, 'CRIAR', null, obj);
      }
      await confirmarEFechar('Veículo salvo.');
    });
  });
}


function renderServicos() {
  const filtro = ($('#filtroServico').value || '').toLowerCase();
  const rows = db.servicos.filter(s => !filtro || s.descricao.toLowerCase().includes(filtro)).map(s => `
    <tr><td>${escapeHtml(s.descricao)}</td><td>${money(s.valorPadrao)}</td><td>${s.garantiaDias} dias</td><td>${number(s.comissaoPercentual)}%</td><td>${s.ativo?'Ativo':'Inativo'}</td><td class="actions"><button class="btn small" data-edit-servico="${s.id}">Editar</button><button class="btn small danger" data-del-servico="${s.id}">Excluir</button></td></tr>`).join('');
  $('#listaServicos').innerHTML = `<table><thead><tr><th>Descrição</th><th>Valor</th><th>Garantia</th><th>Comissão</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table>`;
  $$('[data-edit-servico]').forEach(b => b.addEventListener('click', () => openServicoForm(db.servicos.find(s=>s.id===b.dataset.editServico))));
  $$('[data-del-servico]').forEach(b => b.addEventListener('click', () => deleteEntity('servicos', b.dataset.delServico, renderServicos)));
}

function openServicoForm(s = null) {
  openModal(s ? 'Editar serviço' : 'Novo serviço', `
    <form id="formServico" class="form-grid">
      <label class="full">Descrição<input name="descricao" required value="${escapeHtml(s?.descricao || '')}"></label>
      <label>Valor padrão<input name="valorPadrao" type="number" step="0.01" min="0" value="${s?.valorPadrao || 0}"></label>
      <label>Garantia dias<input name="garantiaDias" type="number" min="0" value="${s?.garantiaDias || db.config.garantiaPadraoDias}"></label>
      <label>Comissão %<input name="comissaoPercentual" type="number" step="0.01" min="0" value="${s?.comissaoPercentual ?? db.config.comissaoPadrao}"></label>
      <label><input type="checkbox" name="ativo" ${s?.ativo !== false ? 'checked' : ''}> Ativo</label>
      <button class="btn primary" type="submit">Salvar</button>
    </form>`, () => {
    $('#formServico').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const obj = { descricao: fd.get('descricao'), valorPadrao: Number(fd.get('valorPadrao')||0), garantiaDias: Number(fd.get('garantiaDias')||0), comissaoPercentual: Number(fd.get('comissaoPercentual')||0), ativo: fd.get('ativo') === 'on' };
      if (s) { const before = JSON.parse(JSON.stringify(s)); Object.assign(s,obj); logAction('servicos',s.id,'ALTERAR',before,s); }
      else { obj.id=uuid(); db.servicos.push(obj); logAction('servicos',obj.id,'CRIAR',null,obj); }
      await confirmarEFechar('Serviço salvo.');
    });
  });
}

function renderPecas() {
  const filtro = ($('#filtroPeca').value || '').toLowerCase();
  const rows = db.pecas.filter(p => !filtro || [p.descricao,p.sku].some(x => String(x||'').toLowerCase().includes(filtro))).map(p => `
    <tr><td>${escapeHtml(p.sku || '')}</td><td>${escapeHtml(p.descricao)}</td><td>${money(p.custo)}</td><td>${money(p.precoVenda)}</td><td>${number(p.estoqueAtual)}</td><td>${number(p.estoqueMinimo)}</td><td>${number(p.estoqueAtual)<=number(p.estoqueMinimo)?'<span class="pill CANCELADA">Baixo</span>':'<span class="pill APROVADA">OK</span>'}</td><td class="actions"><button class="btn small" data-edit-peca="${p.id}">Editar</button><button class="btn small danger" data-del-peca="${p.id}">Excluir</button></td></tr>`).join('');
  $('#listaPecas').innerHTML = `<table><thead><tr><th>SKU</th><th>Descrição</th><th>Custo</th><th>Venda</th><th>Estoque</th><th>Mínimo</th><th>Alerta</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table>`;
  $$('[data-edit-peca]').forEach(b => b.addEventListener('click', () => openPecaForm(db.pecas.find(p=>p.id===b.dataset.editPeca))));
  $$('[data-del-peca]').forEach(b => b.addEventListener('click', () => deleteEntity('pecas', b.dataset.delPeca, renderPecas)));
}

function openPecaForm(p = null) {
  openModal(p ? 'Editar peça' : 'Nova peça', `
    <form id="formPeca" class="form-grid">
      <label>SKU<input name="sku" value="${escapeHtml(p?.sku || '')}"></label>
      <label class="full">Descrição<input name="descricao" required value="${escapeHtml(p?.descricao || '')}"></label>
      <label>Custo<input name="custo" type="number" step="0.01" min="0" value="${p?.custo || 0}"></label>
      <label>Preço venda<input name="precoVenda" type="number" step="0.01" min="0" value="${p?.precoVenda || 0}"></label>
      <label>Estoque atual<input name="estoqueAtual" type="number" step="0.001" value="${p?.estoqueAtual || 0}"></label>
      <label>Estoque mínimo<input name="estoqueMinimo" type="number" step="0.001" value="${p?.estoqueMinimo || 0}"></label>
      <label><input type="checkbox" name="ativo" ${p?.ativo !== false ? 'checked' : ''}> Ativo</label>
      <button class="btn primary" type="submit">Salvar</button>
    </form>`, () => {
    $('#formPeca').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const obj = { sku: fd.get('sku'), descricao: fd.get('descricao'), custo: Number(fd.get('custo')||0), precoVenda: Number(fd.get('precoVenda')||0), estoqueAtual: Number(fd.get('estoqueAtual')||0), estoqueMinimo: Number(fd.get('estoqueMinimo')||0), ativo: fd.get('ativo') === 'on' };
      if (p) { const before = JSON.parse(JSON.stringify(p)); Object.assign(p,obj); logAction('pecas',p.id,'ALTERAR',before,p); }
      else { obj.id=uuid(); db.pecas.push(obj); logAction('pecas',obj.id,'CRIAR',null,obj); }
      await confirmarEFechar('Peça salva.');
    });
  });
}

async function renderUsuarios() {
  const table = $('#listaUsuarios');
  const button = $('#btnNovoUsuario');
  table.innerHTML = '<p class="hint">Consultando usuários autorizados no Firebase...</p>';
  button.disabled = true;
  try {
    const membros = await listMembros();
    button.disabled = false;
    const filtro = ($('#filtroUsuario').value || '').toLowerCase();
    const rows = membros.filter(u => !filtro || [u.nome,u.email,u.perfil].some(v => String(v||'').toLowerCase().includes(filtro))).map(u => `
      <tr><td>${escapeHtml(u.nome||'-')}</td><td>${escapeHtml(u.email||'-')}</td><td>${escapeHtml(u.perfil||'-')}</td><td>${u.ativo?'Ativo':'Bloqueado'}</td><td>${formatDateShort(u.criadoEm)}</td>
      <td class="actions">${u.perfil==='ADMIN'?'Administrador':`<button class="btn small" data-member-id="${escapeHtml(u.uid)}" data-member-active="${u.ativo?'1':'0'}">${u.ativo?'Bloquear':'Reativar'}</button>`}</td></tr>`).join('');
    table.innerHTML = '<p class="hint">Os acessos são gerenciados pelo Firebase Authentication. O perfil e o bloqueio são controlados pela oficina. As senhas não são armazenadas no Firestore.</p><table><thead><tr><th>Nome</th><th>E-mail/login</th><th>Perfil</th><th>Status</th><th>Cadastrado em</th><th>Ações</th></tr></thead><tbody>'+
      (rows||'<tr><td colspan="6">Nenhum funcionário cadastrado ou encontrado.</td></tr>')+'</tbody></table>';
    $$('[data-member-id]',table).forEach(el=>el.addEventListener('click',async()=>{
      if(!confirm('Confirma alteração do acesso deste funcionário?'))return;
      el.disabled=true;
      try{await alterarStatusMembro(el.dataset.memberId,el.dataset.memberActive!=='1');await renderUsuarios();toast('Permissão atualizada.');}
      catch(err){toast(err.message);el.disabled=false;}
    }));
  } catch(err) {
    table.replaceChildren();
    const help=document.createElement('p');
    help.className='hint';
    help.textContent='Cadastro automático ainda não autorizado: '+(err.message||'Verifique as regras de membros no Firestore.');
    table.append(help);
  }
}

function openUsuarioForm() {
  openModal('Cadastrar funcionário no Firebase', `
    <form id="formUsuarioFirebase" class="form-grid">
      <label>Nome completo<input name="nome" autocomplete="name" required minlength="2"></label>
      <label>E-mail (será o login)<input name="email" type="email" autocomplete="off" required></label>
      <label>Perfil<select name="perfil">
        ${Object.entries(membrosRoles()).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}
      </select></label>
      <p class="hint full">A senha inicial forte será criada automaticamente. O funcionário deverá verificar seu e-mail. Não é possível criar outro administrador por esta tela.</p>
      <button class="btn primary" type="submit">Criar login e gerar senha</button>
    </form>`,()=>{
    const form=$('#formUsuarioFirebase');
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const submit=form.querySelector('button[type="submit"]');
      submit.disabled=true;
      const fd=new FormData(form);
      try{
        const created=await cadastrarMembro({
          nome:fd.get('nome'),email:fd.get('email'),perfil:fd.get('perfil')
        });
        form.replaceChildren();
        const explanation=document.createElement('p');
        explanation.textContent='Conta criada no Authentication e vinculada à oficina. Copie a senha inicial agora: ela não ficará armazenada no sistema.';
        const email=document.createElement('p');
        const strong=document.createElement('strong');strong.textContent='Login: '+created.email;
        email.append(strong);
        const password=document.createElement('input');
        password.readOnly=true;password.value=created.senhaInicial;
        password.setAttribute('aria-label','Senha inicial do novo usuário');
        const copy=document.createElement('button');copy.className='btn';copy.type='button';copy.textContent='Copiar login e senha';
        copy.addEventListener('click',()=>{
          const value='Login: '+created.email+'\nSenha inicial: '+created.senhaInicial;
          if(navigator.clipboard?.writeText)navigator.clipboard.writeText(value).then(()=>toast('Dados copiados. Envie em canal privado.')).catch(()=>toast('Selecione a senha e copie manualmente.'));
          else{password.select();document.execCommand('copy');toast('Copie os dados de acesso.');}
        });
        const verification=document.createElement('p');
        verification.className='hint';
        verification.textContent=created.emailEnviado?'Mensagem de verificação enviada ao endereço informado.':'A conta foi criada, mas o envio do e-mail de verificação falhou. Oriente o usuário a verificar o endereço antes de acessar.';
        form.append(explanation,email,password,copy,verification);
        renderUsuarios();
      }catch(err){toast(err.message||'Falha ao cadastrar usuário.');submit.disabled=false;}
    });
  });
}

function renderComissoes() {
  fillMesComissao();
  const mesFiltro = $('#filtroMesComissao').value || new Date().toISOString().slice(0,7);
  const linhas = [];
  db.ordens.forEach(os => {
    if (!['FINALIZADA','FATURADA'].includes(os.status)) return;
    const dataBase = (os.faturadoEm || os.dataFechamento || os.dataAbertura || '').slice(0,7);
    if (dataBase !== mesFiltro) return;
    (os.servicos || []).forEach(s => {
      const bruto = number(s.quantidade) * number(s.valorUnitario);
      const valor = bruto * number(s.comissaoPercentual) / 100;
      linhas.push({ os: os.numero, mecanico: getUser(s.mecanicoId)?.nome || '-', servico: s.descricao, bruto, percentual: number(s.comissaoPercentual), valor });
    });
  });
  const total = linhas.reduce((a,l)=>a+l.valor,0);
  const rows = linhas.map(l => `<tr><td>#${l.os}</td><td>${escapeHtml(l.mecanico)}</td><td>${escapeHtml(l.servico)}</td><td>${money(l.bruto)}</td><td>${l.percentual}%</td><td>${money(l.valor)}</td></tr>`).join('');
  $('#relatorioComissoes').innerHTML = `<table><thead><tr><th>OS</th><th>Mecânico</th><th>Serviço</th><th>Base</th><th>%</th><th>Comissão</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th colspan="5">Total</th><th>${money(total)}</th></tr></tfoot></table>`;
}

function fillMesComissao() {
  const sel = $('#filtroMesComissao');
  if (sel.options.length) return;
  const months = new Set([new Date().toISOString().slice(0,7)]);
  db.ordens.forEach(o => months.add((o.faturadoEm || o.dataFechamento || o.dataAbertura || '').slice(0,7)));
  sel.innerHTML = Array.from(months).filter(Boolean).sort().reverse().map(m => `<option value="${m}">${m.split('-').reverse().join('/')}</option>`).join('');
}

function exportComissoesCsv() {
  const table = $('#relatorioComissoes table');
  if (!table) return;
  const rows = $$('tr', table).map(tr => $$('th,td', tr).map(td => `"${td.textContent.replace(/"/g,'""')}"`).join(';')).join('\n');
  downloadText('comissoes.csv', rows, 'text/csv;charset=utf-8');
}


function getDeviceId() {
  const key = `${STORAGE_KEY}_device_id`;
  let id = localStorage.getItem(key);
  if (!id) {
    id = `web-${uuid()}`;
    localStorage.setItem(key, id);
  }
  return id;
}

function renderLicencaStatus() {
  const el = $('#licencaStatusBox');
  if (!el || !db?.config) return;
  const status = db.config.licencaStatus || 'DEMO';
  const cls = status === 'ATIVA' ? 'success' : (status === 'BLOQUEADA' || status === 'EXPIRADA' ? 'danger' : 'warning');
  el.innerHTML = `
    <div class="license-status ${cls}">
      <strong>Status: ${escapeHtml(status)}</strong>
      <span>Tenant: <code>${escapeHtml(db.config.licencaTenant || 'oficina_demo')}</code></span>
      <span>Dispositivo: <code>${escapeHtml(db.config.licencaDeviceId || getDeviceId())}</code></span>
      <span>Válida até: ${escapeHtml(db.config.licencaValidaAte || '-')}</span>
      <span>Última validação: ${db.config.licencaUltimaValidacao ? formatDate(db.config.licencaUltimaValidacao) : '-'}</span>
    </div>`;
}

async function validarLicencaProduto() {
  const form = $('#formLicenca');
  if (!form) return;
  const fd = new FormData(form);
  const apiUrl = String(fd.get('licencaApiUrl') || '').trim().replace(/\/$/, '');
  const chave = String(fd.get('licencaChave') || '').trim();
  const tenant = String(fd.get('licencaTenant') || 'oficina_demo').trim();
  const deviceId = String(fd.get('licencaDeviceId') || getDeviceId()).trim();

  if (!apiUrl) return toast('Informe a URL da API de licenciamento.');
  if (!chave) return toast('Informe a chave de licença.');

  try {
    const resp = await fetch(`${apiUrl}/api/v1/licenciamento/validar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        produto: 'GESTAO_OFICINAS_PRO',
        chave,
        tenant,
        deviceId,
        cnpj: db.config.cnpj || '',
        origem: 'PWA'
      })
    });

    const result = await resp.json().catch(() => ({}));
    if (!resp.ok || result.valida === false) {
      db.config.licencaStatus = result.status || 'BLOQUEADA';
      db.config.licencaUltimaValidacao = nowIso();
      await saveDb();
      renderLicencaStatus();
      return toast(result.mensagem || 'Licença inválida ou bloqueada.');
    }

    db.config = {
      ...db.config,
      licencaChave: chave,
      licencaApiUrl: apiUrl,
      licencaTenant: tenant,
      licencaDeviceId: deviceId,
      licencaStatus: result.status || 'ATIVA',
      licencaValidaAte: result.validaAte || '',
      licencaUltimaValidacao: nowIso()
    };
    await saveDb();
    logAction('licenciamento', null, 'VALIDAR_LICENCA', null, { status: db.config.licencaStatus, tenant });
    renderLicencaStatus();
    toast('Licença validada com sucesso.');
  } catch (err) {
    console.error(err);
    db.config.licencaUltimaValidacao = nowIso();
    await saveDb();
    renderLicencaStatus();
    toast('Não foi possível conectar à API de licenciamento.');
  }
}

function renderLogs() {
  const filtro = ($('#filtroLog').value || '').toLowerCase();
  const rows = db.logs.filter(l => !filtro || [l.acao,l.entidade,l.usuarioNome,l.idEntidade].some(x => String(x||'').toLowerCase().includes(filtro))).slice(0,300).map(l => `
    <tr><td>${formatDate(l.data)}</td><td>${escapeHtml(l.usuarioNome)}</td><td>${escapeHtml(l.entidade)}</td><td>${escapeHtml(l.acao)}</td><td><code>${escapeHtml(l.idEntidade || '-')}</code></td></tr>`).join('');
  $('#listaLogs').innerHTML = `<table><thead><tr><th>Data</th><th>Usuário</th><th>Entidade</th><th>Ação</th><th>ID</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderConfig() {
  const forms = [$('#formConfig'), $('#formLicenca')].filter(Boolean);
  forms.forEach(f => {
    Object.keys(db.config).forEach(k => {
      if (f[k]) f[k].value = db.config[k];
    });
  });
  renderLicencaStatus();
}

function deleteEntity(collection, id, callback, logEntity = collection) {
  if (!podeExcluir(currentUser?.perfil)) return toast('Seu perfil não permite excluir cadastros.');
  // A persistência transacional desta fase não apaga documentos ausentes:
  // não simular uma exclusão que deixaria registros no servidor.
  toast('Exclusão temporariamente indisponível até habilitar remoção auditada no Firestore.');
}

function maskDoc(v) {
  const d = onlyDigits(v);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.***.***-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.***.***/****-$5');
  return escapeHtml(v || '');
}

function onlyDigits(v) {
  return String(v || '').replace(/\D/g, '');
}

function downloadText(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

function bindInstallPrompt() {
  const btn = $('#btnInstallApp');
  if (!btn) return;

  window.addEventListener('beforeinstallprompt', ev => {
    ev.preventDefault();
    deferredInstallPrompt = ev;
    btn.classList.remove('hidden');
  });

  btn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      toast('No iOS, use Compartilhar > Adicionar à Tela de Início.');
      return;
    }
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(() => null);
    deferredInstallPrompt = null;
    btn.classList.add('hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    btn.classList.add('hidden');
    toast('Aplicativo instalado com sucesso.');
  });
}
