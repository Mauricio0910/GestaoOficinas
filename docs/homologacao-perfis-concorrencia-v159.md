# Homologação v15.9 — Perfis e concorrência

## Status
Este pacote está na branch de homologação. Não integrar à produção até executar testes operacionais com pelo menos duas contas diferentes e revisão de isolamento de leitura por perfil.

## Perfis previstos
- **ADMIN:** acesso a todas as abas e gestão de contas.
- **GESTOR:** dashboard, OS, clientes, veículos, serviços, peças, comissões, logs e configurações.
- **ATENDENTE:** OS, clientes, veículos, serviços e peças (escrita somente em OS, clientes e veículos nas regras testadas).
- **MECANICO:** OS, veículos e serviços (escrita somente em ordens de serviço).
- **FINANCEIRO:** dashboard, OS e comissões (leitura apenas nesta fase).

A visibilidade dos menus é **apresentação**, não controle de segurança. As regras de Firestore reforçam permissões de ESCRITA por coleção; porém, as LEITURAS ainda permitem acesso autenticado a todo o conjunto operacional por causa da carga integral feita pelo aplicativo. Portanto esta versão **não garante confidencialidade granular** entre funções e requer refatoração de carregamento por perfil antes de habilitar produção com dados sensíveis.

## Controle de edição simultânea
A camada Firestore usa transação por conjunto de documentos alterados, comparando a cópia lida antes da edição com o documento atual. Se outro usuário gravou no intervalo, a escrita falha com `CONFLITO_DE_EDICAO` e o sistema mostra aviso persistente para atualizar. O bloqueio de novas gravações só sai depois de recarregar os dados.

A implementação não executa exclusões remotas por ausência do snapshot (comportamento já existente), e atualizações disparadas pela UI ainda podem mostrar mensagens de sucesso antes da confirmação no servidor. Não considerar este fluxo integralmente homologado até converter ações do app para `await saveDb()` com tratamento de erro e rollback local. Uso simultâneo no mesmo registro não foi validado manualmente.

## Como testar
1. Fazer backup atualizado e confirmar a versão estável 15.8 no GitHub Pages.
2. Em ambiente de homologação, simular contas de administrador, gestor, atendente, mecânico e financeiro.
3. Confirmar abas visíveis por papel e que menus escondidos não podem ser acessados por atalhos.
4. Confirmar no Firestore Emulator que mecânico não escreve cliente nem peça; atendente não escreve peça; financeiro não escreve OS.
5. Abrir a mesma OS em duas sessões; salvar mudanças diferentes e confirmar que a segunda operação recebe conflito, sem sobrescrever a primeira.
6. Confirmar que nova leitura/recarga resolve o bloqueio sem perder o registro já salvo.
7. Validar que fotografias de OS, dados históricos e login permanecem íntegros.

## Limites a resolver antes da publicação
- Carregamento Firestore granular por perfil em vez de ler todas as coleções.
- Mensagens de sucesso somente depois do retorno do Firestore e recuperação da UI após conflito.
- Regras por campo: mecânico não deve alterar valores de orçamento e campos financeiros da OS, mesmo que possa atualizar execução.
- Exclusões com operação atômica, confirmação e auditoria.
- Teste integrado de sessões simultâneas e testes de segurança multiempresa.
- Validação das regras publicadas no Firebase Console (o GitHub não publica regras automaticamente).
