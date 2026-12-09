# Etapa 15 — GitHub Pages, fotografias e SENATRAN

O sistema original utiliza GitHub Pages e Firestore. O layout e o login legado foram preservados.

## Fotos
O arquivo fotos-os.js adiciona a aba Fotos e vistoria dentro da OS. Exige Firebase Authentication com e-mail verificado e custom claims oficinaId = FIREBASE_TENANT_ID e oficinaRole igual a admin, gestor ou tecnico. Cadastre os usuários autorizados no Firebase Authentication e atribua claims por Firebase Admin SDK em ambiente administrativo seguro; não faça essa atribuição no navegador.

Habilite Cloud Storage, configure CORS para a origem https://mauricio0910.github.io e publique as regras em firebase/storage.photos.rules após revisão. Verifique exigências de plano e custos. JPG, PNG, WebP até 5 MB; limite de 20 por OS verificado no cliente (para limite obrigatório implementar backend). As imagens não ficam no GitHub.

**ALERTA:** A regra atualmente versionada em firestore.rules permite acesso público aos dados; não implante dados reais antes de corrigir autenticação e isolamento multioficina. Não substituímos regras existentes automaticamente para evitar interrupção da aplicação, mas é necessário corrigir antes da liberação comercial.

## SENATRAN
Placa, chassi e Renavam já constavam no formulário existente. O novo arquivo senatran-adapter.js prepara validação de formato e bloqueio explícito da consulta oficial; nenhuma credencial governamental foi fornecida. Integração somente depois de autorização SENATRAN e contratação Serpro via backend seguro.
- https://centraldeajuda.serpro.gov.br/consultasenatran/documentacao/
- https://credencia.serpro.gov.br/

## Homologação
1. Configure usuários Auth de teste e claims (não usar login demo para fotos).
2. Publique regras de Storage em homologação após revisão.
3. Abra uma OS e a aba Fotos e vistoria, autorize com Firebase Auth.
4. Faça upload, visualize no segundo dispositivo, exclua.
5. Teste uma conta de outra oficina e uma conta sem login: devem ser bloqueadas.
6. Revise LGPD, exclusão de imagens ao excluir OS, backup e retenção.
7. Faça merge depois da homologação.