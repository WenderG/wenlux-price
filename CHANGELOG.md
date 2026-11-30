# Histórico de versões

## v1.1.0 — Correções, qualidade e segurança de dados

### Correções
- **O `npm run build` falhava** (erro de tipos em `SettingsPage`: `db.transaction` com 9 tabelas avulsas). Corrigido.
- `parseDecimal` lia `"3.000"` como 3 e `"1.234,56"` como 0; agora entende o padrão brasileiro. Campos de planejamento/serviço/precificação rejeitam texto inválido (antes `"6%"` ou `"12abc"` virava 0 em silêncio) e têm limites de sanidade (ex.: máx. 744 h/mês).
- Datas "de hoje" em Relatórios, Análise de mercado e nome do backup usavam UTC (`toISOString`): no Brasil, depois das 21h mostravam o dia/mês seguinte. Agora tudo usa a data local.
- Editar uma movimentação e escolher “Nenhum orçamento” (ou trocar para saída) mantinha o `budgetId` antigo gravado, porque `update` faz merge e o campo era apenas omitido. Passou a usar `put`, que substitui o registro inteiro (o mesmo padrão foi aplicado às demais telas de cadastro, por consistência).
- Preço subestimado em silêncio: equipamento excluído ou sem horas/vida útil contava custo 0. Agora há aviso nas telas, na lista de serviços, nos Relatórios e confirmação antes de salvar o orçamento.
- Exportação CSV: números saíam com ponto decimal (o Excel pt-BR os lia como texto/data); agora vírgula.
- Telas quebravam com registros sem data; filtros agora toleram isso. Falhas de leitura/gravação/exclusão passaram a mostrar mensagem em todas as telas.
- Orçamentos salvam custo e preço arredondados ao centavo; o botão não gera mais orçamentos duplicados por clique repetido.
- Campos `Field` recriados a cada renderização (Análise de mercado) causavam perda de foco ao digitar.

### Segurança e integridade de dados
- Backup v2: checksum SHA-256, validação por esquema de cada registro na restauração (campos desconhecidos descartados, limites de tamanho/valor, recusa total se houver registro inválido), limite de 25 MB, compatível com backups v1.
- Criptografia opcional do backup (AES-256-GCM + PBKDF2 600 mil iterações), com limites contra arquivos que tentem travar o navegador.
- Cópia de segurança automática antes de restaurar; recarga automática depois; verificação de que o backup gerado é restaurável.
- Proteção contra *CSV injection* (células iniciadas por `=`, `+`, `-`, `@`).
- Links de "Fonte" só aceitam `http/https` e abrem com `noopener noreferrer`.
- Política de segurança de conteúdo (CSP) restritiva, `connect-src 'none'` e cabeçalhos HTTP (`vite preview` e `public/_headers`).
- Armazenamento persistente solicitado ao navegador; lembrete de backup no Dashboard; tela de erro quando o IndexedDB não abre; `ErrorBoundary` por tela.
- Exclusões em cascata atômicas (equipamento → manutenções/serviços; orçamento → movimentações; serviço → orçamentos), com aviso do impacto.
- `.gitignore` agora ignora backups/relatórios exportados (`wenlux-backup*.json`, `wenlux-relatorio*.csv`).

### Qualidade
- Lógica de precificação unificada em `src/lib/pricing.ts` (antes: dois arquivos divergentes e três cópias de funções).
- Utilitários compartilhados (`format`, `csv`, `useDbData`), removendo helpers duplicados de cada tela.
- ESLint: 16 erros → 0. TypeScript: 1 erro → 0.
- 29 testes automatizados (`npm test`) cobrindo precificação, depreciação, parsing, datas, CSV e backup (inclui adulteração, senha errada e registros maliciosos).
- Removidos arquivos mortos (`App.css`, `src/assets`, `utils/pricing.ts`); `.gitattributes` para finais de linha consistentes; `engines` no `package.json`.

=======
## v1.0.0
- Primeira versão consolidada.
- Adicionada análise de mercado com CRUD de referências manuais e comparação simples.
- Adicionados relatórios mensais e exportação CSV.
- Adicionada auditoria básica de vínculos e valores.
- Adicionado backup integral JSON e restauração transacional com confirmação.
- Banco atualizado para a versão 6 (nova tabela de referências de mercado), preservando tabelas anteriores.
- Documentação revisada e versão do pacote atualizada.
