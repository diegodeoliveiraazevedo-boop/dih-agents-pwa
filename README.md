# Dih Agents PWA

Central mobile-first (PWA) de agentes de IA especialistas coordenados pelo **Dih (Diretor Geral)**, com sincronização em tempo real no Firebase Firestore (`dih_sync`), Espaços dedicados por agente, conectores OAuth/Webhook e suporte offline via Service Worker.

## Estrutura principal

| Caminho | Descrição |
| --- | --- |
| `index.html` | Aplicação PWA principal (HTML, Firebase/Firestore, Chat, Espaços, Biblioteca & Agentes, Feed & Ideias, Escritório, Conectores e Configurações). |
| `styles.css` | Folha de estilos completa e temas (AMOLED Preto + Champagne, Escuro, Claro e One UI Fluid AI). |
| `sw.js` | Service Worker responsável pelo cache offline (`STATIC_ASSETS`), atualização manual (`SKIP_WAITING`) e interceptação de `POST /share-target`. |
| `manifest.json` | Metadados do PWA, ícones (`icon.svg`, `icon-192.png`, `icon-512.png`), atalhos (`shortcuts`) e `share_target`. |
| `dih-tools.js` | Declarações das ferramentas de Function Calling (`window.DIH_TOOLS_DECLARATIONS`) e templates de Contrato de Cargo (`window.ROLE_CONTRACT_TEMPLATES`). |
| `token-optimizer.js` | Otimizador universal de payload (limite de histórico, orçamento de caracteres e limpeza de mídias antigas). |
| `changelog.json` | Versão semântica e histórico exibido em **Configurações → Atualizações**. |
| `PROJECT_MAP.md` | Mapa técnico de âncoras, regras obrigatórias e governança do projeto. |
| `scripts/` | Scripts automatizados em Node.js (`run-routines.mjs`, `brainstorm-agentes.mjs`, `auditoria-custos.mjs`, `auto-heal.mjs`, `pesquisa-web.mjs`). |
| `.github/workflows/` | Workflows do GitHub Actions para execução periódica das rotinas (`run-routines.yml`) e pesquisa web (`web-research.yml`). |

## Regra de cache do Service Worker (`CACHE_NAME`)

Sempre que qualquer arquivo estático listado em `STATIC_ASSETS` no `sw.js` (`index.html`, `styles.css`, `dih-tools.js`, `manifest.json`, `icon.svg`, `icon-192.png`, `icon-512.png`, `changelog.json`, `token-optimizer.js`) for alterado:

1. Incremente o valor de `CACHE_NAME` em `sw.js` (ex.: `'dih-agents-v118'` → `'dih-agents-v119'`) para garantir a atualização do cache nos dispositivos instalados.
2. Valide a sintaxe com `node --check sw.js` antes de fazer commit e push.
