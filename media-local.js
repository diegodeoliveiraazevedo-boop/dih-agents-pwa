(function (global) {
  'use strict';

  /* ========================================================================
     dih-agents-pwa · media-local.js (v1.6.0)
     Conectores locais opcionais (zero dependências):
     - Voz de IA Local (Piper / OpenAI Speech API)
     - Imagem Local (Automatic1111 / Forge / ComfyUI)
     - Vídeo Local (ComfyUI / Workflow)
     ======================================================================== */

  let activeAudio = null;
  let activeAudioUrl = null;

  function normalizeUrl(raw) {
    const trimmed = String(raw || '').trim().replace(/\/+$/, '');
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.href.replace(/\/+$/, '');
    } catch (_) {
      return '';
    }
  }

  function fetchWithSignalTimeout(url, options, timeoutMs, externalSignal) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      }
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }

    return fetch(url, { ...options, signal: controller.signal })
      .then((res) => {
        clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
        return res;
      })
      .catch((err) => {
        clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
        if (timedOut) {
          const tErr = new Error('Tempo limite excedido (' + Math.round(timeoutMs / 1000) + 's).');
          tErr.code = 'TIMEOUT';
          throw tErr;
        }
        throw err;
      });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Falha ao converter mídia recebida.'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    });
  }

  function sleepAbortable(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        return;
      }
      const timer = setTimeout(() => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      function onAbort() {
        clearTimeout(timer);
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      }
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  /* ========================================================================
     1. Voz de IA Local (Piper / OpenAI Speech API)
     ======================================================================== */

  function stopLocalAudio() {
    if (activeAudio) {
      try {
        activeAudio.pause();
        activeAudio.currentTime = 0;
        activeAudio.src = '';
      } catch (_) {
        // Ignora erro ao pausar áudio
      }
      activeAudio = null;
    }
    if (activeAudioUrl) {
      try {
        URL.revokeObjectURL(activeAudioUrl);
      } catch (_) {
        // Ignora erro ao revogar URL
      }
      activeAudioUrl = null;
    }
  }

  async function requestLocalTTSBlob(text, config, signal) {
    const baseUrl = normalizeUrl(config && config.url);
    if (!baseUrl) {
      throw new Error('URL do servidor de Voz Local inválida.');
    }

    const voice = String((config && config.voice) || 'pt_BR-faber-medium').trim();
    const rate = Number(config && config.rate) || 1.0;
    const isOpenAISpeech = /\/audio\/speech$/i.test(baseUrl);

    const payload = isOpenAISpeech
      ? {
          model: 'tts-1',
          voice,
          input: text,
          response_format: 'mp3',
          speed: rate
        }
      : {
          text,
          voice
        };

    const res = await fetchWithSignalTimeout(
      baseUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      },
      30000,
      signal
    );

    if (!res.ok) {
      const httpErr = new Error('Servidor de Voz Local retornou HTTP ' + res.status);
      httpErr.httpStatus = res.status;
      throw httpErr;
    }

    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      throw new Error('Servidor de Voz Local retornou áudio vazio.');
    }
    return blob;
  }

  async function speakWithLocalTTS(text, config, callbacks) {
    stopLocalAudio();
    const blob = await requestLocalTTSBlob(text, config);
    const objectUrl = URL.createObjectURL(blob);
    const audio = new Audio(objectUrl);

    activeAudio = audio;
    activeAudioUrl = objectUrl;

    const cleanup = () => {
      if (activeAudio === audio) activeAudio = null;
      if (activeAudioUrl === objectUrl) activeAudioUrl = null;
      try {
        URL.revokeObjectURL(objectUrl);
      } catch (_) {
        // Ignora
      }
      if (callbacks && typeof callbacks.onEnd === 'function') {
        callbacks.onEnd();
      }
    };

    audio.addEventListener('ended', cleanup, { once: true });
    audio.addEventListener('error', cleanup, { once: true });
    await audio.play();
    return true;
  }

  async function testLocalTTS(config) {
    const started = performance.now();
    const blob = await requestLocalTTSBlob('Teste de voz local.', config);
    return {
      ok: true,
      bytes: blob.size,
      type: blob.type || 'audio/wav',
      latencyMs: Math.round(performance.now() - started)
    };
  }

  /* ========================================================================
     2. Imagem Local (Automatic1111 / Forge & ComfyUI)
     ======================================================================== */

  async function getComfyFirstCheckpoint(baseUrl, signal) {
    const res = await fetchWithSignalTimeout(
      baseUrl + '/object_info/CheckpointLoaderSimple',
      { method: 'GET' },
      8000,
      signal
    );

    if (!res.ok) {
      const httpErr = new Error('Falha ao consultar checkpoints no ComfyUI (HTTP ' + res.status + ').');
      httpErr.httpStatus = res.status;
      throw httpErr;
    }

    const data = await res.json();
    const list = data?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
    const first = Array.isArray(list)
      ? list.find((item) => typeof item === 'string' && item.trim().length > 0)
      : null;

    if (!first) {
      throw new Error(
        'Nenhum checkpoint (.safetensors) encontrado no ComfyUI. Baixe um modelo para a pasta models/checkpoints antes de usar /imagem.'
      );
    }

    return first.trim();
  }

  async function extractComfyPromptError(res) {
    try {
      const body = await res.json();
      if (!body || typeof body !== 'object') return '';

      const parts = [];
      if (body.error) {
        if (typeof body.error === 'string') {
          parts.push(body.error);
        } else {
          if (body.error.message) parts.push(String(body.error.message));
          if (body.error.details) parts.push(String(body.error.details));
        }
      }

      if (body.node_errors && typeof body.node_errors === 'object') {
        for (const [nodeId, nodeErr] of Object.entries(body.node_errors)) {
          const errs = nodeErr && Array.isArray(nodeErr.errors) ? nodeErr.errors : [];
          for (const e of errs) {
            const msg = [e && e.message, e && e.details].filter(Boolean).join(' - ');
            if (msg) parts.push('Nó ' + nodeId + ': ' + msg);
          }
        }
      }

      return parts.join(' | ').trim();
    } catch (_) {
      return '';
    }
  }

  /* ========================================================================
     Perfis de Estilo & Modelos (Imagem e Vídeo) · v2.5.0
     ======================================================================== */

  const MEDIA_ASPECT_RATIOS = {
    '1:1': { width: 1024, height: 1024, label: '1:1 Quadrado (1024×1024 · ~1 MP)' },
    '16:9': { width: 1344, height: 768, label: '16:9 HD / Widescreen (1344×768 · ~1 MP)' },
    '9:16': { width: 768, height: 1344, label: '9:16 Vertical / Reels (768×1344 · ~1 MP)' },
    '4:3': { width: 1152, height: 896, label: '4:3 Clássico (1152×896 · ~1 MP)' },
    '3:2': { width: 1216, height: 832, label: '3:2 Fotografia (1216×832 · ~1 MP)' }
  };

  const MEDIA_QUALITY_PRESETS = {
    rapido: { steps: 14, label: 'Rápido (14 steps)', shortLabel: 'Rápido' },
    equilibrado: { steps: 24, label: 'Equilibrado (24 steps)', shortLabel: 'Equilibrado' },
    alta: { steps: 35, label: 'Alta (35 steps)', shortLabel: 'Alta' }
  };

  const MEDIA_OUTPUT_SCALES = {
    '1': { scale: 1, label: 'Nativa (~1 MP)', shortLabel: 'Nativa' },
    '2': { scale: 2, label: 'HD / Full HD (2x)', shortLabel: '2x' },
    '4': { scale: 4, label: '4K (4x)', shortLabel: '4x' }
  };

  function formatMegapixels(width, height) {
    const mp = (Number(width) * Number(height)) / 1e6;
    if (!Number.isFinite(mp) || mp <= 0) return '~1 MP';
    if (mp >= 0.85 && mp <= 1.25) return '~1 MP';
    return '~' + (mp >= 10 ? mp.toFixed(0) : mp.toFixed(1).replace(/\.0$/, '')) + ' MP';
  }

  const DEFAULT_IMAGE_STYLE_PROFILES = [
    {
      id: 'img-realista',
      slug: 'realista',
      name: 'Realista / Fotografia',
      checkpoint: '',
      cfg: 5.5,
      promptPrefix: 'natural candid photograph, authentic lighting, balanced exposure, true-to-life colors,',
      promptSuffix: 'sharp focus, fine natural skin and surface texture, 50mm lens, subtle depth of field',
      negativePrompt: 'oversaturated, overexposed, harsh HDR, burnt highlights, plastic skin, cartoon, anime, 3d render, illustration, blurry, deformed, watermark, text',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-cinematografico',
      slug: 'cinematografico',
      name: 'Cinematográfico',
      checkpoint: '',
      cfg: 5.8,
      promptPrefix: 'cinematic film still, anamorphic lens, atmospheric volumetric lighting, subtle color grading,',
      promptSuffix: '35mm film texture, shallow depth of field, movie production quality',
      negativePrompt: 'oversaturated, cartoon, anime, flat lighting, blurry, low quality, watermark, text',
      width: 1344,
      height: 768,
      steps: 24
    },
    {
      id: 'img-cartoon',
      slug: 'cartoon',
      name: 'Cartoon / Ilustração',
      checkpoint: '',
      cfg: 6.5,
      promptPrefix: 'stylized cartoon illustration, clean expressive linework, harmonious colors,',
      promptSuffix: 'smooth cel shading, appealing character design, editorial illustration quality',
      negativePrompt: 'photorealistic, noisy photo, blurry, muddy colors, deformed, watermark',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-anime',
      slug: 'anime',
      name: 'Anime / Mangá',
      checkpoint: '',
      cfg: 6.5,
      promptPrefix: 'high quality anime key visual, refined cel-shaded anime art style, crisp lineart,',
      promptSuffix: 'expressive anime lighting, studio animation detail, balanced palette',
      negativePrompt: 'photorealistic, 3d cgi, western cartoon, blurry, bad anatomy, extra fingers, watermark',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-3d',
      slug: '3d',
      name: '3D / Render',
      checkpoint: '',
      cfg: 6.0,
      promptPrefix: 'clean 3d studio render, physically based materials, soft global illumination,',
      promptSuffix: 'subsurface scattering, subtle rim light, Octane and Blender Cycles quality',
      negativePrompt: '2d flat sketch, noisy low poly, oversaturated, blurry, watermark',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-arte-digital',
      slug: 'arte-digital',
      name: 'Arte Digital',
      checkpoint: '',
      cfg: 6.5,
      promptPrefix: 'detailed digital concept art, painterly brushstrokes, rich atmospheric composition,',
      promptSuffix: 'ArtStation featured quality, balanced lighting and depth',
      negativePrompt: 'blurry, amateur sketch, oversaturated neon burn, watermark, text',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-pixel-art',
      slug: 'pixel-art',
      name: 'Pixel Art',
      checkpoint: '',
      cfg: 7.0,
      promptPrefix: 'crisp 16-bit pixel art sprite scene, clean pixel grid, limited retro color palette,',
      promptSuffix: 'sharp pixel edges, classic indie game aesthetic, no anti-aliasing blur',
      negativePrompt: 'photorealistic, smooth 3d render, blurry, muddy gradients, watermark',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-aquarela',
      slug: 'aquarela',
      name: 'Aquarela / Pintura',
      checkpoint: '',
      cfg: 6.0,
      promptPrefix: 'delicate watercolor painting on textured cold-press paper, soft pigment washes,',
      promptSuffix: 'organic brush strokes, gentle translucent layers, fine art gallery piece',
      negativePrompt: '3d render, harsh digital neon, plastic sheen, blurry photo, watermark',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-produto',
      slug: 'produto',
      name: 'Produto / Estúdio',
      checkpoint: '',
      cfg: 5.5,
      promptPrefix: 'commercial studio product photography, softbox diffused lighting, clean minimalist backdrop,',
      promptSuffix: 'razor sharp focus, natural reflections, luxury advertising shot',
      negativePrompt: 'cluttered background, harsh glare, oversaturated, blurry, distorted logo, watermark',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-logo',
      slug: 'logo',
      name: 'Logo / Vetor Minimalista',
      checkpoint: '',
      cfg: 6.5,
      promptPrefix: 'minimalist modern vector logo design, clean geometric shapes, flat solid background,',
      promptSuffix: 'balanced negative space, professional brand identity, crisp vector edges',
      negativePrompt: 'photorealistic, cluttered texture, 3d bevels, messy gradients, blurry, watermark',
      width: 1024,
      height: 1024,
      steps: 24
    },
    {
      id: 'img-arquitetura',
      slug: 'arquitetura',
      name: 'Arquitetura / Interiores',
      checkpoint: '',
      cfg: 5.5,
      promptPrefix: 'architectural photography, balanced natural daylight, clean vertical lines, realistic materials,',
      promptSuffix: '24mm tilt-shift lens, magazine editorial interior design, crisp detail',
      negativePrompt: 'warped perspective, oversaturated, cartoon, blurry, messy artifacts, watermark',
      width: 1216,
      height: 832,
      steps: 24
    },
    {
      id: 'img-cyberpunk',
      slug: 'cyberpunk',
      name: 'Cyberpunk / Sci-Fi',
      checkpoint: '',
      cfg: 6.2,
      promptPrefix: 'futuristic cyberpunk sci-fi scene, moody rain-slicked reflections, atmospheric neon accents,',
      promptSuffix: 'high-tech detail, cinematic composition, sharp focus, controlled contrast',
      negativePrompt: 'washed out, muddy blur, amateur drawing, deformed, watermark, text',
      width: 1344,
      height: 768,
      steps: 24
    }
  ];

  const DEFAULT_VIDEO_STYLE_PROFILES = [
    {
      id: 'vid-cinematografico',
      slug: 'cinematografico',
      name: 'Realista / Cinematográfico',
      checkpoint: '',
      cfg: 5.5,
      promptPrefix: 'cinematic live-action film shot, smooth steady camera motion, natural balanced lighting,',
      promptSuffix: 'shallow depth of field, 24fps realistic motion, crisp textures',
      workflowJson: ''
    },
    {
      id: 'vid-anime',
      slug: 'anime',
      name: 'Anime / 2D',
      checkpoint: '',
      cfg: 6.5,
      promptPrefix: 'high quality 2d anime animation, fluid sakuga motion, clean cel shading,',
      promptSuffix: 'expressive studio lighting, crisp lineart, harmonious colors',
      workflowJson: ''
    },
    {
      id: 'vid-3d',
      slug: '3d',
      name: '3D / Pixar',
      checkpoint: '',
      cfg: 6.0,
      promptPrefix: 'stylized 3d animated film shot, Pixar and Unreal Engine 5 quality, smooth camera movement,',
      promptSuffix: 'soft global illumination, expressive lighting, detailed 3d materials',
      workflowJson: ''
    },
    {
      id: 'vid-stop-motion',
      slug: 'stop-motion',
      name: 'Stop Motion',
      checkpoint: '',
      cfg: 6.2,
      promptPrefix: 'handcrafted claymation stop-motion animation, miniature physical set, tactile textures,',
      promptSuffix: 'warm studio lighting, charming frame-by-frame motion feel',
      workflowJson: ''
    },
    {
      id: 'vid-cyberpunk',
      slug: 'cyberpunk',
      name: 'Cyberpunk / Sci-Fi',
      checkpoint: '',
      cfg: 6.2,
      promptPrefix: 'futuristic cyberpunk sci-fi film shot, gliding camera, rainy neon reflections,',
      promptSuffix: 'volumetric fog, cinematic sci-fi atmosphere, sharp detail',
      workflowJson: ''
    },
    {
      id: 'vid-produto',
      slug: 'produto',
      name: 'Produto / Comercial',
      checkpoint: '',
      cfg: 5.5,
      promptPrefix: 'sleek commercial product video, slow smooth studio turntable camera move, softbox lighting,',
      promptSuffix: 'clean minimalist backdrop, razor sharp luxury advertisement aesthetic',
      workflowJson: ''
    },
    {
      id: 'vid-natureza',
      slug: 'natureza',
      name: 'Natureza / Timelapse',
      checkpoint: '',
      cfg: 5.5,
      promptPrefix: 'breathtaking nature documentary timelapse, smooth shifting light and clouds, true-to-life colors,',
      promptSuffix: 'National Geographic cinematography, crisp landscape detail',
      workflowJson: ''
    },
    {
      id: 'vid-motion-graphics',
      slug: 'motion-graphics',
      name: 'Motion Graphics',
      checkpoint: '',
      cfg: 6.5,
      promptPrefix: 'modern sleek 2d/3d motion graphics animation, clean geometric transitions, smooth easing,',
      promptSuffix: 'high-end broadcast design, crisp shapes, balanced studio palette',
      workflowJson: ''
    }
  ];

  function slugifyStyle(raw) {
    return String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
  }

  function getDefaultMediaProfiles() {
    return {
      image: DEFAULT_IMAGE_STYLE_PROFILES.map((p) => ({ ...p })),
      video: DEFAULT_VIDEO_STYLE_PROFILES.map((p) => ({ ...p }))
    };
  }

  function parseMediaCommandFlags(rawPrompt) {
    let working = String(rawPrompt || '').trim();
    let styleSlug = '';
    let aspectRatio = '';
    let width = 0;
    let height = 0;
    let quality = '';
    let steps = 0;

    // --estilo=<slug> ou --style=<slug>
    const styleMatch = working.match(/(?:^|\s)--(?:estilo|style)(?:=|\s+)([a-zA-Z0-9_-]+)/i);
    if (styleMatch) {
      styleSlug = slugifyStyle(styleMatch[1]);
      working = working.replace(styleMatch[0], ' ');
    }

    // --res=16:9 (ou 1:1, 9:16, 4:3, 3:2)
    const resMatch = working.match(/(?:^|\s)--res(?:=|\s+)(\d+:\d+)/i);
    if (resMatch && MEDIA_ASPECT_RATIOS[resMatch[1]]) {
      aspectRatio = resMatch[1];
      width = MEDIA_ASPECT_RATIOS[aspectRatio].width;
      height = MEDIA_ASPECT_RATIOS[aspectRatio].height;
      working = working.replace(resMatch[0], ' ');
    }

    // --size=1280x720
    const sizeMatch = working.match(/(?:^|\s)--size(?:=|\s+)(\d{3,4})[x×](\d{3,4})/i);
    if (sizeMatch) {
      const w = Math.min(1536, Math.max(256, Math.round(Number(sizeMatch[1]) / 8) * 8));
      const h = Math.min(1536, Math.max(256, Math.round(Number(sizeMatch[2]) / 8) * 8));
      width = w;
      height = h;
      working = working.replace(sizeMatch[0], ' ');
    }

    // --qualidade=rapido|equilibrado|alta (ou --quality=...)
    const qualMatch = working.match(/(?:^|\s)--(?:qualidade|quality)(?:=|\s+)([a-zA-ZÀ-ÿ0-9_-]+)/i);
    if (qualMatch) {
      const qSlug = slugifyStyle(qualMatch[1]);
      if (MEDIA_QUALITY_PRESETS[qSlug]) {
        quality = qSlug;
        steps = MEDIA_QUALITY_PRESETS[qSlug].steps;
      }
      working = working.replace(qualMatch[0], ' ');
    }

    // --escala=1x|2x|4x (ou --scale=2)
    let outputScale = 0;
    const scaleMatch = working.match(/(?:^|\s)--(?:escala|scale)(?:=|\s+)(1|2|4)x?/i);
    if (scaleMatch) {
      outputScale = Number(scaleMatch[1]) || 0;
      working = working.replace(scaleMatch[0], ' ');
    }

    const cleanPrompt = working.replace(/\s+/g, ' ').trim();
    return { styleSlug, aspectRatio, width, height, quality, steps, outputScale, cleanPrompt };
  }

  function parseMediaStyleFlag(rawPrompt) {
    const parsed = parseMediaCommandFlags(rawPrompt);
    return { styleSlug: parsed.styleSlug, cleanPrompt: parsed.cleanPrompt };
  }

  function applyStyleToPrompt(prompt, profile) {
    const base = String(prompt || '').trim();
    if (!profile || typeof profile !== 'object') return base;
    const parts = [];
    const prefix = String(profile.promptPrefix || '').trim();
    const suffix = String(profile.promptSuffix || '').trim();
    if (prefix) parts.push(prefix);
    if (base) parts.push(base);
    if (suffix) parts.push(suffix);
    return parts.join(' ').trim();
  }

  const comfyUpscaleNodeCache = new Map();

  async function comfyHasImageScaleBy(baseUrl, signal) {
    if (comfyUpscaleNodeCache.has(baseUrl)) {
      return comfyUpscaleNodeCache.get(baseUrl);
    }
    try {
      const res = await fetchWithSignalTimeout(
        baseUrl + '/object_info/ImageScaleBy',
        { method: 'GET' },
        5000,
        signal
      );
      const ok = Boolean(res && res.ok);
      comfyUpscaleNodeCache.set(baseUrl, ok);
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function upscaleImageBlob(blobOrDataUrl, scale) {
    const factor = scale === 4 ? 4 : (scale === 2 ? 2 : 1);
    if (factor <= 1 || typeof document === 'undefined' || typeof Image === 'undefined') {
      return null;
    }

    let objectUrl = '';
    const src = typeof blobOrDataUrl === 'string'
      ? blobOrDataUrl
      : (blobOrDataUrl instanceof Blob ? (objectUrl = URL.createObjectURL(blobOrDataUrl)) : '');
    if (!src) return null;

    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Falha ao carregar imagem para upscale.'));
        el.src = src;
      });

      const origW = img.naturalWidth || img.width;
      const origH = img.naturalHeight || img.height;
      if (!origW || !origH) return null;

      // Upscale progressivo em etapas de 2x para manter bordas nítidas e proporção exata sem deformar
      let currentSource = img;
      let curW = origW;
      let curH = origH;
      const stepsCount = factor === 4 ? 2 : 1;

      for (let i = 0; i < stepsCount; i += 1) {
        const nextW = curW * 2;
        const nextH = curH * 2;
        const canvas = document.createElement('canvas');
        canvas.width = nextW;
        canvas.height = nextH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(currentSource, 0, 0, nextW, nextH);
        currentSource = canvas;
        curW = nextW;
        curH = nextH;
      }

      const finalCanvas = currentSource;
      const outBlob = await new Promise((resolve) => {
        if (typeof finalCanvas.toBlob === 'function') {
          finalCanvas.toBlob((b) => resolve(b), 'image/png');
        } else {
          resolve(null);
        }
      });
      const outDataUrl = outBlob ? await blobToDataUrl(outBlob) : finalCanvas.toDataURL('image/png');
      const finalBlob = outBlob || dataUrlToBlob(outDataUrl);
      return {
        blob: finalBlob,
        dataUrl: outDataUrl,
        width: curW,
        height: curH
      };
    } finally {
      if (objectUrl) {
        try { URL.revokeObjectURL(objectUrl); } catch (_) { /* ignore */ }
      }
    }
  }

  function buildDefaultComfyImageWorkflow(prompt, width, height, steps, ckptName, negativePrompt, cfg, comfyScaleBy) {
    const seed = Math.floor(Math.random() * 1e9);
    const balancedCfg = Math.min(12, Math.max(3, Number(cfg) || 5.8));
    const scaleFactor = comfyScaleBy === 4 ? 4 : (comfyScaleBy === 2 ? 2 : 1);
    const workflow = {
      '3': {
        class_type: 'KSampler',
        inputs: {
          seed,
          steps,
          cfg: balancedCfg,
          sampler_name: 'euler',
          scheduler: 'normal',
          denoise: 1,
          model: ['4', 0],
          positive: ['6', 0],
          negative: ['7', 0],
          latent_image: ['5', 0]
        }
      },
      '4': {
        class_type: 'CheckpointLoaderSimple',
        inputs: { ckpt_name: ckptName }
      },
      '5': {
        class_type: 'EmptyLatentImage',
        inputs: { width, height, batch_size: 1 }
      },
      '6': {
        class_type: 'CLIPTextEncode',
        inputs: { text: prompt, clip: ['4', 1] }
      },
      '7': {
        class_type: 'CLIPTextEncode',
        inputs: { text: String(negativePrompt || 'oversaturated, blurry, low quality, watermark'), clip: ['4', 1] }
      },
      '8': {
        class_type: 'VAEDecode',
        inputs: { samples: ['3', 0], vae: ['4', 2] }
      },
      '9': {
        class_type: 'SaveImage',
        inputs: { filename_prefix: 'dih_agents', images: ['8', 0] }
      }
    };

    if (scaleFactor > 1) {
      workflow['10'] = {
        class_type: 'ImageScaleBy',
        inputs: {
          upscale_method: 'lanczos',
          scale_by: scaleFactor,
          image: ['8', 0]
        }
      };
      workflow['9'].inputs.images = ['10', 0];
    }

    return workflow;
  }

  async function pollComfyHistory(baseUrl, promptId, { signal, timeoutMs, onProgress }) {
    const deadline = Date.now() + (timeoutMs || 180000);
    const started = Date.now();

    while (Date.now() < deadline) {
      await sleepAbortable(1500, signal);
      if (typeof onProgress === 'function') {
        onProgress(Math.round((Date.now() - started) / 1000));
      }

      const res = await fetchWithSignalTimeout(
        baseUrl + '/history/' + encodeURIComponent(promptId),
        { method: 'GET' },
        15000,
        signal
      );

      if (!res.ok) continue;
      const hist = await res.json();
      const entry = hist && hist[promptId];
      if (!entry) continue;

      if (entry.status && entry.status.status_str === 'error') {
        throw new Error('O workflow ComfyUI falhou durante a execução.');
      }

      if (entry.outputs && Object.keys(entry.outputs).length > 0) {
        return entry.outputs;
      }
    }

    const timeoutErr = new Error('Tempo limite excedido aguardando geração no ComfyUI.');
    timeoutErr.code = 'TIMEOUT';
    throw timeoutErr;
  }

  async function generateLocalImage(prompt, config, signal) {
    const engine = (config && config.engine) === 'comfyui' ? 'comfyui' : 'a1111';
    const baseUrl = normalizeUrl(config && config.url);
    if (!baseUrl) {
      throw new Error('URL do servidor de Imagem Local inválida.');
    }

    const profile = config && config.profile && typeof config.profile === 'object' ? config.profile : null;
    const styledPrompt = applyStyleToPrompt(prompt, profile);
    const negativePrompt = String((profile && profile.negativePrompt) || (config && config.negativePrompt) || '').trim();
    const width = Math.min(1536, Math.max(256, Number((config && config.overrideWidth) || (profile && profile.width) || (config && config.width)) || 1024));
    const height = Math.min(1536, Math.max(256, Number((config && config.overrideHeight) || (profile && profile.height) || (config && config.height)) || 1024));
    const steps = Math.min(80, Math.max(1, Number((config && config.overrideSteps) || (profile && profile.steps) || (config && config.steps)) || 24));
    const cfg = Math.min(12, Math.max(3, Number((config && config.cfg) || (profile && profile.cfg)) || 5.8));
    const outputScale = Number(config && config.outputScale) === 4 ? 4 : (Number(config && config.outputScale) === 2 ? 2 : 1);
    const checkpoint = String((profile && profile.checkpoint) || (config && config.checkpoint) || '').trim();

    if (engine === 'a1111') {
      const payload = {
        prompt: styledPrompt,
        width,
        height,
        steps,
        cfg_scale: cfg,
        negative_prompt: negativePrompt
      };
      if (checkpoint) {
        payload.override_settings = { sd_model_checkpoint: checkpoint };
      }
      const res = await fetchWithSignalTimeout(
        baseUrl + '/sdapi/v1/txt2img',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        },
        180000,
        signal
      );

      if (!res.ok) {
        const httpErr = new Error('Automatic1111 / Forge retornou HTTP ' + res.status);
        httpErr.httpStatus = res.status;
        throw httpErr;
      }

      const data = await res.json();
      const rawB64 = data && Array.isArray(data.images) && data.images[0];
      if (!rawB64) {
        throw new Error('O servidor de imagem não retornou nenhuma imagem.');
      }

      let dataUrl = rawB64.startsWith('data:') ? rawB64 : 'data:image/png;base64,' + rawB64;
      let blob = dataUrlToBlob(dataUrl);
      let finalW = width;
      let finalH = height;
      let upscaleMethod = '';

      if (outputScale > 1) {
        const upscaled = await upscaleImageBlob(blob || dataUrl, outputScale);
        if (upscaled) {
          blob = upscaled.blob;
          dataUrl = upscaled.dataUrl;
          finalW = upscaled.width;
          finalH = upscaled.height;
          upscaleMethod = 'canvas';
        }
      }

      return {
        kind: 'image',
        dataUrl,
        blob,
        mimeType: (blob && blob.type) || 'image/png',
        width: finalW,
        height: finalH,
        outputScale,
        upscaleMethod,
        engine: 'Automatic1111 / Forge',
        styleName: profile ? profile.name : '',
        filename: 'dih-image-' + Date.now().toString(36) + (outputScale > 1 ? '-' + outputScale + 'x' : '') + '.png'
      };
    }

    // ComfyUI (/object_info + /prompt + polling /history/{prompt_id} + /view)
    const ckptName = checkpoint || (await getComfyFirstCheckpoint(baseUrl, signal));
    const useComfyUpscale = outputScale > 1 ? await comfyHasImageScaleBy(baseUrl, signal) : false;
    const workflow = buildDefaultComfyImageWorkflow(
      styledPrompt,
      width,
      height,
      steps,
      ckptName,
      negativePrompt,
      cfg,
      useComfyUpscale ? outputScale : 1
    );
    const submitRes = await fetchWithSignalTimeout(
      baseUrl + '/prompt',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: workflow })
      },
      30000,
      signal
    );

    if (!submitRes.ok) {
      const detail = submitRes.status === 400 ? await extractComfyPromptError(submitRes) : '';
      const httpErr = new Error(
        'ComfyUI retornou HTTP ' + submitRes.status + (detail ? ' (' + detail + ')' : '')
      );
      httpErr.httpStatus = submitRes.status;
      throw httpErr;
    }

    const submitData = await submitRes.json();
    const promptId = submitData && submitData.prompt_id;
    if (!promptId) {
      throw new Error('ComfyUI não retornou prompt_id.');
    }

    const outputs = await pollComfyHistory(baseUrl, promptId, { signal, timeoutMs: 180000 });
    let imageMeta = null;
    for (const nodeOut of Object.values(outputs)) {
      if (nodeOut && Array.isArray(nodeOut.images) && nodeOut.images.length > 0) {
        imageMeta = nodeOut.images[0];
        break;
      }
    }

    if (!imageMeta || !imageMeta.filename) {
      throw new Error('Nenhuma imagem encontrada na saída do ComfyUI.');
    }

    const viewUrl = buildComfyViewUrl(baseUrl, imageMeta.filename, imageMeta.subfolder || '', imageMeta.type || 'output');

    const imgRes = await fetchWithSignalTimeout(viewUrl, { method: 'GET' }, 30000, signal);
    if (!imgRes.ok) {
      const httpErr = new Error('Falha ao baixar imagem do ComfyUI (HTTP ' + imgRes.status + ').');
      httpErr.httpStatus = imgRes.status;
      throw httpErr;
    }

    let blob = await imgRes.blob();
    let dataUrl = await blobToDataUrl(blob);
    let finalW = useComfyUpscale ? width * outputScale : width;
    let finalH = useComfyUpscale ? height * outputScale : height;
    let upscaleMethod = useComfyUpscale ? 'comfyui' : '';

    if (outputScale > 1 && !useComfyUpscale) {
      const upscaled = await upscaleImageBlob(blob || dataUrl, outputScale);
      if (upscaled) {
        blob = upscaled.blob;
        dataUrl = upscaled.dataUrl;
        finalW = upscaled.width;
        finalH = upscaled.height;
        upscaleMethod = 'canvas';
      }
    }

    return {
      kind: 'image',
      dataUrl,
      blob,
      mimeType: blob.type || 'image/png',
      width: finalW,
      height: finalH,
      outputScale,
      upscaleMethod,
      engine: 'ComfyUI',
      styleName: profile ? profile.name : '',
      filename: imageMeta.filename || ('dih-image-' + Date.now().toString(36) + (outputScale > 1 ? '-' + outputScale + 'x' : '') + '.png'),
      comfyFilename: imageMeta.filename || '',
      comfySubfolder: imageMeta.subfolder || '',
      comfyType: imageMeta.type || 'output'
    };
  }

  async function testImageServer(config) {
    const engine = (config && config.engine) === 'comfyui' ? 'comfyui' : 'a1111';
    const baseUrl = normalizeUrl(config && config.url);
    if (!baseUrl) throw new Error('URL do servidor de imagem inválida.');

    const started = performance.now();
    const endpoint = engine === 'comfyui' ? baseUrl + '/system_stats' : baseUrl + '/sdapi/v1/sd-models';
    const res = await fetchWithSignalTimeout(endpoint, { method: 'GET' }, 10000);
    if (!res.ok) {
      const httpErr = new Error('Servidor retornou HTTP ' + res.status);
      httpErr.httpStatus = res.status;
      throw httpErr;
    }
    return { ok: true, latencyMs: Math.round(performance.now() - started), engine };
  }

  /* ========================================================================
     3. Vídeo Local (ComfyUI / Workflow com {{PROMPT}})
     ======================================================================== */

  const DEFAULT_COMFY_VIDEO_WORKFLOW = JSON.stringify({
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: 'v1-5-pruned-emaonly.safetensors'
      }
    },
    '2': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: '{{PROMPT}}',
        clip: ['1', 1]
      }
    },
    '3': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: 'blurry, low quality, distorted, watermark, text',
        clip: ['1', 1]
      }
    },
    '4': {
      class_type: 'EmptyLatentImage',
      inputs: {
        width: 512,
        height: 512,
        batch_size: 16
      }
    },
    '5': {
      class_type: 'KSampler',
      inputs: {
        seed: 42,
        steps: 18,
        cfg: 7,
        sampler_name: 'euler',
        scheduler: 'normal',
        denoise: 1,
        model: ['1', 0],
        positive: ['2', 0],
        negative: ['3', 0],
        latent_image: ['4', 0]
      }
    },
    '6': {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['5', 0],
        vae: ['1', 2]
      }
    },
    '7': {
      class_type: 'SaveAnimatedWEBP',
      inputs: {
        filename_prefix: 'dih_video',
        fps: 8,
        lossless: false,
        quality: 85,
        method: 'default',
        images: ['6', 0]
      }
    }
  });

  function injectPromptIntoWorkflow(workflowJsonStr, prompt) {
    const escapedPrompt = JSON.stringify(String(prompt || '')).slice(1, -1);
    const replaced = String(workflowJsonStr || '').replace(/\{\{PROMPT\}\}/g, escapedPrompt);
    const parsed = JSON.parse(replaced);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Workflow ComfyUI deve ser um objeto JSON válido.');
    }
    return parsed;
  }

  async function generateLocalVideo(prompt, config, options) {
    const opts = options || {};
    const baseUrl = normalizeUrl((config && config.url) || 'http://127.0.0.1:8188');
    if (!baseUrl) {
      throw Object.assign(new Error('URL do servidor de Vídeo Local (ComfyUI) inválida.'), { code: 'INVALID_URL' });
    }

    const profile = config && config.profile && typeof config.profile === 'object' ? config.profile : null;
    const styledPrompt = applyStyleToPrompt(prompt, profile);
    const profileTemplate = String((profile && profile.workflowJson) || '').trim();
    const userTemplate = profileTemplate || String((config && config.workflowJson) || '').trim();
    const rawTemplate = userTemplate || DEFAULT_COMFY_VIDEO_WORKFLOW;

    if (userTemplate && !userTemplate.includes('{{PROMPT}}')) {
      throw Object.assign(
        new Error('Template Workflow JSON customizado precisa conter o marcador {{PROMPT}} no campo de prompt positivo (Configurações → Mídia Local).'),
        { code: 'INVALID_VIDEO_WORKFLOW' }
      );
    }

    let workflow;
    try {
      workflow = injectPromptIntoWorkflow(rawTemplate, styledPrompt);
      const ckptOverride = String((profile && profile.checkpoint) || '').trim();
      const overrideW = Number(config && config.overrideWidth) || 0;
      const overrideH = Number(config && config.overrideHeight) || 0;
      const overrideSteps = Number(config && config.overrideSteps) || 0;
      const overrideCfg = Number((config && config.cfg) || (profile && profile.cfg)) || 0;
      if (workflow && typeof workflow === 'object') {
        for (const node of Object.values(workflow)) {
          if (!node || !node.inputs) continue;
          if (ckptOverride && node.class_type === 'CheckpointLoaderSimple') {
            node.inputs.ckpt_name = ckptOverride;
          }
          if (node.class_type === 'EmptyLatentImage') {
            if (overrideW >= 256) node.inputs.width = Math.min(1536, Math.round(overrideW / 8) * 8);
            if (overrideH >= 256) node.inputs.height = Math.min(1536, Math.round(overrideH / 8) * 8);
          }
          if (node.class_type === 'KSampler') {
            if (overrideSteps >= 1) node.inputs.steps = Math.min(80, overrideSteps);
            if (overrideCfg >= 3) node.inputs.cfg = Math.min(12, overrideCfg);
          }
        }
      }
    } catch (err) {
      throw Object.assign(
        new Error('Workflow JSON inválido: ' + (err && err.message ? err.message : 'erro de sintaxe')),
        { code: 'INVALID_VIDEO_WORKFLOW' }
      );
    }

    // Pré-verificação de conectividade em GET /system_stats para diagnosticar ComfyUI parado vs CORS/PNA
    try {
      const statsRes = await fetchWithSignalTimeout(baseUrl + '/system_stats', { method: 'GET' }, 8000, opts.signal);
      if (!statsRes.ok) {
        const httpErr = new Error('ComfyUI respondeu HTTP ' + statsRes.status + ' em /system_stats.');
        httpErr.httpStatus = statsRes.status;
        throw httpErr;
      }
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.httpStatus)) throw err;
      const isHttps = typeof window !== 'undefined' && window.location && window.location.protocol === 'https:';
      const detail = isHttps
        ? 'Não foi possível alcançar o ComfyUI em ' + baseUrl + '. Verifique se: (1) o ComfyUI Desktop está aberto na porta 8188 com --enable-cors-header; (2) o Chrome não bloqueou Private Network Access / CORS ao chamar http://127.0.0.1:8188 a partir de HTTPS.'
        : 'ComfyUI não respondeu em ' + baseUrl + '. Verifique se o ComfyUI está aberto e escutando na porta 8188 com --enable-cors-header.';
      throw Object.assign(new Error(detail), {
        code: isHttps ? 'COMFY_VIDEO_CORS' : 'COMFY_VIDEO_OFFLINE'
      });
    }

    const submitRes = await fetchWithSignalTimeout(
      baseUrl + '/prompt',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: workflow })
      },
      30000,
      opts.signal
    );

    if (!submitRes.ok) {
      const httpErr = new Error('ComfyUI (Vídeo) retornou HTTP ' + submitRes.status);
      httpErr.httpStatus = submitRes.status;
      throw httpErr;
    }

    const submitData = await submitRes.json();
    const promptId = submitData && submitData.prompt_id;
    if (!promptId) {
      throw new Error('ComfyUI não retornou prompt_id para o vídeo.');
    }

    const outputs = await pollComfyHistory(baseUrl, promptId, {
      signal: opts.signal,
      timeoutMs: 300000,
      onProgress: opts.onProgress
    });

    let videoMeta = null;
    for (const nodeOut of Object.values(outputs)) {
      if (!nodeOut || typeof nodeOut !== 'object') continue;
      const list = nodeOut.gifs || nodeOut.videos || nodeOut.images;
      if (Array.isArray(list) && list.length > 0) {
        videoMeta = list[0];
        break;
      }
    }

    if (!videoMeta || !videoMeta.filename) {
      throw new Error('Nenhum arquivo de vídeo encontrado na saída do ComfyUI.');
    }

    const viewUrl = buildComfyViewUrl(baseUrl, videoMeta.filename, videoMeta.subfolder || '', videoMeta.type || 'output');

    const vidRes = await fetchWithSignalTimeout(viewUrl, { method: 'GET' }, 60000, opts.signal);
    if (!vidRes.ok) {
      const httpErr = new Error('Falha ao baixar vídeo do ComfyUI (HTTP ' + vidRes.status + ').');
      httpErr.httpStatus = vidRes.status;
      throw httpErr;
    }

    const blob = await vidRes.blob();
    const blobUrl = URL.createObjectURL(blob);
    return {
      kind: 'video',
      blobUrl,
      blob,
      mimeType: blob.type || 'video/mp4',
      filename: videoMeta.filename || ('dih-video-' + Date.now().toString(36) + '.mp4'),
      comfyFilename: videoMeta.filename || '',
      comfySubfolder: videoMeta.subfolder || '',
      comfyType: videoMeta.type || 'output',
      engine: 'ComfyUI'
    };
  }

  function buildComfyViewUrl(baseUrl, filename, subfolder, type) {
    const cleanBase = normalizeUrl(baseUrl || 'http://127.0.0.1:8188');
    const cleanName = String(filename || '').trim();
    if (!cleanBase || !cleanName) return '';
    return (
      cleanBase +
      '/view?filename=' + encodeURIComponent(cleanName) +
      '&subfolder=' + encodeURIComponent(String(subfolder || '')) +
      '&type=' + encodeURIComponent(String(type || 'output'))
    );
  }

  function dataUrlToBlob(dataUrl) {
    try {
      const str = String(dataUrl || '');
      const commaIdx = str.indexOf(',');
      if (commaIdx < 0) return null;
      const header = str.slice(0, commaIdx);
      const b64 = str.slice(commaIdx + 1);
      const mimeMatch = header.match(/data:([^;]+);base64/i);
      const mime = mimeMatch ? mimeMatch[1] : 'image/png';
      const binStr = atob(b64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i += 1) {
        bytes[i] = binStr.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    } catch (_) {
      return null;
    }
  }

  async function testVideoServer(config) {
    const baseUrl = normalizeUrl(config && config.url);
    if (!baseUrl) throw new Error('URL do servidor de vídeo inválida.');
    const started = performance.now();
    const res = await fetchWithSignalTimeout(baseUrl + '/system_stats', { method: 'GET' }, 10000);
    if (!res.ok) {
      const httpErr = new Error('ComfyUI retornou HTTP ' + res.status);
      httpErr.httpStatus = res.status;
      throw httpErr;
    }
    return { ok: true, latencyMs: Math.round(performance.now() - started) };
  }

  /* ========================================================================
     4. STT Local Opcional (Whisper / OpenAI-compatible /v1/audio/transcriptions)
     ======================================================================== */

  async function transcribeWithLocalWhisper(audioBlob, config, signal) {
    const endpoint = normalizeUrl(config && config.url);
    if (!endpoint) {
      throw new Error('URL do servidor Whisper STT inválida.');
    }
    if (!audioBlob || audioBlob.size === 0) {
      throw new Error('Áudio vazio para transcrição.');
    }

    const model = String((config && config.model) || 'whisper-1').trim() || 'whisper-1';
    const lang = String((config && config.lang) || 'pt').split('-')[0].toLowerCase();
    const form = new FormData();
    const ext = (audioBlob.type || '').includes('mp4') ? 'm4a' : ((audioBlob.type || '').includes('ogg') ? 'ogg' : 'webm');
    form.append('file', audioBlob, 'gravacao.' + ext);
    form.append('model', model);
    if (lang) form.append('language', lang);

    const res = await fetchWithSignalTimeout(
      endpoint,
      { method: 'POST', body: form },
      45000,
      signal
    );

    if (!res.ok) {
      const httpErr = new Error('Servidor Whisper retornou HTTP ' + res.status);
      httpErr.httpStatus = res.status;
      throw httpErr;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const data = await res.json();
      const text = String((data && (data.text || data.transcript)) || '').trim();
      return { text };
    }
    const plain = String(await res.text()).trim();
    return { text: plain };
  }

  async function testLocalStt(config) {
    const endpoint = normalizeUrl(config && config.url);
    if (!endpoint) throw new Error('URL do servidor Whisper STT inválida.');
    const started = performance.now();
    // Testa /models ou raiz do servidor para validar conectividade sem precisar enviar áudio
    const parsed = new URL(endpoint);
    const probeUrl = endpoint.includes('/v1/')
      ? parsed.origin + '/v1/models'
      : parsed.origin + '/health';
    const res = await fetchWithSignalTimeout(probeUrl, { method: 'GET' }, 8000);
    if (!res.ok && res.status !== 404 && res.status !== 405) {
      const httpErr = new Error('Servidor Whisper retornou HTTP ' + res.status);
      httpErr.httpStatus = res.status;
      throw httpErr;
    }
    return { ok: true, latencyMs: Math.round(performance.now() - started) };
  }

  global.DihMediaLocal = {
    MEDIA_ASPECT_RATIOS,
    MEDIA_QUALITY_PRESETS,
    MEDIA_OUTPUT_SCALES,
    formatMegapixels,
    upscaleImageBlob,
    getDefaultMediaProfiles,
    slugifyStyle,
    parseMediaCommandFlags,
    parseMediaStyleFlag,
    applyStyleToPrompt,
    buildComfyViewUrl,
    dataUrlToBlob,
    speakWithLocalTTS,
    stopLocalAudio,
    testLocalTTS,
    generateLocalImage,
    testImageServer,
    generateLocalVideo,
    testVideoServer,
    transcribeWithLocalWhisper,
    testLocalStt
  };
})(typeof window !== 'undefined' ? window : globalThis);
