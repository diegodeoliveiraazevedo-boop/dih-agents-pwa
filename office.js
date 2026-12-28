// office.js — Módulo extraído do Escritório 2D/3D (layout, filtros, lista e gerenciar_estacao_escritorio)
(function (globalScope) {
  'use strict';

  const OFFICE_LAYOUT_STORAGE_KEY = 'dih_agents_office_layout_v1';
  const DEFAULT_BOUNDS = { minX: -10, maxX: 10, minZ: -8, maxZ: 12 };
  const MIN_SPACING = 1.85;
  const ALLOWED_ANGLES = [0, 90, 180, 270];

  function getShortAgentArea(agent) {
    const raw = String(agent?.department || agent?.role || '').trim();
    const low = (raw + ' ' + String(agent?.fullName || agent?.name || '')).toLowerCase();
    if (low.includes('larissa') || /compra|log[ií]st|suprimento/.test(low)) return 'Logística';
    if (low.includes('rafael') || /finan|custo|or[çc]amento/.test(low)) return 'Financeiro';
    if (low.includes('rh') || /recurso|talento|contrata/.test(low)) return 'RH';
    if (low.includes('thiago') || /dev|t[eé]cnico|c[oó]digo|app|pwa|software/.test(low)) return 'Dev';
    if (low.includes('camila') || /market|social|crescimento/.test(low)) return 'Marketing';
    if (low.includes('matheus') || /youtube|v[ií]deo|roteiro/.test(low)) return 'YouTube';
    if (String(agent?.id || '').toLowerCase() === 'dih') return 'Diretor';
    if (!raw) return 'Especialista';
    return raw.length > 20 ? raw.slice(0, 18).trim() + '…' : raw;
  }

  function normalizeStationRotation(rawRot, fallbackRot = 0) {
    const value = rawRot !== undefined && rawRot !== null && rawRot !== ''
      ? Number(rawRot)
      : Number(fallbackRot || 0);
    const normRot = Number.isFinite(value)
      ? ((((Math.round(value / 90) * 90) % 360) + 360) % 360)
      : 0;
    return ALLOWED_ANGLES.includes(normRot) ? normRot : 0;
  }

  function collectOccupiedStations(office3dState, officeLayoutOverrides, excludeTargetId) {
    const occupied = [];
    if (office3dState && Array.isArray(office3dState.stations)) {
      office3dState.stations.forEach((st) => {
        if (!st || st.agentId === excludeTargetId) return;
        const px = Number(st.group?.position?.x);
        const pz = Number(st.group?.position?.z);
        if (Number.isFinite(px) && Number.isFinite(pz)) {
          occupied.push({ id: st.agentId || st.label, x: px, z: pz });
        }
      });
    }
    if (officeLayoutOverrides && typeof officeLayoutOverrides === 'object') {
      Object.entries(officeLayoutOverrides).forEach(([oid, ov]) => {
        if (oid === excludeTargetId || !ov || ov.hidden) return;
        if (Number.isFinite(Number(ov.x)) && Number.isFinite(Number(ov.y))) {
          occupied.push({ id: oid, x: Number(ov.x), z: Number(ov.y) });
        }
      });
    }
    return occupied;
  }

  function isPositionOverlapping(cx, cy, occupied, minSpacing = MIN_SPACING) {
    return occupied.some((o) => Math.hypot(o.x - cx, o.z - cy) < minSpacing);
  }

  function findFreeStationSlot(bounds, occupied, minSpacing = MIN_SPACING) {
    for (let gz = Math.ceil(bounds.minZ + 1.5); gz <= Math.floor(bounds.maxZ - 1.5); gz += 2.5) {
      for (let gx = Math.ceil(bounds.minX + 1.5); gx <= Math.floor(bounds.maxX - 1.5); gx += 2.5) {
        if (!isPositionOverlapping(gx, gz, occupied, minSpacing)) {
          return { x: gx, y: gz };
        }
      }
    }
    return null;
  }

  function computeStationAction({
    args = {},
    targetId = '',
    resolvedAgentName = '',
    officeLayoutOverrides = {},
    office3dState = null
  } = {}) {
    const acao = String(args.acao || '').trim().toLowerCase();
    if (!['adicionar', 'mover', 'remover'].includes(acao)) {
      return { ok: false, erro: `Ação "${acao}" inválida. Use: adicionar, mover ou remover.` };
    }
    if (!targetId) {
      return { ok: false, erro: 'agentId é obrigatório.' };
    }

    const existing = officeLayoutOverrides[targetId] || {};
    const rotacao = normalizeStationRotation(args.rotacao, existing.rotacao ?? 0);
    const displayName = resolvedAgentName || targetId;

    if (acao === 'remover') {
      return {
        ok: true,
        nextOverride: {
          ...existing,
          agentId: targetId,
          hidden: true,
          updatedAt: Date.now()
        },
        toastMessage: `Estação de "${displayName}" removida do escritório.`,
        result: { ok: true, acao, agentId: targetId, x: null, y: null, rotacao }
      };
    }

    const bounds = (office3dState && office3dState.bounds) ? office3dState.bounds : DEFAULT_BOUNDS;
    const hasExplicitCoords = Number.isFinite(Number(args.x)) && Number.isFinite(Number(args.y));
    let tx = hasExplicitCoords ? Number(args.x) : null;
    let ty = hasExplicitCoords ? Number(args.y) : null;

    const occupied = collectOccupiedStations(office3dState, officeLayoutOverrides, targetId);

    if (acao === 'mover' && !hasExplicitCoords) {
      return { ok: false, erro: 'Para mover uma estação, informe as coordenadas numéricas x e y.' };
    }

    if (!hasExplicitCoords && acao === 'adicionar') {
      const slot = findFreeStationSlot(bounds, occupied, MIN_SPACING);
      if (!slot) {
        return { ok: false, erro: 'Não há espaço livre disponível no grid do escritório.' };
      }
      tx = slot.x;
      ty = slot.y;
    }

    if (tx < bounds.minX || tx > bounds.maxX || ty < bounds.minZ || ty > bounds.maxZ) {
      return {
        ok: false,
        erro: `Posição (${tx}, ${ty}) fora dos limites do escritório (X: ${bounds.minX.toFixed(1)} a ${bounds.maxX.toFixed(1)}, Y: ${bounds.minZ.toFixed(1)} a ${bounds.maxZ.toFixed(1)}).`
      };
    }

    if (isPositionOverlapping(tx, ty, occupied, MIN_SPACING)) {
      return {
        ok: false,
        erro: `Posição (${tx}, ${ty}) sobrepõe outra estação já ocupada (distância mínima: ${MIN_SPACING}).`
      };
    }

    const finalX = Number(tx.toFixed(2));
    const finalY = Number(ty.toFixed(2));
    return {
      ok: true,
      nextOverride: {
        agentId: targetId,
        x: finalX,
        y: finalY,
        rotacao,
        hidden: false,
        updatedAt: Date.now()
      },
      toastMessage: `Estação de "${displayName}" ${acao === 'mover' ? 'movida' : 'adicionada'} em (${tx.toFixed(1)}, ${ty.toFixed(1)}).`,
      result: { ok: true, acao, agentId: targetId, x: finalX, y: finalY, rotacao }
    };
  }

  function loadOfficeLayoutLocal(storageKey = OFFICE_LAYOUT_STORAGE_KEY) {
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveOfficeLayoutLocal(overrides, storageKey = OFFICE_LAYOUT_STORAGE_KEY) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(overrides || {}));
    } catch {}
  }

  function checkOfficeFiltersLayout({
    officeViewOpen = false,
    officeSectorFilters = null,
    officeViewMode = '2d',
    reportAppError = null
  } = {}) {
    try {
      if (!officeViewOpen || !officeSectorFilters) return false;
      const rect = officeSectorFilters.getBoundingClientRect();
      const scrollH = officeSectorFilters.scrollHeight;
      if (rect.height > 0 && scrollH > Math.ceil(rect.height) + 4) {
        const msg = `Barra de filtros do Escritório com corte vertical (altura=${Math.round(rect.height)}px, scrollHeight=${scrollH}px).`;
        console.warn('[Auto-Heal]', msg);
        if (typeof reportAppError === 'function') {
          reportAppError({
            type: 'layout_warning',
            message: msg,
            source: '#officeSectorFilters',
            stack: `mode=${officeViewMode} width=${window.innerWidth} height=${window.innerHeight}`
          });
        }
        return true;
      }
    } catch {}
    return false;
  }

  function renderOfficeList({
    listEl,
    agents = [],
    getAgentDisplayTitle,
    renderAvatarInto,
    onSelectAgent
  } = {}) {
    if (!listEl) return;
    listEl.innerHTML = '';

    if (!Array.isArray(agents) || agents.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'office-min-empty';
      empty.textContent = 'Nenhum agente ativo. Toque em + Novo para criar.';
      listEl.appendChild(empty);
      return;
    }

    agents.forEach((agent) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'setting-row office-min-row';
      row.setAttribute('role', 'listitem');

      const left = document.createElement('div');
      left.className = 'office-min-left';

      const av = document.createElement('div');
      av.className = 'agent-avatar office-min-avatar';
      if (typeof renderAvatarInto === 'function') {
        renderAvatarInto(av, agent, agent.color || '#C9AE82');
      } else {
        av.textContent = String(agent.fullName || agent.name || 'A').charAt(0).toUpperCase();
      }

      const info = document.createElement('div');
      info.className = 'office-min-info';
      const nameEl = document.createElement('span');
      nameEl.className = 'office-min-name';
      nameEl.textContent = typeof getAgentDisplayTitle === 'function'
        ? getAgentDisplayTitle(agent)
        : String(agent.fullName || agent.name || agent.id || '');
      const areaEl = document.createElement('span');
      areaEl.className = 'office-min-area';
      areaEl.textContent = getShortAgentArea(agent);
      info.append(nameEl, areaEl);

      left.append(av, info);

      const right = document.createElement('div');
      right.className = 'office-min-right';
      const isPaused = String(agent.status || 'ativo').toLowerCase() === 'paused'
        || String(agent.status || '').toLowerCase() === 'pausado';
      const dot = document.createElement('span');
      dot.className = 'office-min-status-dot' + (isPaused ? ' paused' : '');
      dot.title = isPaused ? 'Pausado' : 'Ativo';
      const chev = document.createElement('span');
      chev.className = 'office-min-chev';
      chev.setAttribute('aria-hidden', 'true');
      chev.textContent = '›';
      right.append(dot, chev);

      row.append(left, right);
      if (typeof onSelectAgent === 'function') {
        row.addEventListener('click', () => onSelectAgent(agent.id));
      }
      listEl.appendChild(row);
    });
  }

  globalScope.DihOffice = {
    OFFICE_LAYOUT_STORAGE_KEY,
    DEFAULT_BOUNDS,
    MIN_SPACING,
    getShortAgentArea,
    normalizeStationRotation,
    collectOccupiedStations,
    isPositionOverlapping,
    findFreeStationSlot,
    computeStationAction,
    loadOfficeLayoutLocal,
    saveOfficeLayoutLocal,
    checkOfficeFiltersLayout,
    renderOfficeList
  };
})(typeof window !== 'undefined' ? window : globalThis);
