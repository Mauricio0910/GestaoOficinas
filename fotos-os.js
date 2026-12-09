// Produção: a galeria não aceita dados de clientes antes do isolamento do Firestore.
// Versão plenamente operacional em desenvolvimento no PR #1.
export function mountFotosOS(osId, root) {
  if (!root) return;
  root.innerHTML = `
    <article class="card">
      <h3>Fotos e vistoria do veículo</h3>
      <p class="hint">Ordem de serviço vinculada: ${String(osId).replace(/[^a-zA-Z0-9_-]/g,'')}</p>
      <div class="notice">
        O registro fotográfico está preparado, mas o envio ao Firestore está temporariamente
        bloqueado nesta versão. Precisamos publicar as regras de acesso por oficina para
        garantir que fotos de clientes não fiquem públicas.
      </div>
      <div class="form-grid">
        <label>Etapa
          <select disabled><option>Entrada</option><option>Avaria</option><option>Execução</option><option>Saída</option></select>
        </label>
        <label>Fotografia
          <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled>
        </label>
      </div>
      <p class="hint">Nenhuma foto será enviada ou armazenada até que o acesso protegido seja homologado.</p>
    </article>`;
}
