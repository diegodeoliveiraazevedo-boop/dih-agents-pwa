function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function isOpenAIImageEndpoint(url) {
  return /\/v\d+[a-z0-9_-]*(\/images\/generations)?$/i.test(url) || /\/images\/generations$/i.test(url);
}

function resolveOpenAIImageEndpoint(url) {
  if (/\/images\/generations$/i.test(url)) return url;
  return `${url}/images/generations`;
}

function resolveA1111Endpoint(url) {
  if (/\/sdapi\/v1\/txt2img$/i.test(url)) return url;
  return `${url}/sdapi/v1/txt2img`;
}

export async function generateMedia({
  type = 'image',
  prompt = '',
  mediaUrl = '',
  apiKey = '',
  signal,
} = {}) {
  const cleanUrl = normalizeBaseUrl(mediaUrl);

  if (type === 'video') {
    if (!cleanUrl) {
      throw new Error('URL de mídia não configurada para geração de vídeo. Informe um endpoint em Configurações.');
    }
    throw new Error('Geração de vídeo ainda não está conectada a este endpoint. Use um servidor de vídeo compatível na próxima fase.');
  }

  if (!cleanUrl) {
    throw new Error('Configure a URL de mídia (ex.: http://localhost:7860) em Configurações para gerar imagens.');
  }

  const trimmedPrompt = String(prompt || '').trim();
  if (!trimmedPrompt) {
    throw new Error('Descreva a imagem que você deseja gerar.');
  }

  const headers = { 'Content-Type': 'application/json' };
  const trimmedKey = String(apiKey || '').trim();
  if (trimmedKey) {
    headers.Authorization = `Bearer ${trimmedKey}`;
  }

  if (isOpenAIImageEndpoint(cleanUrl)) {
    const endpoint = resolveOpenAIImageEndpoint(cleanUrl);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        prompt: trimmedPrompt,
        n: 1,
        response_format: 'b64_json',
      }),
    });

    if (!response.ok) {
      throw new Error(`Erro HTTP ${response.status} ao gerar imagem.`);
    }

    const data = await response.json();
    const item = data?.data?.[0];
    if (item?.url) {
      return { type: 'image', url: item.url, prompt: trimmedPrompt };
    }
    if (item?.b64_json) {
      return { type: 'image', url: `data:image/png;base64,${item.b64_json}`, prompt: trimmedPrompt };
    }
    throw new Error('O endpoint não retornou uma imagem válida.');
  }

  const endpoint = resolveA1111Endpoint(cleanUrl);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      prompt: trimmedPrompt,
      steps: 24,
      width: 1024,
      height: 1024,
    }),
  });

  if (!response.ok) {
    throw new Error(`Erro HTTP ${response.status} ao gerar imagem.`);
  }

  const data = await response.json();
  const base64Image = data?.images?.[0];
  if (typeof base64Image === 'string' && base64Image.length > 0) {
    const src = base64Image.startsWith('data:')
      ? base64Image
      : `data:image/png;base64,${base64Image}`;
    return { type: 'image', url: src, prompt: trimmedPrompt };
  }

  throw new Error('O endpoint não retornou nenhuma imagem.');
}
