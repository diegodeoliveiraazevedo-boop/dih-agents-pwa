function resolveChatEndpoint(baseUrl) {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/\/chat\/completions$/i.test(clean)) return clean;
  if (/\/v\d+[a-z0-9_-]*$/i.test(clean)) return `${clean}/chat/completions`;
  return `${clean}/v1/chat/completions`;
}

function resolveModelsEndpoint(baseUrl) {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/\/models$/i.test(clean)) return clean;
  if (/\/chat\/completions$/i.test(clean)) {
    return clean.replace(/\/chat\/completions$/i, '/models');
  }
  if (/\/v\d+[a-z0-9_-]*$/i.test(clean)) return `${clean}/models`;
  return `${clean}/v1/models`;
}

export async function listModels({ baseUrl, apiKey = '', signal } = {}) {
  const endpoint = resolveModelsEndpoint(baseUrl);
  if (!endpoint) {
    throw new Error('URL do motor / API não configurada.');
  }

  const headers = {};
  const trimmedKey = String(apiKey || '').trim();
  if (trimmedKey) {
    headers.Authorization = `Bearer ${trimmedKey}`;
  }

  const response = await fetch(endpoint, {
    method: 'GET',
    headers,
    signal,
  });

  if (!response.ok) {
    throw new Error(`Erro HTTP ${response.status} ao buscar modelos.`);
  }

  const data = await response.json();
  const rawList = Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.models)
      ? data.models
      : Array.isArray(data)
        ? data
        : [];

  return rawList
    .map((item) => (typeof item === 'string' ? item : item?.id || item?.name || ''))
    .filter(Boolean);
}

function extractDeltaText(payload) {
  const choice = payload?.choices?.[0];
  if (!choice) return '';
  if (typeof choice.delta?.content === 'string') return choice.delta.content;
  if (typeof choice.message?.content === 'string') return choice.message.content;
  if (typeof choice.text === 'string') return choice.text;
  return '';
}

export async function callLLM({
  baseUrl,
  apiKey = '',
  model,
  messages = [],
  signal,
  onToken,
} = {}) {
  const endpoint = resolveChatEndpoint(baseUrl);
  if (!endpoint) {
    throw new Error('URL do motor / API não configurada.');
  }
  if (!model) {
    throw new Error('Nome do modelo não configurado.');
  }

  const headers = {
    'Content-Type': 'application/json',
  };
  const trimmedKey = String(apiKey || '').trim();
  if (trimmedKey) {
    headers.Authorization = `Bearer ${trimmedKey}`;
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model,
      messages,
      stream: true,
    }),
  });

  if (!response.ok) {
    let detail = '';
    try {
      const errBody = await response.text();
      if (errBody) {
        try {
          const parsed = JSON.parse(errBody);
          detail = parsed?.error?.message || parsed?.message || errBody;
        } catch {
          detail = errBody;
        }
      }
    } catch {
      detail = '';
    }
    throw new Error(`Erro HTTP ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json') || !response.body) {
    const data = await response.json();
    const content = extractDeltaText(data);
    if (content && typeof onToken === 'function') {
      onToken(content, content);
    }
    return content;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';
  let sawSSE = false;

  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line || !line.startsWith('data:')) return false;
    sawSSE = true;
    const payloadStr = line.slice(5).trim();
    if (!payloadStr || payloadStr === '[DONE]') return payloadStr === '[DONE]';

    try {
      const parsed = JSON.parse(payloadStr);
      const token = extractDeltaText(parsed);
      if (token) {
        fullText += token;
        if (typeof onToken === 'function') {
          onToken(token, fullText);
        }
      }
    } catch {
      // Ignore malformed/partial non-JSON keepalive frames
    }
    return false;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';

    for (const line of lines) {
      const finished = processLine(line);
      if (finished) {
        reader.cancel().catch(() => {});
        return fullText;
      }
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    if (sawSSE || buffer.trim().startsWith('data:')) {
      for (const line of buffer.split(/\r?\n/)) {
        processLine(line);
      }
    } else {
      try {
        const parsed = JSON.parse(buffer);
        const content = extractDeltaText(parsed);
        if (content) {
          fullText += content;
          if (typeof onToken === 'function') {
            onToken(content, fullText);
          }
        }
      } catch {
        // Fallback if endpoint returned plain text
        fullText += buffer;
        if (typeof onToken === 'function') {
          onToken(buffer, fullText);
        }
      }
    }
  }

  return fullText;
}
