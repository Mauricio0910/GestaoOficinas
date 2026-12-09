# GestãoOficinas Pro — Fotografias com Firebase Spark (Etapa 15.2)

## Decisão
O usuário mantém plano gratuito **Firebase Spark** e GitHub Pages. Portanto, **Cloud Storage não é usado**.
Fotos são comprimidas no navegador para JPEG com até 960 px no lado maior e documento de até 160 KiB de texto base64.
Cada foto é salva separadamente em:

```
oficinas/{oficinaId}/ordens/{osId}/fotos/{fotoId}
```

Os registros originais da OS são preservados. A galeria permite até 6 fotografias por OS, limite aplicado no cliente, e exige Firebase Auth com email verificado, claim `oficinaId` correspondente e perfil admin/gestor/tecnico. As regras em `firebase/firestore.secure-staging.rules` também restringem cada documento e tamanho, mas **a quantidade de 6 fotos não é garantida pelas regras** (concorrência, scripts externos): para garantia rígida de contagem seria preciso backend/transações com controles adicionais.

## Atenção: plano gratuito não é ilimitado

O Firestore Spark tem cotas de armazenamento e operações. A imagem comprimida ocupa mais espaço que JPEG original por causa do base64. Limites oficiais: https://firebase.google.com/docs/firestore/quotas e https://firebase.google.com/pricing.
A solução é adequada a MVP/homologação de pequeno porte, **não substitui um serviço de armazenamento de objetos** para grandes volumes e fotografias em alta resolução.

## Segurança / migração

A aplicação original possui login interno e a regra atual `firestore.rules` pode permitir leitura e escrita públicas. A branch contém regras seguras de homologação separadas, **não implantadas no Firebase**. Não publicar fotografias reais enquanto a migração para Firebase Auth e a proteção completa do Firestore não estiver concluída.

Passos:
1. Backup verificável do Firestore, inclusive cadastros e OS.
2. Provisionar usuários no Firebase Authentication e atribuir claims com a ferramenta em `scripts/atribuir-claims.mjs` (executar em ambiente administrativo seguro).
3. Eliminar senhas legadas e substituir login interno por Firebase Auth na aplicação toda.
4. Refatorar `firebase-db.js` para gravações por documento, evitando sobrescritas de coleções.
5. Testar as regras no Firebase Emulator com contas de oficinas diferentes.
6. Validar upload, visualização, remoção, persistência em outro dispositivo, uso de cota e operações.
7. Só depois publicar as regras e mesclar a branch no GitHub Pages.
8. Criar rotina auditável de exclusão das fotos quando uma OS for excluída e política de retenção/LGPD.

Não existe um requisito de instalação de Python, SQLite ou SQL Server para esta funcionalidade.

## SENATRAN

O adaptador de consultas oficiais continua desativado por falta de autorização/credenciais do Serpro. Placa/chassi/Renavam podem ser cadastrados manualmente com validação básica.
