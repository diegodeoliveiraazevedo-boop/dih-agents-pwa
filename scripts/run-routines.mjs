import admin from 'firebase-admin';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const COLLECTION = 'dih_sync';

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
          console.warn('Falha ao enviar push:', err.message || err);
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
      const modelName = String(routine.model || 'gemini-2.5-flash').trim();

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
        'Se não houver ferramenta real conectada (como leitura do Gmail) ou se a coleção purchases estiver vazia, ' +
        'diga claramente que ainda não há dados reais registrados e peça um print do pedido ou instrua como configurar a automação (ex.: Gmail → n8n/Make → webhook). ' +
        'Se o print não tiver código público de transportadora (ex.: entrega própria Amazon/Mercado Livre), salve store, item e eta para acompanhamento manual.'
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
        console.error(`[${syncId}] Erro na rotina ${routineName}:`, err.message || err);
        await rDoc.ref.set(
          {
            lastRunAt: nowMs,
            lastStatus: 'error',
            lastError: String(err.message || err).slice(0, 500)
          },
          { merge: true }
        );
      }
    }

    // Check purchases collection: optional 17Track API v2.2 sync + Web Push on status/event change
    const STATUS_LABELS = {
      pendente: 'Pendente',
      postado: 'Postado',
      enviado: 'Postado',
      em_transito: 'Em trânsito',
      saiu_para_entrega: 'Saiu para entrega',
      entregue: 'Entregue'
    };

    const map17TrackStatus = (rawStatus) => {
      const s = String(rawStatus || '').trim();
      if (s === 'Delivered') return 'entregue';
      if (s === 'OutForDelivery' || s === 'AvailableForPickup') return 'saiu_para_entrega';
      if (s === 'InTransit') return 'em_transito';
      if (s === 'InfoReceived' || s === 'NotFound') return 'postado';
      return 'em_transito';
    };

    const trackingApiKey = getEnv('TRACKING_API_KEY', false);
    const purchasesSnap = await wsRef.collection('purchases').get();
    const activeTrackedDocs = [];

    for (const pDoc of purchasesSnap.docs) {
      const p = pDoc.data() || {};
      const status = String(p.status || 'pendente').toLowerCase();
      if (status !== 'entregue' && typeof p.trackingCode === 'string' && p.trackingCode.trim()) {
        activeTrackedDocs.push({ doc: pDoc, data: p });
      }
    }

    if (trackingApiKey && activeTrackedDocs.length > 0) {
      console.log(`[${syncId}] Consultando ${activeTrackedDocs.length} rastreio(s) na API 17Track v2.2...`);
      try {
        const numbers = activeTrackedDocs.map((entry) => ({
          number: entry.data.trackingCode.trim()
        }));

        // Step 1: Register tracking numbers (safe/idempotent on 17Track)
        await fetch('https://api.17track.net/track/v2.2/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            '17token': trackingApiKey
          },
          body: JSON.stringify(numbers)
        }).catch((err) => {
          console.warn(`[${syncId}] Aviso ao registrar no 17Track:`, err.message || err);
        });

        // Step 2: Query latest tracking info
        const infoRes = await fetch('https://api.17track.net/track/v2.2/gettrackinfo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            '17token': trackingApiKey
          },
          body: JSON.stringify(numbers)
        });

        const infoJson = await infoRes.json().catch(() => ({}));
        const accepted = Array.isArray(infoJson?.data?.accepted) ? infoJson.data.accepted : [];
        const infoByCode = new Map(
          accepted.map((item) => [String(item.number || '').trim().toLowerCase(), item])
        );

        for (const entry of activeTrackedDocs) {
          const code = entry.data.trackingCode.trim();
          const trackData = infoByCode.get(code.toLowerCase());
          if (!trackData || !trackData.track_info) continue;

          const latestStatusRaw = trackData.track_info?.latest_status?.status || '';
          const mappedStatus = latestStatusRaw ? map17TrackStatus(latestStatusRaw) : entry.data.status;
          const latestEventObj = trackData.track_info?.latest_event || null;
          const latestEventText = latestEventObj
            ? [latestEventObj.description, latestEventObj.location].filter(Boolean).join(' — ')
            : '';

          const prevStatus = String(entry.data.status || 'pendente').toLowerCase();
          const prevEvent = String(entry.data.lastEvent || '').trim();
          const statusChanged = mappedStatus && mappedStatus !== prevStatus;
          const eventChanged = latestEventText && latestEventText !== prevEvent;

          if (statusChanged || eventChanged) {
            const storeLabel = entry.data.store || 'Loja';
            const itemLabel = entry.data.item || 'Pedido';
            const statusText = STATUS_LABELS[mappedStatus] || mappedStatus;
            const trackingUrl = entry.data.trackingUrl || `https://t.17track.net/pt#nums=${encodeURIComponent(code)}`;
            const bodyText = latestEventText
              ? `${itemLabel} → ${statusText}: ${latestEventText}`
              : `${itemLabel} → ${statusText}`;

            await entry.doc.ref.set(
              {
                status: mappedStatus,
                lastEvent: latestEventText || prevEvent,
                trackingUrl,
                updatedAt: nowMs,
                lastNotifiedStatus: mappedStatus,
                lastNotifiedEvent: latestEventText || prevEvent
              },
              { merge: true }
            );

            entry.data.status = mappedStatus;
            entry.data.lastEvent = latestEventText || prevEvent;
            entry.data.lastNotifiedStatus = mappedStatus;

            console.log(`[${syncId}] 17Track atualizou ${itemLabel}: ${prevStatus} -> ${mappedStatus}`);
            await sendPushToWorkspace(
              wsRef,
              pushEnabled,
              `📦 ${storeLabel} • ${statusText}`,
              bodyText,
              entry.data.orderUrl || trackingUrl
            );
          }
        }
      } catch (err) {
        console.warn(`[${syncId}] Erro ao consultar 17Track API v2.2:`, err.message || err);
      }
    } else if (!trackingApiKey && activeTrackedDocs.length > 0) {
      console.log(`[${syncId}] TRACKING_API_KEY ausente — pulando consulta 17Track sem interromper rotinas.`);
    }

    // Notify status changes updated manually or via webhook (n8n/Make)
    for (const pDoc of purchasesSnap.docs) {
      const p = pDoc.data() || {};
      const status = String(p.status || 'pendente').toLowerCase();
      if (p.lastNotifiedStatus === status) continue;

      const storeLabel = p.store || 'Loja';
      const itemLabel = p.item || 'Pedido';
      const statusText = STATUS_LABELS[status] || status;
      const etaText = p.eta ? ` • Previsão: ${p.eta}` : '';
      const eventText = p.lastEvent ? ` • ${p.lastEvent}` : '';
      const notifBody = `${itemLabel} → ${statusText}${eventText}${etaText}`;

      if (p.lastNotifiedStatus !== undefined) {
        console.log(`[${syncId}] Mudança de status em compra: ${itemLabel} (${p.lastNotifiedStatus} -> ${status})`);
        await sendPushToWorkspace(
          wsRef,
          pushEnabled,
          `📦 ${storeLabel} • Atualização de entrega`,
          notifBody,
          p.orderUrl || p.trackingUrl || './'
        );
      }

      await pDoc.ref.set({ lastNotifiedStatus: status }, { merge: true });
    }
  }

  console.log(`Execução concluída. Rotinas executadas: ${executed}`);
}

main().catch((err) => {
  console.error('Erro fatal no runner:', err);
  process.exit(1);
});
