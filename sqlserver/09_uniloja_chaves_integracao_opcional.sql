/*
 GestãoOficinas Pro - UniLoja - 09
 Tabela opcional de correspondência de IDs (sem alterações nas tabelas do ERP).
 Atenção: cria somente objeto no schema goerp.
*/
SET NOCOUNT ON;

IF SCHEMA_ID(N'goerp') IS NULL
    EXEC(N'CREATE SCHEMA goerp');
GO
IF OBJECT_ID(N'goerp.UniLojaChavesIntegracao',N'U') IS NULL
BEGIN
    CREATE TABLE goerp.UniLojaChavesIntegracao
    (
        VinculoId BIGINT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_goerp_UniLojaChavesIntegracao PRIMARY KEY,
        TenantId NVARCHAR(80) NOT NULL,
        Entidade NVARCHAR(40) NOT NULL,
        CodigoLoja NVARCHAR(50) NOT NULL CONSTRAINT DF_UL_CodigoLoja DEFAULT N'',
        ChaveUniLoja NVARCHAR(160) NOT NULL,
        DocumentoFirestoreId NVARCHAR(160) NOT NULL,
        AtualizadoEmUtc DATETIME2(0) NOT NULL
            CONSTRAINT DF_UL_Atualizado DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_UL_Origem UNIQUE(TenantId,Entidade,CodigoLoja,ChaveUniLoja),
        CONSTRAINT UQ_UL_Destino UNIQUE(TenantId,Entidade,DocumentoFirestoreId)
    );
END;
GO

-- Consulta segura: apenas os vínculos criados, sem tocar tabelas UniLoja
SELECT TOP (10)
    TenantId,Entidade,CodigoLoja,ChaveUniLoja,DocumentoFirestoreId
FROM goerp.UniLojaChavesIntegracao
ORDER BY VinculoId DESC;
