import { callLLM } from './llm.js';

export function detectIntent(text = '') {
  const normalized = String(text).trim().toLowerCase();

  if (!normalized) {
    return 'chat';
  }

  if (/\b(vídeo|video|clipe|animação|animar|gerar vídeo|gerar video)\b/.test(normalized)) {
    return 'video';
  }

  if (/\b(imagem|foto|ilustração|desenho|gerar imagem|criar imagem|render)\b/.test(normalized)) {
    return 'image';
  }

  if (/\b(lembra|lembrar|memória|memoria|salva isso|anota|esqueci|o que eu disse)\b/.test(normalized)) {
    return 'memory';
  }

  return 'chat';
}

export async function routeMessage({
  text,
  history = [],
  config = {},
  signal,
  onToken,
} = {}) {
  const intent = detectIntent(text);

  if (intent === 'chat') {
    const messages = [
      ...history,
      { role: 'user', content: text },
    ];
    const reply = await callLLM({
      baseUrl: config.apiUrl,
      apiKey: config.apiKey,
      model: config.model,
      messages,
      signal,
      onToken,
    });
    return { intent, text: reply };
  }

  const stubLabels = {
    image: '[image] Geração de imagem será conectada na próxima fase.',
    video: '[video] Geração de vídeo será conectada na próxima fase.',
    memory: '[memory] Memória persistente será conectada na próxima fase.',
  };

  const reply = stubLabels[intent] || `[intent: ${intent}]`;
  if (typeof onToken === 'function') {
    onToken(reply, reply);
  }
  return { intent, text: reply };
}
