// Auto-Heal diagnostics runner for Dih Agents PWA.
// Reads pending runtime errors/layout warnings from dih_sync/{syncId}/app_errors,
// generates a short diagnosis with gemini-3.5-flash-lite, saves it to Ideas (impact: medio, aguardando_voce)
// and updates the error document status to 'analisado'.

import admin from 'firebase-admin';

const COLLECTION = 'dih_sync';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_SYNC_ID = (process.env.FIREBASE_SYNC_ID || 'diego-dih-2026').trim();
const MAX_ERRORS_PER_RUN = Math.max(1, Number(process.env.AUTO_HEAL_MAX_PER_RUN) || 10);

function getEnv(name, required = true) {
  const val = (process.env[name] || '').trim();
  if (required && !val) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }
  return val;
}

function initAdmin() {
  const rawSa = getEnv('FIREBASE_SERVICE_ACCOUNT', true);
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawSa);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT não é um JSON válido.');
  }

  const resolvedProjectId = (serviceAccount.project_id || '').trim() || getEnv('FIREBASE_PROJECT_ID', false);

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      ...(resolvedProjectId ? { projectId: resolvedProjectId } : {})
    });
  }
  return { db: admin.firestore(), projectId: resolvedProjectId || 'firebase' };
}

async function generateDiagnosis(geminiApiKey, errDoc) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;

  const prompt = [
    'Você é o engenheiro de auto-diagnóstico (Auto-Heal) do app Dih Agents PWA (HTML/CSS/JS + Firebase Firestore + Service Worker).',
    'Analise o erro/aviso capturado em tempo de execução e gere um diagnóstico curto e acionável.',
    '',
    `Tipo: ${errDoc.type || 'error'}`,
    `Aba ativa: ${errDoc.activeTab || 'desconhecida'}`,
    `URL: ${errDoc.url || ''}`,
    `Mensagem: ${errDoc.message || ''}`,
    `Origem: ${errDoc.source || ''}`,
    `Stack: ${String(errDoc.stack || '').slice(0, 1200)}`,
    '',
    'Responda SOMENTE com um objeto JSON válido com estas chaves exatas:',
    '{',
    '  "titulo": "Título curto do problema (máx. 70 chars)",',
    '  "causaProvavel": "Explicação objetiva da causa mais provável em 1 a 3 frases.",',
    '  "codigoSugerido": "Trecho curto de código (JS/CSS) sugerido para corrigir ou mitigar.",',
    '  "resumo": "Resumo de 1 frase para o cartão de aprovação."',
    '}'
  ].join('\n');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2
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
  const { db, projectId } = initAdmin();
  const workspaceRef = db.collection(COLLECTION).doc(DEFAULT_SYNC_ID);

  const pendingSnap = await workspaceRef
    .collection('app_errors')
    .where('status', '==', 'pendente')
    .limit(MAX_ERRORS_PER_RUN)
    .get();

  if (pendingSnap.empty) {
    console.log(`[Auto-Heal] Nenhum erro pendente em ${COLLECTION}/${DEFAULT_SYNC_ID}/app_errors (Projeto: ${projectId}).`);
    return;
  }

  const geminiApiKey = getEnv('GEMINI_API_KEY', true);
  console.log(`[Auto-Heal] Encontrados ${pendingSnap.size} erro(s) pendente(s) | Projeto: ${projectId} | Modelo: ${GEMINI_MODEL}`);

  let analyzedCount = 0;

  for (const doc of pendingSnap.docs) {
    const errData = { id: doc.id, ...(doc.data() || {}) };
    try {
      const diag = await generateDiagnosis(geminiApiKey, errData);
      const now = Date.now();
      const titulo = String(diag?.titulo || `Correção: ${String(errData.message || 'Erro no app').slice(0, 50)}`).trim();
      const causaProvavel = String(diag?.causaProvavel || 'Causa não determinada automaticamente.').trim();
      const codigoSugerido = String(diag?.codigoSugerido || '').trim();
      const resumo = String(diag?.resumo || causaProvavel).trim();

      const ideaId = `idea-autoheal-${now}-${Math.random().toString(36).slice(2, 7)}`;
      const ideaTextParts = [
        `**Erro capturado (${errData.type || 'error'})** na aba \`${errData.activeTab || 'desconhecida'}\`:`,
        `\`${String(errData.message || '').slice(0, 240)}\``,
        '',
        `**Provável causa:** ${causaProvavel}`
      ];
      if (codigoSugerido) {
        ideaTextParts.push('', '**Sugestão de correção:**', '```js', codigoSugerido, '```');
      }

      const ideaRecord = {
        id: ideaId,
        title: `[Auto-Heal] ${titulo}`,
        text: ideaTextParts.join('\n'),
        category: 'App Dih Agents',
        priority: 'Média',
        impacto: 'medio',
        status: 'aguardando_voce',
        tags: ['auto-heal', errData.type === 'layout_warning' ? 'layout' : 'bug'],
        autor: 'Auto-Heal',
        origem: 'agente_autonomo',
        criadoPorAgente: true,
        errorRefId: doc.id,
        comentarios: [
          {
            autor: 'Thiago',
            texto: resumo,
            data: now
          }
        ],
        decisaoDih: 'Diagnóstico automático gerado pelo Auto-Heal (impacto médio). Aguardando sua aprovação para aplicar.',
        pinned: false,
        createdAt: now,
        updatedAt: now
      };

      await workspaceRef.collection('ideas').doc(ideaId).set(ideaRecord, { merge: true });

      await doc.ref.set(
        {
          status: 'analisado',
          analyzedAt: now,
          ideaId,
          diagnosis: {
            titulo,
            causaProvavel,
            codigoSugerido,
            resumo,
            model: GEMINI_MODEL
          }
        },
        { merge: true }
      );

      analyzedCount += 1;
      console.log(`[Auto-Heal] Erro ${doc.id} analisado -> Ideia ${ideaId} ("${titulo}")`);
    } catch (err) {
      console.error(`[Auto-Heal] Falha ao diagnosticar ${doc.id}:`, err?.message || err);
    }
  }

  console.log(`[Auto-Heal] Concluído: ${analyzedCount}/${pendingSnap.size} erro(s) diagnosticado(s).`);
}

main().catch((err) => {
  console.error('[Auto-Heal] Erro fatal:', err?.message || err);
  process.exit(1);
});
