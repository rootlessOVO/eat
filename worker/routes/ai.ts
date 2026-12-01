import { Hono } from 'hono';

import type {
  AiMessage,
  AiMessageRole,
  AiSession,
  ToolProposalItem,
  ToolProposalStatus,
} from '../../shared/types';
import { buildKitchenSystemPrompt } from '../ai/context';
import {
  executeReadOnlyTool,
  executeWriteProposal,
  resolveAiRuntimeConfig,
} from '../ai/executor';
import {
  buildVisionUserMessage,
  streamChatCompletion,
  type OpenAiMessage,
  type OpenAiToolCall,
} from '../ai/openaiClient';
import { ALL_AI_TOOLS, isReadOnlyTool, isWriteTool } from '../ai/toolDefinitions';
import type { HonoAppEnv } from '../env';

interface AiSessionRow {
  id: string;
  title: string;
  model: string | null;
  created_at: string;
  updated_at: string;
}

interface AiMessageRow {
  id: string;
  session_id: string;
  role: AiMessageRole;
  content: string;
  reasoning_content: string | null;
  image_url: string | null;
  model_used: string | null;
  tool_proposals_json: string | null;
  created_at: string;
}

interface ChatRequestBody {
  sessionId?: string;
  message?: string;
  model?: string;
  imageDataUrl?: string;
  activeView?: string;
  activeRecipeId?: string | null;
}

interface ApplyProposalsBody {
  approvedIds?: string[];
  rejectedIds?: string[];
}

const MAX_READ_TOOL_ROUNDS = 3;
const HISTORY_LIMIT = 12;

const PROPOSAL_DEFAULT_SUMMARIES: Record<string, string> = {
  upsert_inventory_items: '更新食材库存与买菜清单',
  delete_inventory_items: '删除食材库存条目',
  create_recipe: '新增食谱到食谱库',
  update_recipe: '微调已有食谱',
  delete_recipe: '删除食谱',
  upsert_meal_plan: '更新饮食排期',
  upsert_kitchen_memory: '更新个人厨房记忆',
  upsert_equipment: '更新厨房设备信息',
};

function nowIso(): string {
  return new Date().toISOString();
}

function generateId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${raw}`;
}

function mapSessionRow(row: AiSessionRow): AiSession {
  return {
    id: row.id,
    title: row.title,
    model: row.model,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseProposalsJson(raw: string | null | undefined): ToolProposalItem[] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as ToolProposalItem[];
    }
  } catch {
    // ignore malformed JSON
  }
  return null;
}

function mapMessageRow(row: AiMessageRow): AiMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    content: row.content,
    reasoningContent: row.reasoning_content,
    imageUrl: row.image_url,
    modelUsed: row.model_used,
    toolProposals: parseProposalsJson(row.tool_proposals_json),
    createdAt: row.created_at,
  };
}

function deriveSessionTitle(message: string, hasImage: boolean): string {
  const cleaned = message.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return hasImage ? '小票/截图识别入库' : '新厨房对话';
  }
  const chars = Array.from(cleaned);
  return chars.length > 18 ? `${chars.slice(0, 18).join('')}…` : cleaned;
}

function safeParseToolArgs(rawArgs: string): Record<string, unknown> {
  if (!rawArgs || !rawArgs.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(rawArgs);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function describeReadToolStart(toolName: string, args: Record<string, unknown>): string {
  if (toolName === 'get_recipe_detail') {
    const id = typeof args.recipeId === 'string' ? args.recipeId : '';
    return id ? `正在查看食谱详情（${id}）…` : '正在查看食谱详情…';
  }
  if (toolName === 'search_recipes') {
    const q = typeof args.query === 'string' && args.query.trim() ? `「${args.query.trim()}」` : '';
    return q ? `正在检索食谱库 ${q}…` : '正在检索匹配食谱…';
  }
  return `正在调用只读工具 ${toolName}…`;
}

function describeReadToolDone(toolName: string, result: unknown): string {
  if (toolName === 'get_recipe_detail' && result && typeof result === 'object') {
    const obj = result as { found?: boolean; recipe?: { title?: string } };
    if (obj.found && obj.recipe?.title) {
      return `已读取《${obj.recipe.title}》完整步骤与公式`;
    }
    return '未找到对应食谱详情';
  }
  if (toolName === 'search_recipes' && result && typeof result === 'object') {
    const obj = result as { total?: number };
    return `已检索到 ${obj.total ?? 0} 道匹配食谱`;
  }
  return `已完成 ${toolName} 查询`;
}

function formatHistoryMessageForOpenAi(msg: AiMessageRow): OpenAiMessage | null {
  if (msg.role !== 'user' && msg.role !== 'assistant') {
    return null;
  }

  let content = msg.content || '';
  if (msg.role === 'assistant' && msg.tool_proposals_json) {
    const proposals = parseProposalsJson(msg.tool_proposals_json);
    if (proposals && proposals.length > 0) {
      const summaries = proposals
        .map((p) => `${p.summary}(${p.status === 'confirmed' ? '已执行' : p.status === 'rejected' ? '已取消' : '待确认'})`)
        .join('；');
      content = `${content}\n[操作提案记录：${summaries}]`.trim();
    }
  }

  if (!content.trim()) {
    return null;
  }

  return {
    role: msg.role,
    content,
  };
}

function convertWriteCallsToProposals(writeCalls: OpenAiToolCall[]): ToolProposalItem[] {
  return writeCalls.map((tc) => {
    const args = safeParseToolArgs(tc.function.arguments);
    const rawSummary = typeof args.summary === 'string' ? args.summary.trim() : '';
    return {
      id: generateId('prop'),
      toolName: tc.function.name,
      summary: rawSummary || PROPOSAL_DEFAULT_SUMMARIES[tc.function.name] || tc.function.name,
      args,
      status: 'pending' as ToolProposalStatus,
    };
  });
}

export function createAiRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  // GET /api/ai/sessions
  router.get('/sessions', async (c) => {
    const res = await c.env.DB.prepare(
      `SELECT id, title, model, created_at, updated_at
       FROM ai_sessions
       ORDER BY updated_at DESC, created_at DESC
       LIMIT 50`
    ).all<AiSessionRow>();

    return c.json({
      sessions: (res.results ?? []).map(mapSessionRow),
    });
  });

  // POST /api/ai/sessions
  router.post('/sessions', async (c) => {
    let body: { title?: string; model?: string } = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    const now = nowIso();
    const id = generateId('sess');
    const title = body.title?.trim() || '新厨房对话';
    const model = body.model?.trim() || null;

    await c.env.DB.prepare(
      `INSERT INTO ai_sessions (id, title, model, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(id, title, model, now, now)
      .run();

    const session: AiSession = {
      id,
      title,
      model,
      createdAt: now,
      updatedAt: now,
    };

    return c.json({ session }, 201);
  });

  // DELETE /api/ai/sessions/:id
  router.delete('/sessions/:id', async (c) => {
    const id = c.req.param('id');
    await c.env.DB.prepare(`DELETE FROM ai_messages WHERE session_id = ?`).bind(id).run();
    await c.env.DB.prepare(`DELETE FROM ai_sessions WHERE id = ?`).bind(id).run();
    return c.json({ ok: true });
  });

  // GET /api/ai/sessions/:id/messages
  router.get('/sessions/:id/messages', async (c) => {
    const sessionId = c.req.param('id');
    const res = await c.env.DB.prepare(
      `SELECT id, session_id, role, content, reasoning_content, image_url, model_used,
              tool_proposals_json, created_at
       FROM ai_messages
       WHERE session_id = ?
       ORDER BY created_at ASC, rowid ASC`
    )
      .bind(sessionId)
      .all<AiMessageRow>();

    return c.json({
      messages: (res.results ?? []).map(mapMessageRow),
    });
  });

  // POST /api/ai/chat (SSE streaming with read-only tool loop + HITL write proposals)
  router.post('/chat', async (c) => {
    let body: ChatRequestBody;
    try {
      body = await c.req.json<ChatRequestBody>();
    } catch {
      return c.json({ error: '请求体必须为合法 JSON。' }, 400);
    }

    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    const hasImage = imageDataUrl.length > 0;

    if (!rawMessage && !hasImage) {
      return c.json({ error: '请输入消息内容或上传购物小票/截图。' }, 400);
    }

    const effectivePromptText =
      rawMessage || '请帮我识别这张图片中的食材或商品，并整理成可一键入库的清单。';
    const db = c.env.DB;
    const runtimeConfig = await resolveAiRuntimeConfig(db, c.env);

    const explicitModel = typeof body.model === 'string' ? body.model.trim() : '';
    const selectedModel =
      explicitModel ||
      (hasImage
        ? runtimeConfig.visionModel || runtimeConfig.defaultModel
        : runtimeConfig.defaultModel);

    // Resolve or auto-create session
    const now = nowIso();
    let sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    let sessionTitle = deriveSessionTitle(rawMessage, hasImage);

    if (sessionId) {
      const existingSession = await db
        .prepare(`SELECT id, title FROM ai_sessions WHERE id = ?`)
        .bind(sessionId)
        .first<{ id: string; title: string }>();

      if (existingSession) {
        sessionTitle = existingSession.title;
        // If session still has default placeholder title, upgrade it from first real prompt
        if (sessionTitle === '新厨房对话' && (rawMessage || hasImage)) {
          sessionTitle = deriveSessionTitle(rawMessage, hasImage);
          await db
            .prepare(`UPDATE ai_sessions SET title = ?, model = ?, updated_at = ? WHERE id = ?`)
            .bind(sessionTitle, selectedModel, now, sessionId)
            .run();
        } else {
          await db
            .prepare(`UPDATE ai_sessions SET model = ?, updated_at = ? WHERE id = ?`)
            .bind(selectedModel, now, sessionId)
            .run();
        }
      } else {
        await db
          .prepare(
            `INSERT INTO ai_sessions (id, title, model, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .bind(sessionId, sessionTitle, selectedModel, now, now)
          .run();
      }
    } else {
      sessionId = generateId('sess');
      await db
        .prepare(
          `INSERT INTO ai_sessions (id, title, model, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(sessionId, sessionTitle, selectedModel, now, now)
        .run();
    }

    // Load recent conversation history BEFORE inserting the current user message
    const historyRes = await db
      .prepare(
        `SELECT id, session_id, role, content, reasoning_content, image_url, model_used,
                tool_proposals_json, created_at
         FROM ai_messages
         WHERE session_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT ?`
      )
      .bind(sessionId, HISTORY_LIMIT)
      .all<AiMessageRow>();

    const recentHistory = (historyRes.results ?? [])
      .reverse()
      .map(formatHistoryMessageForOpenAi)
      .filter((m): m is OpenAiMessage => m !== null);

    // Persist user message (never store huge base64 image payload in D1)
    const userMessageId = generateId('msg');
    const storedUserContent = hasImage
      ? rawMessage
        ? `[已附图片] ${rawMessage}`
        : '[已附图片] 识别食材/购物小票'
      : rawMessage;

    await db
      .prepare(
        `INSERT INTO ai_messages (
          id, session_id, role, content, reasoning_content, image_url, model_used,
          tool_proposals_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        userMessageId,
        sessionId,
        'user',
        storedUserContent,
        null,
        hasImage ? '[attached]' : null,
        selectedModel,
        null,
        now
      )
      .run();

    const activeView = typeof body.activeView === 'string' ? body.activeView : undefined;
    const activeRecipeId =
      typeof body.activeRecipeId === 'string' ? body.activeRecipeId : null;
    const requestSignal = c.req.raw.signal;

    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const sendEvent = (eventName: string, data: unknown) => {
          if (closed) return;
          try {
            controller.enqueue(
              encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`)
            );
          } catch {
            closed = true;
          }
        };

        try {
          sendEvent('session', { sessionId, title: sessionTitle });

          if (!runtimeConfig.apiKey) {
            sendEvent('error', {
              error:
                '尚未配置 AI 中转站 API Key，请先前往「记忆与设置」页填写中转站地址与 API Key。',
            });
            return;
          }

          const systemPrompt = await buildKitchenSystemPrompt(db, {
            activeView,
            activeRecipeId,
          });

          const userOpenAiMessage: OpenAiMessage = hasImage
            ? buildVisionUserMessage(effectivePromptText, imageDataUrl)
            : { role: 'user', content: effectivePromptText };

          const conversation: OpenAiMessage[] = [
            { role: 'system', content: systemPrompt },
            ...recentHistory,
            userOpenAiMessage,
          ];

          let totalAssistantText = '';
          let totalReasoningText = '';
          let proposals: ToolProposalItem[] = [];

          for (let round = 0; round <= MAX_READ_TOOL_ROUNDS; round++) {
            let roundText = '';
            let roundToolCalls: OpenAiToolCall[] = [];

            const allowTools = round < MAX_READ_TOOL_ROUNDS;

            for await (const evt of streamChatCompletion(
              {
                baseUrl: runtimeConfig.baseUrl,
                apiKey: runtimeConfig.apiKey,
                model: selectedModel,
              },
              {
                messages: conversation,
                tools: allowTools ? ALL_AI_TOOLS : undefined,
                tool_choice: allowTools ? 'auto' : undefined,
                signal: requestSignal,
              }
            )) {
              if (evt.type === 'reasoning') {
                totalReasoningText += evt.text;
                sendEvent('thinking', { text: evt.text });
              } else if (evt.type === 'delta') {
                roundText += evt.text;
                totalAssistantText += evt.text;
                sendEvent('delta', { text: evt.text });
              } else if (evt.type === 'done') {
                roundToolCalls = evt.toolCalls;
              }
            }

            if (roundToolCalls.length === 0) {
              break;
            }

            const readCalls = roundToolCalls.filter((tc) => isReadOnlyTool(tc.function.name));
            const writeCalls = roundToolCalls.filter((tc) => isWriteTool(tc.function.name));

            if (writeCalls.length > 0) {
              proposals = convertWriteCallsToProposals(writeCalls);
              break;
            }

            if (readCalls.length === 0 || round >= MAX_READ_TOOL_ROUNDS) {
              break;
            }

            // Append assistant tool-call turn and execute read-only tools automatically
            conversation.push({
              role: 'assistant',
              content: roundText || null,
              tool_calls: readCalls,
            });

            for (const tc of readCalls) {
              const args = safeParseToolArgs(tc.function.arguments);
              sendEvent('tool_status', {
                toolName: tc.function.name,
                status: 'running',
                summary: describeReadToolStart(tc.function.name, args),
              });

              const toolResult = await executeReadOnlyTool(db, tc.function.name, args);

              sendEvent('tool_status', {
                toolName: tc.function.name,
                status: 'done',
                summary: describeReadToolDone(tc.function.name, toolResult),
              });

              conversation.push({
                role: 'tool',
                tool_call_id: tc.id,
                name: tc.function.name,
                content: JSON.stringify(toolResult),
              });
            }
          }

          if (!totalAssistantText.trim() && proposals.length > 0) {
            const fallbackText =
              '已为你整理好以下变更提案，请核对内容后点击下方「确认执行选中项」即可写入数据库：';
            totalAssistantText = fallbackText;
            sendEvent('delta', { text: fallbackText });
          }

          const assistantMsgId = generateId('msg');
          const doneTime = nowIso();
          const proposalsJson = proposals.length > 0 ? JSON.stringify(proposals) : null;

          await db
            .prepare(
              `INSERT INTO ai_messages (
                id, session_id, role, content, reasoning_content, image_url, model_used,
                tool_proposals_json, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              assistantMsgId,
              sessionId,
              'assistant',
              totalAssistantText,
              totalReasoningText || null,
              null,
              selectedModel,
              proposalsJson,
              doneTime
            )
            .run();

          await db
            .prepare(`UPDATE ai_sessions SET updated_at = ? WHERE id = ?`)
            .bind(doneTime, sessionId)
            .run();

          const savedMessage: AiMessage = {
            id: assistantMsgId,
            sessionId,
            role: 'assistant',
            content: totalAssistantText,
            reasoningContent: totalReasoningText || null,
            imageUrl: null,
            modelUsed: selectedModel,
            toolProposals: proposals.length > 0 ? proposals : null,
            createdAt: doneTime,
          };

          if (proposals.length > 0) {
            sendEvent('proposal', {
              messageId: assistantMsgId,
              proposals,
            });
          }

          sendEvent('done', { message: savedMessage });
        } catch (error) {
          const message =
            error instanceof Error && error.message
              ? error.message
              : 'AI 助手调用失败，请稍后重试。';
          sendEvent('error', { error: message });
        } finally {
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // stream already closed by client abort
            }
          }
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });

  // POST /api/ai/messages/:messageId/proposals/apply
  router.post('/messages/:messageId/proposals/apply', async (c) => {
    const messageId = c.req.param('messageId');

    let body: ApplyProposalsBody;
    try {
      body = await c.req.json<ApplyProposalsBody>();
    } catch {
      return c.json({ error: '请求体必须为合法 JSON。' }, 400);
    }

    const approvedIds = Array.isArray(body.approvedIds)
      ? body.approvedIds.map((id) => String(id).trim()).filter(Boolean)
      : [];
    const rejectedIds = Array.isArray(body.rejectedIds)
      ? body.rejectedIds.map((id) => String(id).trim()).filter(Boolean)
      : [];

    const db = c.env.DB;
    const row = await db
      .prepare(
        `SELECT id, session_id, role, content, reasoning_content, image_url, model_used,
                tool_proposals_json, created_at
         FROM ai_messages
         WHERE id = ?`
      )
      .bind(messageId)
      .first<AiMessageRow>();

    if (!row) {
      return c.json({ error: '未找到对应的助手消息记录。' }, 404);
    }

    const proposals = parseProposalsJson(row.tool_proposals_json) ?? [];
    if (proposals.length === 0) {
      return c.json({ error: '该消息不包含待确认的操作提案。' }, 400);
    }

    const approvedSet = new Set(approvedIds);
    const rejectedSet = new Set(rejectedIds);

    const results: Array<{
      id: string;
      status: ToolProposalStatus;
      resultMessage: string;
    }> = [];

    for (const proposal of proposals) {
      const requestedApprove = approvedSet.has(proposal.id);
      const requestedReject = rejectedSet.has(proposal.id);

      if (!requestedApprove && !requestedReject) {
        continue;
      }

      // Idempotency: skip already confirmed or rejected proposals
      if (proposal.status !== 'pending') {
        results.push({
          id: proposal.id,
          status: proposal.status,
          resultMessage:
            proposal.resultMessage ??
            (proposal.status === 'confirmed' ? '已执行（跳过重复操作）' : '已取消'),
        });
        continue;
      }

      if (requestedApprove) {
        const execResult = await executeWriteProposal(db, proposal);
        if (execResult.ok) {
          proposal.status = 'confirmed';
          proposal.resultMessage = execResult.resultMessage;
        } else {
          proposal.resultMessage = execResult.resultMessage;
        }
        results.push({
          id: proposal.id,
          status: proposal.status,
          resultMessage: proposal.resultMessage ?? execResult.resultMessage,
        });
      } else if (requestedReject) {
        proposal.status = 'rejected';
        proposal.resultMessage = '已取消';
        results.push({
          id: proposal.id,
          status: 'rejected',
          resultMessage: '已取消',
        });
      }
    }

    const updatedJson = JSON.stringify(proposals);
    await db
      .prepare(`UPDATE ai_messages SET tool_proposals_json = ? WHERE id = ?`)
      .bind(updatedJson, row.id)
      .run();

    const updatedMessage: AiMessage = {
      ...mapMessageRow(row),
      toolProposals: proposals,
    };

    return c.json({
      message: updatedMessage,
      results,
    });
  });

  return router;
}
