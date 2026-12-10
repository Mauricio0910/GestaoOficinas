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

## Atualização de 10/12/2026 — Segunda rodada

- Corrigido o erro de `querySelector(...).forEach` na abertura das abas. Agora utiliza `querySelectorAll`.
- Definida a carga inicial de coleções por perfil, após verificar o próprio vínculo no Firestore.
- Restringida a listagem de logs a gestores; cada colaborador só pode consultar por ID seus próprios registros de auditoria.
- Definidas restrições de campo para atualizações de OS por mecânicos, vedando preços, valores de peças e comissões. OS faturada ou cancelada não pode ser alterada pelo mecânico.
- Cadastro e atualização de OS, status, clientes, veículos, peças, serviços, itens da OS, assinatura e emissão de garantia passaram a exigir confirmação do Firestore antes da mensagem de sucesso nas rotinas alteradas.
- Bloqueadas exclusões de OS e cadastros que antes apenas removiam da interface sem exclusão remota (não confundir com exclusão permanente).
- Proteção de conflito considera documentos legados cujo ID existe apenas no caminho Firestore.

### Limitações de liberação

**Não publicar regras e não mesclar PR #3 sem homologação complementar.** Apesar do isolamento por coleção, documentos `ordens` contêm no mesmo registro campos comerciais (valores de peças, serviços, totais e comissões) e técnicos (diagnóstico, execução, checklist), de modo que a leitura autorizada de uma OS pelo mecânico ainda pode revelar dados comerciais. A solução definitiva requer separar dados comerciais em documentos próprios com regras restritas e criar projeções operacionais limitadas para a equipe técnica.

O mecanismo de alteração concorrente deve passar por teste integrado de dois navegadores em uma mesma OS com dados reais de homologação; o teste no emulador confirma a regra e transação de exemplo, mas não substitui teste completo da aplicação.

Verificar ainda as rotinas de auditoria apenas de leitura, licenciamento e exportação, e operações de limpeza/desativação que precisam de política explícita.

## Atualização de 10/12/2026 — Terceira rodada: segregação comercial/técnica

### Estrutura proposta (não aplicada à produção)

- A coleção legada `oficinas/{id}/ordens/{osId}` continua sendo **comercial**, podendo incluir peças, serviços, custos, preços e comissões. Leitura e escrita restritas a ADMIN/GESTOR; FINANCEIRO tem somente leitura.
- A nova coleção `oficinas/{id}/ordensTecnicas/{osId}` contém uma projeção com lista estrita de campos técnicos, resumo limitado de cliente/veículo e `mecanicosIds` (UIDs do Firebase Authentication).
- O MECANICO pode consultar via `where('mecanicosIds','array-contains', seuUid)` somente OS técnicas a ele atribuídas, e só altera diagnóstico, horário e autoria, sem poder editar preços ou atribuição.
- O ATENDENTE vê projeções técnicas, mas nesta fase não tem escrita ou cadastro comercial. Sua aba de trabalho está temporariamente limitada a OS técnicas.
- Fotos do mecânico exigem atribuição na projeção correspondente. ADMIN e GESTOR mantêm acesso e o ATENDENTE pode consultar fotos operacionais.
- Funcionários operacionais não recebem mais a configuração integral da oficina (licenciamento e comissões).
- A aplicação usa uma tela de OS técnica independente para não executar o renderer comercial `calcOs` nem os formulários de preços.
- Quando ADMIN/GESTOR altera uma OS comercial, a projeção técnica derivada é gravada na **mesma transação** e sob detecção de conflito. Ordens antigas permanecem íntegras até migração explícita.

### Migração segura sem publicação automática

O script `scripts/preparar-os-tecnicas.mjs` transforma um backup estruturado em projeções técnicas **offline**, sem alterar o Firebase. É obrigatório indicar um mapeamento explícito dos IDs antigos dos mecânicos para os UIDs reais no Authentication; ordens com identificação pendente ficam em relatório e não são publicadas. O diretório privado de resultados está bloqueado no `.gitignore`.

**Não colocar backups reais ou documentos com dados de clientes no GitHub.** Não divulgar UID ou senha. A importação futura precisará ser executada por conta administradora com backup prévio, contagem de OS e validação de amostras.

### Pendências para liberação

1. Executar migração real controlada dos documentos existentes e conciliar mecânicos antigos vs UID Firebase (nenhuma importação live foi feita).
2. Garantir que textos livres de reclamação e diagnóstico não incluam dados financeiros ou pessoais desnecessários, pois não é possível validar semanticamente apenas pelo nome do campo.
3. Validar fotografias, execução, atendimento e concorrência em **dois navegadores reais**, usando dados de homologação separados da produção.
4. Revisar campos técnicos aninhados e regras de escrita para todo o modelo de inspeção técnica.
5. Verificar que o financeiro só lê dados de que necessita e que a política de LGPD para nomes/placas está aprovada.
6. Não mesclar PR #3 nem publicar `firebase/firestore.membros-staging.rules` até que essas verificações sejam concluídas.

O sistema público segue **15.8**; esta etapa é desenvolvimento e testes em branch privada de homologação, não uma migração concluída.

## Atualização de 10/12/2026 — Quarta rodada: conciliação diagnóstica

- Projeções técnicas novas armazenam `diagnosticoOrigem` como base para comparação contra a OS comercial.
- Mecânico edita `diagnostico` na projeção; não recebe nem grava a OS comercial.
- Gestor/administrador visualiza o comando **Conciliar diagnóstico** na OS quando `diagnostico` difere de `diagnosticoOrigem`.
- A conciliação utiliza transação Firestore que lê **ambas as versões** e compara a versão comercial à origem técnica. Se coincidirem, altera somente o diagnóstico comercial e a origem da projeção, registrando log com UID do gestor na mesma transação. Preços, estoque, serviços, comissões e fotos não são alterados.
- Caso o gerente tenha alterado o diagnóstico em paralelo, a operação falha por conflito e exige revisão manual; nada é sobrescrito.
- Antes de gravar uma alteração gerencial na OS, a persistência verifica se existe diagnóstico técnico não conciliado e interrompe a atualização para proteger o trabalho da equipe.
- A gravação da gerência deixa de reescrever projeções carregadas anteriormente; só as deriva de atualizações comerciais confirmadas.
- Após conciliar, o aplicativo recarrega a tela para obter a versão atual, prevenindo gravações com dados de cache antigos.

### Requisitos antes da produção
- Documento técnico antigo precisa ser reconstruído com `diagnosticoOrigem` por migração supervisionada, pois o campo não existia antes.
- Realizar testes em **duas contas reais** e verificar regras de fotografia e acesso do mecânico a apenas sua OS.
- Criar etapa de importação com backup completo e validação de contagens/atribuições por UID, executável somente após aprovação explícita.
- A implementação atual concilia **diagnóstico**, não o checklist completo nem etapas de execução; não há sincronização bidirecional irrestrita por motivo de segurança.
- Permanecer na versão pública **15.8**, sem mexer nas regras Firestore enquanto a migração não for homologada.

## Atualização de 10/12/2026 — Quinta rodada: pré-importação estrita do histórico

Arquivos:
- `scripts/preparar-os-tecnicas.mjs`: produz projeções locais a partir do backup completo e de um mapeamento de IDs antigos para UIDs Firebase. **Não gera `ordensTecnicas.json` se algum ID for duplicado ou uma OS tiver mecânico sem UID mapeado.**
- `scripts/validar-plano-os.mjs`: compara todas as identidades da origem com as projeções, verifica perfis `MECANICO` **ativos**, detecta UIDs repetidos e bloqueia sobreposição com documentos técnicos existentes.
- `scripts/testar-plano-os.mjs`: casos de aprovação, UID inativo, perfil incorreto, destino preexistente, projeção parcial, IDs duplicados e diagnóstico de origem faltante.
- `ordens-projecoes.js`: também valida campos aninhados do checklist/inspeção, impedindo inserção de custos e comissões fora da lista permitida.

### Execução somente OFFLINE, em computador autorizado
Guardar `backup.json`, `mapeamento-uid.json`, `membros.json` e `existentes.json` **fora da pasta do GitHub**, com proteção de acesso. Os arquivos `membros.json` e `existentes.json` precisam ser exportações atualizadas do **mesmo tenant**, sem senhas. A lista de membros deve conter UID, perfil e ativo.

```sh
node scripts/preparar-os-tecnicas.mjs backup.json mapeamento-uid.json migracao-privada
node scripts/validar-plano-os.mjs migracao-privada/ordensTecnicas.json backup.json membros.json existentes.json
```

O segundo comando só deve ser usado se o primeiro produziu `ordensTecnicas.json` e retornou `prontoParaPreValidacao=true`. O resultado apresenta `prontoParaImportacao`, SHA-256 do conjunto e pendências. **Isto não envia nada ao Firebase e não constitui autorização para executar a importação.**

Não usar `existentes.json=[]` por conveniência: é obrigatório exportar e conferir a coleção de destino efetiva antes do pré-voo. Se a coleção estiver vazia, o arquivo `[]` deverá representar a consulta real ao tenant correto. Havendo registros preexistentes, a importação é bloqueada por padrão para evitar sobrescrita.

Após o pré-voo: revisar amostras de OS e fotos, backup restaurável, executar testes em Firebase Emulator e ensaio com duas contas; só então preparar autorização de migração na oficina real. Nenhum dado de produção foi migrado nesta rodada.

## Atualização de 10/12/2026 — Sexta rodada: ensaio transacional no emulador

Foi criado `scripts/ensaiar-importacao-emulador.mjs`, que **não contém conexão ao Firebase de produção**. Exige projeto com prefixo `demo-`, host local `localhost` ou `127.0.0.1`, e usa unicamente o tenant `oficina_teste_migracao`.

### Salvaguardas
1. O modo padrão realiza pré-voo sem escrever documentos.
2. Uma escrita sintética no emulador requer argumento `--gravar-no-emulador` e SHA-256 do conjunto efetivamente conferido no relatório de pré-validação (`--sha256=<hash>`).
3. Limite inicial de **40 documentos** por transação; quantidades maiores exigem projeto de importação particionada com retomada auditada, ainda não implementado.
4. O algoritmo verifica ausência de cada destino, lê novamente todos os destinos **dentro da mesma transação** e só cria documentos se todos continuarem ausentes. Havendo colisão, nenhuma OS da transação é gravada.
5. Depois da operação sintética, compara checksums dos documentos no destino com os originais.
6. Importações repetidas do mesmo conjunto são recusadas: não é permitido substituir OS técnicas existentes.

### Execução de homologação com dados sintéticos
No workflow da branch, o Firebase Emulator é iniciado sem credenciais de produção, e os testes `scripts/testar-regras.cjs` e `scripts/testar-ensaio-importacao.mjs` verificam autorização, prévia sem escrita, criação controlada e tentativa de segunda importação.

**Não executar essa rotina contra a oficina real e não usar dados pessoais de clientes nos artefatos do GitHub.** Nenhum ensaio comprova a integridade da base real antes de disponibilizar um backup restaurável e o mapeamento verificado de mecânicos. Para importação em produção será necessário um utilitário diferente, com aprovação específica, backup completo, loteamento transacional e retomada segura.

## Atualização de 10/12/2026 — Sétima rodada: duas sessões autenticadas

Novo ensaio automatizado em `scripts/testar-duas-sessoes.mjs`, com três identidades Firebase independentes (ADMIN, GESTOR, MECANICO) e dados sintéticos de uma mesma ordem. Verifica que:
- Um gestor com cópia antiga da OS comercial não pode desfazer atualização anterior do administrador; a transação detecta `CONFLITO_DE_EDICAO`.
- O mecânico altera o diagnóstico na projeção segregada, sem alterar preços, custos, status comercial ou comissões.
- Gerente não consegue sobrescrever o diagnóstico pendente do mecânico na projeção.
- A conciliação posterior transfere apenas o diagnóstico e preserva os demais campos.
- Todo o teste usa projeto `demo-concorrencia-oficinas` e não acessa produção.

**Limitação:** são sessões autenticadas independentes do Firestore SDK no emulador, não navegadores reais. Antes da publicação continuam necessários testes ponta a ponta da interface e teste de carga na oficina com contas reais e dados controlados.

## Atualização de 10/12/2026 — Oitava rodada: interface Chromium

Incluído `scripts/testar-interface-navegador.mjs`, executado no GitHub Actions com Playwright/Chromium e servidor HTTP local. O módulo de aplicativo real (`app.js`) é carregado com conectores Firebase substituídos por respostas sintéticas apenas durante o teste. **Não existe login ou consulta ao Firebase de produção nesse ensaio.**

### Cenários verificados automaticamente
- Formulário de login e botão Esqueci minha senha com mensagem de orientação.
- Abertura do aplicativo no perfil ADMIN e navegação para Ordens de Serviço.
- Perfil MECANICO: somente aba técnica autorizada; dashboard e ação Nova OS escondidos.
- Mecânico abre OS técnica, vê apenas diagnóstico/veículo sem monetização e salva o diagnóstico em armazenamento simulado.
- Perfil ATENDENTE: consulta técnica de somente leitura; não existe comando para salvar diagnóstico.
- Ausência de exceções JavaScript não tratadas nesses fluxos.

### Falha detectada e corrigida
O teste revelou que `showMain()` utilizava `querySelector` para iterar abas, causando erro de login. Corrigido para `querySelectorAll` via helper `$$`. Também foi necessária a aplicação da classe CSS `.hidden` aos menus proibidos, porque o atributo HTML `hidden` isolado podia ser sobreposto pelo estilo dos botões.

### Limitações
Estes testes são de interface **com backend simulado**, não homologação de ponta a ponta contra credenciais e regras reais. O teste de concorrência entre contas permanece separado no Firebase Emulator. São necessários testes controlados em duas sessões reais e a migração auditada dos históricos antes de qualquer deploy da 15.9.

A versão de produção 15.8, o Firebase e os dados reais permanecem sem alterações nesta rodada.

## Atualização de 10/12/2026 — Nona rodada: galeria técnica e cobertura de perfis

- A tela da OS técnica ganhou comando **Fotos da OS**: carrega a galeria somente quando o usuário abre o painel, delegando o acesso ao módulo `fotos-os.js`. A autorização permanece no Firestore por perfil e pela atribuição da OS ao mecânico; o HTML não é barreira de segurança.
- A persistência agora separa a lista de coleções graváveis por perfil: MECANICO altera somente `ordensTecnicas`, enquanto ATENDENTE e FINANCEIRO não realizam gravação através da camada genérica. O carregamento de configurações locais deixa de provocar tentativa de escrita em `meta/config` por um mecânico.
- O teste Chromium foi estendido para cinco papéis: ADMIN, GESTOR, FINANCEIRO, MECANICO e ATENDENTE. Abre e fecha galeria técnica simulada, verifica a edição de diagnóstico somente por MECANICO e confere quais abas/ações ficam ocultas para gerência, financeiro e operação.
- O backend do Chromium é simulado: os testes visuais **não consultam imagens ou documentos reais** e não confirmam operação das câmeras físicas. As regras de acesso são testadas separadamente no Firestore Emulator.
- Não mesclar PR #3 até passar CI e ensaios em dois navegadores reais, com usuários e backup de uma base exclusivamente de homologação.

Ponto de atenção: o atendente ainda usa consulta técnica somente leitura até definição e homologação de seus comandos de recepção; esta limitação não deve ser confundida com conclusão integral do módulo de atendimento.

## Atualização de 10/12/2026 — Décima rodada: segurança de fotografias

- Regras do Firestore: `ATENDENTE` pode consultar fotos, mas não cadastrar nem excluir; `MECANICO` só gerencia fotos quando está vinculado à projeção técnica da OS. `ADMIN` e `GESTOR` permanecem autorizados em OS existentes.
- Criação de foto em OS sem documento comercial ou projeção técnica agora é recusada; evita imagens órfãs.
- Retirada da atribuição do mecânico impede imediatamente nova consulta e exclusão das fotos da OS.
- A tela `fotos-os.js` aceita opção `readOnly`: oculta o formulário de captura e os controles de exclusão ao atendente.
- A tela técnica passa `readOnly:true` para atendente; o mecânico mantém captura móvel conforme autorização do Firestore.
- Testes de regras foram ampliados para fotos órfãs, revogação, acesso do atendente e ausência de autorização do financeiro; o Chromium usa um stub específico que distingue consulta de edição na galeria.

**Não confundir simulação de galeria com ensaio de câmera física.** Captura em celular/tablet e regras em projeto real ainda requerem homologação supervisionada, sem alterar produção.

## Atualização de 10/12/2026 — Décima primeira rodada: teste do módulo real de fotos

Criado `scripts/testar-fotos-mobile.mjs` e incluído no job Chromium da branch. O teste carrega o código de produção do módulo `fotos-os.js` (com apenas a inicialização Firebase substituída por armazenamento em memória), em telas emuladas de smartphone 390 × 844 e tablet 820 × 1180.

Cenários: campo de câmera com `capture="environment"`, seleção de imagem, prévia, compressão JPEG, registro do UID autor, seis fotografias por OS, bloqueio da sétima, exibição da galeria, exclusão e modo somente leitura sem comandos de exclusão. O teste não captura imagens de câmera física e não usa Firebase real.

A bateria tradicional Firestore Emulator continua distinta, para que o teste visual não substitua as regras efetivas do banco. A versão pública 15.8 permanece preservada e a versão 15.9 não pode ser liberada antes dos testes finais com aparelhos reais, UIDs reais de homologação e importação controlada do histórico.
