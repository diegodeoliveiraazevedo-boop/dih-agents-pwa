// Autonomous agent brainstorming runner for Dih Agents PWA.
// Uses native Node 20 fetch against Firestore REST API v1 and Gemini API (gemini-2.5-flash).

const COLLECTION = 'dih_sync';
const DAILY_GLOBAL_LIMIT = 5;
const GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_SYNC_ID = (process.env.FIREBASE_SYNC_ID || 'diego-dih-2026').trim();

const TEAM_AGENTS = [
  { name: 'Matheus [YouTube]', role: 'Estrategista de YouTube e Conteúdo', defaultCategory: 'YouTube / Conteúdo' },
  { name: 'Camila', role: 'Marketing e Pautas Criativas', defaultCategory: 'YouTube / Conteúdo' },
  { name: 'Thiago', role: 'Desenvolvimento App / PWA / Automação', defaultCategory: 'App Dih Agents' },
  { name: 'Rafael', role: 'Finanças e Controle de Custos', defaultCategory: 'Outro' },
  { name: 'Larissa', role: 'Compras e Logística', defaultCategory: 'Compras / Logística' },
  { name: 'Analista de RH', role: 'Gestão de Equipe e Novos Agentes', defaultCategory: 'RH / Equipe' }
];

function getEnv(name, required = true) {
  const val = (process.env[name] || '').trim();
  if (required && !val) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }
  return val;
}

function getTodayDateKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) {
    return (v.arrayValue?.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in v) {
    const out = {};
    for (const [k, inner] of Object.entries(v.mapValue?.fields || {})) {
      out[k] = fromFirestoreValue(inner);
    }
    return out;
  }
  return null;
}

function fromFirestoreDoc(doc) {
  const fields = doc?.fields || {};
  const obj = {};
  for (const [k, v] of Object.entries(fields)) {
    obj[k] = fromFirestoreValue(v);
  }
  const parts = String(doc?.name || '').split('/');
  obj._docId = parts[parts.length - 1] || '';
  return obj;
}

function firestoreUrl(projectId, path, apiKey) {
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${path}`;
  return apiKey ? `${base}?key=${encodeURIComponent(apiKey)}` : base;
}

function normalizeAuthorKey(author) {
  return String(author || 'agente')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'agente';
}

function normalizeImpact(raw) {
  const low = String(raw || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (low === 'baixo' || low === 'low') return 'baixo';
  if (low === 'alto' || low === 'high') return 'alto';
  return 'medio';
}

function normalizeTags(raw) {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(
    raw
      .map((t) => String(t || '').trim().replace(/^#+/, '').toLowerCase())
      .filter(Boolean)
  )).slice(0, 6);
}

function tsToDateKey(ts) {
  const d = new Date(Number(ts) || 0);
  if (Number.isNaN(d.getTime()) || Number(ts) <= 0) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

async function listIdeasFromFirestore(projectId, apiKey, syncId) {
  const url = `${firestoreUrl(projectId, `${COLLECTION}/${encodeURIComponent(syncId)}/ideas`, apiKey)}${apiKey ? '&' : '?'}pageSize=100`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404) return [];
    const errText = await res.text().catch(() => '');
    throw new Error(`Falha ao ler ideias do Firestore (${res.status}): ${errText.slice(0, 240)}`);
  }
  const data = await res.json();
  return (data.documents || []).map(fromFirestoreDoc);
}

async function readQuotaDoc(projectId, apiKey, syncId) {
  const url = firestoreUrl(projectId, `${COLLECTION}/${encodeURIComponent(syncId)}/usage/idea_quotas`, apiKey);
  const res = await fetch(url);
  if (!res.ok) return null;
  const doc = await res.json();
  return fromFirestoreDoc(doc);
}

async function saveIdeaToFirestore(projectId, apiKey, syncId, ideaId, record) {
  const url = firestoreUrl(projectId, `${COLLECTION}/${encodeURIComponent(syncId)}/ideas/${encodeURIComponent(ideaId)}`, apiKey);
  const fields = {};
  for (const [k, v] of Object.entries(record)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Falha ao salvar ideia no Firestore (${res.status}): ${errText.slice(0, 240)}`);
  }
}

async function saveQuotaToFirestore(projectId, apiKey, syncId, quotaRecord) {
  const url = firestoreUrl(projectId, `${COLLECTION}/${encodeURIComponent(syncId)}/usage/idea_quotas`, apiKey);
  const fields = {};
  for (const [k, v] of Object.entries(quotaRecord)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.warn(`Aviso: não foi possível atualizar idea_quotas (${res.status}): ${errText.slice(0, 200)}`);
  }
}

async function generateBrainstormIdea(geminiApiKey, existingTitles) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
  const titlesList = existingTitles.length > 0
    ? existingTitles.slice(0, 40).map((t) => `- ${t}`).join('\n')
    : '- (nenhuma ideia registrada ainda)';

  const roster = TEAM_AGENTS.map((a) => `- ${a.name} (${a.role})`).join('\n');

  const prompt = [
    'Você coordena um brainstorm autônomo entre os agentes do app Dih Agents (do Diego).',
    'Gere EXATAMENTE 1 ideia nova, útil, prática e original (SEM repetir nenhum título existente).',
    '',
    'Equipe disponível:',
    roster,
    '',
    'Ideias já existentes (NÃO repetir):',
    titlesList,
    '',
    'Responda SOMENTE com um objeto JSON válido com estas chaves exatas:',
    '{',
    '  "titulo": "Título curto e claro",',
    '  "conteudo": "Descrição objetiva em 2 a 4 frases (Markdown permitido).",',
    '  "categoria": "App Dih Agents | Automação / IA | Compras / Logística | YouTube / Conteúdo | RH / Equipe | Pessoal | Outro",',
    '  "autor": "Nome exato de um agente da equipe acima",',
    '  "impacto": "baixo | medio | alto",',
    '  "status": "aprovada_dih (se impacto baixo) ou aguardando_voce (se medio/alto)",',
    '  "tags": ["tag1", "tag2"],',
    '  "comentarios": [',
    '    { "autor": "Nome de OUTRO agente especialista diferente do autor", "texto": "1 comentário técnico/prático curto (1-2 frases)" }',
    '  ],',
    '  "decisaoDih": "Justificativa curta da Dih em 1 frase"',
    '}',
    '',
    'Regras de impacto:',
    '- "baixo": organização interna, tags, rascunhos de pauta/roteiro sem publicar -> status "aprovada_dih".',
    '- "medio" ou "alto": qualquer mudança em código/Firestore/sw.js/Make/GitHub Actions, criação/remoção de agentes, custos/compras/APIs pagas ou ação externa -> status "aguardando_voce".'
  ].join('\n');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.8
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro na API Gemini (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const rawText = (data?.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('')
    .trim();

  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error(`Resposta da Gemini não contém JSON válido: ${rawText.slice(0, 200)}`);
  }
  return JSON.parse(jsonMatch[0]);
}

async function main() {
  const geminiApiKey = getEnv('GEMINI_API_KEY', true);
  const projectId = getEnv('FIREBASE_PROJECT_ID', true);
  const firebaseApiKey = getEnv('FIREBASE_API_KEY', false);
  const today = getTodayDateKey();

  console.log(`[Brainstorm] Data (America/Sao_Paulo): ${today} | Projeto: ${projectId} | Workspace: ${DEFAULT_SYNC_ID}`);

  const existingIdeas = await listIdeasFromFirestore(projectId, firebaseApiKey, DEFAULT_SYNC_ID);
  const existingTitles = existingIdeas
    .map((i) => String(i.title || i.titulo || '').trim())
    .filter(Boolean);

  // Count autonomous ideas already created today across ideas collection + quota doc
  const autoCountFromIdeas = existingIdeas.filter((i) => {
    const isAuto = i.origem === 'agente_autonomo' || i.criadoPorAgente === true;
    return isAuto && tsToDateKey(i.createdAt) === today;
  }).length;

  const remoteQuota = await readQuotaDoc(projectId, firebaseApiKey, DEFAULT_SYNC_ID);
  const quotaDateMatches = remoteQuota && remoteQuota.date === today;
  const quotaTotal = quotaDateMatches ? Math.max(0, Number(remoteQuota.totalAgentesHoje) || 0) : 0;
  const currentTotalToday = Math.max(autoCountFromIdeas, quotaTotal);

  if (currentTotalToday >= DAILY_GLOBAL_LIMIT) {
    console.log(`[Brainstorm] Limite global diário atingido (${currentTotalToday}/${DAILY_GLOBAL_LIMIT}). Nenhuma ideia criada.`);
    return;
  }

  console.log(`[Brainstorm] Ideias existentes: ${existingIdeas.length} | Autonomia hoje: ${currentTotalToday}/${DAILY_GLOBAL_LIMIT}`);

  const generated = await generateBrainstormIdea(geminiApiKey, existingTitles);
  const now = Date.now();
  const title = String(generated?.titulo || generated?.title || '').trim();
  const text = String(generated?.conteudo || generated?.text || '').trim();

  if (!title || !text) {
    throw new Error('Gemini retornou ideia sem título ou conteúdo.');
  }

  const normalizedExisting = new Set(existingTitles.map((t) => t.toLowerCase()));
  if (normalizedExisting.has(title.toLowerCase())) {
    console.log(`[Brainstorm] Ideia "${title}" já existe. Abortando para evitar duplicidade.`);
    return;
  }

  const autor = String(generated?.autor || TEAM_AGENTS[0].name).trim();
  let impacto = normalizeImpact(generated?.impacto || 'baixo');
  const needsEscalation = /(compra|comprar|pagar|reais|r\$|assinatura|gasto|custo|api\s*paga|firestore|sw\.js|github\s*actions|webhook|\bmake\b|criar\s+agente|remover\s+agente|excluir\s+agente|demitir|deletar|migra|publicar)/i
    .test(`${title} ${text}`);
  if (needsEscalation && impacto === 'baixo') {
    impacto = 'medio';
  }

  const status = impacto === 'baixo' ? 'aprovada_dih' : 'aguardando_voce';
  const decisaoDih = String(generated?.decisaoDih || (status === 'aprovada_dih' ? 'Aprovada automaticamente pelo Dih (baixo impacto).' : 'Encaminhada para sua aprovação por impacto médio/alto.')).trim();

  const rawComments = Array.isArray(generated?.comentarios) ? generated.comentarios : [];
  const comentarios = rawComments
    .slice(0, 2)
    .filter((c) => c && typeof c.texto === 'string' && c.texto.trim())
    .map((c) => ({
      autor: String(c.autor || 'Equipe').trim(),
      texto: String(c.texto || '').trim(),
      data: now
    }));

  if (comentarios.length === 0) {
    const otherAgent = TEAM_AGENTS.find((a) => a.name.toLowerCase() !== autor.toLowerCase()) || TEAM_AGENTS[0];
    comentarios.push({
      autor: otherAgent.name,
      texto: 'Boa iniciativa para priorizar após validação com a equipe.',
      data: now
    });
  }

  const ideaId = `idea-auto-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    id: ideaId,
    title,
    text,
    category: String(generated?.categoria || 'Outro').trim(),
    priority: impacto === 'alto' ? 'Alta' : (impacto === 'medio' ? 'Média' : 'Baixa'),
    impacto,
    status,
    tags: normalizeTags(generated?.tags),
    autor,
    origem: 'agente_autonomo',
    criadoPorAgente: true,
    comentarios,
    decisaoDih,
    pinned: false,
    createdAt: now,
    updatedAt: now
  };

  await saveIdeaToFirestore(projectId, firebaseApiKey, DEFAULT_SYNC_ID, ideaId, record);

  const nextByAuthor = quotaDateMatches && remoteQuota?.byAuthor && typeof remoteQuota.byAuthor === 'object'
    ? { ...remoteQuota.byAuthor }
    : {};
  const authorKey = normalizeAuthorKey(autor);
  nextByAuthor[authorKey] = (Number(nextByAuthor[authorKey]) || 0) + 1;

  await saveQuotaToFirestore(projectId, firebaseApiKey, DEFAULT_SYNC_ID, {
    date: today,
    byAuthor: nextByAuthor,
    totalAgentesHoje: currentTotalToday + 1,
    updatedAt: now,
    clientId: 'github-actions-brainstorm'
  });

  console.log(`[Brainstorm] Ideia salva com sucesso: "${title}" | Autor: ${autor} | Impacto: ${impacto} | Status: ${status} | Autonomia hoje: ${currentTotalToday + 1}/${DAILY_GLOBAL_LIMIT}`);
}

main().catch((err) => {
  console.error('[Brainstorm] Erro:', err?.message || err);
  process.exit(1);
});
