// Verificações estáticas básicas para detectar configuração insegura.
// Execute com node scripts/validar-estrutura.mjs
import {readFileSync, existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('app.js'),storage=read('firebase/storage.photos.rules'),firestore=read('firebase/firestore.secure-staging.rules');
assert(app.includes('mountFotosOS(os.id'), 'A aba de fotos não foi integrada');
assert(app.includes('validarIdentificacaoVeicular(obj)'), 'Validação veicular ausente');
assert(storage.includes('request.auth.token.oficinaId == oficinaId'), 'Falta isolamento por oficina no Storage');
assert(!firestore.includes('allow read, write: if true'), 'Regras públicas detectadas na configuração de homologação');
assert(firestore.includes('allow read, write: if false'), 'Proteção dos usuários legados ausente');
assert(existsSync(new URL('../senatran-adapter.js',import.meta.url)));
console.log('Verificação estática aprovada. Isto NÃO substitui testes Firebase Emulator, CORS e homologação real.');
