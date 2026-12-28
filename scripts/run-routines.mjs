import admin from 'firebase-admin';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const COLLECTION = 'dih_sync';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

function redactSecrets(input) {
  return String(input || '')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
}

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
  } catch (err) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT não é um JSON válido.');
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }
  return admin.firestore();
}

function initWebPush() {
  const publicKey = getEnv('VAPID_PUBLIC_KEY', false);
  const privateKey = getEnv('VAPID_PRIVATE_KEY', false);
  if (!publicKey || !privateKey) {
    console.log('VAPID keys ausentes: notificações push serão ignoradas.');
    return false;
  }
  webpush.setVapidDetails(
    'mailto:diegodeoliveiraazevedo-boop@users.noreply.github.com',
    publicKey,
    privateKey
  );
  return true;
}

function isRoutineDue(routine, nowMs) {
  if (!routine || routine.enabled === false || routine.status === 'paused') {
    return false;
  }
  if (typeof routine.nextRunAt === 'number' && routine.nextRunAt > nowMs) {
    return false;
  }
  const intervalMin = Number(routine.intervalMinutes || 0);
  if (intervalMin > 0 && typeof routine.lastRunAt === 'number') {
    return nowMs - routine.lastRunAt >= intervalMin * 60 * 1000;
  }
  return true;
}

async function sendPushToWorkspace(workspaceRef, pushEnabled, title, body, url = './') {
  if (!pushEnabled) return;
  const subsSnap = await workspaceRef.collection('push_subscriptions').get();
  if (subsSnap.empty) return;

  const payload = JSON.stringify({
    title,
    body: String(body || '').slice(0, 220),
    url
  });

  await Promise.all(
    subsSnap.docs.map(async (doc) => {
      const sub = doc.data();
      if (!sub || !sub.endpoint) return;
      try {
        await webpush.sendNotification(sub, payload);
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          await doc.ref.delete().catch(() => {});
        } else {
          console.warn('Falha ao enviar push:', redactSecrets(err?.message || err));
        }
      }
    })
  );
}

async function main() {
  const geminiKey = getEnv('GEMINI_API_KEY', true);
  const db = initAdmin();
  const pushEnabled = initWebPush();
  const genAI = new GoogleGenerativeAI(geminiKey);
  const nowMs = Date.now();

  const workspacesSnap = await db.collection(COLLECTION).get();
  if (workspacesSnap.empty) {
    console.log('Nenhum workspace encontrado em dih_sync.');
    return;
  }

  let executed = 0;

  for (const wsDoc of workspacesSnap.docs) {
    const syncId = wsDoc.id;
    const wsRef = wsDoc.ref;
    const wsData = wsDoc.data() || {};
    const agents = Array.isArray(wsData.agents) ? wsData.agents : [];

    // Optional: Web Push alert for pending bills due today or within 3 days
    try {
      const billsSnap = await wsRef.collection('bills').get();
      if (!billsSnap.empty) {
        const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
        for (const bDoc of billsSnap.docs) {
          const bill = bDoc.data() || {};
          const st = String(bill.status || 'pendente').toLowerCase();
          if (st === 'pago') continue;
          const dueDate = String(bill.dueDate || '').trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) continue;
          const dueMs = new Date(`${dueDate}T00:00:00`).getTime();
          const daysLeft = Math.ceil((dueMs - todayMs) / 86400000);
          if (daysLeft <= 3 && daysLeft >= 0 && bill.lastNotifiedDueDate !== todayIso) {
            const amountNum = Number(bill.amount) || 0;
            const amountTxt = amountNum > 0
              ? amountNum.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
              : '';
            const whenTxt = daysLeft === 0 ? 'HOJE' : `em ${daysLeft} dia(s)`;
            await sendPushToWorkspace(
              wsRef,
              pushEnabled,
              `Conta vencendo ${whenTxt}`,
              `${bill.beneficiary || bill.description || 'Conta'}${amountTxt ? ` — ${amountTxt}` : ''} (venc. ${dueDate}).`
            );
            await bDoc.ref.set({ lastNotifiedDueDate: todayIso, updatedAt: Date.now() }, { merge: true });
          }
        }
      }
    } catch (billErr) {
      console.warn(`[${syncId}] Aviso ao verificar contas a vencer:`, redactSecrets(billErr?.message || billErr));
    }

    const routinesSnap = await wsRef.collection('routines').get();
    if (routinesSnap.empty) continue;

    // Load global memory once per workspace
    const gMemSnap = await wsRef.collection('global_memory').get();
    const globalMemoryText = gMemSnap.docs
      .map((d) => {
        const m = d.data() || {};
        return `- ${m.key || d.id}: ${m.content || ''}`;
      })
      .join('\n');

    for (const rDoc of routinesSnap.docs) {
      const routine = rDoc.data() || {};
      if (!isRoutineDue(routine, nowMs)) continue;

      const routineName = routine.name || rDoc.id;
      const prompt = String(routine.prompt || '').trim();
      if (!prompt) continue;

      const agentId = String(routine.agentId || 'dih').trim();
      let targetAgent = agents.find((a) => a.id === agentId) || null;
      if (!targetAgent && agentId) {
        const agentDocSnap = await wsRef.collection('agents').doc(agentId).get();
        if (agentDocSnap.exists) {
          targetAgent = { id: agentDocSnap.id, ...(agentDocSnap.data() || {}) };
        }
      }
      if (String(targetAgent?.status || '').trim().toLowerCase() === 'arquivado') {
        console.log(`[${syncId}] Rotina "${routineName}" ignorada: agente "${agentId}" está arquivado.`);
        continue;
      }
      const rawModel = String(routine.model || DEFAULT_MODEL).trim();
      const modelName = /^[a-zA-Z0-9._-]+$/.test(rawModel) ? rawModel : DEFAULT_MODEL;

      // Load exclusive agent memory / learned insights
      let agentMemoryText = '';
      if (agentId) {
        const aMemSnap = await wsRef.collection('agents').doc(agentId).collection('memory').get();
        agentMemoryText = aMemSnap.docs
          .map((d) => {
            const m = d.data() || {};
            return `- ${m.key || m.tipo || d.id}: ${m.content || m.fato || m.aprendizado || ''}`;
          })
          .join('\n');
      }

      const identityLines = [];
      if (targetAgent?.fullName) identityLines.push(`Nome próprio: ${targetAgent.fullName}`);
      if (targetAgent?.age) identityLines.push(`Idade: ${targetAgent.age} anos`);
      if (targetAgent?.role) identityLines.push(`Cargo: ${targetAgent.role}`);
      if (targetAgent?.department) identityLines.push(`Departamento: ${targetAgent.department}`);
      if (targetAgent?.personality) identityLines.push(`Personalidade e jeito de falar: ${targetAgent.personality}`);

      const toListText = (val) => {
        if (Array.isArray(val)) return val.map((x) => String(x || '').trim()).filter(Boolean).join('; ');
        return String(val || '').trim();
      };
      const contractLines = [];
      if (targetAgent?.mission) contractLines.push(`Missão: ${String(targetAgent.mission).trim()}`);
      const respText = toListText(targetAgent?.responsibilities);
      if (respText) contractLines.push(`Responsabilidades: ${respText}`);
      const oosText = toListText(targetAgent?.outOfScope);
      if (oosText) contractLines.push(`Fora de escopo (NÃO fazer): ${oosText}`);
      const trigText = toListText(targetAgent?.triggers);
      if (trigText) contractLines.push(`Gatilhos de acionamento: ${trigText}`);
      const handoffText = toListText(targetAgent?.handoffTo);
      if (handoffText) contractLines.push(`Entregar resultado para (handoffTo): ${handoffText}`);

      const systemParts = [
        targetAgent?.systemPrompt || 'Você é o Dih, Diretor Geral do Dih Agents. Responda de forma objetiva em português do Brasil.'
      ];
      if (identityLines.length > 0) systemParts.push(`\n[Sua Identidade]:\n${identityLines.join('\n')}`);
      if (contractLines.length > 0) systemParts.push(`\n[Contrato de Cargo]:\n${contractLines.join('\n')}`);
      if (globalMemoryText) systemParts.push(`\n[Memória Global]:\n${globalMemoryText}`);
      if (agentMemoryText) systemParts.push(`\n[Memória Exclusiva & Aprendizados]:\n${agentMemoryText}`);
      systemParts.push(
        '\n[REGRA GLOBAL OBRIGATÓRIA — INTEGRIDADE DE DADOS]:\n' +
        'Nunca simule, invente ou fabrique e-mails, compras, códigos de rastreio ou dados pessoais do usuário. ' +
        'Se não houver ferramenta real conectada ou não houver dados registrados, informe claramente em vez de inventar informações.'
      );

      console.log(`[${syncId}] Executando rotina: ${routineName} (${agentId} / ${modelName})`);

      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          systemInstruction: systemParts.join('\n')
        });
        const result = await model.generateContent(prompt);
        const reply = result.response.text().trim();

        const intervalMin = Number(routine.intervalMinutes || 0);
        const nextRunAt = intervalMin > 0 ? nowMs + intervalMin * 60 * 1000 : null;

        await rDoc.ref.set(
          {
            lastRunAt: nowMs,
            lastStatus: 'ok',
            lastError: '',
            lastResult: reply.slice(0, 4000),
            ...(nextRunAt ? { nextRunAt } : { enabled: routine.repeat ? true : false })
          },
          { merge: true }
        );

        // Append execution result to the target agent's history
        const histRef = wsRef.collection('histories').doc(agentId);
        const histSnap = await histRef.get();
        const existingMsgs = histSnap.exists && Array.isArray(histSnap.data()?.messages)
          ? histSnap.data().messages
          : [];
        existingMsgs.push(
          { role: 'user', text: `[Rotina: ${routineName}] ${prompt}`, ts: nowMs },
          { role: 'assistant', text: reply, ts: Date.now(), agentName: targetAgent?.name || 'Dih (Rotina)' }
        );
        await histRef.set({
          messages: existingMsgs.slice(-100),
          updatedAt: Date.now(),
          clientId: 'github-actions-runner'
        });

        await sendPushToWorkspace(wsRef, pushEnabled, `Dih Agents • ${routineName}`, reply);
        executed++;
      } catch (err) {
        const safeErr = redactSecrets(err?.message || err);
        console.error(`[${syncId}] Erro na rotina ${routineName}:`, safeErr);
        await rDoc.ref.set(
          {
            lastRunAt: nowMs,
            lastStatus: 'error',
            lastError: safeErr.slice(0, 500)
          },
          { merge: true }
        );
      }
    }
  }

  console.log(`Execução concluída. Rotinas executadas: ${executed}`);
}

main().catch((err) => {
  console.error('Erro fatal no runner:', redactSecrets(err?.message || err));
  process.exit(1);
});
