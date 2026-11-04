'use strict';

// GestãoOficinas Pro - UniLoja: serviço REST SOMENTE LEITURA
// Executar LOCALMENTE na mesma rede do SQL Server, nunca no GitHub Pages.
// Reutiliza db.js e config.js do agente já existente.
const express = require('express');
const crypto = require('crypto');
const { query } = require('./db');
const { config } = require('./config');

const entities = Object.freeze({
  clientes: 'vwUL_Clientes',
  produtos: 'vwUL_Produtos',
  'estoque-lojas': 'vwUL_EstoqueLojas',
  servicos: 'vwUL_Servicos',
  'ordens-servico': 'vwUL_OrdensServico',
  'itens-os': 'vwUL_ItensOS',
  'parcelas-os': 'vwUL_ParcelasOS',
  funcionarios: 'vwUL_Funcionarios',
  veiculos: 'vwUL_Veiculos'
});

const key = process.env.UNILOJA_API_KEY || config.apiKey;
const host = process.env.UNILOJA_HOST || '127.0.0.1';
const port = Number(process.env.UNILOJA_PORT || 3032);

if (!key || key.length < 24 || /troque|exemplo|teste|senha/i.test(key)) {
  throw new Error('Defina UNILOJA_API_KEY forte (minimo 24 caracteres) no .env privado.');
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('UNILOJA_PORT invalida.');
}

const app = express();
app.disable('x-powered-by');

function constantTimeEq(a,b){
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return aa.length === bb.length && crypto.timingSafeEqual(aa,bb);
}
app.use((req,res,next) => {
  if (!constantTimeEq(req.header('x-api-key'),key)) return res.status(401).json({ ok:false, error:'NAO_AUTORIZADO' });
  next();
});

app.get('/health', async (req,res) => {
  try {
    await query('SELECT 1 AS ok');
    res.json({ok:true,servico:'uniloja-readonly',mensagem:'SQL Server conectado'});
  } catch {
    res.status(503).json({ok:false,error:'BANCO_INDISPONIVEL'});
  }
});

app.get('/api/v1/uniloja/views', async (req,res) => {
  try {
    const result = await query(
      `SELECT v.name AS vista
       FROM sys.views v
       JOIN sys.schemas s ON s.schema_id=v.schema_id
       WHERE s.name=N'goerp' AND v.name LIKE N'vwUL[_]%'
       ORDER BY v.name`
    );
    res.json({ok:true,views:result.recordset});
  } catch {
    res.status(500).json({ok:false,error:'ERRO_METADADOS'});
  }
});

app.get('/api/v1/uniloja/:entidade', async (req,res) => {
  const viewName = entities[req.params.entidade];
  if (!viewName) return res.status(404).json({ok:false,error:'ENTIDADE_NAO_SUPORTADA'});
  const raw = Number(req.query.limite ?? 50);
  const limite = Number.isFinite(raw) ? Math.trunc(raw) : NaN;
  if (!Number.isInteger(limite) || limite < 1 || limite > 200) {
    return res.status(400).json({ok:false,error:'LIMITE_1_A_200'});
  }
  const origemId = req.query.id ? String(req.query.id) : null;
  if (origemId && origemId.length > 160) return res.status(400).json({ok:false,error:'ID_LONGO'});
  try {
    // O nome da view é definido por allowlist fechada; parâmetros de dados não são concatenados.
    const objectName = `goerp.${viewName}`;
    const check = await query(
      'SELECT OBJECT_ID(@nome, N\'V\') AS oid',
      {nome:objectName}
    );
    if (!check.recordset[0]?.oid) {
      return res.status(409).json({ok:false,error:'VIEW_AINDA_NAO_CRIADA',vista:objectName});
    }
    const filtro = origemId ? ' WHERE OrigemId = @origemId' : '';
    const sql = `SELECT TOP (@limite) * FROM [goerp].[${viewName}]${filtro} ORDER BY OrigemId`;
    const result = await query(sql, {limite, ...(origemId ? {origemId} : {})});
    res.json({ok:true,entidade:req.params.entidade,limite,dados:result.recordset});
  } catch (e) {
    // Não expor erros do banco ao browser (dados internos, nomes de coluna ou conexão)
    console.error('[UniLoja] Consulta falhou:', e.code || e.name);
    res.status(500).json({ok:false,error:'FALHA_CONSULTA_SQL'});
  }
});

app.listen(port, host, () => {
  console.log(`[UniLoja] API somente leitura em http://${host}:${port}`);
  console.log('[UniLoja] Nao exponha esta porta diretamente a Internet.');
});
