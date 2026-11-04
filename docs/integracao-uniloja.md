# Integração UniLoja ↔ GestãoOficinas Pro (SQL Server + Delphi + Firebase)

## O que foi possível confirmar a partir do arquivo recebido

Arquivo: `Base de dados UniLoja.rar` (RAR5) contendo `SUPERSCE43.mdf` e `SUPERSCE43_logs.ldf`. O nome da pasta no RAR é `BANCO DE DADOS VAZIO UNI LOJA`. A análise offline do MDF identificou **referências de nomes** de tabelas, índices e defaults, entre elas:

| Candidato UniLoja | Uso sugerido no módulo | Confiança do nome | Próxima validação |
|---|---|---|---|
| `CLIENTES` | Clientes | Alta | Código, nome, documento, filial |
| `PRODUTOS` | Peças | Alta | Código, descrição, preço, estoque |
| `PRODLOJAS` | Estoque por loja | Alta | Código da loja, código do produto |
| `SERVICOS` | Serviços | Média | Serviços efetivamente usados nas OS |
| `ORDEMSERV` | Ordens de serviço | Alta | Chave, cliente, situação, abertura |
| `ORDEMITEMPC` | Itens/peças da OS | Média | FK com ORDEMSERV, FK com PRODUTOS |
| `OSPARC` | Parcelas da OS | Média | Chave da OS, vencimento, valor |
| `FUNCIONARIO` | Mecânicos/funcionários | Média | Chave do funcionário, loja |
| `VEICULOS` | Possível veículo | Baixa | Pode ser frota/transporte/fiscal; **não usar automaticamente** |

**Limite da inspeção:** ler os bytes do MDF não substitui consulta a `sys.tables`, `sys.columns`, `sys.foreign_keys`, `sys.indexes` via instância SQL Server. **Ainda não foram confirmados campos, tipos, vínculos nem conteúdo dos registros.** A base foi rotulada como vazia no arquivo ZIP/RAR; não usar para inferir volume de produção.

## Arquitetura e separação de responsabilidades

```text
GestãoOficinas Pro (Web/PWA)
   ↕ Firestore (inspeções, fotos, checklist, aprovações)
Agente local (Node + Firebase Admin, com credenciais privadas)
   ↕ Tabelas de staging goerp.SyncDocumentos (dados do módulo)
   ↕ Views goerp.vwUL_* (leitura de clientes/produtos/OS UniLoja)
SQL Server local UniLoja
   ↕ ERP Delphi (FireDAC/ADO.NET, REST API local)
```

1. UniLoja permanece **fonte de verdade** para clientes, produtos, estoque e, após confirmação, OS existentes.
2. Firestore é fonte de verdade para checklists, imagens, diagnósticos e aprovações do módulo.
3. `goerp.UniLojaChavesIntegracao` (opcional) relaciona IDs do UniLoja com IDs de documentos Firestore, segmentados por tenant/loja.
4. Não existe sincronização bidirecional automática nesta entrega: **escrita no ERP exige homologação** de regras, transações, fiscais, estoque e numeração de OS.
5. Não usar CPF, placa ou nome como chave técnica de integração.

## Como aplicar no SQL Server local

1. **Não substitua nem anexe o MDF enviado à base de produção.** Trabalhe com cópia isolada e backup validado. O diagnóstico deve ser executado na instância/banco efetivamente usado pelo ERP, com permissão de leitura dos metadados.
2. No SSMS selecione o banco UniLoja (confira o `DB_NAME()`).
3. Execute `sqlserver/07_uniloja_diagnostico_readonly.sql`. Ele não altera nada. Guarde os cinco resultados (tabelas, colunas, índices, FKs e relações candidatas).
4. Execute `sqlserver/08_uniloja_views_facade_preview.sql` **com `@Executar = 0`**. Ele informa quais campos foram encontrados e mostra o SQL das views, sem alterar nada.
5. Revise com o responsável pelo ERP o resultado: em particular `ORDEMSERV`, `ORDEMITEMPC`, `PRODLOJAS` e `VEICULOS`. Ajuste as alternativas de campos, se necessário.
6. Apenas quando estiver validado, execute o 08 com `@Executar = 1`. Ele criará/atualizará **somente** views no schema `goerp` (`vwUL_Clientes`, `vwUL_Produtos`, etc.). O mapeamento é propositalmente read-only e converte dados para texto; não é ainda o contrato de produção.
7. Opcional: execute `09_uniloja_chaves_integracao_opcional.sql`, que cria apenas tabela de vínculo dentro do schema `goerp`.
8. Para testar, use `SELECT TOP (10) * FROM goerp.vwUL_Clientes;` ou as views efetivamente criadas.

> A instrução `CREATE/ALTER VIEW` é gerada como SQL dinâmico, em lote próprio. Não depende de `CREATE OR ALTER VIEW`, nem de `ISJSON`, `JSON_VALUE` ou `OPENJSON`, que já apresentaram incompatibilidade no seu ambiente.

## API REST local — somente leitura (etapa de homologação)

Copie `api/gestao-oficinas-local-agent/src/uniloja-server.js` para a pasta do agente local existente.

No `.env` privado do servidor (nunca enviar ao GitHub):

```dotenv
UNILOJA_API_KEY=CHAVE_LONGA_ALEATORIA_COM_32_OU_MAIS_CARACTERES
UNILOJA_HOST=127.0.0.1
UNILOJA_PORT=3032
```

A API usa o `SQL_SERVER`, `SQL_DATABASE`, `SQL_USER`, `SQL_PASSWORD` e demais parâmetros da API local já instalada; mantenha SQL apontado ao UniLoja. **Use conta SQL só com `SELECT` nas views autorizadas**, sem permissões de alteração nas tabelas do ERP.

Na máquina local com Node.js e dependências do agente instaladas:

```bash
node src/uniloja-server.js
```

Consultas Delphi/local: `GET http://127.0.0.1:3032/health` e `GET http://127.0.0.1:3032/api/v1/uniloja/clientes?limite=50`. Envie o cabeçalho `x-api-key`. Há endpoints para `clientes`, `produtos`, `estoque-lojas`, `servicos`, `ordens-servico`, `itens-os`, `parcelas-os`, `funcionarios` e `veiculos` (somente se a view existir e estiver homologada). O limite por requisição é 200. **Nunca publique esta porta diretamente na Internet**; se for acessar de outra estação, faça por rede privada/VPN e HTTPS com autenticação adequada.

## Segurança e validação Delphi

- Primeiro integre consultas ao Delphi. Depois defina por entidade a direção de sincronização.
- Não misture `CODLOJA`/filial: a chave de integração deve incluir tenant + loja + código legado.
- A OS legada não deve sofrer alterações por API sem validação de estoque, financeiro, numeração, bloqueios e auditoria.
- Tokens e credenciais do Firebase Admin ficam apenas no serviço local.
- A API implementada aqui é separada da API original; não modifica rotas do frontend e não está automaticamente ligada ao Firestore.
- Para escalar, implantar validação de licença no servidor, autenticação por operador, auditoria de leitura e paginar por chaves estáveis.

## Próximo artefato necessário para encerrar o mapeamento

Envie os **resultados 1 a 5 do script 07** (pode exportar como CSV) ou ao menos as colunas/PKs/FKs das tabelas `CLIENTES`, `PRODUTOS`, `PRODLOJAS`, `ORDEMSERV`, `ORDEMITEMPC`, `SERVICOS`, `FUNCIONARIO` e `VEICULOS`. Evite enviar dados pessoais de clientes. Com isso podemos fechar as views tipadas, joins e sincronização real sem comprometer o ERP.
