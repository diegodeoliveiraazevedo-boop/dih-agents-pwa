# Dih Agents PWA

Central mobile-first (PWA) de agentes de IA especialistas coordenados pelo **Dih (Diretor Geral)**, com sincronização em tempo real no Firebase Firestore (`dih_sync`), Espaços dedicados por agente, conectores OAuth/Webhook, otimização de tokens e suporte offline via Service Worker.

## Estrutura principal

| Caminho | Descrição |
| --- | --- |
| `index.html` | Aplicação PWA principal (HTML, Firebase/Firestore, Chat, Espaços, Biblioteca & Agentes, Feed & Ideias, Escritório, Conectores e Configurações). |
| `styles.css` | Folha de estilos completa e temas (AMOLED Preto + Champagne, Escuro, Claro e One UI Fluid AI). |
| `sw.js` | Service Worker responsável pelo cache offline (`STATIC_ASSETS`), atualização manual (`SKIP_WAITING`) e interceptação de `POST /share-target`. |
| `manifest.json` | Metadados do PWA, ícones (`icon.svg`, `icon-192.png`, `icon-512.png`), atalhos (`shortcuts`) e `share_target`. |
| `dih-tools.js` | Declarações das ferramentas de Function Calling (`window.DIH_TOOLS_DECLARATIONS`) e templates de Contrato de Cargo (`window.ROLE_CONTRACT_TEMPLATES`). |
| `office.js` | Módulo extraído do Escritório (`window.DihOffice`: layout, filtros e renderização da lista de agentes). |
| `token-optimizer.js` | Otimizador universal de payload (limite de histórico, orçamento de caracteres e limpeza de mídias antigas). |
| `changelog.json` | Versão semântica e histórico exibido em **Configurações → Atualizações**. |
| `PROJECT_MAP.md` | Mapa técnico de âncoras, regras obrigatórias e governança do projeto. |
| `scripts/` | Scripts automatizados em Node.js (`run-routines.mjs`, `brainstorm-agentes.mjs`, `auditoria-custos.mjs`, `auto-heal.mjs`, `pesquisa-web.mjs`). |
| `.github/workflows/` | Workflows do GitHub Actions para execução periódica das rotinas (`run-routines.yml`), pesquisa web (`web-research.yml`) e validação automática (`auto-check.yml`). |

## Regras de manutenção

1. **Incrementar `CACHE_NAME` em `sw.js`:** sempre que qualquer arquivo estático listado em `STATIC_ASSETS` for alterado, incremente o valor de `CACHE_NAME` em `sw.js` para garantir a atualização do cache offline nos dispositivos instalados.
2. **Validar sintaxe com `node --check`:** antes de commitar alterações em scripts ou Service Worker, valide a sintaxe com `node --check sw.js`, `node --check dih-tools.js`, `node --check office.js`, `node --check token-optimizer.js` e nos blocos `<script>` inline de `index.html`.
3. **Manter `PROJECT_MAP.md` e `changelog.json` atualizados:** reflita o `CACHE_NAME` atual e novas âncoras/módulos no `PROJECT_MAP.md`, e registre releases e mudanças relevantes no `changelog.json`.
