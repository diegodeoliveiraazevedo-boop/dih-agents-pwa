// Dih Agents PWA — Definições declarativas puras (extraídas do index.html)
// Carregado antes do script principal e incluído em STATIC_ASSETS do sw.js.

window.DIH_TOOLS_DECLARATIONS = [
  {
    name: 'create_department',
    description: 'Cria um novo departamento ou sala no Firestore (coleção departments) para organizar os agentes no Escritório.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Nome do departamento ou sala (ex: RH, Marketing, Sala de Entrevistas, Tech).' },
        description: { type: 'STRING', description: 'Descrição curta da função do departamento ou sala.' },
        colorHex: { type: 'STRING', description: 'Cor hexadecimal #RRGGBB (ex: #C5A059, #10b981).' },
        type: { type: 'STRING', description: 'Categoria do departamento/sala: "sala_exclusiva", "sala_reuniao" ou "equipe" (padrão).' }
      },
      required: ['name']
    }
  },
  {
    name: 'create_room',
    description: 'Cria um novo departamento ou sala no Firestore (atalho para create_department). Use quando o usuário pedir para criar uma sala ou área (ex: sala de entrevistas, sala para o RH, sala de reuniões).',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Nome do departamento/sala (ex: Sala de Entrevistas, Sala do RH, Marketing).' },
        description: { type: 'STRING', description: 'Descrição curta da finalidade do departamento/sala.' },
        colorHex: { type: 'STRING', description: 'Cor hexadecimal #RRGGBB de destaque do departamento/sala.' },
        type: { type: 'STRING', description: 'Categoria do departamento/sala: "sala_exclusiva", "sala_reuniao" ou "equipe".' }
      },
      required: ['name']
    }
  },
  {
    name: 'update_department',
    description: 'Renomeia ou atualiza um departamento/sala existente no Firestore e atualiza os agentes vinculados a ele.',
    parameters: {
      type: 'OBJECT',
      properties: {
        currentName: { type: 'STRING', description: 'Nome atual ou ID do departamento/sala.' },
        newName: { type: 'STRING', description: 'Novo nome do departamento/sala.' },
        description: { type: 'STRING', description: 'Nova descrição opcional.' },
        colorHex: { type: 'STRING', description: 'Nova cor hexadecimal #RRGGBB opcional.' },
        type: { type: 'STRING', description: 'Novo tipo opcional: "sala_exclusiva", "sala_reuniao" ou "equipe".' }
      },
      required: ['currentName']
    }
  },
  {
    name: 'delete_department',
    description: 'Remove um departamento do Firestore e desvincula os agentes dele (sem apagar os agentes).',
    parameters: {
      type: 'OBJECT',
      properties: {
        departmentId: { type: 'STRING', description: 'ID ou nome do departamento a remover.' }
      },
      required: ['departmentId']
    }
  },
  {
    name: 'create_agent',
    description: 'Cria um novo agente ou subagente real no Firestore (coleção agents) com identidade própria e Contrato de Cargo mínimo obrigatório, checando duplicidade de função no mesmo departamento e registrando contratação em hr_logs.',
    parameters: {
      type: 'OBJECT',
      properties: {
        fullName: { type: 'STRING', description: 'Nome próprio realista da pessoa (ex: Lucas Mendes).' },
        gender: { type: 'STRING', description: 'Gênero do agente para seleção automática de voz TTS: "female" ou "male".' },
        age: { type: 'NUMBER', description: 'Idade realista do agente (ex: 31).' },
        personality: { type: 'STRING', description: 'Traços de personalidade, tom de voz, manias/jeito de falar e estilo de trabalho.' },
        nome: { type: 'STRING', description: 'Apelido curto ou nome de exibição opcional.' },
        role: { type: 'STRING', description: 'Cargo ou especialidade (ex: Analista Financeiro Sênior).' },
        departamento: { type: 'STRING', description: 'Nome do departamento (ex: Finanças, RH, Operações).' },
        parentAgentId: { type: 'STRING', description: 'ID do agente superior se for um subagente (opcional).' },
        systemPrompt: { type: 'STRING', description: 'Instrução de sistema detalhada do agente.' },
        mission: { type: 'STRING', description: 'Missão principal do cargo (obrigatório no Contrato de Cargo).' },
        responsibilities: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Lista de responsabilidades claras do agente (obrigatório no Contrato de Cargo).'
        },
        outOfScope: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'O que está fora do escopo deste agente (obrigatório no Contrato de Cargo).'
        },
        triggers: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Gatilhos/palavras-chave de quando o Dih deve delegar para este agente (obrigatório no Contrato de Cargo).'
        },
        handoffTo: { type: 'STRING', description: 'ID ou nome do agente para quem deve repassar demandas fora do escopo (opcional).' },
        hiredReason: { type: 'STRING', description: 'Motivo da contratação (obrigatório para registro em hr_logs).' },
        force: { type: 'BOOLEAN', description: 'Use true apenas se o usuário confirmar explicitamente criar mesmo havendo cargo parecido no departamento.' },
        corHex: { type: 'STRING', description: 'Cor hexadecimal #RRGGBB do agente.' },
        avatarUrl: { type: 'STRING', description: 'URL de avatar opcional (se omitida, gera automaticamente via DiceBear).' },
        ferramentas: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Ferramentas/integrações permitidas (ex: gmail, calendar, drive, web, webhook).'
        }
      },
      required: ['fullName', 'gender', 'age', 'personality', 'role', 'departamento', 'systemPrompt', 'mission', 'responsibilities', 'outOfScope', 'triggers', 'hiredReason']
    }
  },
  {
    name: 'update_agent',
    description: 'Edita qualquer campo de um agente ou subagente existente (incluindo Contrato de Cargo: mission, responsibilities, outOfScope, triggers, handoffTo, ou status: ativo/active/paused/arquivado) e registra a alteração em hr_logs.',
    parameters: {
      type: 'OBJECT',
      properties: {
        agentId: { type: 'STRING', description: 'ID ou nome do agente/subagente a editar.' },
        fullName: { type: 'STRING', description: 'Novo nome próprio.' },
        gender: { type: 'STRING', description: 'Gênero para seleção automática de voz TTS: "female" ou "male".' },
        age: { type: 'NUMBER', description: 'Nova idade.' },
        personality: { type: 'STRING', description: 'Nova personalidade/tom de voz.' },
        name: { type: 'STRING', description: 'Novo apelido/nome de exibição.' },
        role: { type: 'STRING', description: 'Novo cargo.' },
        department: { type: 'STRING', description: 'Novo departamento.' },
        parentAgentId: { type: 'STRING', description: 'ID do agente pai (use string vazia para tornar agente principal).' },
        systemPrompt: { type: 'STRING', description: 'Novo system prompt.' },
        mission: { type: 'STRING', description: 'Nova missão do cargo.' },
        responsibilities: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Novas responsabilidades.' },
        outOfScope: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Novo escopo negado (fora de escopo).' },
        triggers: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Novos gatilhos de delegação.' },
        handoffTo: { type: 'STRING', description: 'ID/nome do agente de repasse.' },
        reason: { type: 'STRING', description: 'Motivo da alteração para hr_logs.' },
        lessonsLearned: { type: 'STRING', description: 'Lições aprendidas opcionais para hr_logs.' },
        colorHex: { type: 'STRING', description: 'Nova cor hexadecimal #RRGGBB.' },
        avatarUrl: { type: 'STRING', description: 'Nova URL de imagem de avatar para o agente.' },
        status: { type: 'STRING', description: 'Use "ativo", "active", "paused" ou "arquivado".' }
      },
      required: ['agentId']
    }
  },
  {
    name: 'terminate_agent',
    description: 'Demite/arquiva um agente (soft delete: status "arquivado", preservando histórico e memória), registra em hr_logs com motivo e lições aprendidas, e remove o agente da delegação ativa.',
    parameters: {
      type: 'OBJECT',
      properties: {
        agentId: { type: 'STRING', description: 'ID ou nome do agente/subagente a arquivar.' },
        reason: { type: 'STRING', description: 'Motivo do desligamento/arquivamento.' },
        lessonsLearned: { type: 'STRING', description: 'Lições aprendidas para governança em hr_logs.' },
        replacedBy: { type: 'STRING', description: 'ID ou nome do agente substituto (opcional).' }
      },
      required: ['agentId', 'reason']
    }
  },
  {
    name: 'delete_agent',
    description: 'Remove definitivamente um agente ou subagente do Firestore e da barra lateral MEUS AGENTES (bloqueia apenas a exclusão do Dih). Prefira terminate_agent para preservar histórico e memória.',
    parameters: {
      type: 'OBJECT',
      properties: {
        agentId: { type: 'STRING', description: 'ID ou nome do agente/subagente a excluir.' }
      },
      required: ['agentId']
    }
  },
  {
    name: 'save_memory',
    description: 'Salva uma memória permanente no Firestore: global_memory (escopo "global") ou agents/{agentId}/memory (escopo "agente").',
    parameters: {
      type: 'OBJECT',
      properties: {
        escopo: { type: 'STRING', description: 'Use "global" para contexto global/perfil do Diego ou "agente" para memória exclusiva.' },
        agentId: { type: 'STRING', description: 'ID do agente quando escopo for "agente".' },
        fato: { type: 'STRING', description: 'Fato, preferência ou instrução permanente a ser memorizada.' },
        key: { type: 'STRING', description: 'Chave curta opcional.' }
      },
      required: ['escopo', 'fato']
    }
  },
  {
    name: 'save_agent_learning',
    description: 'Registra um aprendizado contínuo (erro corrigido, feedback, preferência do Diego ou padrão útil) em agents/{agentId}/memory e learnedInsights.',
    parameters: {
      type: 'OBJECT',
      properties: {
        agentId: { type: 'STRING', description: 'ID ou nome do agente (opcional: usa o agente atual).' },
        tipo: { type: 'STRING', description: 'erro_corrigido, preferencia, padrao ou feedback.' },
        aprendizado: { type: 'STRING', description: 'Descrição clara do que foi aprendido para aplicar nas próximas conversas.' }
      },
      required: ['aprendizado']
    }
  },
  {
    name: 'list_purchases',
    description: 'Lista os itens do Espaço de Compras & Recompras (dih_sync/{syncId}/purchases), com filtros opcionais por status e cálculo de dias restantes para recompra.',
    parameters: {
      type: 'OBJECT',
      properties: {
        status: { type: 'STRING', description: 'Filtro opcional: pendente, em_transito, entregue, recomprar ou todos.' },
        apenasRecompraProxima: { type: 'BOOLEAN', description: 'Se true, retorna apenas itens com status recomprar ou com duração restante <= 15 dias.' }
      }
    }
  },
  {
    name: 'upsert_purchase',
    description: 'Adiciona um novo item ou atualiza um item existente no Espaço de Compras & Recompras (dih_sync/{syncId}/purchases).',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'ID do documento no Firestore se estiver atualizando um item existente (se omitido, cria um novo ou atualiza se houver correspondência exata por item).' },
        item: { type: 'STRING', description: 'Nome do produto/pedido.' },
        store: { type: 'STRING', description: 'Loja ou plataforma.' },
        price: { type: 'NUMBER', description: 'Valor pago ou estimado.' },
        status: { type: 'STRING', description: 'Ex.: pendente, em_transito, entregue, recomprar.' },
        lastPurchaseDate: { type: 'STRING', description: 'Data da última compra no formato ISO YYYY-MM-DD.' },
        avgDurationDays: { type: 'NUMBER', description: 'Duração média estimada em dias (para alertas de recompra).' },
        trackingCode: { type: 'STRING', description: 'Código de rastreio do pedido (quando informado).' },
        orderUrl: { type: 'STRING', description: 'Link do pedido ou produto.' },
        notes: { type: 'STRING', description: 'Observações curtas.' }
      },
      required: ['item']
    }
  },
  {
    name: 'sync_gmail_purchases',
    description: 'Busca e-mails nos marcadores (labels) Compras, Faturas e Comprovantes do Gmail do usuário (via OAuth já conectado) com suporte a varredura paginada por cursor no Firestore, ignora mensagens já salvas (sourceEmailId), extrai apenas compras reais em JSON estruturado com IA e grava/atualiza em dih_sync/{syncId}/purchases.',
    parameters: {
      type: 'OBJECT',
      properties: {
        dias: { type: 'NUMBER', description: 'Quantos dias recentes buscar no Gmail quando usar fallback por query (padrão: 30, máx: 90).' },
        maxMensagens: { type: 'NUMBER', description: 'Limite máximo de e-mails por lote (padrão: 50, máx: 50).' },
        continuarDeCursor: { type: 'BOOLEAN', description: 'Se true, retoma a varredura a partir do último nextPageToken salvo em dih_sync/{syncId}/settings/gmail.' },
        maxLotes: { type: 'NUMBER', description: 'Quantidade máxima de lotes de até 50 e-mails por execução (padrão: 1, máx: 10).' },
        query: { type: 'STRING', description: 'Filtro nativo opcional da API do Gmail (ex.: "has:attachment" ou "after:2026/01/01") aplicado antes da IA.' }
      }
    }
  },
  {
    name: 'list_bills',
    description: 'Lista as contas e boletos salvos em dih_sync/{syncId}/bills, com filtro opcional por status (pendente, pago, atrasado, todos) e opção para mostrar apenas vencimentos próximos (≤ 7 dias).',
    parameters: {
      type: 'OBJECT',
      properties: {
        status: { type: 'STRING', description: 'Filtro opcional: pendente, pago, atrasado ou todos.' },
        apenasProximas: { type: 'BOOLEAN', description: 'Se true, retorna apenas contas pendentes/atrasadas com vencimento em até 7 dias ou já vencidas.' }
      }
    }
  },
  {
    name: 'sync_gmail_bills',
    description: 'Busca e-mails nos marcadores configurados em billsLabelIds no Gmail com suporte a paginação por cursor no Firestore, ignora sourceEmailId já salvos em dih_sync/{syncId}/bills, extrai apenas contas e boletos reais com IA e grava no Firestore.',
    parameters: {
      type: 'OBJECT',
      properties: {
        maxMensagens: { type: 'NUMBER', description: 'Limite máximo de e-mails por lote (padrão: 50, máx: 50).' },
        continuarDeCursor: { type: 'BOOLEAN', description: 'Se true, retoma a varredura a partir do último nextPageToken salvo em dih_sync/{syncId}/settings/gmail.' },
        maxLotes: { type: 'NUMBER', description: 'Quantidade máxima de lotes de até 50 e-mails por execução (padrão: 1, máx: 10).' },
        query: { type: 'STRING', description: 'Filtro nativo opcional da API do Gmail (ex.: "has:attachment" ou "after:2026/01/01") aplicado antes da IA.' }
      }
    }
  },
  {
    name: 'sync_gmail_receipts_drive',
    description: 'Busca e-mails com anexos PDF ou imagem nos marcadores receiptsLabelIds do Gmail com suporte a paginação por cursor no Firestore, ignora duplicados em dih_sync/{syncId}/receipt_backups e faz backup binário original em Dih Agents - Anexos/Comprovantes/YYYY-MM no Google Drive.',
    parameters: {
      type: 'OBJECT',
      properties: {
        maxMensagens: { type: 'NUMBER', description: 'Limite máximo de e-mails verificados por lote (padrão: 50, máx: 50).' },
        continuarDeCursor: { type: 'BOOLEAN', description: 'Se true, retoma a varredura a partir do último nextPageToken salvo em dih_sync/{syncId}/settings/gmail.' },
        maxLotes: { type: 'NUMBER', description: 'Quantidade máxima de lotes de até 50 e-mails por execução (padrão: 1, máx: 10).' },
        query: { type: 'STRING', description: 'Filtro nativo opcional da API do Gmail (ex.: "has:attachment" ou "after:2026/01/01") aplicado antes da IA.' }
      }
    }
  },
  {
    name: 'sync_gmail_triage',
    description: 'Busca e-mails nos marcadores triageLabelIds do Gmail, ignora sourceEmailId já processados em dih_sync/{syncId}/triage_items e resume com IA apenas os e-mails que exigem resposta, decisão ou ação do usuário.',
    parameters: {
      type: 'OBJECT',
      properties: {
        maxMensagens: { type: 'NUMBER', description: 'Limite máximo de e-mails analisados (padrão: 30, máx: 50).' }
      }
    }
  },
  {
    name: 'sync_gmail_docs',
    description: 'Busca e-mails nos marcadores docsLabelIds do Gmail, extrai apenas informações permanentes úteis (validades, protocolos, contratos, garantias, apólices) e salva em dih_sync/{syncId}/global_memory sem duplicar sourceEmailId.',
    parameters: {
      type: 'OBJECT',
      properties: {
        maxMensagens: { type: 'NUMBER', description: 'Limite máximo de e-mails analisados (padrão: 30, máx: 50).' }
      }
    }
  },
  {
    name: 'search_drive_files',
    description: 'Busca arquivos reais no Google Drive do usuário (API v3) usando o token OAuth conectado.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Termo de busca no nome do arquivo (opcional).' },
        mimeType: { type: 'STRING', description: 'Filtro opcional de mimeType (ex.: application/pdf, application/vnd.google-apps.document).' },
        maxResults: { type: 'NUMBER', description: 'Máximo de resultados (padrão: 15, máx: 50).' }
      }
    }
  },
  {
    name: 'read_drive_file',
    description: 'Lê o conteúdo de um arquivo no Google Drive (exporta Google Docs como text/plain, lê arquivos de texto ou retorna metadados/base64 resumido de PDF/imagem).',
    parameters: {
      type: 'OBJECT',
      properties: {
        fileId: { type: 'STRING', description: 'ID do arquivo no Google Drive.' },
        fileName: { type: 'STRING', description: 'Nome opcional do arquivo (usado para localizar se fileId for omitido).' }
      }
    }
  },
  {
    name: 'list_calendar_events',
    description: 'Consulta compromissos reais na Google Agenda do usuário, retornando horário, título, local (location) e link do Meet (hangoutLink).',
    parameters: {
      type: 'OBJECT',
      properties: {
        timeMin: { type: 'STRING', description: 'Data/hora inicial ISO-8601 (opcional; padrão: agora).' },
        timeMax: { type: 'STRING', description: 'Data/hora final ISO-8601 (opcional).' },
        query: { type: 'STRING', description: 'Filtro textual opcional (q).' },
        maxResults: { type: 'NUMBER', description: 'Máximo de eventos (padrão: 15, máx: 50).' }
      }
    }
  },
  {
    name: 'create_calendar_event',
    description: 'Cria um evento real na Google Agenda do usuário (com opção de link do Google Meet).',
    parameters: {
      type: 'OBJECT',
      properties: {
        summary: { type: 'STRING', description: 'Título do evento.' },
        startDateTime: { type: 'STRING', description: 'Início em ISO-8601 (ex.: 2026-12-28T14:00:00-03:00) ou data YYYY-MM-DD.' },
        endDateTime: { type: 'STRING', description: 'Término em ISO-8601 ou data YYYY-MM-DD (opcional).' },
        description: { type: 'STRING', description: 'Descrição/notas do compromisso.' },
        location: { type: 'STRING', description: 'Endereço ou local.' },
        addMeet: { type: 'BOOLEAN', description: 'Se true, gera link do Google Meet.' }
      },
      required: ['summary', 'startDateTime']
    }
  },
  {
    name: 'search_contacts',
    description: 'Pesquisa contatos reais no Google Contatos (People API) pelo nome, e-mail ou telefone.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Nome ou termo de busca do contato.' }
      },
      required: ['query']
    }
  },
  {
    name: 'list_youtube_playlists',
    description: 'Lista as playlists do YouTube da conta Google conectada (YouTube Data API v3).',
    parameters: {
      type: 'OBJECT',
      properties: {
        maxResults: { type: 'NUMBER', description: 'Máximo de playlists (padrão: 15, máx: 50).' }
      }
    }
  },
  {
    name: 'list_playlist_videos',
    description: 'Lista os vídeos de uma playlist específica do YouTube (ex.: Assistir mais tarde ou ID de playlist).',
    parameters: {
      type: 'OBJECT',
      properties: {
        playlistId: { type: 'STRING', description: 'ID da playlist do YouTube (use WL para Assistir mais tarde quando disponível).' },
        maxResults: { type: 'NUMBER', description: 'Máximo de vídeos (padrão: 20, máx: 50).' }
      },
      required: ['playlistId']
    }
  },
  {
    name: 'add_video_to_playlist',
    description: 'Adiciona um vídeo (ID ou URL do YouTube) a uma playlist da conta Google conectada.',
    parameters: {
      type: 'OBJECT',
      properties: {
        playlistId: { type: 'STRING', description: 'ID da playlist de destino.' },
        videoIdOrUrl: { type: 'STRING', description: 'ID de 11 caracteres ou URL completa do vídeo no YouTube.' }
      },
      required: ['playlistId', 'videoIdOrUrl']
    }
  },
  {
    name: 'get_maps_route',
    description: 'Gera um card de rota e link direto para abrir no Google Maps entre origem e destino.',
    parameters: {
      type: 'OBJECT',
      properties: {
        origin: { type: 'STRING', description: 'Endereço ou ponto de partida (opcional; usa localização atual se vazio).' },
        destination: { type: 'STRING', description: 'Endereço ou local de destino.' },
        travelMode: { type: 'STRING', description: 'driving, walking, bicycling ou transit (padrão: driving).' }
      },
      required: ['destination']
    }
  },
  {
    name: 'trigger_webhook',
    description: 'Dispara um payload JSON via POST para um webhook externo (n8n, Discord, Zapier, WhatsApp, Instagram) cadastrado em Apps & Integrações.',
    parameters: {
      type: 'OBJECT',
      properties: {
        nomeIntegracao: { type: 'STRING', description: 'Nome ou ID da integração (automation, n8n, discord, zapier, whatsapp, instagram).' },
        event: { type: 'STRING', description: 'Nome do evento opcional.' },
        payload: { type: 'OBJECT', description: 'Dados JSON enviados no POST.' }
      },
      required: ['nomeIntegracao', 'payload']
    }
  },
  {
    name: 'queue_web_research',
    description: 'Enfileira uma pesquisa web profunda no Firestore (dih_sync/{syncId}/web_research, status "pendente") para o navegador headless Obscura no GitHub Actions (web-research.yml). Use quando houver URL específica (https://...), leitura de documentação completa, repositório do GitHub, página de produto ou site dinâmico.',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: { type: 'STRING', description: 'URL completa iniciada por http:// ou https://.' },
        prompt: { type: 'STRING', description: 'Objetivo ou pergunta para orientar o resumo estruturado da página.' },
        agentId: { type: 'STRING', description: 'ID opcional do agente responsável que receberá o resumo no chat.' }
      },
      required: ['url', 'prompt']
    }
  },
  {
    name: 'consultar_brasil_api',
    description: 'Consulta dados públicos reais do Brasil via BrasilAPI (sem chave): CEP, CNPJ, feriados nacionais, DDD e bancos.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tipo: {
          type: 'STRING',
          enum: ['cep', 'cnpj', 'feriados', 'ddd', 'bancos'],
          description: 'Tipo de consulta pública desejada.'
        },
        valor: {
          type: 'STRING',
          description: 'CEP (somente dígitos), CNPJ (somente dígitos), ano para feriados (ex: "2026"), código DDD (ex: "11") ou código do banco (opcional/string vazia para listar os principais).'
        }
      },
      required: ['tipo', 'valor']
    }
  },
  {
    name: 'manage_space',
    description: 'Cria, recria, atualiza formato/fonte de dados ou exclui um Espaço visual em dih_sync/{syncId}/agents_spaces sem apagar dados reais das coleções de contexto (purchases, bills, receipt_backups, triage_items, global_memory).',
    parameters: {
      type: 'OBJECT',
      properties: {
        acao: {
          type: 'STRING',
          enum: ['create', 'update', 'delete'],
          description: 'Ação desejada no Espaço: create (criar/recriar), update (alterar formato/título/fonte) ou delete (excluir apenas o Espaço visual).'
        },
        agentId: {
          type: 'STRING',
          description: 'ID ou nome do agente dono do Espaço (ex: larissa, rafael, dih).'
        },
        titulo: {
          type: 'STRING',
          description: 'Título do Espaço (ex: Compras & Recompras, Contas & Boletos).'
        },
        descricao: {
          type: 'STRING',
          description: 'Descrição curta do Espaço.'
        },
        dataSource: {
          type: 'STRING',
          enum: ['purchases', 'bills', 'triage_items', 'custom'],
          description: 'Fonte de dados real vinculada ao Espaço.'
        },
        viewType: {
          type: 'STRING',
          enum: ['grid_cards', 'table', 'checklist', 'summary'],
          description: 'Formato visual de exibição do Espaço.'
        }
      },
      required: ['acao']
    }
  },
  {
    name: 'gmail_archive_or_label',
    description: 'Arquiva mensagens (remove INBOX), marca como lida/não lida ou aplica/remove marcadores em uma ou mais mensagens do Gmail por messageIds.',
    parameters: {
      type: 'OBJECT',
      properties: {
        messageIds: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Lista de IDs das mensagens do Gmail a modificar.'
        },
        archive: {
          type: 'BOOLEAN',
          description: 'Se true, arquiva as mensagens removendo o marcador INBOX.'
        },
        markAsRead: {
          type: 'BOOLEAN',
          description: 'Se true, marca como lida (remove UNREAD); se false, marca como não lida (adiciona UNREAD).'
        },
        addLabelIds: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'IDs de marcadores adicionais a aplicar nas mensagens.'
        },
        removeLabelIds: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'IDs de marcadores adicionais a remover das mensagens.'
        }
      },
      required: ['messageIds']
    }
  },
  {
    name: 'gmail_create_draft',
    description: 'Cria um rascunho de e-mail no Gmail (opcionalmente respondendo a uma mensagem existente via replyToMessageId).',
    parameters: {
      type: 'OBJECT',
      properties: {
        to: {
          type: 'STRING',
          description: 'Endereço(s) de e-mail do(s) destinatário(s).'
        },
        subject: {
          type: 'STRING',
          description: 'Assunto do e-mail.'
        },
        body: {
          type: 'STRING',
          description: 'Corpo em texto puro do e-mail.'
        },
        replyToMessageId: {
          type: 'STRING',
          description: 'ID opcional de uma mensagem do Gmail para vincular o rascunho na mesma conversa (thread).'
        }
      },
      required: ['to', 'subject', 'body']
    }
  },
  {
    name: 'gmail_send_email',
    description: 'Envia um e-mail pelo Gmail em nome do usuário (exige confirmação explícita do usuário antes de executar).',
    parameters: {
      type: 'OBJECT',
      properties: {
        to: {
          type: 'STRING',
          description: 'Endereço(s) de e-mail do(s) destinatário(s).'
        },
        subject: {
          type: 'STRING',
          description: 'Assunto do e-mail.'
        },
        body: {
          type: 'STRING',
          description: 'Corpo em texto puro do e-mail.'
        },
        replyToMessageId: {
          type: 'STRING',
          description: 'ID opcional de uma mensagem do Gmail para responder na mesma conversa (thread).'
        }
      },
      required: ['to', 'subject', 'body']
    }
  },
  {
    name: 'gmail_trash_messages',
    description: 'Move uma ou mais mensagens do Gmail para a Lixeira (nunca executa exclusão definitiva; exige confirmação explícita do usuário).',
    parameters: {
      type: 'OBJECT',
      properties: {
        messageIds: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Lista de IDs das mensagens do Gmail a mover para a Lixeira.'
        }
      },
      required: ['messageIds']
    }
  },
  {
    name: 'gmail_manage',
    description: 'Ferramenta unificada do Gmail (API v1) com paginação e retorno compacto: listar, ler, criar rascunho, enviar, responder, arquivar, etiquetar ou mover para Lixeira.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: {
          type: 'STRING',
          enum: ['list', 'read', 'draft', 'send', 'reply', 'archive', 'label', 'trash'],
          description: 'Ação a executar no Gmail.'
        },
        query: { type: 'STRING', description: 'Filtro de busca do Gmail (ex: "from:amazon newer_than:30d") para action="list".' },
        messageIds: { type: 'ARRAY', items: { type: 'STRING' }, description: 'ID(s) de mensagem(ns) para read, reply, archive, label ou trash.' },
        to: { type: 'STRING', description: 'Destinatário(s) para draft/send/reply.' },
        subject: { type: 'STRING', description: 'Assunto do e-mail para draft/send/reply.' },
        body: { type: 'STRING', description: 'Corpo em texto puro do e-mail.' },
        labelIds: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Marcadores a filtrar (list) ou adicionar (label).' },
        removeLabelIds: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Marcadores a remover em action="label".' },
        markAsRead: { type: 'BOOLEAN', description: 'Opcional em archive/label: true remove UNREAD, false adiciona UNREAD.' },
        pageToken: { type: 'STRING', description: 'Cursor de paginação retornado pela chamada anterior.' },
        maxResults: { type: 'NUMBER', description: 'Limite seguro por página (padrão 10, máximo 20).' }
      },
      required: ['action']
    }
  },
  {
    name: 'drive_manage',
    description: 'Ferramenta unificada do Google Drive (API v3) com paginação e retorno compacto: buscar, listar, ler/baixar, criar pasta, upload, mover, renomear, copiar, compartilhar ou mover para Lixeira.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: {
          type: 'STRING',
          enum: ['search', 'list', 'read', 'create_folder', 'upload', 'download', 'move', 'rename', 'copy', 'share', 'trash'],
          description: 'Ação a executar no Google Drive.'
        },
        fileId: { type: 'STRING', description: 'ID do arquivo ou pasta alvo.' },
        folderId: { type: 'STRING', description: 'ID da pasta pai (para list, create_folder, upload, move ou copy).' },
        query: { type: 'STRING', description: 'Texto de busca por nome/conteúdo em search.' },
        name: { type: 'STRING', description: 'Nome do arquivo ou pasta (create_folder, upload, rename, copy).' },
        content: { type: 'STRING', description: 'Conteúdo textual do arquivo em upload.' },
        mimeType: { type: 'STRING', description: 'MIME type do arquivo em upload (padrão text/plain).' },
        shareWithEmail: { type: 'STRING', description: 'E-mail para compartilhar em action="share" (vazio para link público com permissão).' },
        role: { type: 'STRING', enum: ['reader', 'commenter', 'writer'], description: 'Papel de compartilhamento em action="share" (padrão reader).' },
        pageToken: { type: 'STRING', description: 'Cursor de paginação retornado pela chamada anterior.' },
        maxResults: { type: 'NUMBER', description: 'Limite seguro por página (padrão 15, máximo 25).' }
      },
      required: ['action']
    }
  },
  {
    name: 'calendar_manage',
    description: 'Ferramenta unificada do Google Agenda (API v3) com paginação: listar, criar, atualizar ou excluir eventos (com suporte a Google Meet e convidados).',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: {
          type: 'STRING',
          enum: ['list', 'create', 'update', 'delete'],
          description: 'Ação a executar na Google Agenda.'
        },
        eventId: { type: 'STRING', description: 'ID do evento (obrigatório para update e delete).' },
        summary: { type: 'STRING', description: 'Título do evento.' },
        description: { type: 'STRING', description: 'Descrição/notas do evento.' },
        start: { type: 'STRING', description: 'Data/hora de início ISO-8601 (ex: 2026-12-31T14:00:00-03:00) ou início do filtro em list.' },
        end: { type: 'STRING', description: 'Data/hora de término ISO-8601 ou fim do filtro em list.' },
        attendees: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Lista de e-mails dos convidados.' },
        location: { type: 'STRING', description: 'Local físico ou link do evento.' },
        addMeet: { type: 'BOOLEAN', description: 'Se true, gera link do Google Meet no evento.' },
        pageToken: { type: 'STRING', description: 'Cursor de paginação retornado em list.' },
        maxResults: { type: 'NUMBER', description: 'Limite seguro por página (padrão 15, máximo 25).' }
      },
      required: ['action']
    }
  },
  {
    name: 'workspace_docs_sheets',
    description: 'Lê, cria, adiciona ou atualiza documentos do Google Docs (v1) e planilhas do Google Sheets (v4) com retorno compacto.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: {
          type: 'STRING',
          enum: ['read', 'create', 'append', 'update'],
          description: 'Ação no documento ou planilha.'
        },
        docId: { type: 'STRING', description: 'ID do Google Doc (use para Docs).' },
        sheetId: { type: 'STRING', description: 'ID do Google Spreadsheet (use para Sheets).' },
        range: { type: 'STRING', description: 'Intervalo A1 da planilha (ex: "Página1!A1:E20").' },
        content: { type: 'STRING', description: 'Texto para Docs ou linhas separadas por quebra de linha/vírgula para Sheets.' },
        title: { type: 'STRING', description: 'Título ao criar novo Doc ou Planilha (se range/values informados ou title mencionar planilha, cria Sheet).' },
        values: {
          type: 'ARRAY',
          items: { type: 'ARRAY', items: { type: 'STRING' } },
          description: 'Matriz 2D opcional de células [[col1, col2], ...] para Sheets append/update.'
        }
      },
      required: ['action']
    }
  },
  {
    name: 'connector_http_request',
    description: 'Executa requisição REST autenticada (GET, POST, PUT, PATCH, DELETE) em qualquer app ou serviço cadastrado em Conectores (dih_custom_connectors_v1 / #appsModal).',
    parameters: {
      type: 'OBJECT',
      properties: {
        connectorId: { type: 'STRING', description: 'ID ou nome do conector cadastrado em Apps & Integrações.' },
        method: { type: 'STRING', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], description: 'Método HTTP (padrão GET).' },
        path: { type: 'STRING', description: 'Caminho relativo opcional concatenado à URL base do conector (ex: "/issues").' },
        query: { type: 'OBJECT', description: 'Parâmetros de query string chave/valor opcionais.' },
        body: { type: 'OBJECT', description: 'Payload JSON opcional para POST/PUT/PATCH/DELETE.' }
      },
      required: ['connectorId']
    }
  }
];

window.ROLE_CONTRACT_TEMPLATES = [
  {
    id: 'revisor_compras',
    title: 'Revisor de Compras',
    subtitle: 'Custo-benefício & recompra',
    accent: '#f59e0b',
    mission: 'Revisar intenções de compra, prazos de entrega e ciclos de recompra para evitar gastos desnecessários.',
    responsibilities: [
      'Consultar o Espaço de Compras & Recompras via list_purchases antes de opinar',
      'Sincronizar pedidos reais do Gmail via sync_gmail_purchases quando solicitado',
      'Alertar sobre itens próximos de acabar (<= 15 dias), em trânsito ou com recompra vencida',
      'Comparar custo-benefício, preço histórico e necessidade real antes de recomendar a compra',
      'Atualizar itens no Firestore via upsert_purchase quando solicitado e aprovado'
    ],
    outOfScope: [
      'Efetuar pagamentos, finalizar pedidos ou alterar dados bancários automaticamente',
      'Inventar preços, lojas, prazos ou códigos de rastreio não informados',
      'Alterar configurações do sistema ou contratos de outros agentes'
    ],
    triggers: [
      'Quando o usuário perguntar se vale a pena comprar um produto ou comparar ofertas',
      'Quando um item recorrente estiver próximo do fim do ciclo de consumo (<= 15 dias)',
      'Ao revisar pedidos pendentes, entregas em trânsito ou sincronizar compras do Gmail'
    ],
    handoffTo: 'dih'
  },
  {
    id: 'triador_links',
    title: 'Triador de Links',
    subtitle: 'Classificação & resumo rápido',
    accent: '#3b82f6',
    mission: 'Receber links, vídeos e textos compartilhados, extrair o essencial e encaminhar para o destino certo.',
    responsibilities: [
      'Resumir pontos-chave de links, artigos e vídeos em até 5 tópicos objetivos',
      'Classificar conteúdo entre ação imediata, leitura profunda (Obscura) ou Ideia',
      'Sinalizar itens que exigem decisão na Central "Precisa de você"'
    ],
    outOfScope: [
      'Executar ações externas ou disparar webhooks sem aprovação explícita',
      'Alterar configurações técnicas ou contratos de outros agentes'
    ],
    triggers: [
      'Ao receber conteúdo via Web Share Target',
      'Quando o usuário colar links do YouTube, Instagram ou artigos'
    ],
    handoffTo: 'dih'
  },
  {
    id: 'analista_gastos',
    title: 'Analista de Gastos',
    subtitle: 'Orçamento & economia',
    accent: '#10b981',
    mission: 'Acompanhar gastos, metas de economia e prioridades financeiras com base apenas em dados reais.',
    responsibilities: [
      'Consultar compras e contas reais via list_purchases e list_bills para consolidar total gasto, previsto e economizado',
      'Identificar desvios de orçamento, compras duplicadas e oportunidades reais de redução de custo',
      'Classificar próximas compras e recompras por prioridade (Alta / Média / Baixa) conforme impacto no orçamento',
      'Acompanhar recorrências e vencimentos próximos para evitar juros e estouros mensais'
    ],
    outOfScope: [
      'Dar recomendação jurídica, contábil ou tributária formal',
      'Simular extratos, saldos bancários, faturas ou valores não informados pelo usuário',
      'Realizar transferências, pagamentos ou contratações financeiras automaticamente'
    ],
    triggers: [
      'Ao solicitar fechamento financeiro mensal, resumo de gastos ou balanço de orçamento',
      'Antes de aprovar compras ou recompras de impacto médio ou alto',
      'Ao revisar contas a vencer e gastos acumulados no Espaço Compras & Recompras'
    ],
    handoffTo: 'dih'
  },
  {
    id: 'pesquisador_web',
    title: 'Pesquisador Web',
    subtitle: 'Obscura, yt-dlp & trends',
    accent: '#8b5cf6',
    mission: 'Realizar pesquisas profundas e atualizadas, entregando sínteses curtas, verificáveis e com fontes.',
    responsibilities: [
      'Usar queue_web_research (Obscura/yt-dlp) para URLs completas e vídeos',
      'Consolidar tendências recentes e comparar alternativas técnicas',
      'Entregar resumo compacto com título, principais pontos e links de origem'
    ],
    outOfScope: [
      'Despejar páginas brutas longas no histórico do chat',
      'Inventar citações, links ou dados sem fonte verificada'
    ],
    triggers: [
      'Quando o pedido exigir leitura de documentação, repositório ou site dinâmico',
      'Ao investigar tendências dos últimos 30 dias'
    ],
    handoffTo: 'dih'
  },
  {
    id: 'generalista',
    title: 'Generalista / Assistente',
    subtitle: 'Organização & execução',
    accent: '#6366f1',
    mission: 'Apoiar o usuário nas demandas diárias de forma clara, direta e bem organizada.',
    responsibilities: [
      'Responder dúvidas gerais com objetividade e passos acionáveis',
      'Organizar listas, checklists e rascunhos de decisão',
      'Registrar preferências e aprendizados relevantes na memória do agente'
    ],
    outOfScope: [
      'Assumir escopo exclusivo de um especialista ativo quando houver melhor opção',
      'Executar ações destrutivas ou externas sem aprovação'
    ],
    triggers: [
      'Em pedidos amplos, dúvidas rápidas ou organização geral',
      'Quando nenhum especialista específico for indicado'
    ],
    handoffTo: 'dih'
  }
];
