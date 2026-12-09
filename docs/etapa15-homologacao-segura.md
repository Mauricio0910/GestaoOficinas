# Plano de homologação segura — Etapa 15.1

Status: branch de desenvolvimento, sem implantação de regras no Firebase de produção.

## Segurança identificada

1. A autenticação atual do aplicativo compara senha com o campo `users.senha` salvo no Firestore, sem Auth.
2. A regra `firestore.rules` da versão principal permite acesso público.
3. O módulo `firebase-db.js` sincroniza coleções completas por comparação e exclusão de IDs, podendo sobrescrever alterações concorrentes.
4. A primeira implementação de fotos adiciona Firebase Auth específico para imagens. **Não significa que todo o aplicativo já esteja seguro.**

**Não publique fotos reais ou dados de clientes em produção enquanto estas pendências existirem.**

## Entregues nesta atualização

- `firebase/firestore.secure-staging.rules`: modelo de regras isoladas por `oficinaId` e roles. Bloqueia leitura de `users` legados porque possuem senhas.
- `scripts/atribuir-claims.mjs`: ferramenta administrativa para atribuir claims no Firebase Auth. Executar somente em ambiente confiável com credencial ADC, jamais no navegador.
- `scripts/validar-estrutura.mjs`: verificação estática dos arquivos.
- `styles.css`: galeria adaptável às telas desktop e celular.

## Etapas obrigatórias antes de publicar o novo Firestore seguro

1. Exportar backup verificável do Firestore e garantir ponto de restauração.
2. Habilitar Firebase Authentication e criar contas, verificar emails e definir claims por UID.
3. Remover senhas legadas de todos os documentos `users` e eliminar o login do MVP.
4. Alterar o carregamento para autenticar **antes** de consultar Firestore; retirar seed automático em produção.
5. Substituir sincronização de coleções inteiras por alterações pontuais, com transações ou proteção de revisão quando apropriado.
6. Testar regras no Firebase Emulator e homologar diversos usuários/oficinas. O arquivo seguro bloqueia propositalmente a coleção `users` até essa migração.
7. Configurar Firebase Cloud Storage e suas regras, testar upload, leitura e bloqueio entre oficinas e revisar CORS.
8. Validar LGPD, retenção, exclusão de OS/fotos, limites no backend e custos.
9. Somente depois liberar o PR e implantar. **Nunca implante estas regras isoladamente na aplicação atual.**

## Execução das ferramentas

Na cópia administrativa do repositório, com Node LTS e credenciais administrativas configuradas localmente:

```bash
npm install
npm run check
node scripts/atribuir-claims.mjs UID_DA_CONTA oficina_demo admin
```

O comando acima concede acesso real. Use apenas UID de usuário verificado e autorização do administrador da oficina. Não inclua credenciais ou arquivos de conta de serviço no Git.

## SENATRAN

O conector segue desativado até credenciamento e disponibilização de especificação/credenciais do Serpro. Nunca colocar token, certificado ou segredo no cliente GitHub Pages.
