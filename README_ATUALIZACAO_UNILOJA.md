# GestãoOficinas Pro — atualização de integração UniLoja

Pacote incremental para importar no **GitHub Codespaces** sem sobrescrever `firebase-config.js`, frontend existente ou arquivos SQL anteriores.

**Inclui:** scripts `07`, `08`, `09` de descoberta/adaptação, documentação, mapa preliminar e endpoint local somente leitura.

## Upload ao GitHub (Codespaces)

Depois de enviar este ZIP para a raiz do Codespaces:

```bash
unzip -o gestao-oficinas-uniloja-adapter-update.zip
cp -r oficina-os-pwa/* .
rm -rf oficina-os-pwa gestao-oficinas-uniloja-adapter-update.zip
git add sqlserver docs/integracao-uniloja.md data/uniloja-mapeamento-preliminar.json api/gestao-oficinas-local-agent/src/uniloja-server.js
git commit -m "Adiciona adapter somente leitura para banco UniLoja"
git push
```

**Não execute o nome do arquivo `.sql` no terminal do Codespaces.** Para SQL Server local, abra o arquivo no SSMS e execute o **conteúdo**. Comece pelo script `07` (somente metadados).

Leia `docs/integracao-uniloja.md` antes de executar os scripts opcionais `08` e `09`.

A API **não** é instalada automaticamente: depende de SQL Server e `UNILOJA_API_KEY` configurados no servidor local; nunca suba `.env` ou credenciais para o GitHub.
