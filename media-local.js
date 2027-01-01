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
     Perfis de Estilo & Modelos (Imagem e Vídeo) · v2.3.0
     ======================================================================== */

  const DEFAULT_IMAGE_STYLE_PROFILES = [
    {
      id: 'img-realista',
      slug: 'realista',
      name: 'Realista',
      checkpoint: '',
      promptPrefix: 'photorealistic, ultra detailed, natural lighting, 8k raw photo,',
      promptSuffix: 'sharp focus, DSLR 50mm lens, realistic textures',
      negativePrompt: 'cartoon, anime, 3d render, illustration, blurry, low quality, watermark',
      width: 768,
      height: 768,
      steps: 24
    },
    {
      id: 'img-cartoon',
      slug: 'cartoon',
      name: 'Cartoon',
      checkpoint: '',
      promptPrefix: 'stylized cartoon illustration, bold clean outlines, vibrant colors,',
      promptSuffix: 'expressive character design, smooth cel shading, high quality art',
      negativePrompt: 'photorealistic, grainy photo, blurry, low quality, watermark',
      width: 768,
      height: 768,
      steps: 20
    },
    {
      id: 'img-anime',
      slug: 'anime',
      name: 'Anime',
      checkpoint: '',
      promptPrefix: 'masterpiece, best quality, anime key visual, detailed anime style,',
      promptSuffix: 'crisp lineart, studio anime lighting, rich colors',
      negativePrompt: 'photorealistic, 3d cgi, western cartoon, blurry, bad anatomy, watermark',
      width: 768,
      height: 768,
      steps: 22
    },
    {
      id: 'img-3d',
      slug: '3d',
      name: '3D',
      checkpoint: '',
      promptPrefix: '3d octane render, Pixar and Unreal Engine 5 style, soft global illumination,',
      promptSuffix: 'subsurface scattering, studio rim light, ultra clean 3d model',
      negativePrompt: '2d flat sketch, blurry, low poly noise, watermark',
      width: 768,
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
      promptPrefix: 'cinematic film shot, smooth camera motion, photorealistic, natural lighting,',
      promptSuffix: 'shallow depth of field, 24fps film grain, ultra detailed',
      workflowJson: ''
    },
    {
      id: 'vid-anime',
      slug: 'anime',
      name: 'Anime',
      checkpoint: '',
      promptPrefix: 'high quality anime animation, fluid motion, studio anime sakuga,',
      promptSuffix: 'vibrant anime palette, dramatic lighting, clean lineart',
      workflowJson: ''
    },
    {
      id: 'vid-3d',
      slug: '3d',
      name: '3D',
      checkpoint: '',
      promptPrefix: '3d cgi animation, Unreal Engine 5 cinematic render, smooth camera pan,',
      promptSuffix: 'volumetric lighting, high detail 3d textures, ray tracing',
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

  function parseMediaStyleFlag(rawPrompt) {
    const str = String(rawPrompt || '').trim();
    const match = str.match(/(?:^|\s)--(?:estilo|style)(?:=|\s+)([a-zA-Z0-9_-]+)/i);
    if (!match) {
      return { styleSlug: '', cleanPrompt: str };
    }
    const styleSlug = slugifyStyle(match[1]);
    const cleanPrompt = str.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
    return { styleSlug, cleanPrompt };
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

  function buildDefaultComfyImageWorkflow(prompt, width, height, steps, ckptName, negativePrompt) {
    const seed = Math.floor(Math.random() * 1e9);
    return {
      '3': {
        class_type: 'KSampler',
        inputs: {
          seed,
          steps,
          cfg: 7,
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
        inputs: { text: String(negativePrompt || 'blurry, low quality, watermark'), clip: ['4', 1] }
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
    const width = Math.min(1536, Math.max(256, Number((profile && profile.width) || (config && config.width)) || 768));
    const height = Math.min(1536, Math.max(256, Number((profile && profile.height) || (config && config.height)) || 768));
    const steps = Math.min(80, Math.max(1, Number((profile && profile.steps) || (config && config.steps)) || 20));
    const checkpoint = String((profile && profile.checkpoint) || (config && config.checkpoint) || '').trim();

    if (engine === 'a1111') {
      const payload = {
        prompt: styledPrompt,
        width,
        height,
        steps,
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

      const dataUrl = rawB64.startsWith('data:') ? rawB64 : 'data:image/png;base64,' + rawB64;
      const blob = dataUrlToBlob(dataUrl);
      return {
        kind: 'image',
        dataUrl,
        blob,
        mimeType: (blob && blob.type) || 'image/png',
        width,
        height,
        engine: 'Automatic1111 / Forge',
        styleName: profile ? profile.name : '',
        filename: 'dih-image-' + Date.now().toString(36) + '.png'
      };
    }

    // ComfyUI (/object_info + /prompt + polling /history/{prompt_id} + /view)
    const ckptName = checkpoint || (await getComfyFirstCheckpoint(baseUrl, signal));
    const workflow = buildDefaultComfyImageWorkflow(styledPrompt, width, height, steps, ckptName, negativePrompt);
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

    const blob = await imgRes.blob();
    const dataUrl = await blobToDataUrl(blob);
    return {
      kind: 'image',
      dataUrl,
      blob,
      mimeType: blob.type || 'image/png',
      width,
      height,
      engine: 'ComfyUI',
      styleName: profile ? profile.name : '',
      filename: imageMeta.filename || ('dih-image-' + Date.now().toString(36) + '.png'),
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
      if (ckptOverride && workflow && typeof workflow === 'object') {
        for (const node of Object.values(workflow)) {
          if (node && node.class_type === 'CheckpointLoaderSimple' && node.inputs) {
            node.inputs.ckpt_name = ckptOverride;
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
    getDefaultMediaProfiles,
    slugifyStyle,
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
