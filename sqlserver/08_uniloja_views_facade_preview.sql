/*
 GestãoOficinas Pro / UniLoja - 08 - VIEWS DE ADAPTAÇÃO (SQL Server)
 PREVISUALIZAÇÃO POR PADRÃO: @Executar=0 NÃO altera nada.
 Requer confirmar metadados com 07_uniloja_diagnostico_readonly.sql.
 - Cria/atualiza somente views [goerp].[vwUL_*] quando habilitado e colunas mínimas localizadas.
 - Nunca modifica tabelas do UniLoja, nunca escreve dados do ERP.
 - Não presume JOINs até confirmar chaves via sys.foreign_key_columns.
 - `VEICULOS` desativado por padrão: significado ainda não validado.
 - Todos os campos da view são NVARCHAR (estágio de compatibilidade/read-only).
*/
SET NOCOUNT ON;
DECLARE @Executar BIT = 0; -- ALTERE PARA 1 APENAS APÓS REVISAR O DIAGNÓSTICO
DECLARE @PermitirVeiculos BIT = 0; -- ATIVE SÓ DEPOIS DE CONFIRMAR TABELA E SEMÂNTICA

IF DB_NAME() IN (N'master', N'model', N'msdb', N'tempdb')
BEGIN
    THROW 51071, 'Selecione o banco UniLoja em vez do banco de sistema.', 1;
END;

DECLARE @Entidades TABLE (
    Entidade SYSNAME PRIMARY KEY, Tabela SYSNAME, Vista SYSNAME, Habilitada BIT
);
DECLARE @Campos TABLE (
    Entidade SYSNAME, Alias SYSNAME, Alternativas NVARCHAR(500), Obrigatorio BIT, Ordem INT,
    PRIMARY KEY (Entidade,Ordem)
);
INSERT INTO @Entidades (Entidade,Tabela,Vista,Habilitada) VALUES
(N'Clientes',N'CLIENTES',N'vwUL_Clientes',1),
(N'Produtos',N'PRODUTOS',N'vwUL_Produtos',1),
(N'EstoqueLojas',N'PRODLOJAS',N'vwUL_EstoqueLojas',1),
(N'Servicos',N'SERVICOS',N'vwUL_Servicos',1),
(N'OrdensServico',N'ORDEMSERV',N'vwUL_OrdensServico',1),
(N'ItensOS',N'ORDEMITEMPC',N'vwUL_ItensOS',1),
(N'ParcelasOS',N'OSPARC',N'vwUL_ParcelasOS',1),
(N'Funcionarios',N'FUNCIONARIO',N'vwUL_Funcionarios',1),
(N'Veiculos',N'VEICULOS',N'vwUL_Veiculos',@PermitirVeiculos);

INSERT INTO @Campos (Entidade,Alias,Alternativas,Obrigatorio,Ordem) VALUES
(N'Clientes',N'OrigemId',N'CODCLIENTE|IDCLIENTE|CLIENTEID|CODIGO',1,1),
(N'Clientes',N'Nome',N'NOME|NOMECLIENTE|RAZAOSOCIAL|RAZAO|NOMERAZAO',1,2),
(N'Clientes',N'Documento',N'CPF_CNPJ|CNPJ|CPF|CGC|DOCUMENTO',0,3),
(N'Clientes',N'Telefone',N'TELEFONE|FONE|CELULAR|FONE1',0,4),
(N'Clientes',N'Email',N'EMAIL|E_MAIL',0,5),
(N'Clientes',N'CodLoja',N'CODLOJA|IDLOJA',0,6),
(N'Clientes',N'Situacao',N'ATIVO|SITUACAO|STATUS',0,7),
(N'Produtos',N'OrigemId',N'CODPRODUTO|IDPRODUTO|PRODUTOID|CODIGO',1,1),
(N'Produtos',N'Descricao',N'NOME|DESCRICAO|NOMEPRODUTO|PRODUTO',1,2),
(N'Produtos',N'CodigoBarras',N'CBARRA|CODBARRA|CODIGOBARRA|EAN',0,3),
(N'Produtos',N'Unidade',N'UNIDADE|UNID',0,4),
(N'Produtos',N'CodLoja',N'CODLOJA|IDLOJA',0,5),
(N'Produtos',N'Situacao',N'ATIVO|SITUACAO|STATUS',0,6),
(N'EstoqueLojas',N'ProdutoOrigemId',N'CODPRODUTO|IDPRODUTO|PRODUTO',1,1),
(N'EstoqueLojas',N'CodLoja',N'CODLOJA|IDLOJA|LOJA',1,2),
(N'EstoqueLojas',N'Estoque',N'EST_LOJA|ESTOQUE|SALDO|QTDESTOQUE|QUANTIDADE',0,3),
(N'EstoqueLojas',N'PrecoVenda',N'U_PVEND|PCO_LIQ|PRECO|PRECO_VENDA|VALORVENDA',0,4),
(N'EstoqueLojas',N'Custo',N'C_AQUIS|U_CCOMP|CUSTO|PRECO_CUSTO',0,5),
(N'Servicos',N'OrigemId',N'CODIGO|CODSERVICO|CODSERV|IDSERVICO',1,1),
(N'Servicos',N'Descricao',N'DESCRICAO|NOME|SERVICO|NOMESERVICO',1,2),
(N'Servicos',N'Valor',N'VALOR|PRECO|PRECO_VENDA|VALORUNITARIO',0,3),
(N'Servicos',N'CodLoja',N'CODLOJA|IDLOJA',0,4),
(N'OrdensServico',N'OrigemId',N'CODIGO|NUMOS|CODOS|NUMORDEM|NUMERO|CODORDEM|NUMOSERV',1,1),
(N'OrdensServico',N'ClienteOrigemId',N'CODCLIENTE|CLIENTE|IDCLIENTE',0,2),
(N'OrdensServico',N'NomeCliente',N'NOMECLIENTE|NOMECLI|CLIENTE_NOME',0,3),
(N'OrdensServico',N'CodLoja',N'CODLOJA|IDLOJA',0,4),
(N'OrdensServico',N'Status',N'STATUSOS|STATUS|SITUACAO',0,5),
(N'OrdensServico',N'DataAbertura',N'DTENTRADA|DATA|DATAABERTURA|ENTRADA|DTABERTURA',0,6),
(N'OrdensServico',N'Valor',N'TOTAL|TOTLIQUIMO|TOTALOS|VALTOTAL',0,7),
(N'OrdensServico',N'Garantia',N'GARANTIA|GARANTIA_DIAS',0,8),
(N'ItensOS',N'OrigemId',N'ITEM|IDITEM|CODIGO|NUMITEM',1,1),
(N'ItensOS',N'OrdemOrigemId',N'CODORDEM|CODOS|NUMOS|NUMORDEM|CODORDEMSERV|NUMOSERV',1,2),
(N'ItensOS',N'ProdutoOrigemId',N'CODPRODUTO|CODPECAS|CODPECA|PRODUTO',0,3),
(N'ItensOS',N'Descricao',N'DESCRICAO|NOME|PRODUTO',0,4),
(N'ItensOS',N'Quantidade',N'QUANTIDADE|QTD|QTDE',0,5),
(N'ItensOS',N'ValorUnitario',N'VALUNITARIO|VALORUNITARIO|VALBRUTO',0,6),
(N'ItensOS',N'ValorLiquido',N'VALLIQUIDO|TOTAL|VALTOTAL',0,7),
(N'ParcelasOS',N'OrdemOrigemId',N'CODORDEM|CODOS|NUMOS|NUMORDEM|CODIGO',1,1),
(N'ParcelasOS',N'Parcela',N'PARCELA|NUMPARC|NUMPARCELA|ITEM',0,2),
(N'ParcelasOS',N'Valor',N'VALOR|TOTBRUT|VALLIQUIDO',0,3),
(N'ParcelasOS',N'Vencimento',N'VENCIMENTO|DTVENCIMENTO|DATA',0,4),
(N'Funcionarios',N'OrigemId',N'CODFUNCIONARIO|CODFUN|CODFUNC|CODIGO',1,1),
(N'Funcionarios',N'Nome',N'NOME|NOMEFUNCIONARIO|FUNCIONARIO',1,2),
(N'Funcionarios',N'CodLoja',N'CODLOJA|IDLOJA',0,3),
(N'Veiculos',N'OrigemId',N'CODVEICULO|IDVEICULO|CODIGO',1,1),
(N'Veiculos',N'Placa',N'PLACA|PLACA_VEICULO',1,2),
(N'Veiculos',N'Modelo',N'MODELO|DESCRICAO',0,3),
(N'Veiculos',N'Marca',N'MARCA|FABRICANTE',0,4),
(N'Veiculos',N'Chassi',N'CHASSI|CHASSIS',0,5);


DECLARE @Resultados TABLE (
    Entidade SYSNAME, TabelaOrigem NVARCHAR(300), VistaDestino SYSNAME,
    Situacao NVARCHAR(180), ComandoSQL NVARCHAR(MAX)
);
DECLARE @Map TABLE (
    Entidade SYSNAME, CampoDestino SYSNAME, ColunaOrigem SYSNAME NULL,
    Obrigatorio BIT, Situacao NVARCHAR(100)
);
DECLARE @Ent SYSNAME, @Tabela SYSNAME, @Vista SYSNAME, @Habilitada BIT;
DECLARE @Objeto NVARCHAR(300), @DDL NVARCHAR(MAX), @Select NVARCHAR(MAX), @SQL NVARCHAR(MAX);
DECLARE @Alias SYSNAME, @Alternativas NVARCHAR(500), @Obrigatorio BIT;
DECLARE @Coluna SYSNAME, @Candidato NVARCHAR(128), @Restante NVARCHAR(500);
DECLARE @P INT, @Faltando INT, @Primeiro BIT;

DECLARE curEnt CURSOR LOCAL FAST_FORWARD FOR
SELECT Entidade,Tabela,Vista,Habilitada FROM @Entidades ORDER BY Entidade;
OPEN curEnt;
FETCH NEXT FROM curEnt INTO @Ent,@Tabela,@Vista,@Habilitada;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @Objeto = N'[dbo].' + QUOTENAME(@Tabela);
    SET @SQL = NULL;

    IF @Habilitada=0
    BEGIN
        INSERT INTO @Resultados VALUES (@Ent,@Objeto,@Vista,N'DESATIVADA PARA VALIDAÇÃO',NULL);
    END
    ELSE IF OBJECT_ID(@Objeto,N'U') IS NULL
    BEGIN
        INSERT INTO @Resultados VALUES (@Ent,@Objeto,@Vista,N'TABELA NÃO ENCONTRADA NO ESQUEMA dbo',NULL);
    END
    ELSE
    BEGIN
        SET @Select = N'';
        SET @Primeiro = 1;
        SET @Faltando = 0;

        DECLARE curCampos CURSOR LOCAL FAST_FORWARD FOR
        SELECT Alias,Alternativas,Obrigatorio FROM @Campos WHERE Entidade=@Ent ORDER BY Ordem;
        OPEN curCampos;
        FETCH NEXT FROM curCampos INTO @Alias,@Alternativas,@Obrigatorio;
        WHILE @@FETCH_STATUS=0
        BEGIN
            SET @Coluna = NULL;
            SET @Restante = @Alternativas;
            WHILE LEN(@Restante) > 0 AND @Coluna IS NULL
            BEGIN
                SET @P = CHARINDEX(N'|',@Restante);
                IF @P=0
                BEGIN
                    SET @Candidato = @Restante;
                    SET @Restante = N'';
                END
                ELSE
                BEGIN
                    SET @Candidato = LEFT(@Restante,@P-1);
                    SET @Restante = SUBSTRING(@Restante,@P+1,500);
                END;

                SELECT TOP (1) @Coluna = c.name
                FROM sys.columns c
                WHERE c.object_id=OBJECT_ID(@Objeto,N'U')
                  AND UPPER(c.name) = UPPER(@Candidato);
            END;

            INSERT INTO @Map VALUES (
                @Ent,@Alias,@Coluna,@Obrigatorio,
                CASE WHEN @Coluna IS NOT NULL THEN N'LOCALIZADA'
                     WHEN @Obrigatorio=1 THEN N'OBRIGATÓRIA AUSENTE'
                     ELSE N'OPCIONAL AUSENTE' END
            );
            IF @Obrigatorio=1 AND @Coluna IS NULL SET @Faltando = @Faltando + 1;

            SET @Select = @Select
                 + CASE WHEN @Primeiro=1 THEN N'' ELSE N','+CHAR(13)+CHAR(10) END
                 + CASE WHEN @Coluna IS NOT NULL
                       THEN N'CONVERT(NVARCHAR(4000), T.' + QUOTENAME(@Coluna) + N')'
                       ELSE N'CAST(NULL AS NVARCHAR(4000))' END
                 + N' AS ' + QUOTENAME(@Alias);
            SET @Primeiro=0;
            FETCH NEXT FROM curCampos INTO @Alias,@Alternativas,@Obrigatorio;
        END;
        CLOSE curCampos;
        DEALLOCATE curCampos;

        IF @Faltando>0
        BEGIN
            INSERT INTO @Resultados VALUES (
                @Ent,@Objeto,@Vista,N'PENDENTE - COLUNA(S) OBRIGATÓRIA(S) NÃO ENCONTRADA',NULL
            );
        END
        ELSE
        BEGIN
            SET @SQL = N'SELECT ' + @Select + CHAR(13)+CHAR(10)
                      + N'FROM ' + @Objeto + N' AS T;';
            SET @DDL = CASE WHEN OBJECT_ID(N'goerp.'+@Vista,N'V') IS NULL
                            THEN N'CREATE VIEW ' ELSE N'ALTER VIEW ' END
                       + N'[goerp].'+QUOTENAME(@Vista)+N' AS '+CHAR(13)+CHAR(10)+@SQL;

            INSERT INTO @Resultados VALUES (@Ent,@Objeto,@Vista,
                  CASE WHEN @Executar=1 THEN N'CRIAR/ALTERAR VIEW' ELSE N'PRÉ-VISUALIZAÇÃO' END,@DDL);
            IF @Executar=1
            BEGIN
                IF SCHEMA_ID(N'goerp') IS NULL
                    EXEC(N'CREATE SCHEMA goerp');
                EXEC sys.sp_executesql @DDL;
            END;
        END;
    END;
    FETCH NEXT FROM curEnt INTO @Ent,@Tabela,@Vista,@Habilitada;
END;
CLOSE curEnt;
DEALLOCATE curEnt;

SELECT Entidade,CampoDestino,ColunaOrigem,Obrigatorio,Situacao
FROM @Map ORDER BY Entidade,CampoDestino;

SELECT Entidade,TabelaOrigem,VistaDestino,Situacao,ComandoSQL
FROM @Resultados ORDER BY Entidade;

IF @Executar=0
    PRINT N'MODO PRÉ-VISUALIZAÇÃO: NENHUMA VIEW FOI MODIFICADA.';
