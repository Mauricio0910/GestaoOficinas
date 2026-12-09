// Fotografias de OS no Firestore Spark (sem Cloud Storage).
// Cada imagem comprimida é um documento próprio. Uso condicionado às regras seguras.
import { firebaseConfig, FIREBASE_TENANT_ID } from './firebase-config.js';

const SDK = '12.14.0';
const MAX_INPUT = 8 * 1024 * 1024;
const MAX_DATA_URL = 160 * 1024; // texto/base64 por foto, abaixo do limite de 1 MiB do documento
const MAX_PHOTOS = 6;
const MIME_ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
let services = null;

async function getServices() {
  if (services) return services;
  const [app, auth, fs] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/' + SDK + '/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/' + SDK + '/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/' + SDK + '/firebase-firestore.js')
  ]);
  const instance = app.getApps().length ? app.getApp() : app.initializeApp(firebaseConfig);
  services = { auth, fs, authInstance: auth.getAuth(instance), db: fs.getFirestore(instance) };
  return services;
}

async function authorized() {
  const svc = await getServices();
  const user = svc.authInstance.currentUser;
  if (!user || !user.emailVerified) throw new Error('Faça login com e-mail Firebase verificado.');
  const token = await user.getIdTokenResult();
  if (token.claims.oficinaId !== FIREBASE_TENANT_ID ||
      !['admin', 'gestor', 'tecnico'].includes(token.claims.oficinaRole)) {
    throw new Error('Sua conta não está autorizada para fotos desta oficina.');
  }
  return svc;
}

function message(root, value) {
  const target = root.querySelector('[data-photo-message]');
  if (target) target.textContent = value;
}

function photoCollection(svc, osId) {
  return svc.fs.collection(svc.db, 'oficinas', FIREBASE_TENANT_ID, 'ordens', String(osId), 'fotos');
}

async function compress(file) {
  if (!(file instanceof File) || !MIME_ALLOWED.includes(file.type) || !file.size || file.size > MAX_INPUT) {
    throw new Error('Selecione uma foto JPG, PNG ou WebP com até 8 MB.');
  }
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { throw new Error('Não foi possível abrir a fotografia selecionada.'); }
  try {
    const maxSide = 960, ratio = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * ratio));
    canvas.height = Math.max(1, Math.round(bmp.height * ratio));
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.75, 0.62, 0.5, 0.4, 0.3]) {
      const result = canvas.toDataURL('image/jpeg', quality);
      if (result.length <= MAX_DATA_URL) return result;
    }
    throw new Error('Imagem muito complexa. Faça outra foto ou escolha uma menor.');
  } finally {
    bmp.close?.();
  }
}

async function showGallery(osId, root) {
  const svc = await authorized();
  const snap = await svc.fs.getDocs(photoCollection(svc, osId));
  const target = root.querySelector('[data-photo-gallery]');
  target.replaceChildren();
  const photos = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm)));
  for (const photo of photos) {
    if (typeof photo.imagem !== 'string' || !photo.imagem.startsWith('data:image/jpeg;base64,')) continue;
    const box = document.createElement('div');
    box.className = 'os-photo-card';
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = 'Foto da vistoria';
    img.src = photo.imagem;
    const title = document.createElement('small');
    title.textContent = (photo.categoria || 'Vistoria') + ' · ' + new Date(photo.criadoEm).toLocaleString('pt-BR');
    const deleteButton = document.createElement('button');
    deleteButton.className = 'btn small danger';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Excluir';
    deleteButton.addEventListener('click', async () => {
      if (!confirm('Excluir esta fotografia da OS?')) return;
      try {
        await authorized();
        await svc.fs.deleteDoc(svc.fs.doc(photoCollection(svc, osId), photo.id));
        await showGallery(osId, root);
      } catch (err) { message(root, err.message); }
    });
    box.append(img, title, deleteButton);
    target.append(box);
  }
  message(root, photos.length + '/' + MAX_PHOTOS + ' fotografias nesta OS (Firestore gratuito).');
  return photos.length;
}

export async function mountFotosOS(osId, root) {
  if (!root) return;
  root.innerHTML = '<article class="card"><h3>Fotos e vistoria</h3><p class="hint">Fotos reduzidas e gravadas em documentos separados do Firestore. Sem Cloud Storage e sem custos obrigatórios de assinatura; sujeito à cota gratuita.</p><form data-photo-login class="form-grid"><label>E-mail Firebase<input name="email" type="email" autocomplete="username" required></label><label>Senha Firebase<input name="password" type="password" autocomplete="current-password" required></label><button type="submit" class="btn">Autorizar fotografias</button></form><form data-photo-upload class="form-grid" hidden><label>Etapa<select name="categoria"><option>Entrada</option><option>Avaria</option><option>Execucao</option><option>Saida</option></select></label><label>Fotografia<input type="file" name="imagem" accept="image/jpeg,image/png,image/webp" capture="environment" required></label><button type="submit" class="btn primary">Salvar fotografia</button></form><p data-photo-message role="status"></p><div data-photo-gallery class="os-photo-grid"></div></article>';
  const loginForm = root.querySelector('[data-photo-login]');
  const uploadForm = root.querySelector('[data-photo-upload]');
  const ready = async () => {
    await authorized();
    loginForm.hidden = true;
    uploadForm.hidden = false;
    await showGallery(osId, root);
  };
  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = loginForm.querySelector('button');
    button.disabled = true;
    try {
      const svc = await getServices();
      const form = new FormData(loginForm);
      await svc.auth.signInWithEmailAndPassword(svc.authInstance, String(form.get('email')), String(form.get('password')));
      await ready();
    } catch (err) { message(root, err.message); }
    finally { loginForm.reset(); button.disabled = false; }
  });
  uploadForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = uploadForm.querySelector('button');
    button.disabled = true;
    try {
      const svc = await authorized();
      const form = new FormData(uploadForm);
      const current = await svc.fs.getDocs(photoCollection(svc, osId));
      if (current.size >= MAX_PHOTOS) throw new Error('Limite de ' + MAX_PHOTOS + ' fotos atingido nesta OS.');
      const imagem = await compress(form.get('imagem'));
      await svc.fs.addDoc(photoCollection(svc, osId), {
        imagem, categoria: String(form.get('categoria')), criadoEm: new Date().toISOString(),
        autorUid: svc.authInstance.currentUser.uid, tipo: 'image/jpeg', versao: 1
      });
      uploadForm.reset();
      await showGallery(osId, root);
    } catch (err) { message(root, err.message); }
    finally { button.disabled = false; }
  });
  try { await ready(); } catch (err) { message(root, err.message); }
}
