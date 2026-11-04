/*
 GestãoOficinas Pro - UniLoja
 07 - INVENTÁRIO DO BANCO (somente leitura)
 Execute no SSMS com o banco SUPERSCE43 selecionado (ou sua cópia RESTAURADA).
 Não lê dados de clientes, não cria objetos e não altera estrutura.
*/
SET NOCOUNT ON;
IF DB_NAME() IN (N'master', N'model', N'msdb', N'tempdb')
BEGIN
    THROW 51070, N'Selecione o banco UniLoja em vez de um banco de sistema.', 1;
END;

SELECT DB_NAME() AS BancoAnalisado,
       @@VERSION AS VersaoSQLServer,
       d.compatibility_level AS NivelCompatibilidade,
       d.collation_name AS Collation
FROM sys.databases d WHERE d.database_id = DB_ID();

DECLARE @Candidatos TABLE (Nome SYSNAME NOT NULL PRIMARY KEY, Papel NVARCHAR(120) NOT NULL);
INSERT INTO @Candidatos (Nome,Papel) VALUES
(N'CLIENTES',N'Clientes'),
(N'PRODUTOS',N'Peças e produtos'),
(N'PRODLOJAS',N'Estoque/preços por loja'),
(N'SERVICOS',N'Catálogo de serviços'),
(N'ORDEMSERV',N'Ordens de serviço'),
(N'ORDEMITEMPC',N'Itens/peças da OS'),
(N'OSPARC',N'Possíveis parcelas da OS'),
(N'FUNCIONARIO',N'Técnicos/funcionários'),
(N'VEICULOS',N'Cadastro veicular (a confirmar)'),
(N'ORDEMSERV_RESERVA',N'Reservas relacionadas à OS');

-- Resultado 1: existência efetiva dos objetos candidatos
SELECT c.Nome AS NomeProcurado, c.Papel,
       s.name AS EsquemaEncontrado, t.name AS TabelaEncontrada,
       CASE WHEN t.object_id IS NULL THEN N'NAO LOCALIZADA' ELSE N'LOCALIZADA' END AS Situacao
FROM @Candidatos c
LEFT JOIN sys.tables t ON UPPER(t.name) = UPPER(c.Nome)
LEFT JOIN sys.schemas s ON s.schema_id = t.schema_id
ORDER BY c.Nome, s.name;

-- Resultado 2: colunas e tipos (metadados, nenhum dado pessoal)
SELECT s.name AS Esquema, t.name AS Tabela, c.column_id AS Ordem,
       c.name AS Coluna, ty.name AS Tipo,
       c.max_length AS TamanhoBytes, c.precision AS Precisao,
       c.scale AS Escala, c.is_nullable AS AceitaNulo, c.is_identity AS Identidade,
       dc.definition AS ValorPadrao
FROM sys.tables t
JOIN sys.schemas s ON s.schema_id = t.schema_id
JOIN @Candidatos a ON UPPER(a.Nome) = UPPER(t.name)
JOIN sys.columns c ON c.object_id = t.object_id
JOIN sys.types ty ON ty.user_type_id = c.user_type_id
LEFT JOIN sys.default_constraints dc ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
ORDER BY t.name,c.column_id;

-- Resultado 3: índices e chaves, inclusive PK (em todos os candidatos)
SELECT s.name AS Esquema,t.name AS Tabela,i.name AS Indice,
       i.is_primary_key AS EhPK,i.is_unique AS EhUnico,
       ic.key_ordinal AS OrdemNaChave,c.name AS Coluna
FROM sys.tables t
JOIN sys.schemas s ON s.schema_id = t.schema_id
JOIN @Candidatos a ON UPPER(a.Nome)=UPPER(t.name)
JOIN sys.indexes i ON i.object_id=t.object_id AND i.index_id>0 AND i.is_hypothetical=0
JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id AND ic.key_ordinal>0
JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
ORDER BY t.name,i.name,ic.key_ordinal;

-- Resultado 4: FKs dos objetos candidatos (quando declaradas no ERP)
SELECT fk.name AS ChaveEstrangeira,
       sp.name + N'.' + tp.name AS TabelaOrigem,
       cp.name AS ColunaOrigem,
       sr.name + N'.' + tr.name AS TabelaDestino,
       cr.name AS ColunaDestino,
       fkc.constraint_column_id AS Ordem
FROM sys.foreign_keys fk
JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id=fk.object_id
JOIN sys.tables tp ON tp.object_id=fk.parent_object_id
JOIN sys.schemas sp ON sp.schema_id=tp.schema_id
JOIN sys.columns cp ON cp.object_id=fkc.parent_object_id AND cp.column_id=fkc.parent_column_id
JOIN sys.tables tr ON tr.object_id=fk.referenced_object_id
JOIN sys.schemas sr ON sr.schema_id=tr.schema_id
JOIN sys.columns cr ON cr.object_id=fkc.referenced_object_id AND cr.column_id=fkc.referenced_column_id
WHERE UPPER(tp.name) IN (SELECT UPPER(Nome) FROM @Candidatos)
   OR UPPER(tr.name) IN (SELECT UPPER(Nome) FROM @Candidatos)
ORDER BY fk.name, fkc.constraint_column_id;

-- Resultado 5: sugestões de joins por nomes, SEM afirmar relacionamento
SELECT t.name AS Tabela, c.name AS ColunaPotencial,
       CASE WHEN UPPER(c.name) LIKE N'%CODCLIENTE%' THEN N'CLIENTES'
            WHEN UPPER(c.name) LIKE N'%CODPRODUTO%' THEN N'PRODUTOS'
            WHEN UPPER(c.name) LIKE N'%CODLOJA%' THEN N'LOJA'
            WHEN UPPER(c.name) LIKE N'%CODFUN%' THEN N'FUNCIONARIO'
            WHEN UPPER(c.name) LIKE N'%ORDEM%' OR UPPER(c.name) LIKE N'%CODOS%' THEN N'ORDEMSERV'
            ELSE N'ANALISAR' END AS EntidadeCandidata
FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id
JOIN @Candidatos a ON UPPER(a.Nome) = UPPER(t.name)
WHERE UPPER(c.name) LIKE N'%CODCLIENTE%'
   OR UPPER(c.name) LIKE N'%CODPRODUTO%'
   OR UPPER(c.name) LIKE N'%CODLOJA%'
   OR UPPER(c.name) LIKE N'%CODFUN%'
   OR UPPER(c.name) LIKE N'%ORDEM%'
   OR UPPER(c.name) LIKE N'%CODOS%'
ORDER BY t.name,c.name;
