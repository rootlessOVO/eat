/**
 * Cloudflare Workers-compatible OpenAI Chat Completions client
 * designed for third-party relay channels (中转站) serving DeepSeek, Gemini, and GPT models.
 *
 * Uses Web Standard APIs only: fetch, ReadableStream, TextDecoder, AbortController/AbortSignal, URL.
 */

export type OpenAiRole = 'system' | 'user' | 'assistant' | 'tool';

export type OpenAiContentPart =
  | {
      type: 'text';
      text: string;
    }
  | {
      type: 'image_url';
      image_url: {
        url: string;
        detail?: 'auto' | 'low' | 'high';
      };
    };

export interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface OpenAiMessage {
  role: OpenAiRole;
  content: string | OpenAiContentPart[] | null;
  name?: string;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
}

export interface OpenAiToolParameterSchema {
  type: string;
  description?: string;
  enum?: readonly string[];
  items?: OpenAiToolParameterSchema;
  properties?: Record<string, OpenAiToolParameterSchema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
}

export interface OpenAiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: OpenAiToolParameterSchema;
  };
}

export interface OpenAiClientConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
  extraHeaders?: Record<string, string>;
  fetch?: typeof fetch;
}

export interface ChatCompletionRequest {
  messages: OpenAiMessage[];
  model?: string;
  tools?: OpenAiToolDefinition[];
  tool_choice?:
    | 'none'
    | 'auto'
    | 'required'
    | {
        type: 'function';
        function: { name: string };
      };
  temperature?: number;
  max_tokens?: number;
  top_p?: number;
  response_format?: {
    type: 'text' | 'json_object';
  };
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ChatCompletionUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface ChatCompletionResult {
  content: string;
  reasoning?: string;
  toolCalls: OpenAiToolCall[];
  finishReason?: string;
  model?: string;
  usage?: ChatCompletionUsage;
  raw?: unknown;
}

export type StreamEvent =
  | {
      type: 'delta';
      text: string;
    }
  | {
      type: 'reasoning';
      text: string;
    }
  | {
      type: 'tool_calls';
      toolCalls: OpenAiToolCall[];
    }
  | {
      type: 'done';
      fullText: string;
      toolCalls: OpenAiToolCall[];
      finishReason?: string;
      reasoningText?: string;
    };

export type OpenAiClientErrorCode =
  | 'INVALID_CONFIG'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UPSTREAM_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'NETWORK_ERROR';

export class OpenAiClientError extends Error {
  readonly code: OpenAiClientErrorCode;
  readonly status?: number;
  readonly details?: string;

  constructor(
    message: string,
    options: {
      code: OpenAiClientErrorCode;
      status?: number;
      details?: string;
      cause?: unknown;
    }
  ) {
    super(message);
    this.name = 'OpenAiClientError';
    this.code = options.code;
    this.status = options.status;
    this.details = options.details;
    if (options.cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = options.cause;
    }
  }
}

const DEFAULT_NON_STREAM_TIMEOUT_MS = 60_000;
const DEFAULT_STREAM_TIMEOUT_MS = 120_000;

/**
 * Normalizes any OpenAI-compatible relay base URL into a full `.../chat/completions` endpoint.
 * Handles:
 * - https://relay.example.com
 * - https://relay.example.com/
 * - https://relay.example.com/v1
 * - https://relay.example.com/v1/
 * - https://relay.example.com/openai/v1
 * - https://relay.example.com/v1beta/openai
 * - https://relay.example.com/v1/chat/completions
 */
export function normalizeChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim();
  if (!trimmed) {
    throw new OpenAiClientError('中转站地址（Base URL）不能为空，请先在设置中填写。', {
      code: 'INVALID_CONFIG',
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch (cause) {
    throw new OpenAiClientError(
      `中转站地址格式无效：「${trimmed}」，请填写以 http:// 或 https:// 开头的完整地址。`,
      {
        code: 'INVALID_CONFIG',
        cause,
      }
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new OpenAiClientError(
      `中转站地址协议不受支持（${parsed.protocol}），仅支持 http:// 或 https://。`,
      {
        code: 'INVALID_CONFIG',
      }
    );
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');

  if (/\/chat\/completions$/i.test(cleanPath)) {
    parsed.pathname = cleanPath;
    return parsed.toString();
  }

  // Already has a versioned OpenAI-compatible prefix such as /v1, /openai/v1, /v1beta/openai, /api/paas/v4
  if (/\/v\d+(?:beta\d*)?(?:\/openai)?$/i.test(cleanPath)) {
    parsed.pathname = `${cleanPath}/chat/completions`;
    return parsed.toString();
  }

  parsed.pathname = `${cleanPath}/v1/chat/completions`;
  return parsed.toString();
}

/**
 * Builds an OpenAI-compatible multimodal user message for grocery receipts or Hema screenshots.
 */
export function buildVisionUserMessage(
  text: string,
  imageDataUrl: string,
  detail: 'auto' | 'low' | 'high' = 'auto'
): OpenAiMessage {
  const trimmedImage = imageDataUrl.trim();
  if (!trimmedImage) {
    throw new OpenAiClientError('图片数据不能为空，请重新选择小票或购物截图。', {
      code: 'INVALID_CONFIG',
    });
  }

  const trimmedText = text.trim();
  return {
    role: 'user',
    content: [
      {
        type: 'text',
        text: trimmedText || '请识别这张图片中的食材或商品明细。',
      },
      {
        type: 'image_url',
        image_url: {
          url: trimmedImage,
          detail,
        },
      },
    ],
  };
}

interface RawToolCall {
  index?: number;
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: unknown;
  };
}

interface RawCompletionPayload {
  id?: string;
  model?: string;
  error?: {
    message?: string;
    type?: string;
    code?: string | number;
  } | string;
  message?: string;
  detail?: string;
  msg?: string;
  usage?: ChatCompletionUsage;
  choices?: Array<{
    index?: number;
    finish_reason?: string | null;
    message?: {
      role?: string;
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning_content?: string | null;
      reasoning?: string | null;
      tool_calls?: RawToolCall[];
    };
    delta?: {
      role?: string;
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning_content?: string | null;
      reasoning?: string | null;
      tool_calls?: RawToolCall[];
    };
  }>;
}

function isLikelyHtml(bodyText: string, contentType: string): boolean {
  if (contentType.toLowerCase().includes('text/html')) {
    return true;
  }
  const head = bodyText.trimStart().slice(0, 200).toLowerCase();
  return (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<head') ||
    head.startsWith('<body') ||
    head.includes('<title>')
  );
}

function extractErrorDetailFromBody(bodyText: string, contentType: string): {
  isHtml: boolean;
  detail?: string;
} {
  if (!bodyText.trim()) {
    return { isHtml: false };
  }

  if (isLikelyHtml(bodyText, contentType)) {
    const titleMatch = bodyText.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = titleMatch?.[1]?.trim();
    return {
      isHtml: true,
      detail: title ? `HTML 页面标题：${title}` : undefined,
    };
  }

  try {
    const parsed = JSON.parse(bodyText) as RawCompletionPayload;
    const errMsg = extractApiErrorMessage(parsed);
    if (errMsg) {
      return { isHtml: false, detail: errMsg };
    }
  } catch {
    // Plain text error body
  }

  const snippet = bodyText.trim().replace(/\s+/g, ' ').slice(0, 200);
  return { isHtml: false, detail: snippet || undefined };
}

function extractApiErrorMessage(payload: RawCompletionPayload): string | undefined {
  if (typeof payload.error === 'string' && payload.error.trim()) {
    return payload.error.trim();
  }
  if (payload.error && typeof payload.error === 'object' && payload.error.message) {
    return String(payload.error.message).trim();
  }
  if (typeof payload.message === 'string' && payload.message.trim() && !payload.choices) {
    return payload.message.trim();
  }
  if (typeof payload.detail === 'string' && payload.detail.trim() && !payload.choices) {
    return payload.detail.trim();
  }
  if (typeof payload.msg === 'string' && payload.msg.trim() && !payload.choices) {
    return payload.msg.trim();
  }
  return undefined;
}

function buildHttpError(
  status: number,
  bodyText: string,
  contentType: string,
  model: string
): OpenAiClientError {
  const { isHtml, detail } = extractErrorDetailFromBody(bodyText, contentType);
  const htmlHint = isHtml ? '（中转站返回了 HTML 错误页，可能是反向代理、路径或防拦截页）' : '';
  const detailSuffix = detail ? `：${detail}` : '';

  if (status === 401 || status === 403) {
    return new OpenAiClientError(
      `API Key 无效或权限不足（HTTP ${status}）${htmlHint}${detailSuffix}`,
      {
        code: 'UNAUTHORIZED',
        status,
        details: detail,
      }
    );
  }

  if (status === 404) {
    return new OpenAiClientError(
      `中转站地址或模型名错误（HTTP 404，当前模型：${model}）${htmlHint}${detailSuffix}`,
      {
        code: 'NOT_FOUND',
        status,
        details: detail,
      }
    );
  }

  if (status === 429) {
    return new OpenAiClientError(
      `额度不足或请求频率受限（HTTP 429），请稍后重试或切换通道/模型${htmlHint}${detailSuffix}`,
      {
        code: 'RATE_LIMITED',
        status,
        details: detail,
      }
    );
  }

  if (status >= 500) {
    return new OpenAiClientError(
      `中转站或上游模型服务异常（HTTP ${status}），请稍后重试${htmlHint}${detailSuffix}`,
      {
        code: 'UPSTREAM_ERROR',
        status,
        details: detail,
      }
    );
  }

  return new OpenAiClientError(
    `AI 中转站请求失败（HTTP ${status}）${htmlHint}${detailSuffix}`,
    {
      code: 'HTTP_ERROR',
      status,
      details: detail,
    }
  );
}

function extractTextContent(
  content: string | Array<{ type?: string; text?: string }> | null | undefined
): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

function normalizeArguments(rawArgs: unknown): string {
  if (typeof rawArgs === 'string') {
    return rawArgs;
  }
  if (rawArgs === undefined || rawArgs === null) {
    return '{}';
  }
  try {
    return JSON.stringify(rawArgs);
  } catch {
    return '{}';
  }
}

function normalizeCompleteToolCalls(rawToolCalls: RawToolCall[] | undefined): OpenAiToolCall[] {
  if (!Array.isArray(rawToolCalls) || rawToolCalls.length === 0) {
    return [];
  }

  const normalized: OpenAiToolCall[] = [];
  rawToolCalls.forEach((tc, idx) => {
    const name = tc?.function?.name?.trim() ?? '';
    if (!name) {
      return;
    }
    normalized.push({
      id: tc.id && tc.id.trim() ? tc.id.trim() : `call_${idx}`,
      type: 'function',
      function: {
        name,
        arguments: normalizeArguments(tc.function?.arguments),
      },
    });
  });
  return normalized;
}

function parseCompletionPayload(
  payload: RawCompletionPayload,
  model: string
): ChatCompletionResult {
  const apiError = extractApiErrorMessage(payload);
  if (apiError && (!Array.isArray(payload.choices) || payload.choices.length === 0)) {
    throw new OpenAiClientError(`中转站返回错误（模型：${model}）：${apiError}`, {
      code: 'UPSTREAM_ERROR',
      details: apiError,
    });
  }

  const choice = payload.choices?.[0];
  if (!choice) {
    throw new OpenAiClientError('中转站返回结果缺少 choices 字段，请检查通道兼容性或模型名。', {
      code: 'INVALID_RESPONSE',
    });
  }

  const message = choice.message ?? choice.delta;
  const content = extractTextContent(message?.content);
  const reasoning =
    typeof message?.reasoning_content === 'string'
      ? message.reasoning_content
      : typeof message?.reasoning === 'string'
        ? message.reasoning
        : undefined;
  const toolCalls = normalizeCompleteToolCalls(message?.tool_calls);

  return {
    content,
    ...(reasoning ? { reasoning } : {}),
    toolCalls,
    ...(choice.finish_reason ? { finishReason: choice.finish_reason } : {}),
    ...(payload.model ? { model: payload.model } : {}),
    ...(payload.usage ? { usage: payload.usage } : {}),
    raw: payload,
  };
}

function validateAndResolveRequest(
  config: OpenAiClientConfig,
  req: ChatCompletionRequest,
  stream: boolean
): {
  url: string;
  model: string;
  headers: Record<string, string>;
  body: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
} {
  const url = normalizeChatCompletionsUrl(config.baseUrl);
  const apiKey = config.apiKey?.trim();
  if (!apiKey) {
    throw new OpenAiClientError('未配置 AI 中转站 API Key，请先在设置中填写。', {
      code: 'INVALID_CONFIG',
    });
  }

  const model = (req.model ?? config.model)?.trim();
  if (!model) {
    throw new OpenAiClientError('未指定 AI 模型名称，请先在设置中选择或填写模型。', {
      code: 'INVALID_CONFIG',
    });
  }

  const payload: Record<string, unknown> = {
    model,
    messages: req.messages,
    stream,
  };

  if (req.tools && req.tools.length > 0) {
    payload.tools = req.tools;
    if (req.tool_choice !== undefined) {
      payload.tool_choice = req.tool_choice;
    }
  } else if (req.tool_choice !== undefined) {
    payload.tool_choice = req.tool_choice;
  }

  if (req.temperature !== undefined) {
    payload.temperature = req.temperature;
  }
  if (req.max_tokens !== undefined) {
    payload.max_tokens = req.max_tokens;
  }
  if (req.top_p !== undefined) {
    payload.top_p = req.top_p;
  }
  if (req.response_format !== undefined) {
    payload.response_format = req.response_format;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    ...(stream ? { Accept: 'text/event-stream, application/json' } : { Accept: 'application/json' }),
    ...(config.extraHeaders ?? {}),
  };

  const fetchImpl = config.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new OpenAiClientError('当前运行环境缺少标准 fetch API。', {
      code: 'INVALID_CONFIG',
    });
  }

  const timeoutMs =
    req.timeoutMs ??
    config.timeoutMs ??
    (stream ? DEFAULT_STREAM_TIMEOUT_MS : DEFAULT_NON_STREAM_TIMEOUT_MS);

  return {
    url,
    model,
    headers,
    body: JSON.stringify(payload),
    fetchImpl,
    timeoutMs,
  };
}

interface AbortScope {
  signal: AbortSignal;
  isTimedOut: () => boolean;
  cleanup: () => void;
}

function createAbortScope(timeoutMs: number, externalSignal?: AbortSignal): AbortScope {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    cleanup: () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function mapFetchFailure(
  error: unknown,
  abortScope: AbortScope,
  timeoutMs: number
): OpenAiClientError {
  if (error instanceof OpenAiClientError) {
    return error;
  }

  if (abortScope.isTimedOut()) {
    const seconds = Math.max(1, Math.round(timeoutMs / 1000));
    return new OpenAiClientError(
      `请求 AI 中转站超时（已等待 ${seconds} 秒），请检查网络或切换响应更快的模型。`,
      {
        code: 'TIMEOUT',
        cause: error,
      }
    );
  }

  if (abortScope.signal.aborted) {
    return new OpenAiClientError('AI 请求已取消。', {
      code: 'ABORTED',
      cause: error,
    });
  }

  const rawMsg = error instanceof Error ? error.message : String(error);
  return new OpenAiClientError(
    `无法连接 AI 中转站，请检查中转站地址或网络连接（${rawMsg}）。`,
    {
      code: 'NETWORK_ERROR',
      details: rawMsg,
      cause: error,
    }
  );
}

/**
 * Performs a non-streaming OpenAI Chat Completions request.
 */
export async function callChatCompletion(
  config: OpenAiClientConfig,
  req: ChatCompletionRequest
): Promise<ChatCompletionResult> {
  const { url, model, headers, body, fetchImpl, timeoutMs } = validateAndResolveRequest(
    config,
    req,
    false
  );
  const abortScope = createAbortScope(timeoutMs, req.signal);

  try {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers,
        body,
        signal: abortScope.signal,
      });
    } catch (error) {
      throw mapFetchFailure(error, abortScope, timeoutMs);
    }

    const contentType = response.headers.get('content-type') ?? '';
    const responseText = await response.text();

    if (!response.ok) {
      throw buildHttpError(response.status, responseText, contentType, model);
    }

    if (isLikelyHtml(responseText, contentType)) {
      const { detail } = extractErrorDetailFromBody(responseText, contentType);
      throw new OpenAiClientError(
        `中转站返回了非 JSON 的 HTML 页面（可能是 Base URL 填写有误、鉴权拦截或 Cloudflare 防护页）${detail ? `：${detail}` : ''}`,
        {
          code: 'INVALID_RESPONSE',
          status: response.status,
          details: detail,
        }
      );
    }

    let parsed: RawCompletionPayload;
    try {
      parsed = JSON.parse(responseText) as RawCompletionPayload;
    } catch (cause) {
      const snippet = responseText.trim().slice(0, 120);
      throw new OpenAiClientError(
        `中转站返回了无法解析的非 JSON 内容${snippet ? `：${snippet}` : ''}。`,
        {
          code: 'INVALID_RESPONSE',
          status: response.status,
          details: snippet,
          cause,
        }
      );
    }

    return parseCompletionPayload(parsed, model);
  } catch (error) {
    throw mapFetchFailure(error, abortScope, timeoutMs);
  } finally {
    abortScope.cleanup();
  }
}

interface ToolCallAccumulator {
  id: string;
  type: 'function';
  name: string;
  arguments: string;
}

function mergeToolCallDeltas(
  map: Map<number, ToolCallAccumulator>,
  deltas: RawToolCall[]
): void {
  for (const tc of deltas) {
    let targetIndex: number;

    if (typeof tc.index === 'number' && Number.isFinite(tc.index)) {
      targetIndex = tc.index;
    } else if (tc.id) {
      let existingIdx: number | undefined;
      for (const [idx, entry] of map.entries()) {
        if (entry.id === tc.id) {
          existingIdx = idx;
          break;
        }
      }
      targetIndex = existingIdx ?? map.size;
    } else {
      targetIndex = map.size > 0 ? map.size - 1 : 0;
    }

    let entry = map.get(targetIndex);
    if (!entry) {
      entry = {
        id: tc.id?.trim() ?? '',
        type: 'function',
        name: '',
        arguments: '',
      };
      map.set(targetIndex, entry);
    } else if (tc.id && tc.id.trim()) {
      entry.id = tc.id.trim();
    }

    if (tc.function?.name) {
      const incomingName = tc.function.name;
      if (!entry.name) {
        entry.name = incomingName;
      } else if (incomingName !== entry.name) {
        entry.name += incomingName;
      }
    }

    if (tc.function?.arguments !== undefined && tc.function?.arguments !== null) {
      if (typeof tc.function.arguments === 'string') {
        entry.arguments += tc.function.arguments;
      } else {
        entry.arguments = normalizeArguments(tc.function.arguments);
      }
    }
  }
}

function finalizeToolCalls(map: Map<number, ToolCallAccumulator>): OpenAiToolCall[] {
  return Array.from(map.entries())
    .sort(([a], [b]) => a - b)
    .map(([idx, entry]) => ({
      id: entry.id || `call_${idx}`,
      type: 'function' as const,
      function: {
        name: entry.name.trim(),
        arguments: entry.arguments || '{}',
      },
    }))
    .filter((tc) => tc.function.name.length > 0);
}

function* emitNonStreamResultAsEvents(
  result: ChatCompletionResult
): Generator<StreamEvent, void, unknown> {
  if (result.reasoning) {
    yield { type: 'reasoning', text: result.reasoning };
  }
  if (result.content) {
    yield { type: 'delta', text: result.content };
  }
  if (result.toolCalls.length > 0) {
    yield { type: 'tool_calls', toolCalls: result.toolCalls };
  }
  yield {
    type: 'done',
    fullText: result.content,
    toolCalls: result.toolCalls,
    ...(result.finishReason ? { finishReason: result.finishReason } : {}),
    ...(result.reasoning ? { reasoningText: result.reasoning } : {}),
  };
}

/**
 * Streams an OpenAI Chat Completions response as structured StreamEvents.
 *
 * Handles:
 * - Partial SSE lines split across arbitrary Uint8Array chunks
 * - Both \r\n and \n line endings
 * - SSE comment keepalives (e.g. `: keepalive`)
 * - Clean termination on `data: [DONE]`
 * - DeepSeek `reasoning_content` separated from text `delta`
 * - Incremental `delta.tool_calls` assembly across chunks (even when id/type are omitted)
 * - Graceful JSON fallback if a relay ignores `stream: true` and returns `application/json`
 */
export async function* streamChatCompletion(
  config: OpenAiClientConfig,
  req: ChatCompletionRequest
): AsyncGenerator<StreamEvent, void, unknown> {
  const { url, model, headers, body, fetchImpl, timeoutMs } = validateAndResolveRequest(
    config,
    req,
    true
  );
  const abortScope = createAbortScope(timeoutMs, req.signal);

  try {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers,
        body,
        signal: abortScope.signal,
      });
    } catch (error) {
      throw mapFetchFailure(error, abortScope, timeoutMs);
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();

    if (!response.ok) {
      const errorBody = await response.text();
      throw buildHttpError(response.status, errorBody, contentType, model);
    }

    if (contentType.includes('text/html')) {
      const htmlBody = await response.text();
      const { detail } = extractErrorDetailFromBody(htmlBody, contentType);
      throw new OpenAiClientError(
        `中转站返回了非流式 HTML 页面（可能是 Base URL 有误、鉴权拦截或 Cloudflare 防护页）${detail ? `：${detail}` : ''}`,
        {
          code: 'INVALID_RESPONSE',
          status: response.status,
          details: detail,
        }
      );
    }

    // Common relay quirk: returns application/json even when stream: true was requested.
    if (contentType.includes('application/json') || contentType.includes('+json')) {
      const jsonText = await response.text();
      if (isLikelyHtml(jsonText, contentType)) {
        throw new OpenAiClientError(
          '中转站返回了非 JSON 的 HTML 页面，请检查 Base URL 或通道配置。',
          {
            code: 'INVALID_RESPONSE',
            status: response.status,
          }
        );
      }

      let parsed: RawCompletionPayload;
      try {
        parsed = JSON.parse(jsonText) as RawCompletionPayload;
      } catch (cause) {
        throw new OpenAiClientError('中转站返回了无法解析的 JSON 响应。', {
          code: 'INVALID_RESPONSE',
          status: response.status,
          cause,
        });
      }

      const result = parseCompletionPayload(parsed, model);
      yield* emitNonStreamResultAsEvents(result);
      return;
    }

    if (!response.body) {
      const fallbackText = await response.text();
      if (fallbackText.trim().startsWith('{')) {
        const parsed = JSON.parse(fallbackText) as RawCompletionPayload;
        const result = parseCompletionPayload(parsed, model);
        yield* emitNonStreamResultAsEvents(result);
        return;
      }
      throw new OpenAiClientError('中转站返回了空的流式响应体。', {
        code: 'INVALID_RESPONSE',
        status: response.status,
      });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let lineBuffer = '';
    let rawFallbackBuffer = '';
    let sawSseDataLine = false;
    let pendingDataLines: string[] = [];

    let fullText = '';
    let reasoningText = '';
    let finishReason: string | undefined;
    const toolCallMap = new Map<number, ToolCallAccumulator>();
    let reachedDoneMarker = false;

    const processJsonDataPayload = (
      rawData: string
    ): { events: StreamEvent[]; stop: boolean } => {
      const trimmedData = rawData.trim();
      if (!trimmedData) {
        return { events: [], stop: false };
      }
      if (trimmedData === '[DONE]') {
        return { events: [], stop: true };
      }

      let chunk: RawCompletionPayload;
      try {
        chunk = JSON.parse(trimmedData) as RawCompletionPayload;
      } catch {
        return { events: [], stop: false };
      }

      const apiError = extractApiErrorMessage(chunk);
      if (apiError && (!Array.isArray(chunk.choices) || chunk.choices.length === 0)) {
        throw new OpenAiClientError(`中转站流式响应中断（模型：${model}）：${apiError}`, {
          code: 'UPSTREAM_ERROR',
          details: apiError,
        });
      }

      const choice = chunk.choices?.[0];
      if (!choice) {
        return { events: [], stop: false };
      }

      if (choice.finish_reason) {
        finishReason = choice.finish_reason;
      }

      const delta = choice.delta ?? choice.message;
      if (!delta) {
        return { events: [], stop: false };
      }

      const emitted: StreamEvent[] = [];

      const reasoningPart =
        typeof delta.reasoning_content === 'string'
          ? delta.reasoning_content
          : typeof delta.reasoning === 'string'
            ? delta.reasoning
            : '';
      if (reasoningPart) {
        reasoningText += reasoningPart;
        emitted.push({ type: 'reasoning', text: reasoningPart });
      }

      const textPart = extractTextContent(delta.content);
      if (textPart) {
        fullText += textPart;
        emitted.push({ type: 'delta', text: textPart });
      }

      if (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) {
        mergeToolCallDeltas(toolCallMap, delta.tool_calls);
      }

      return { events: emitted, stop: false };
    };

    const handleLine = (rawLine: string): { events: StreamEvent[]; stop: boolean } => {
      // Strip trailing \r to seamlessly support \r\n even when split across chunks
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

      if (line === '') {
        if (pendingDataLines.length > 0) {
          const joined = pendingDataLines.join('\n');
          pendingDataLines = [];
          return processJsonDataPayload(joined);
        }
        return { events: [], stop: false };
      }

      // Ignore SSE comments such as `: keepalive` or `: OPENROUTER PROCESSING`
      if (line.startsWith(':')) {
        return { events: [], stop: false };
      }

      if (line.startsWith('data:')) {
        sawSseDataLine = true;
        const dataValue = line.startsWith('data: ') ? line.slice(6) : line.slice(5);
        const trimmed = dataValue.trim();

        if (trimmed === '[DONE]') {
          pendingDataLines = [];
          return { events: [], stop: true };
        }

        // Fast path: most OpenAI relays emit one complete JSON object per `data:` line
        // and some omit blank separator lines between events.
        if (pendingDataLines.length === 0) {
          try {
            JSON.parse(trimmed);
            return processJsonDataPayload(trimmed);
          } catch {
            // Incomplete multi-line JSON payload; buffer until blank line or valid JSON
            pendingDataLines.push(dataValue);
            return { events: [], stop: false };
          }
        }

        pendingDataLines.push(dataValue);
        const joined = pendingDataLines.join('\n').trim();
        try {
          JSON.parse(joined);
          pendingDataLines = [];
          return processJsonDataPayload(joined);
        } catch {
          return { events: [], stop: false };
        }
      }

      // Ignore `event:`, `id:`, `retry:` metadata lines in SSE
      return { events: [], stop: false };
    };

    try {
      while (!reachedDoneMarker) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        const decoded = decoder.decode(value, { stream: true });
        if (!sawSseDataLine && rawFallbackBuffer.length < 256_000) {
          rawFallbackBuffer += decoded;
        }
        lineBuffer += decoded;

        let newlineIndex = lineBuffer.indexOf('\n');
        while (newlineIndex !== -1) {
          const line = lineBuffer.slice(0, newlineIndex);
          lineBuffer = lineBuffer.slice(newlineIndex + 1);

          const { events, stop } = handleLine(line);
          for (const evt of events) {
            yield evt;
          }
          if (stop) {
            reachedDoneMarker = true;
            break;
          }

          newlineIndex = lineBuffer.indexOf('\n');
        }
      }

      if (!reachedDoneMarker) {
        const trailing = decoder.decode();
        if (trailing) {
          if (!sawSseDataLine && rawFallbackBuffer.length < 256_000) {
            rawFallbackBuffer += trailing;
          }
          lineBuffer += trailing;
        }

        if (lineBuffer.length > 0) {
          const remainingLines = lineBuffer.split('\n');
          for (const line of remainingLines) {
            const { events, stop } = handleLine(line);
            for (const evt of events) {
              yield evt;
            }
            if (stop) {
              reachedDoneMarker = true;
              break;
            }
          }
        }

        if (pendingDataLines.length > 0 && !reachedDoneMarker) {
          const joined = pendingDataLines.join('\n');
          pendingDataLines = [];
          const { events } = processJsonDataPayload(joined);
          for (const evt of events) {
            yield evt;
          }
        }
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancel errors when stream already closed
      }
      try {
        reader.releaseLock();
      } catch {
        // Ignore lock release errors
      }
    }

    // Fallback: relay returned non-SSE body without setting application/json Content-Type
    if (!sawSseDataLine && rawFallbackBuffer.trim().length > 0) {
      const trimmedRaw = rawFallbackBuffer.trim();
      if (isLikelyHtml(trimmedRaw, contentType)) {
        const { detail } = extractErrorDetailFromBody(trimmedRaw, contentType);
        throw new OpenAiClientError(
          `中转站返回了非流式 HTML 页面（可能是 Base URL 有误、鉴权拦截或 Cloudflare 防护页）${detail ? `：${detail}` : ''}`,
          {
            code: 'INVALID_RESPONSE',
            status: response.status,
            details: detail,
          }
        );
      }

      if (trimmedRaw.startsWith('{')) {
        let parsed: RawCompletionPayload;
        try {
          parsed = JSON.parse(trimmedRaw) as RawCompletionPayload;
        } catch (cause) {
          throw new OpenAiClientError('中转站返回了无法解析的响应内容。', {
            code: 'INVALID_RESPONSE',
            status: response.status,
            cause,
          });
        }
        const result = parseCompletionPayload(parsed, model);
        yield* emitNonStreamResultAsEvents(result);
        return;
      }
    }

    const toolCalls = finalizeToolCalls(toolCallMap);
    if (toolCalls.length > 0) {
      yield { type: 'tool_calls', toolCalls };
    }

    yield {
      type: 'done',
      fullText,
      toolCalls,
      ...(finishReason ? { finishReason } : {}),
      ...(reasoningText ? { reasoningText } : {}),
    };
  } catch (error) {
    throw mapFetchFailure(error, abortScope, timeoutMs);
  } finally {
    abortScope.cleanup();
  }
}
