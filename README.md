# WenLux Pricer v1.0.0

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
- Backup e restauração completa em JSON.

## Requisitos

Node.js LTS recente e npm.

## Instalação e execução

1. Extraia o ZIP.
2. Abra a pasta `wenlux-price` no terminal.
3. Instale dependências:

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

## Dados e backups

Os registros ficam no IndexedDB do navegador/computador (banco `WenLuxPriceDB`). Não há sincronização entre dispositivos nem backup automático na nuvem.

Use **Backup e configurações → Exportar backup** para salvar um arquivo JSON completo. Faça isso periodicamente e mantenha cópias fora do computador. A restauração substitui todos os dados atuais e solicita confirmação; exporte um backup atual antes de restaurar.

## Relatórios

Os CSVs podem ser abertos em Excel/LibreOffice. Os relatórios são gerenciais, não demonstrações contábeis oficiais. Movimentações de caixa e despesas cadastradas são mostradas separadamente para evitar somá-las em duplicidade. Rentabilidade de orçamentos é estimada a partir dos valores salvos e não significa lucro realizado ou recebimento.

## Análise de mercado

As referências de concorrentes/preços são registros manuais. Não há coleta automática; escopo, qualidade, localidade, unidade e data devem ser considerados na comparação.

## Scripts

- `npm run dev` — ambiente local de desenvolvimento.
- `npm run build` — checagem TypeScript e build de produção.
- `npm run lint` — análise estática.
- `npm run preview` — visualizar build de produção.
