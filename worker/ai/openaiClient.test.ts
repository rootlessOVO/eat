import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  OpenAiClientError,
  buildVisionUserMessage,
  callChatCompletion,
  normalizeChatCompletionsUrl,
  streamChatCompletion,
  type OpenAiClientConfig,
  type StreamEvent,
} from './openaiClient';
import {
  ALL_AI_TOOLS,
  READ_ONLY_TOOL_NAMES,
  WRITE_TOOL_NAMES,
  isReadOnlyTool,
  isWriteTool,
} from './toolDefinitions';

function createChunkedStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

function splitBytes(text: string, chunkSize: number): Uint8Array[] {
  const bytes = new TextEncoder().encode(text);
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(bytes.subarray(i, i + chunkSize));
  }
  return chunks;
}

function createConfig(fetchImpl: typeof fetch, overrides: Partial<OpenAiClientConfig> = {}): OpenAiClientConfig {
  return {
    baseUrl: 'https://relay.example.com/v1',
    apiKey: 'sk-test-relay-key',
    model: 'deepseek-chat',
    fetch: fetchImpl,
    ...overrides,
  };
}

describe('normalizeChatCompletionsUrl', () => {
  it('normalizes root, trailing slash, /v1, custom versioned prefixes, and full endpoints', () => {
    assert.equal(
      normalizeChatCompletionsUrl('https://relay.example.com'),
      'https://relay.example.com/v1/chat/completions'
    );
    assert.equal(
      normalizeChatCompletionsUrl('https://relay.example.com/'),
      'https://relay.example.com/v1/chat/completions'
    );
    assert.equal(
      normalizeChatCompletionsUrl('https://relay.example.com/v1'),
      'https://relay.example.com/v1/chat/completions'
    );
    assert.equal(
      normalizeChatCompletionsUrl('https://relay.example.com/v1/'),
      'https://relay.example.com/v1/chat/completions'
    );
    assert.equal(
      normalizeChatCompletionsUrl('https://relay.example.com/v1/chat/completions'),
      'https://relay.example.com/v1/chat/completions'
    );
    assert.equal(
      normalizeChatCompletionsUrl('https://relay.example.com/v1/chat/completions/'),
      'https://relay.example.com/v1/chat/completions'
    );
    assert.equal(
      normalizeChatCompletionsUrl('https://relay.example.com/openai/v1/'),
      'https://relay.example.com/openai/v1/chat/completions'
    );
    assert.equal(
      normalizeChatCompletionsUrl('https://generativelanguage.googleapis.com/v1beta/openai'),
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
    );
    assert.equal(
      normalizeChatCompletionsUrl('https://relay.example.com/v1/chat/completions?api-version=2024-06-01'),
      'https://relay.example.com/v1/chat/completions?api-version=2024-06-01'
    );
  });

  it('throws clear Chinese OpenAiClientError on empty or invalid base URL', () => {
    assert.throws(
      () => normalizeChatCompletionsUrl('   '),
      (err: unknown) =>
        err instanceof OpenAiClientError &&
        err.code === 'INVALID_CONFIG' &&
        err.message.includes('不能为空')
    );

    assert.throws(
      () => normalizeChatCompletionsUrl('not-a-valid-url'),
      (err: unknown) =>
        err instanceof OpenAiClientError &&
        err.code === 'INVALID_CONFIG' &&
        err.message.includes('格式无效')
    );
  });
});

describe('buildVisionUserMessage', () => {
  it('constructs OpenAI multimodal user message for grocery receipts', () => {
    const dataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const msg = buildVisionUserMessage('帮我识别这张盒马小票', dataUrl, 'high');

    assert.equal(msg.role, 'user');
    if (!Array.isArray(msg.content)) {
      assert.fail('Expected multimodal content array');
    }
    assert.equal(msg.content.length, 2);
    assert.deepEqual(msg.content[0], {
      type: 'text',
      text: '帮我识别这张盒马小票',
    });
    assert.deepEqual(msg.content[1], {
      type: 'image_url',
      image_url: {
        url: dataUrl,
        detail: 'high',
      },
    });
  });

  it('throws when imageDataUrl is blank', () => {
    assert.throws(
      () => buildVisionUserMessage('识别小票', '  '),
      (err: unknown) => err instanceof OpenAiClientError && err.code === 'INVALID_CONFIG'
    );
  });
});

describe('streamChatCompletion - SSE parsing & chunk boundaries', () => {
  it('handles arbitrary byte splits across UTF-8, \\r\\n, : keepalive, and data: [DONE]', async () => {
    const ssePayload = [
      ': keepalive\r\n',
      'event: message\r\n',
      'data: {"choices":[{"index":0,"delta":{"content":"今晚吃"}}]}\r\n',
      '\r\n',
      ': relay-heartbeat\r\n',
      'data: {"choices":[{"index":0,"delta":{"content":"番茄五花肉炝锅面"}}]}\r\n',
      '\r\n',
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\r\n',
      '\r\n',
      'data: [DONE]\r\n',
      '\r\n',
      'data: {"choices":[{"index":0,"delta":{"content":"不应出现"}}]}\r\n',
    ].join('');

    // Split into tiny 7-byte chunks to break mid-UTF8, mid-JSON, and mid-\r\n
    const mockFetch: typeof fetch = async () =>
      new Response(createChunkedStream(splitBytes(ssePayload, 7)), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });

    const events: StreamEvent[] = [];
    for await (const evt of streamChatCompletion(createConfig(mockFetch), {
      messages: [{ role: 'user', content: '今晚吃什么？' }],
    })) {
      events.push(evt);
    }

    assert.deepEqual(events, [
      { type: 'delta', text: '今晚吃' },
      { type: 'delta', text: '番茄五花肉炝锅面' },
      {
        type: 'done',
        fullText: '今晚吃番茄五花肉炝锅面',
        toolCalls: [],
        finishReason: 'stop',
      },
    ]);
  });

  it('merges incremental delta.tool_calls across multiple chunks even when id/type are omitted', async () => {
    const ssePayload = [
      'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_inv_1","type":"function","function":{"name":"upsert_inventory_items","arguments":"{\\"items\\":[{\\"name\\":\\"娃娃菜\\","}}]}}]}\n\n',
      'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"category\\":\\"fresh\\",\\"quantity\\":1}],\\"summary\\":\\"入库娃娃菜\\"}"}}]}}]}\n\n',
      'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":1,"id":"call_plan_2","type":"function","function":{"name":"upsert_meal_plan","arguments":"{\\"plans\\":[{\\"planDate\\":\\"2026-12-02\\",\\"mode\\":\\"cook\\"}],\\"summary\\":\\"安排明天晚饭\\"}"}}]}}]}\n\n',
      // Simulate relay repeating function name on index 1 without id
      'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":1,"function":{"name":"upsert_meal_plan","arguments":""}}]}}]}\n\n',
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}\n\n',
      'data: [DONE]\n\n',
    ].join('');

    const mockFetch: typeof fetch = async () =>
      new Response(createChunkedStream(splitBytes(ssePayload, 29)), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });

    const events: StreamEvent[] = [];
    for await (const evt of streamChatCompletion(createConfig(mockFetch), {
      messages: [{ role: 'user', content: '娃娃菜入库并安排明天晚饭' }],
      tools: ALL_AI_TOOLS,
    })) {
      events.push(evt);
    }

    const expectedToolCalls = [
      {
        id: 'call_inv_1',
        type: 'function' as const,
        function: {
          name: 'upsert_inventory_items',
          arguments: '{"items":[{"name":"娃娃菜","category":"fresh","quantity":1}],"summary":"入库娃娃菜"}',
        },
      },
      {
        id: 'call_plan_2',
        type: 'function' as const,
        function: {
          name: 'upsert_meal_plan',
          arguments: '{"plans":[{"planDate":"2026-12-02","mode":"cook"}],"summary":"安排明天晚饭"}',
        },
      },
    ];

    assert.deepEqual(events, [
      { type: 'tool_calls', toolCalls: expectedToolCalls },
      {
        type: 'done',
        fullText: '',
        toolCalls: expectedToolCalls,
        finishReason: 'tool_calls',
      },
    ]);

    // Verify merged JSON arguments are valid JSON
    const parsed0 = JSON.parse(expectedToolCalls[0].function.arguments) as {
      items: Array<{ name: string }>;
      summary: string;
    };
    assert.equal(parsed0.items[0].name, '娃娃菜');
    assert.equal(parsed0.summary, '入库娃娃菜');
  });

  it('separates DeepSeek reasoning_content from text deltas cleanly', async () => {
    const ssePayload = [
      'data: {"choices":[{"index":0,"delta":{"reasoning_content":"先检查冰箱里的老豆腐和剁椒酱。"}}]}\n\n',
      'data: {"choices":[{"index":0,"delta":{"reasoning_content":"注意不推荐煎蛋，且不加白糖。"}}]}\n\n',
      'data: {"choices":[{"index":0,"delta":{"content":"推荐今晚做葱烧剁椒虎皮老豆腐！"}}]}\n\n',
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
      'data: [DONE]\n\n',
    ].join('');

    const mockFetch: typeof fetch = async () =>
      new Response(createChunkedStream(splitBytes(ssePayload, 40)), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });

    const events: StreamEvent[] = [];
    for await (const evt of streamChatCompletion(createConfig(mockFetch, { model: 'deepseek-reasoner' }), {
      messages: [{ role: 'user', content: '今晚推荐什么菜？' }],
    })) {
      events.push(evt);
    }

    assert.deepEqual(events, [
      { type: 'reasoning', text: '先检查冰箱里的老豆腐和剁椒酱。' },
      { type: 'reasoning', text: '注意不推荐煎蛋，且不加白糖。' },
      { type: 'delta', text: '推荐今晚做葱烧剁椒虎皮老豆腐！' },
      {
        type: 'done',
        fullText: '推荐今晚做葱烧剁椒虎皮老豆腐！',
        reasoningText: '先检查冰箱里的老豆腐和剁椒酱。注意不推荐煎蛋，且不加白糖。',
        toolCalls: [],
        finishReason: 'stop',
      },
    ]);
  });

  it('gracefully falls back when relay returns application/json despite stream: true', async () => {
    const jsonResponse = {
      id: 'chatcmpl-fallback-1',
      model: 'gemini-2.5-flash',
      choices: [
        {
          index: 0,
          finish_reason: 'tool_calls',
          message: {
            role: 'assistant',
            content: '我先帮你查一下适合的食谱。',
            reasoning_content: '按 20 分钟以内筛选。',
            tool_calls: [
              {
                id: 'call_search_1',
                type: 'function',
                function: {
                  name: 'search_recipes',
                  arguments: '{"onlyReady":true,"maxMinutes":20}',
                },
              },
            ],
          },
        },
      ],
    };

    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify(jsonResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });

    const events: StreamEvent[] = [];
    for await (const evt of streamChatCompletion(createConfig(mockFetch, { model: 'gemini-2.5-flash' }), {
      messages: [{ role: 'user', content: '20分钟能做什么？' }],
      tools: ALL_AI_TOOLS,
    })) {
      events.push(evt);
    }

    assert.deepEqual(events, [
      { type: 'reasoning', text: '按 20 分钟以内筛选。' },
      { type: 'delta', text: '我先帮你查一下适合的食谱。' },
      {
        type: 'tool_calls',
        toolCalls: [
          {
            id: 'call_search_1',
            type: 'function',
            function: {
              name: 'search_recipes',
              arguments: '{"onlyReady":true,"maxMinutes":20}',
            },
          },
        ],
      },
      {
        type: 'done',
        fullText: '我先帮你查一下适合的食谱。',
        reasoningText: '按 20 分钟以内筛选。',
        toolCalls: [
          {
            id: 'call_search_1',
            type: 'function',
            function: {
              name: 'search_recipes',
              arguments: '{"onlyReady":true,"maxMinutes":20}',
            },
          },
        ],
        finishReason: 'tool_calls',
      },
    ]);
  });
});

describe('callChatCompletion & relay error diagnostics', () => {
  it('parses standard non-streaming response including reasoning and tool calls', async () => {
    let capturedUrl = '';
    let capturedAuth = '';
    let capturedBody: Record<string, unknown> = {};

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      const headers = init?.headers as Record<string, string>;
      capturedAuth = headers.Authorization;
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;

      return new Response(
        JSON.stringify({
          model: 'gpt-4o-mini',
          usage: { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165 },
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: {
                role: 'assistant',
                content: '已识别 2 项盒马生鲜。',
                reasoning_content: '读取价格与数量。',
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    };

    const result = await callChatCompletion(
      createConfig(mockFetch, { baseUrl: 'https://relay.example.com/', model: 'gpt-4o-mini' }),
      {
        messages: [buildVisionUserMessage('识别小票', 'data:image/png;base64,AAAA')],
        temperature: 0.2,
      }
    );

    assert.equal(capturedUrl, 'https://relay.example.com/v1/chat/completions');
    assert.equal(capturedAuth, 'Bearer sk-test-relay-key');
    assert.equal(capturedBody.stream, false);
    assert.equal(capturedBody.model, 'gpt-4o-mini');
    assert.equal(result.content, '已识别 2 项盒马生鲜。');
    assert.equal(result.reasoning, '读取价格与数量。');
    assert.equal(result.finishReason, 'stop');
    assert.equal(result.usage?.total_tokens, 165);
  });

  it('formats 401 unauthorized error in clear Chinese', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid API key provided' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });

    await assert.rejects(
      () =>
        callChatCompletion(createConfig(mockFetch), {
          messages: [{ role: 'user', content: 'hi' }],
        }),
      (err: unknown) =>
        err instanceof OpenAiClientError &&
        err.code === 'UNAUTHORIZED' &&
        err.status === 401 &&
        err.message.includes('API Key 无效或权限不足') &&
        err.message.includes('Invalid API key provided')
    );
  });

  it('formats 404 model/path error in clear Chinese', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: { message: 'model not found' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });

    await assert.rejects(
      () =>
        callChatCompletion(createConfig(mockFetch, { model: 'bad-model-name' }), {
          messages: [{ role: 'user', content: 'hi' }],
        }),
      (err: unknown) =>
        err instanceof OpenAiClientError &&
        err.code === 'NOT_FOUND' &&
        err.status === 404 &&
        err.message.includes('中转站地址或模型名错误') &&
        err.message.includes('bad-model-name')
    );
  });

  it('formats 429 rate-limit error in clear Chinese', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: { message: 'quota exceeded' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });

    await assert.rejects(
      () =>
        callChatCompletion(createConfig(mockFetch), {
          messages: [{ role: 'user', content: 'hi' }],
        }),
      (err: unknown) =>
        err instanceof OpenAiClientError &&
        err.code === 'RATE_LIMITED' &&
        err.status === 429 &&
        err.message.includes('额度不足或请求频率受限')
    );
  });

  it('formats HTML error pages (502 proxy error & 200 Cloudflare challenge) without dumping HTML tags', async () => {
    const html502 = '<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body>nginx</body></html>';
    const mock502: typeof fetch = async () =>
      new Response(html502, {
        status: 502,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });

    await assert.rejects(
      () =>
        callChatCompletion(createConfig(mock502), {
          messages: [{ role: 'user', content: 'hi' }],
        }),
      (err: unknown) =>
        err instanceof OpenAiClientError &&
        err.code === 'UPSTREAM_ERROR' &&
        err.status === 502 &&
        err.message.includes('HTML 错误页') &&
        err.message.includes('502 Bad Gateway') &&
        !err.message.includes('<body>')
    );

    const html200 = '<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>CF</body></html>';
    const mock200Html: typeof fetch = async () =>
      new Response(html200, {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });

    await assert.rejects(
      async () => {
        for await (const _evt of streamChatCompletion(createConfig(mock200Html), {
          messages: [{ role: 'user', content: 'hi' }],
        })) {
          // should throw before yielding
        }
      },
      (err: unknown) =>
        err instanceof OpenAiClientError &&
        err.code === 'INVALID_RESPONSE' &&
        err.message.includes('HTML 页面')
    );
  });

  it('reports clear Chinese timeout error when relay hangs past timeoutMs', async () => {
    const hangingFetch: typeof fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });

    await assert.rejects(
      () =>
        callChatCompletion(createConfig(hangingFetch, { timeoutMs: 25 }), {
          messages: [{ role: 'user', content: 'hi' }],
        }),
      (err: unknown) =>
        err instanceof OpenAiClientError &&
        err.code === 'TIMEOUT' &&
        err.message.includes('超时')
    );
  });
});

describe('toolDefinitions completeness', () => {
  it('exports exactly 2 read-only tools and 8 write tools (10 total)', () => {
    assert.equal(READ_ONLY_TOOL_NAMES.length, 2);
    assert.equal(WRITE_TOOL_NAMES.length, 8);
    assert.equal(ALL_AI_TOOLS.length, 10);

    const expectedRead = ['get_recipe_detail', 'search_recipes'];
    const expectedWrite = [
      'upsert_inventory_items',
      'delete_inventory_items',
      'create_recipe',
      'update_recipe',
      'delete_recipe',
      'upsert_meal_plan',
      'upsert_kitchen_memory',
      'upsert_equipment',
    ];

    assert.deepEqual([...READ_ONLY_TOOL_NAMES], expectedRead);
    assert.deepEqual([...WRITE_TOOL_NAMES], expectedWrite);

    const toolNames = ALL_AI_TOOLS.map((t) => t.function.name);
    assert.equal(new Set(toolNames).size, 10);
    assert.deepEqual(toolNames, [...expectedRead, ...expectedWrite]);
  });

  it('accurately classifies read-only vs write tools with isWriteTool / isReadOnlyTool', () => {
    for (const name of READ_ONLY_TOOL_NAMES) {
      assert.equal(isWriteTool(name), false);
      assert.equal(isReadOnlyTool(name), true);
    }

    for (const name of WRITE_TOOL_NAMES) {
      assert.equal(isWriteTool(name), true);
      assert.equal(isReadOnlyTool(name), false);
    }

    assert.equal(isWriteTool('unknown_tool'), false);
    assert.equal(isReadOnlyTool('unknown_tool'), false);
  });

  it('defines strict JSON Schemas with Chinese descriptions and summary on every write tool', () => {
    for (const tool of ALL_AI_TOOLS) {
      assert.equal(tool.type, 'function');
      assert.ok(tool.function.description.length > 8, `${tool.function.name} needs Chinese description`);
      assert.equal(tool.function.parameters.type, 'object');
      const properties = tool.function.parameters.properties;
      if (!properties) {
        assert.fail(`${tool.function.name} needs properties`);
      }
      const required = tool.function.parameters.required ?? [];
      for (const reqField of required) {
        assert.ok(
          reqField in properties,
          `${tool.function.name} required field "${reqField}" must exist in properties`
        );
      }

      if (isWriteTool(tool.function.name)) {
        assert.ok(
          required.includes('summary'),
          `Write tool ${tool.function.name} must require "summary" for confirmation cards`
        );
        assert.equal(properties.summary?.type, 'string');
      }
    }
  });
});
