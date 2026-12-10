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
  if (!user) throw new Error('Entre no GestãoOficinas com sua conta Firebase.');
  // A regra de segurança do Firestore faz a autorização por UID e oficina.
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

async function showGallery(osId, root, options = {}) {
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
    const podeExcluir = options.readOnly !== true;
    const deleteButton = document.createElement('button');
    deleteButton.className = 'btn small danger';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Excluir';
    deleteButton.addEventListener('click', async () => {
      if (!confirm('Excluir esta fotografia da OS?')) return;
      try {
        await authorized();
        await svc.fs.deleteDoc(svc.fs.doc(photoCollection(svc, osId), photo.id));
        await showGallery(osId, root, options);
      } catch (err) { message(root, err.message); }
    });
    box.append(img, title);
    if (podeExcluir) box.append(deleteButton);
    target.append(box);
  }
  message(root, photos.length + '/' + MAX_PHOTOS + ' fotografias nesta OS (Firestore gratuito).');
  return photos.length;
}

export async function mountFotosOS(osId, root, options = {}) {
  if (!root) return;
  root.innerHTML = '<article class="card"><h3>Fotos e vistoria do veículo</h3><p class="hint">No celular ou tablet, use Tirar foto para abrir a câmera traseira. Também pode escolher uma fotografia existente. Até 6 fotos por ordem, comprimidas para o Firestore gratuito.</p><form data-photo-upload class="form-grid"><label>Etapa<select name="categoria"><option>Entrada</option><option>Avaria</option><option>Execucao</option><option>Saida</option></select></label><label>Tirar foto com câmera<input type="file" name="camera" accept="image/*" capture="environment"></label><label>Ou escolher imagem existente<input type="file" name="imagem" accept="image/jpeg,image/png,image/webp"></label><div class="full"><img data-photo-preview alt="Prévia da foto escolhida" style="display:none;max-width:280px;max-height:200px;object-fit:contain;border-radius:12px"></div><button data-photo-save type="submit" class="btn primary">Salvar fotografia na OS</button><button data-photo-refresh type="button" class="btn">Atualizar galeria</button></form><p data-photo-message role="status" aria-live="polite"></p><div data-photo-gallery class="os-photo-grid"></div></article>';
  const form = root.querySelector('[data-photo-upload]');
  if (options.readOnly === true) {
    form.classList.add('hidden');
    root.querySelector('p.hint').textContent =
      'Consulta de fotos da OS. Este perfil não tem permissão para enviar ou excluir imagens.';
  }
  const camera = form.elements.camera;
  const fileInput = form.elements.imagem;
  const preview = root.querySelector('[data-photo-preview]');
  let selected = null;
  let previewUrl = null;
  function choose(file, other) {
    selected = file || null;
    if (other) other.value = '';
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    preview.style.display = 'none';
    if (selected) {
      previewUrl = URL.createObjectURL(selected);
      preview.src = previewUrl;
      preview.style.display = 'block';
      message(root, 'Foto selecionada. Clique em Salvar fotografia na OS.');
    }
  }
  camera.addEventListener('change', () => choose(camera.files?.[0], fileInput));
  fileInput.addEventListener('change', () => choose(fileInput.files?.[0], camera));
  root.querySelector('[data-photo-refresh]').addEventListener('click', () => showGallery(osId, root, options).catch(err => message(root, err.message)));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = root.querySelector('[data-photo-save]');
    button.disabled = true;
    try {
      if (!selected) throw new Error('Tire uma foto ou selecione uma imagem.');
      const svc = await authorized();
      const existing = await svc.fs.getDocs(photoCollection(svc, osId));
      if (existing.size >= MAX_PHOTOS) throw new Error('Limite de 6 fotos por OS atingido.');
      message(root, 'Comprimindo e salvando fotografia...');
      const imagem = await compress(selected);
      await svc.fs.addDoc(photoCollection(svc, osId), {
        imagem, categoria: String(form.elements.categoria.value), criadoEm: new Date().toISOString(),
        autorUid: svc.authInstance.currentUser.uid, tipo: 'image/jpeg', versao: 1
      });
      form.reset();
      choose(null, null);
      await showGallery(osId, root, options);
    } catch (err) { message(root, 'Não foi possível salvar: ' + err.message); }
    finally { button.disabled = false; }
  });
  try { await showGallery(osId, root, options); }
  catch (err) { message(root, 'Não foi possível carregar fotos: ' + err.message); }
}
