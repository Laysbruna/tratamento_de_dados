// OPERACIONAL LABS v4.0 — CORE
// ════════════════════════════════════════════════════════════════

// ─── ESTADO GLOBAL ──────────────────────────────────────────────
const STATE = {
  user: null,
  currentPage: 'import',
  theme: 'dark',
  _normCache: new Map(),
  abbrevDict: {
    'jd.':'jardim','jd ':'jardim ','vl.':'vila','av.':'avenida','r.':'rua',
    'pq.':'parque','apto':'apartamento','ap.':'apartamento','cond.':'condominio',
    'prox.':'proximo','wpp':'whatsapp','zap':'whatsapp','insta':'instagram','face':'facebook'
  },
  globalRules: [],   // Regras com escopo "global" — persistem entre projetos
  project: null,
  autoProcess: true,
  _autoTimer: null,
  _rerunAfterReprocess: false,
  _lastAutoProcessedAt: null
};

function newProject() {
  return {
    projectName: 'Projeto sem nome',
    productType: 'auto',
    firstRowIsHeader: true,
    skipBlank: true,
    detectMultiple: true,
    detectPriceTest: true,
    encoding: 'UTF-8',
    headers: [],
    columnsMetadata: {},        // { colName: { id, type, unit, normField } }
    originalDataset: [],        // [[v,v,v,...], ...]   (linhas brutas, intocadas)
    normalizedDataset: [],      // [{ rowId, cells:{ col:{ original, normalized, valueAfterRules, finalValue, isBlank, isIgnored, wasSplit, splitParts, groupId, groupLabel, appliedRules:[] } } }]
    selectedCols: [],
    treatmentFilters: new Set(),
    permanentRules: [],
    manualRules: [],
    manualGroups: [],            // grupos editados manualmente
    splitRules: [],              // regras manuais de separação de respostas compostas
    groupingSettings: {},        // { colName: { size, unit, start, startValue } }
    fuzzyGroups: [],
    multipleGroups: [],          // grupos detectados de múltipla escolha (col1, col2 unificados)
    priceTestBlocks: [],         // blocos detectados de teste de preço
    processedColumns: {},        // saída final usada por todas as telas
    lockedColumns: {},           // Etapa 3: colunas travadas (snapshot imune ao reprocess)
    history: [],
    undoStack: [],
    needsReprocessing: false,
    dontKnowMode: 'keep'
  };
}

const INVALID_VALUES = ['', '-', '--', '...', '.', 'x', 'n/a', 'na', 'nr', 'ni', 'null', 'undefined',
  'sem resposta', 'não informado', 'não respondeu', 'nao informado', 'nao respondeu'];

const OPPOSITE_PAIRS = [
  ['sim','nao'],['sim','não'],['comprar','alugar'],['novo','usado'],
  ['masculino','feminino'],['homem','mulher'],['solteiro','casado'],
  ['urbano','rural'],['casa','apartamento'],['baixo','alto'],['pequeno','grande'],
  ['otimo','ruim'],['ótimo','ruim'],['gosto','não gosto'],['perto','longe'],
  ['positivo','negativo'],['à vista','parcelado'],['avista','parcelado']
];

// ─── LOGO BASE64 (SVG embutido) ─────────────────────────────────
const BRAND_LOGO_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' x2='1' y1='0' y2='1'><stop offset='0' stop-color='%237c5ff5'/><stop offset='1' stop-color='%234f7ef8'/></linearGradient></defs><rect width='64' height='64' rx='14' fill='url(%23g)'/><path d='M22 18h12v6h-6v8h6v-6h6v18h-6v-6h-6v6h-6z' fill='white'/><circle cx='44' cy='22' r='3' fill='%2322d3a8'/><polyline points='18,46 26,40 32,44 40,36 46,42' stroke='%2322d3a8' stroke-width='2.5' fill='none' stroke-linecap='round' stroke-linejoin='round'/></svg>`;

// ─── HASH SIMPLES (MVP — substituir por bcrypt no backend) ──────
// AVISO: Hash baseado em FNV-1a + salt. Adequado APENAS para protótipo local.
// Em produção: substituir por bcrypt/argon2 no servidor.
function hashPassword(pass, salt = 'oplabs_salt_v4') {
  let h = 0x811c9dc5;
  const s = pass + '|' + salt;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  // 2 passes para reduzir colisões em cenário MVP
  let h2 = h;
  for (let i = 0; i < s.length; i++) { h2 ^= s.charCodeAt(s.length - 1 - i); h2 = (h2 * 0x01000193) >>> 0; }
  return ('00000000' + h.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
}
