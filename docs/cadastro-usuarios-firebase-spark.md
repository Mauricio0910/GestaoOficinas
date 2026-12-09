# GestãoOficinas Pro — Cadastro de usuários sem Console (Firebase Spark)

## Situação

Implementação preparada na branch `feature/cadastro-usuarios-firebase-20261209`. A versão principal pode ser atualizada após a criação do membro ADMIN; o uso por outros funcionários depende das regras de autorização e dos testes por perfil.

O administrador poderá informar **nome, e-mail/login e perfil**, clicar em **Criar login e gerar senha**, copiar uma senha aleatória inicial e orientar o funcionário a verificar o e-mail. Não há instalação no Windows 7, nem Cloud Functions pagas.

### Funcionamento técnico

- `usuarios-firebase.js` abre uma segunda instância temporária do Firebase Authentication apenas durante a criação de conta. A sessão do administrador não é substituída.
- `createUserWithEmailAndPassword` cria a conta no mesmo projeto do Firebase.
- Um documento **sem senha** é gravado em `oficinas/oficina_demo/membros/{UID_DO_FUNCIONARIO}`.
- A senha inicial é mostrada apenas uma vez e não é armazenada no Firestore nem em logs. Envie-a em canal privado. A alteração posterior deve ser feita pelo usuário com a recuperação de senha do Firebase.
- E-mail de verificação é enviado pelo Firebase. Se houver falha, informe ao funcionário e execute recuperação/verificação antes de autorizar uso.
- Administrador pode bloquear/reativar o acesso mudando `ativo` na associação. Isso **não exclui** a conta Firebase Authentication, apenas bloqueia o uso dos dados com regras do Firestore.
- A tela não permite criar novos administradores; novos perfis são subordinados ao membro ADMIN já criado no Firestore. Os novos perfis são GESTOR, ATENDENTE, MECANICO e FINANCEIRO.

## Preparação uma única vez — sem Cloud Shell

### 1. Backup
Faça backup dos dados da oficina e confira que o login do UID atual funciona. A coleção legada `users` pode conter senhas em texto claro e deve ser migrada/depois eliminada em processo separado.

### 2. Criar o vínculo do administrador
Em https://console.firebase.google.com/project/gestaooficinas-9f93b/firestore/data

1. Abra `oficinas` → `oficina_demo`.
2. Crie a subcoleção **membros**.
3. Crie um documento usando **exatamente o UID do seu usuário atual** como identificador, não um ID automático.
4. Adicione estes campos:
   - `nome` (string): Nome do administrador
   - `email` (string): E-mail usado no Authentication
   - `perfil` (string): **ADMIN**
   - `ativo` (boolean): **true**
   - `criadoEm` (string): por exemplo `2026-12-09T15:00:00.000Z`
   - `criadoPor` (string): o mesmo UID
5. Salve e confirme que o documento aparece em `oficinas/oficina_demo/membros/SEU_UID`.

### 3. Testar e publicar o código do cadastro

Após criar o documento do administrador, o novo código pode ser publicado por merge do PR #2 em `main`, com os testes passando. A versão nova valida o vínculo do administrador; sem esse documento o login será impedido. Faça backup antes.

Sob a regra atual restrita ao UID do administrador, **somente o administrador seguirá conseguindo acessar os dados**. Os novos funcionários poderão ser criados no Authentication, mas só terão acesso ao sistema depois da publicação das regras da etapa 4.

### 4. Publicar regras completas e restritivas

Em https://console.firebase.google.com/project/gestaooficinas-9f93b/firestore/rules substitua **todo** o conteúdo pela versão de `firebase/firestore.membros-staging.rules`. **A regra agora identifica o ADMIN pelo documento `membros/UID` que já foi cadastrado, sem colar UID no código.** Não acrescente as novas regras às antigas: as permissões são agregadas (OR).

**Publicar apenas depois de atualizar o código da `main`**. A aplicação antiga ainda grava documentos da coleção `users` e falharia com a regra nova. O ambiente de homologação deve validar usuários por papel antes da liberação geral.

### 5. Testar com um funcionário

Entre em Usuários → Criar login e gerar senha. Use inicialmente um e-mail de teste seu, diferente do administrador, para testar com segurança. A conta deverá receber o e-mail de verificação, aparecer em `membros/{uid}` e conseguir acesso após verificar o endereço.

## Atenção aos limites de segurança

O SDK Web do Firebase Auth permite cadastro de contas via `createUserWithEmailAndPassword` sem intervenção do Admin SDK. Isso significa que **qualquer pessoa com a configuração pública do Firebase pode tentar criar uma conta no Authentication** se a criação por senha estiver habilitada. O que impede acesso a dados é a regra do Firestore: sem documento de vínculo ativo criado por administrador, nenhuma consulta à oficina é permitida.

Se seu negócio exigir impedir a criação das próprias contas no Firebase Authentication ou excluir/suspender contas no nível do provedor, precisará de um backend com Admin SDK protegido; essa ação não pode ser implementada com segurança só no GitHub Pages.

Os módulos operacionais podem precisar de ajustes adicionais para as restrições por perfil (por exemplo, FINANCEIRO fica com acesso somente leitura nesta política de teste). **Não confunda criar a conta com homologar permissões de todos os módulos.**

O mecanismo de salvar registros do app foi alterado nesta branch para gravar somente documentos que mudaram; excluídos continuam precisando de operação explícita e ainda existem riscos de concorrência em alterações simultâneas. Valide em homologação.

## Validação mínima obrigatória

1. Administrador loga com o UID correto e vê a lista da nova aba Usuários.
2. Cadastro gera conta de funcionário no Authentication **e** documento `membros/{uid}`.
3. O administrador permanece logado após criar a conta.
4. Funcionário verifica o e-mail e consegue logar.
5. Funcionário não vê a aba de gestão de usuários.
6. Funcionário sem vínculo, bloqueado ou com outra oficina não lê clientes, OS ou fotografias.
7. ADMIN consegue bloquear/reativar funcionário imediatamente por regras.
8. O envio e a exclusão de fotos continuam funcionando para perfis operacionais autorizados.
9. Cliente de outra oficina e conta não autenticada recebem `permission-denied`.
10. A coleção `users` legada não é lida por funcionários e não é regravada automaticamente.

**Se o Auth criar a conta mas falhar ao gravar o vínculo**, NÃO tente recadastrar com o mesmo e-mail. O sistema exibirá o UID para recuperação manual, pois apagar conta Authentication exige Admin SDK.
