
# WenLux Pricer v1.1.0

Aplicação web local para apoiar a precificação e a gestão operacional/financeira da WenLux.

## Módulos

- Dashboard operacional com dados reais do banco local.
- Metas e planejamento financeiro.
- Cadastro de serviços e etapas.
- Precificação com custos, rateio, depreciação e simulações.
- Equipamentos e manutenção preventiva/corretiva.
- Despesas fixas e variáveis (registro gerencial).
- Orçamentos e status de negociação.
- Movimentações de caixa e vínculo opcional com orçamento.
- Análise de mercado com referências inseridas manualmente.
- Relatórios mensais, CSV e auditoria básica de integridade.
- Backup e restauração completa em JSON, com verificação de integridade e criptografia opcional por senha.

## Requisitos

Node.js 22.18 ou superior (LTS recente) e npm.

## Instalação e execução

1. Extraia o ZIP.
2. Abra a pasta `wenlux-price` no terminal.
3. Instale as dependências:

   ```bash
   npm install
   ```

4. Inicie o ambiente de desenvolvimento:

   ```bash
   npm run dev
   ```

5. Abra o endereço local mostrado no terminal.

Para validar o pacote de produção:

```bash
npm run build
npm run preview
```

## Dados, backups e segurança

Os registros ficam no IndexedDB do navegador/computador (banco `WenLuxPriceDB`). Não há sincronização entre dispositivos nem backup automático na nuvem, e **o aplicativo nunca envia dados para a internet** (a política de segurança do build bloqueia qualquer requisição de rede).

- **Exportar backup**: salva um JSON completo com checksum SHA-256. Marque *Proteger com senha* para criptografar o arquivo (AES-256-GCM, chave derivada por PBKDF2 com 600 mil iterações). Não existe recuperação de senha.
- **Restaurar backup**: o arquivo é validado registro a registro (tipos, limites, datas e valores permitidos) antes de qualquer alteração; se algo estiver inválido, a restauração é recusada por inteiro. Uma cópia dos dados atuais é baixada automaticamente antes da substituição, que é atômica (tudo ou nada).
- **Armazenamento persistente**: o app pede ao navegador para não apagar os dados quando faltar espaço. O status aparece em *Backup e configurações*.
- O Dashboard avisa quando não há backup há mais de 30 dias.
- Backups contêm dados de clientes e valores: não os envie a repositórios públicos (o `.gitignore` já ignora `wenlux-backup*.json`).
- Exclusões que afetam outros registros (equipamento, serviço, orçamento) informam o impacto e são feitas em uma única transação, sem deixar registros órfãos.

### Hospedagem

O build inclui a CSP como `<meta>`; `vite preview` envia cabeçalhos HTTP completos e `public/_headers` cobre Netlify/Cloudflare Pages. Em outros servidores, replique os cabeçalhos de `vite.config.ts` (principalmente `frame-ancestors 'none'`, que não funciona por `<meta>`). Sirva sempre por HTTPS.

## Relatórios

Os CSVs podem ser abertos em Excel/LibreOffice. Os relatórios são gerenciais, não demonstrações contábeis oficiais. Movimentações de caixa e despesas cadastradas são mostradas separadamente para evitar somá-las em duplicidade. Rentabilidade de orçamentos é estimada a partir dos valores salvos e não significa lucro realizado ou recebimento.

## Análise de mercado

As referências de concorrentes/preços são registros manuais. Não há coleta automática; escopo, qualidade, localidade, unidade e data devem ser considerados na comparação.

## Scripts

- `npm run dev` — ambiente local de desenvolvimento.
- `npm run build` — checagem TypeScript e build de produção.
- `npm run typecheck` — apenas a checagem de tipos (app e testes).
- `npm run lint` — análise estática.
- `npm test` — testes automatizados das regras de negócio (precificação, formatação, CSV e backup).
- `npm run check` — typecheck + lint + testes.
- `npm run preview` — visualizar build de produção.

## Dica ao compartilhar o projeto

Não inclua `node_modules/` no ZIP (são centenas de MB e contêm binários específicos do seu sistema operacional); basta rodar `npm install` no destino.

## Histórico de versões

### v1.1.0 — Correções, qualidade e segurança de dados

- Correções de precificação, parsing de números e datas locais.
- Melhorias na integridade de cadastros, orçamentos e movimentações.
- Backup com checksum SHA-256, validação de registros e criptografia opcional.
- Proteção contra CSV injection e melhorias de segurança.
- Armazenamento persistente, lembretes de backup e tratamento de erros.
- Exclusões em cascata atômicas.
- Lógica de precificação unificada e utilitários compartilhados.
- ESLint sem erros e TypeScript sem erros.
- 29 testes automatizados.

### v1.0.0 — Primeira versão consolidada

- Adicionada análise de mercado com CRUD de referências manuais e comparação simples.
- Adicionados relatórios mensais e exportação CSV.
- Adicionada auditoria básica de vínculos e valores.
- Adicionado backup integral JSON e restauração transacional com confirmação.
- Banco atualizado para a versão 6 (nova tabela de referências de mercado), preservando tabelas anteriores.
- Documentação revisada e versão do pacote atualizada.
