import { callLLM } from './llm.js';
import { generateMedia } from './media.js';

export function detectIntent(text = '') {
  const normalized = String(text).trim().toLowerCase();

  if (!normalized) {
    return 'chat';
  }

  if (/\b(vídeo|video|clipe|animação|animar|gerar vídeo|gerar video)\b/.test(normalized)) {
    return 'video';
  }

  if (/\b(gera uma imagem|gerar imagem|cria uma imagem|criar imagem|cria uma capa|criar capa|faz uma ilustração|faz uma ilustracao|mostra uma foto de|imagem|foto|ilustração|ilustracao|desenho|desenha|desenhar|capa|render)\b/.test(normalized)) {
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

  if (intent === 'image' || intent === 'video') {
    const media = await generateMedia({
      type: intent,
      prompt: text,
      mediaUrl: config.mediaUrl,
      apiKey: config.apiKey,
      signal,
    });
    return { intent, media };
  }

  const reply = '[memory] Memória persistente será conectada na próxima fase.';
  if (typeof onToken === 'function') {
    onToken(reply, reply);
  }
  return { intent, text: reply };
}
