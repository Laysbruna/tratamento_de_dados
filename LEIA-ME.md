# Operacional Labs — versão distribuída (v4.2.0)

Sistema estático HTML/CSS/JS para tratamento e inteligência de pesquisas quantitativas e qualitativas. Funciona offline, com persistência via `localStorage`, mantendo o motor original de tratamento, exportação, leitura estratégica, score, sugestões, auditoria e preferências.

## Alterações aplicadas nesta versão

Esta versão redesenha o fluxo conforme a apresentação recebida:

- Navegação principal reduzida para 4 passos: Importar, Tratar, Revisar e Resultados & Inteligência.
- Histórico, Backup, Preferências e Administração foram movidos para área de utilitários fora do fluxo principal.
- O botão repetido de “Recarregar resultados” foi removido das telas de trabalho.
- Auto-processamento em tempo real reforçado: alterações em colunas, tipos, filtros, regras, agrupamentos e revisão disparam atualização automática.
- Tratamento foi consolidado em um bloco guiado com abas internas: Colunas, Tratamentos, Regras e Agrupamento.
- Revisão e Editor foram fundidos operacionalmente: a tela de Revisão agora inclui um Editor integrado para ajustar grupos sem sair da etapa.
- Resultados foram consolidados em hub único com abas: Tabela, Dinâmica, Gráficos, Teste de Preço, Leitura, Score e Sugestões.
- Itens-fantasma foram corrigidos: Tabela Dinâmica, Gráficos e Teste de Preço agora abrem suas respectivas telas, em vez de redirecionarem para Resultados.

## Como abrir

Dê duplo-clique em `index.html`. Funciona offline, sem instalação.

Se o navegador bloquear scripts locais, rode um servidor local simples na pasta:

```bash
python -m http.server 8080
```

ou:

```bash
npx http-server . -p 8080 -c-1
```

Depois abra `http://localhost:8080`.

## Estrutura

```text
index.html          → marcação da página + referências de CSS/JS
styles/main.css     → identidade visual, layout, fluxo guiado e status de auto-processamento
vendor/             → bibliotecas de terceiros, não editar
  chart.umd.min.js  → gráficos com Chart.js
  xlsx.full.min.js  → leitura/escrita de Excel com SheetJS
assets/logo.svg     → ícone/logo
scripts/
  core/             → estado, login/armazenamento, navegação e utilidades
    01-state.js
    02-auth-storage.js
    03-navigation-utils.js
  import/
    10-import.js    → importação CSV/XLSX/colar e classificação inicial
  processing/
    20-processing.js→ pipeline de tratamento e auto-processamento
  ui/
    30-ui-base.js   → preview, colunas, barra de progresso e abas do hub
    31-filters-results-review-editor.js → tratamentos, resultados, revisão e editor
    32-history-rules-grouping.js → histórico, regras e agrupamento numérico
  analysis/
    40-pivot.js · 41-charts.js · 42-price-test.js · 43-reading.js
    44-score.js · 45-suggestions.js · 46-quality-exports.js
  tools/
    50-searchable-select.js · 51-result-copy.js
  admin/
    52-users.js · 54-audit.js
  preferences/
    53-preferences.js
```

## Ordem de carregamento

O `index.html` carrega os arquivos nesta ordem: CSS → vendor → core → import → processing → ui → analysis → tools → admin/preferences. Não reordene os `<script>`, pois há dependências globais entre módulos.

## Onde mexer

- Regras de tratamento de dados: `scripts/processing/20-processing.js`
- Navegação e auto-processamento: `scripts/core/03-navigation-utils.js`
- Barra de progresso, abas e colunas: `scripts/ui/30-ui-base.js`
- Revisão, editor e tratamentos: `scripts/ui/31-filters-results-review-editor.js`
- Regras e agrupamentos numéricos: `scripts/ui/32-history-rules-grouping.js`
- Layout, cards, status e tabs: `styles/main.css`

## Validação técnica feita

Foi executada validação sintática com `node --check` em todos os arquivos JavaScript do projeto.

Observação honesta: não há suíte automatizada de testes funcionais no projeto. A validação atual confirma que os scripts não possuem erro de sintaxe, mas não substitui teste manual completo com bases reais de pesquisa.
