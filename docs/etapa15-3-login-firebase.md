# Etapa 15.3 — Migração do login demonstrativo para Firebase Authentication

## Implementado na branch (não publicado)

- Campos do login não exibem mais e-mail/senha demonstrativos.
- A autenticação é feita pelo Firebase Authentication, aproveitando usuários existentes do projeto.
- E-mail precisa estar verificado e token conter `oficinaId` igual a `FIREBASE_TENANT_ID` e perfil `oficinaRole` válido.
- O token é restaurado automaticamente em sessões posteriores.
- Firestore é carregado apenas depois de autorização. Falha de acesso não abre dados no LocalStorage.
- A coleção `users` legada, com senhas em texto claro, deixou de ser carregada/escrita pelo novo cliente.
- Reset da base demo e importação JSON pelo navegador foram desativados para evitar sobrescrita acidental.
- Cache PWA atualizado.

## O que precisa ser feito no Firebase

O usuário **já existe no Firebase Authentication**, mas isso por si só não concede acesso a uma oficina. Um administrador precisa atribuir claims ao UID verificado:

```bash
npm install
node scripts/atribuir-claims.mjs UID_DA_CONTA oficina_demo admin
```

O comando deve ser executado em ambiente administrativo seguro, com Firebase Admin SDK e credenciais obtidas localmente. Não publique arquivos de conta de serviço no GitHub.

Valide se `FIREBASE_TENANT_ID` é `oficina_demo` ou o tenant correto. Não atribua acesso à oficina errada.

## Pendências críticas

1. Os documentos `oficinas/{tenant}/users/*` legados podem conter senhas: faça backup e limpeza administrativa após confirmar que os funcionários/identificações foram migrados.
2. A nova aplicação não utiliza mais esses usuários como login, mas módulos que dependem de funcionário/mecânico devem migrar para uma coleção própria `funcionarios`, sem senhas.
3. `firebase-db.js` ainda usa sincronização integral por documento (risco de conflito entre sessões). A exclusão automática de documentos foi desativada, mas precisamos refatorar gravação incremental antes de uso multiusuário.
4. **Nunca implantar** as novas regras de Firestore isoladamente antes de confirmar os claims, testar as funcionalidades e assegurar que os dados antigos foram preservados.
5. Testar no Firebase Emulator e em homologação: usuário válido, não verificado, sem claims, outra oficina, carregamento e gravação com permissões corretas.
6. As fotografias estão no Firestore gratuito em versão compactada, com limite de tamanho e cota. Não habilitar dados pessoais reais enquanto regras públicas permanecerem no servidor.

## Produção

O GitHub Pages permanece inalterado. Esta branch foi deixada em rascunho para homologação. Fazer merge apenas após corrigir os riscos pendentes.
