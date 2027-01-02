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
