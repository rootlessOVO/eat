import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  History,
  ImagePlus,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiMessage,
  AiRelaySettings,
  AiSession,
  ToolProposalItem,
} from '../../shared/types';
import { compressImageToDataUrl } from '../utils/imageCompress';
import { AiProposalCard } from './AiProposalCard';

export interface AiKitchenDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  aiSettings: AiRelaySettings;
  activeView: string;
  activeRecipeId?: string | null;
  prefillPrompt?: string | null;
  onClearPrefill?: () => void;
  onDataMutated: () => Promise<void>;
}

interface ToolStatusPill {
  id: string;
  toolName: string;
  status: 'running' | 'done';
  summary: string;
}

interface QuickScenarioChip {
  label: string;
  prompt: string;
  needsImage?: boolean;
}

const QUICK_SCENARIO_CHIPS: QuickScenarioChip[] = [
  {
    label: '🧊 清冰箱：看看临期食材今晚做什么',
    prompt: '请帮我看看冰箱里哪些食材临期或需要优先消耗，结合我的口味和厨具，推荐今晚最省力的一道菜。',
  },
  {
    label: '📅 帮我排未来 5 天不重样晚餐',
    prompt: '请根据我当前的库存、厨房红黑榜和两顿蒸饭接力策略，帮我排一份未来 5 天不重样的工作日晚餐计划。',
  },
  {
    label: '🛒 我刚买了菜，识别截图一键入库',
    prompt: '我刚买了菜，请帮我识别这张购物截图或小票里的食材，整理数量、保质期和存放位置后生成一键入库操作卡。',
    needsImage: true,
  },
  {
    label: '🍳 按我的红黑榜设计一道 15 分钟新菜',
    prompt: '请严格按照我的口味偏爱、饮食红线和现有厨具，为我设计一道 15 分钟内能出锅的一人食新菜，并给出味型公式和防翻车铁律。',
  },
];

const VIEW_CONTEXT_LABELS: Record<string, string> = {
  today: '今日实操',
  inventory: '库存与厨具',
  recipes: '食谱库',
  settings: '记忆与设置',
  planner: '周计划',
};

function formatShortTime(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return `${date.getMonth() + 1}/${date.getDate()} ${date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })}`;
}

function estimateDataUrlKb(dataUrl: string): number {
  const base64Part = dataUrl.split(',')[1] ?? '';
  return Math.max(1, Math.round((base64Part.length * 3) / 4 / 1024));
}

function renderInlineMarkdown(text: string): React.ReactNode {
  // Supports **bold** and `inline code` cleanly without external markdown libraries
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-stone-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[11px] text-amber-900"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const MessageContent: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; text: string; num?: string }> = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    if (isOrdered) {
      blocks.push(
        <ol key={`${keyPrefix}-ol`} className="my-1.5 space-y-1 pl-4 list-decimal text-stone-800">
          {listItems.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInlineMarkdown(item.text)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`${keyPrefix}-ul`} className="my-1.5 space-y-1 pl-4 list-disc text-stone-800">
          {listItems.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInlineMarkdown(item.text)}
            </li>
          ))}
        </ul>
      );
    }
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushList(`empty-${index}`);
      return;
    }

    const unorderedMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (unorderedMatch) {
      if (listItems.length > 0 && listItems[0].ordered) {
        flushList(`switch-${index}`);
      }
      listItems.push({ ordered: false, text: unorderedMatch[1] });
      return;
    }

    const orderedMatch = /^(\d+)[.)、]\s*(.+)$/.exec(trimmed);
    if (orderedMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) {
        flushList(`switch-${index}`);
      }
      listItems.push({ ordered: true, num: orderedMatch[1], text: orderedMatch[2] });
      return;
    }

    flushList(`line-${index}`);

    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${index}`} className="my-2 border-stone-200" />);
      return;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        <div
          key={`h-${index}`}
          className={`font-semibold text-stone-900 ${
            level === 1 ? 'mt-2.5 mb-1 text-sm' : 'mt-2 mb-1 text-[13px]'
          }`}
        >
          {renderInlineMarkdown(headingMatch[2])}
        </div>
      );
      return;
    }

    blocks.push(
      <p key={`p-${index}`} className="my-1 leading-relaxed text-stone-800 whitespace-pre-wrap">
        {renderInlineMarkdown(line)}
      </p>
    );
  });

  flushList('end');

  return <div className="text-[13px] break-words">{blocks}</div>;
};

interface ThinkingBlockProps {
  reasoning: string;
  isLiveThinking: boolean;
}

const ThinkingBlock: React.FC<ThinkingBlockProps> = ({ reasoning, isLiveThinking }) => {
  const [expanded, setExpanded] = useState(false);

  if (!reasoning.trim()) return null;

  return (
    <div className="mb-2.5 rounded-lg border border-stone-200/80 bg-stone-50/90">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] font-medium text-stone-600 hover:text-stone-900 transition-colors"
      >
        <span className="inline-flex items-center gap-1.5">
          {isLiveThinking ? (
            <Loader2 className="h-3 w-3 animate-spin text-amber-800" />
          ) : (
            <Brain className="h-3 w-3 text-stone-500" />
          )}
          <span>{isLiveThinking ? '正在思考中...' : '思考过程'}</span>
        </span>
        <span className="inline-flex items-center gap-0.5 text-[10px] text-stone-400">
          {expanded ? '收起' : '展开'}
          {expanded ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronRight className="h-3 w-3" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-stone-200/70 px-2.5 py-2 text-[11px] leading-relaxed text-stone-500 whitespace-pre-wrap max-h-56 overflow-y-auto">
          {reasoning}
        </div>
      )}
    </div>
  );
};

interface ParsedSseEvent {
  event: string;
  data: string;
}

function parseSseFrame(frame: string): ParsedSseEvent | null {
  const lines = frame.split('\n');
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const rawLine of lines) {
    if (!rawLine || rawLine.startsWith(':')) {
      continue;
    }
    const colonIdx = rawLine.indexOf(':');
    if (colonIdx === -1) continue;

    const field = rawLine.slice(0, colonIdx).trim();
    let value = rawLine.slice(colonIdx + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      eventName = value.trim() || 'message';
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  return {
    event: eventName,
    data: dataLines.join('\n'),
  };
}

export const AiKitchenDrawer: React.FC<AiKitchenDrawerProps> = ({
  isOpen,
  onClose,
  aiSettings,
  activeView,
  activeRecipeId,
  prefillPrompt,
  onClearPrefill,
  onDataMutated,
}) => {
  const [sessions, setSessions] = useState<AiSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  const [selectedModel, setSelectedModel] = useState<string>(aiSettings.defaultModel || '');
  const [hasUserPickedModel, setHasUserPickedModel] = useState(false);

  const [inputText, setInputText] = useState('');
  const [attachedImageDataUrl, setAttachedImageDataUrl] = useState<string | null>(null);
  const [attachedImageName, setAttachedImageName] = useState<string>('');
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const [composerHint, setComposerHint] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingAssistantId, setStreamingAssistantId] = useState<string | null>(null);
  const [isLiveThinking, setIsLiveThinking] = useState(false);
  const [toolStatuses, setToolStatuses] = useState<ToolStatusPill[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const historyPopoverRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);

  const modelOptions = useMemo(() => {
    const ordered: string[] = [];
    const pushUnique = (m?: string | null) => {
      const trimmed = (m ?? '').trim();
      if (trimmed && !ordered.includes(trimmed)) {
        ordered.push(trimmed);
      }
    };
    (aiSettings.modelPresets ?? []).forEach(pushUnique);
    pushUnique(aiSettings.defaultModel);
    pushUnique(aiSettings.visionModel);
    pushUnique(selectedModel);
    return ordered;
  }, [aiSettings.modelPresets, aiSettings.defaultModel, aiSettings.visionModel, selectedModel]);

  // Sync defaultModel when aiSettings loads asynchronously
  useEffect(() => {
    if (!hasUserPickedModel && aiSettings.defaultModel) {
      setSelectedModel(aiSettings.defaultModel);
    } else if (!selectedModel && modelOptions.length > 0) {
      setSelectedModel(modelOptions[0]);
    }
  }, [aiSettings.defaultModel, hasUserPickedModel, modelOptions, selectedModel]);

  // Auto-resize textarea smoothly
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, []);

  useEffect(() => {
    resizeTextarea();
  }, [inputText, isOpen, resizeTextarea]);

  // Fetch session list
  const fetchSessions = useCallback(async () => {
    setIsLoadingSessions(true);
    try {
      const res = await fetch('/api/ai/sessions', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = (await res.json()) as { sessions?: AiSession[] };
      if (Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      }
    } catch {
      // ignore transient network errors on drawer open
    } finally {
      setIsLoadingSessions(false);
    }
  }, []);

  // Load sessions when drawer opens
  useEffect(() => {
    if (isOpen) {
      void fetchSessions();
    } else {
      setIsHistoryOpen(false);
      setLightboxImageUrl(null);
    }
  }, [isOpen, fetchSessions]);

  // Handle prefillPrompt automatically when drawer opens
  useEffect(() => {
    if (isOpen && prefillPrompt && prefillPrompt.trim()) {
      setInputText(prefillPrompt);
      setChatError(null);
      onClearPrefill?.();
      window.setTimeout(() => {
        textareaRef.current?.focus();
        resizeTextarea();
      }, 60);
    }
  }, [isOpen, prefillPrompt, onClearPrefill, resizeTextarea]);

  // Body scroll lock & ESC key handling while open
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxImageUrl) {
        setLightboxImageUrl(null);
        return;
      }
      if (isHistoryOpen) {
        setIsHistoryOpen(false);
        return;
      }
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isHistoryOpen, lightboxImageUrl, onClose]);

  // Close history popover on outside click
  useEffect(() => {
    if (!isHistoryOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        historyPopoverRef.current &&
        !historyPopoverRef.current.contains(e.target as Node)
      ) {
        setIsHistoryOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isHistoryOpen]);

  // Cleanup active SSE request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Smart auto-scroll to bottom
  const scrollToBottom = useCallback((force = false) => {
    const container = messagesContainerRef.current;
    if (!container) return;
    if (force || shouldAutoScrollRef.current) {
      container.scrollTop = container.scrollHeight;
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, toolStatuses, isOpen, scrollToBottom]);

  const handleMessagesScroll = () => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const distanceToBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    shouldAutoScrollRef.current = distanceToBottom < 96;
  };

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setIsLiveThinking(false);
    setStreamingAssistantId(null);
  }, []);

  const loadSessionMessages = async (sessionId: string) => {
    stopGeneration();
    setIsHistoryOpen(false);
    setActiveSessionId(sessionId);
    setChatError(null);
    setToolStatuses([]);
    setIsLoadingMessages(true);
    shouldAutoScrollRef.current = true;

    try {
      const res = await fetch(
        `/api/ai/sessions/${encodeURIComponent(sessionId)}/messages`,
        { credentials: 'same-origin' }
      );
      if (!res.ok) {
        throw new Error(`加载对话记录失败（HTTP ${res.status}）`);
      }
      const data = (await res.json()) as { messages?: AiMessage[] };
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '加载历史消息失败');
    } finally {
      setIsLoadingMessages(false);
    }
  };

  const handleNewConversation = () => {
    stopGeneration();
    setActiveSessionId(null);
    setMessages([]);
    setToolStatuses([]);
    setChatError(null);
    setComposerHint(null);
    setIsHistoryOpen(false);
    shouldAutoScrollRef.current = true;
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleDeleteSession = async (sessionId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (deletingSessionId) return;

    setDeletingSessionId(sessionId);
    setChatError(null);

    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        throw new Error(`删除对话失败（HTTP ${res.status}）`);
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        stopGeneration();
        setActiveSessionId(null);
        setMessages([]);
        setToolStatuses([]);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '删除对话失败');
    } finally {
      setDeletingSessionId(null);
    }
  };

  const handleAttachImageFile = async (file: File) => {
    setIsCompressingImage(true);
    setChatError(null);
    setComposerHint(null);

    try {
      const dataUrl = await compressImageToDataUrl(file);
      setAttachedImageDataUrl(dataUrl);
      setAttachedImageName(file.name || '粘贴的截图.jpg');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '图片压缩失败，请重试');
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void handleAttachImageFile(file);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleAttachImageFile(file);
          return;
        }
      }
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void handleAttachImageFile(file);
    }
  };

  const handleProposalApplied = useCallback((updatedMessage: AiMessage) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === updatedMessage.id ? updatedMessage : m))
    );
  }, []);

  const sendMessage = async (overridePrompt?: string) => {
    const rawText = (overridePrompt !== undefined ? overridePrompt : inputText).trim();
    const imageToSend = overridePrompt !== undefined ? null : attachedImageDataUrl;

    if ((!rawText && !imageToSend) || isStreaming || isCompressingImage) {
      return;
    }

    const effectiveText =
      rawText || '请帮我识别这张图片里的食材或商品信息，整理名称、数量、存放位置并生成入库建议。';

    const nowIso = new Date().toISOString();
    const tempUserId = `temp-user-${Date.now()}`;
    const tempAssistantId = `temp-assistant-${Date.now()}`;
    const currentModel = selectedModel || aiSettings.defaultModel || undefined;

    const optimisticUserMsg: AiMessage = {
      id: tempUserId,
      sessionId: activeSessionId ?? 'pending',
      role: 'user',
      content: effectiveText,
      imageUrl: imageToSend,
      createdAt: nowIso,
    };

    const optimisticAssistantMsg: AiMessage = {
      id: tempAssistantId,
      sessionId: activeSessionId ?? 'pending',
      role: 'assistant',
      content: '',
      reasoningContent: '',
      modelUsed: currentModel ?? null,
      toolProposals: null,
      createdAt: nowIso,
    };

    shouldAutoScrollRef.current = true;
    setChatError(null);
    setComposerHint(null);
    setToolStatuses([]);
    setIsLiveThinking(false);
    setIsStreaming(true);
    setStreamingAssistantId(tempAssistantId);

    if (overridePrompt === undefined) {
      setInputText('');
      setAttachedImageDataUrl(null);
      setAttachedImageName('');
    }

    setMessages((prev) => [...prev, optimisticUserMsg, optimisticAssistantMsg]);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let trackedAssistantId = tempAssistantId;
    let resolvedSessionId = activeSessionId;
    let receivedDoneEvent = false;

    const updateAssistantMessage = (updater: (msg: AiMessage) => AiMessage) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === trackedAssistantId ? updater(m) : m))
      );
    };

    const processSseEvent = (evt: ParsedSseEvent) => {
      if (evt.data === '[DONE]') return;

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(evt.data) as Record<string, unknown>;
      } catch {
        return;
      }

      switch (evt.event) {
        case 'session': {
          const sid = typeof payload.sessionId === 'string' ? payload.sessionId : '';
          const title = typeof payload.title === 'string' ? payload.title : '新对话';
          if (sid) {
            resolvedSessionId = sid;
            setActiveSessionId(sid);
            setSessions((prev) => {
              const exists = prev.some((s) => s.id === sid);
              const ts = new Date().toISOString();
              if (exists) {
                return prev.map((s) =>
                  s.id === sid ? { ...s, title: title || s.title, updatedAt: ts } : s
                );
              }
              return [
                {
                  id: sid,
                  title,
                  model: currentModel ?? null,
                  createdAt: ts,
                  updatedAt: ts,
                },
                ...prev,
              ];
            });
          }
          break;
        }

        case 'thinking': {
          const text = typeof payload.text === 'string' ? payload.text : '';
          if (text) {
            setIsLiveThinking(true);
            updateAssistantMessage((m) => ({
              ...m,
              reasoningContent: `${m.reasoningContent ?? ''}${text}`,
            }));
          }
          break;
        }

        case 'tool_status': {
          const toolName =
            typeof payload.toolName === 'string' ? payload.toolName : 'tool';
          const status = payload.status === 'done' ? 'done' : 'running';
          const summary =
            typeof payload.summary === 'string' && payload.summary
              ? payload.summary
              : status === 'running'
                ? '正在处理厨房数据...'
                : '处理完成';

          setToolStatuses((prev) => {
            const existingIdx = prev.findIndex(
              (item) => item.toolName === toolName && item.status === 'running'
            );
            if (existingIdx >= 0) {
              const copy = [...prev];
              copy[existingIdx] = { ...copy[existingIdx], status, summary };
              return copy;
            }
            return [
              ...prev,
              {
                id: `${toolName}-${Date.now()}-${prev.length}`,
                toolName,
                status,
                summary,
              },
            ];
          });
          break;
        }

        case 'delta': {
          const text = typeof payload.text === 'string' ? payload.text : '';
          if (text) {
            setIsLiveThinking(false);
            updateAssistantMessage((m) => ({
              ...m,
              content: `${m.content}${text}`,
            }));
          }
          break;
        }

        case 'proposal': {
          const serverMsgId =
            typeof payload.messageId === 'string' ? payload.messageId : '';
          const proposals = Array.isArray(payload.proposals)
            ? (payload.proposals as ToolProposalItem[])
            : [];

          if (proposals.length > 0) {
            setIsLiveThinking(false);
            const prevId = trackedAssistantId;
            if (serverMsgId) {
              trackedAssistantId = serverMsgId;
              setStreamingAssistantId(serverMsgId);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === prevId
                  ? {
                      ...m,
                      id: serverMsgId || m.id,
                      toolProposals: proposals,
                    }
                  : m
              )
            );
          }
          break;
        }

        case 'done': {
          receivedDoneEvent = true;
          setIsLiveThinking(false);
          const serverMsg = payload.message as AiMessage | undefined;
          if (serverMsg && serverMsg.id) {
            const prevId = trackedAssistantId;
            trackedAssistantId = serverMsg.id;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === prevId
                  ? {
                      ...serverMsg,
                      reasoningContent:
                        serverMsg.reasoningContent ?? m.reasoningContent ?? null,
                      toolProposals:
                        serverMsg.toolProposals && serverMsg.toolProposals.length > 0
                          ? serverMsg.toolProposals
                          : m.toolProposals ?? null,
                    }
                  : m
              )
            );
          }
          break;
        }

        case 'error': {
          setIsLiveThinking(false);
          const errMsg =
            typeof payload.error === 'string' && payload.error
              ? payload.error
              : 'AI 回复出现异常，请稍后重试';
          setChatError(errMsg);
          break;
        }
      }
    };

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        credentials: 'same-origin',
        signal: controller.signal,
        body: JSON.stringify({
          sessionId: activeSessionId ?? undefined,
          message: effectiveText,
          model: currentModel,
          imageDataUrl: imageToSend ?? undefined,
          activeView,
          activeRecipeId: activeRecipeId ?? undefined,
        }),
      });

      if (!response.ok) {
        let errorText = `请求失败（HTTP ${response.status}）`;
        try {
          const contentType = response.headers.get('content-type') ?? '';
          if (contentType.includes('application/json')) {
            const errBody = (await response.json()) as { error?: string };
            if (errBody?.error) errorText = errBody.error;
          } else {
            const rawErr = (await response.text()).trim();
            if (rawErr) errorText = rawErr.slice(0, 200);
          }
        } catch {
          // fallback to HTTP status message
        }
        throw new Error(errorText);
      }

      if (!response.body) {
        throw new Error('服务端未返回流式响应内容');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          break;
        }

        buffer = `${buffer}${decoder.decode(value, { stream: true })}`.replace(/\r\n/g, '\n');

        let boundaryIndex = buffer.indexOf('\n\n');
        while (boundaryIndex !== -1) {
          const rawFrame = buffer.slice(0, boundaryIndex);
          buffer = buffer.slice(boundaryIndex + 2);
          const parsed = parseSseFrame(rawFrame);
          if (parsed) {
            processSseEvent(parsed);
          }
          boundaryIndex = buffer.indexOf('\n\n');
        }
      }

      // Flush any trailing SSE frame without terminating blank line
      if (buffer.trim()) {
        const parsed = parseSseFrame(buffer.replace(/\r\n/g, '\n'));
        if (parsed) {
          processSseEvent(parsed);
        }
      }

      // Clean up empty assistant placeholder if an error prevented any output
      if (!receivedDoneEvent) {
        setMessages((prev) =>
          prev.filter(
            (m) =>
              m.id !== trackedAssistantId ||
              m.content.trim().length > 0 ||
              (m.reasoningContent && m.reasoningContent.trim().length > 0) ||
              (m.toolProposals && m.toolProposals.length > 0)
          )
        );
      }

      if (resolvedSessionId) {
        void fetchSessions();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // User intentionally aborted: keep partial text if any, otherwise remove empty bubble
        setMessages((prev) =>
          prev.filter(
            (m) =>
              m.id !== trackedAssistantId ||
              m.content.trim().length > 0 ||
              (m.reasoningContent && m.reasoningContent.trim().length > 0) ||
              (m.toolProposals && m.toolProposals.length > 0)
          )
        );
      } else {
        setChatError(err instanceof Error ? err.message : '与 AI 厨房管家连接失败');
        setMessages((prev) =>
          prev.filter(
            (m) =>
              m.id !== trackedAssistantId ||
              m.content.trim().length > 0 ||
              (m.toolProposals && m.toolProposals.length > 0)
          )
        );
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsStreaming(false);
      setIsLiveThinking(false);
      setStreamingAssistantId(null);
    }
  };

  const handleQuickChipClick = (chip: QuickScenarioChip) => {
    if (isStreaming) return;
    if (chip.needsImage) {
      setInputText(chip.prompt);
      setComposerHint('已填入识图提示词，可直接粘贴截图 (Ctrl+V) 或点击下方图片按钮上传');
      window.setTimeout(() => {
        textareaRef.current?.focus();
        resizeTextarea();
      }, 30);
      fileInputRef.current?.click();
      return;
    }

    if (!aiSettings.hasApiKey) {
      setInputText(chip.prompt);
      window.setTimeout(() => textareaRef.current?.focus(), 30);
      return;
    }

    void sendMessage(chip.prompt);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendMessage();
    }
  };

  if (!isOpen) {
    return null;
  }

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const viewLabel = VIEW_CONTEXT_LABELS[activeView] ?? '';
  const shouldSuggestVisionModel =
    Boolean(attachedImageDataUrl) &&
    Boolean(aiSettings.visionModel) &&
    selectedModel !== aiSettings.visionModel;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="AI 厨房管家"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-stone-900/40 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />

      {/* Slide-over Drawer Panel */}
      <aside
        className="relative z-10 flex h-full w-full sm:w-[460px] lg:w-[520px] flex-col bg-[#FAF8F5] text-stone-900 border-l border-stone-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="shrink-0 border-b border-stone-200 bg-[#FAF8F5]/95 px-4 pt-3.5 pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone-900 text-amber-100 shadow-xs">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-serif-display text-base font-bold tracking-tight text-stone-900 truncate">
                    AI 厨房管家
                  </h2>
                  {viewLabel && (
                    <span className="hidden sm:inline-flex items-center rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-medium text-stone-500">
                      {viewLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {/* Session History Popover Trigger */}
              <div className="relative" ref={historyPopoverRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsHistoryOpen((prev) => !prev);
                    if (!isHistoryOpen) void fetchSessions();
                  }}
                  title="历史对话"
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    isHistoryOpen
                      ? 'border-stone-400 bg-stone-200/70 text-stone-900'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <History className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">历史</span>
                  {sessions.length > 0 && (
                    <span className="tabular-nums text-[10px] text-stone-400">
                      {sessions.length}
                    </span>
                  )}
                </button>

                {/* Session History Popover */}
                {isHistoryOpen && (
                  <div className="absolute right-0 mt-1.5 w-72 sm:w-80 rounded-xl border border-stone-200 bg-white shadow-xl z-30 overflow-hidden">
                    <div className="flex items-center justify-between border-b border-stone-100 px-3 py-2 bg-stone-50/70">
                      <span className="text-xs font-semibold text-stone-800">历史对话</span>
                      <button
                        type="button"
                        onClick={handleNewConversation}
                        className="inline-flex items-center gap-1 rounded-md bg-stone-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-stone-800 transition-colors"
                      >
                        <Plus className="h-3 w-3" />
                        新对话
                      </button>
                    </div>

                    <div className="max-h-72 overflow-y-auto divide-y divide-stone-100">
                      {isLoadingSessions && sessions.length === 0 ? (
                        <div className="flex items-center justify-center gap-2 py-6 text-xs text-stone-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          加载中...
                        </div>
                      ) : sessions.length === 0 ? (
                        <div className="py-6 text-center text-xs text-stone-400">
                          暂无历史对话，发一条消息即自动保存
                        </div>
                      ) : (
                        sessions.map((session) => {
                          const isCurrent = session.id === activeSessionId;
                          const isDeleting = deletingSessionId === session.id;
                          return (
                            <div
                              key={session.id}
                              onClick={() => void loadSessionMessages(session.id)}
                              className={`group flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 transition-colors ${
                                isCurrent
                                  ? 'bg-amber-50/70 text-stone-900'
                                  : 'hover:bg-stone-50 text-stone-700'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <MessageSquare
                                    className={`h-3 w-3 shrink-0 ${
                                      isCurrent ? 'text-amber-800' : 'text-stone-400'
                                    }`}
                                  />
                                  <p className="truncate text-xs font-medium">
                                    {session.title || '未命名对话'}
                                  </p>
                                </div>
                                <div className="mt-0.5 flex items-center gap-2 text-[10px] text-stone-400">
                                  <span className="inline-flex items-center gap-0.5">
                                    <Clock className="h-2.5 w-2.5" />
                                    {formatShortTime(session.updatedAt || session.createdAt)}
                                  </span>
                                  {session.model && (
                                    <span className="truncate max-w-[120px] font-mono">
                                      {session.model}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={(e) => void handleDeleteSession(session.id, e)}
                                title="删除该对话"
                                className="rounded p-1 text-stone-400 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 transition-all"
                              >
                                {isDeleting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleNewConversation}
                title="开启新对话"
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>新对话</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="关闭 AI 厨房管家"
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Model Switcher + Active Session Bar */}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <label
                htmlFor="ai-drawer-model-select"
                className="shrink-0 text-[11px] font-medium text-stone-500"
              >
                模型
              </label>
              <select
                id="ai-drawer-model-select"
                value={selectedModel}
                onChange={(e) => {
                  setSelectedModel(e.target.value);
                  setHasUserPickedModel(true);
                }}
                disabled={isStreaming}
                className="min-w-0 max-w-[230px] flex-1 truncate rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 shadow-2xs focus:border-amber-700 focus:outline-none disabled:opacity-60 font-mono"
              >
                {modelOptions.length === 0 ? (
                  <option value="">默认中转模型</option>
                ) : (
                  modelOptions.map((model) => (
                    <option key={model} value={model}>
                      {model}
                      {model === aiSettings.visionModel ? ' (视觉)' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {activeSession && (
              <div className="flex items-center gap-1 shrink-0 max-w-[44%]">
                <span
                  title={activeSession.title}
                  className="truncate text-[11px] text-stone-500"
                >
                  {activeSession.title}
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeleteSession(activeSession.id)}
                  disabled={deletingSessionId === activeSession.id}
                  title="删除当前对话"
                  className="rounded p-1 text-stone-400 hover:bg-rose-50 hover:text-rose-600 transition-colors shrink-0"
                >
                  {deletingSessionId === activeSession.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Missing API Key Warning Banner */}
        {!aiSettings.hasApiKey && (
          <div className="shrink-0 flex items-start gap-2 border-b border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p className="leading-relaxed">
              尚未配置 AI 中转站密钥。请先前往顶部导航的
              <strong className="mx-0.5 font-semibold text-amber-900">「记忆与设置」</strong>
              标签页填写中转站地址（Base URL）与 API Key，即可开始多模型对话与识图入库。
            </p>
          </div>
        )}

        {/* Messages Feed / Empty State */}
        <div
          ref={messagesContainerRef}
          onScroll={handleMessagesScroll}
          className="flex-1 overflow-y-auto px-4 py-4 space-y-4"
        >
          {isLoadingMessages ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-stone-400">
              <Loader2 className="h-5 w-5 animate-spin text-amber-800" />
              <span className="text-xs">正在加载对话记录...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col justify-center py-4">
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-xs">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 border border-amber-200/70">
                  <Sparkles className="h-3 w-3" />
                  一味独食 · 个人厨房记忆已就绪
                </div>
                <h3 className="mt-3 font-serif-display text-lg font-bold tracking-tight text-stone-900">
                  今晚想省力吃点什么？
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-500">
                  我可以读取你的冰箱库存、厨具清单与饮食红黑榜，也能直接识别买菜截图。任何修改都会先弹出「待确认操作卡」，经你勾选后才写入数据库。
                </p>

                <div className="mt-4 grid grid-cols-1 gap-2">
                  {QUICK_SCENARIO_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => handleQuickChipClick(chip)}
                      className="group flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:border-amber-700/50 hover:bg-amber-50/50 hover:text-stone-950 transition-all"
                    >
                      <span>{chip.label}</span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-stone-400 group-hover:translate-x-0.5 group-hover:text-amber-800 transition-transform" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isCurrentStreamingMsg =
                isStreaming && streamingAssistantId === msg.id;

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-stone-900 px-3.5 py-2.5 text-[#FAF8F5] shadow-xs">
                      {msg.imageUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxImageUrl(msg.imageUrl ?? null)}
                          className="mb-2 block overflow-hidden rounded-lg border border-stone-700/80"
                        >
                          <img
                            src={msg.imageUrl}
                            alt="上传的食材截图"
                            className="max-h-48 w-auto object-cover hover:opacity-95 transition-opacity"
                          />
                        </button>
                      )}
                      <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                        {msg.content}
                      </p>
                    </div>
                  </div>
                );
              }

              const hasReasoning = Boolean(msg.reasoningContent?.trim());
              const hasContent = Boolean(msg.content?.trim());
              const hasProposals =
                Array.isArray(msg.toolProposals) && msg.toolProposals.length > 0;

              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="w-full max-w-[96%] rounded-2xl rounded-tl-sm border border-stone-200/90 bg-white px-3.5 py-3 shadow-xs">
                    {/* Subtle Meta Header */}
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-stone-400">
                      <span className="inline-flex items-center gap-1 font-medium text-stone-500">
                        <Sparkles className="h-3 w-3 text-amber-800" />
                        厨房管家
                        {msg.modelUsed && (
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] text-stone-500">
                            {msg.modelUsed}
                          </span>
                        )}
                      </span>
                      {msg.createdAt && (
                        <span className="tabular-nums">{formatShortTime(msg.createdAt)}</span>
                      )}
                    </div>

                    {/* Collapsible Thinking Process (DeepSeek reasoning_content) */}
                    {hasReasoning && (
                      <ThinkingBlock
                        reasoning={msg.reasoningContent ?? ''}
                        isLiveThinking={isCurrentStreamingMsg && isLiveThinking}
                      />
                    )}

                    {/* Inline Tool Status Pills during active stream */}
                    {isCurrentStreamingMsg && toolStatuses.length > 0 && (
                      <div className="mb-2.5 flex flex-wrap gap-1.5">
                        {toolStatuses.map((pill) => (
                          <span
                            key={pill.id}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                              pill.status === 'running'
                                ? 'border-amber-200 bg-amber-50 text-amber-900'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            }`}
                          >
                            {pill.status === 'running' ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Check className="h-3 w-3" />
                            )}
                            {pill.summary}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Assistant Text */}
                    {hasContent ? (
                      <MessageContent content={msg.content} />
                    ) : isCurrentStreamingMsg && !hasProposals ? (
                      <div className="flex items-center gap-2 py-1 text-xs text-stone-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-800" />
                        <span>
                          {isLiveThinking ? '正在推演方案...' : '正在查阅你的厨房档案...'}
                        </span>
                      </div>
                    ) : null}

                    {/* Human-in-the-loop Proposal Card */}
                    {hasProposals && msg.toolProposals && (
                      <AiProposalCard
                        messageId={msg.id}
                        proposals={msg.toolProposals}
                        onApplied={handleProposalApplied}
                        onDataMutated={onDataMutated}
                        disabled={isCurrentStreamingMsg}
                      />
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Stream / Network Error Alert */}
          {chatError && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span className="leading-relaxed break-words">{chatError}</span>
              </div>
              <button
                type="button"
                onClick={() => setChatError(null)}
                className="shrink-0 rounded p-0.5 text-rose-500 hover:bg-rose-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Composer Footer */}
        <footer
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`shrink-0 border-t border-stone-200 bg-white px-3.5 pt-2.5 pb-3 transition-colors ${
            isDragOver ? 'bg-amber-50/70' : ''
          }`}
        >
          {/* Helper Hint */}
          {composerHint && !attachedImageDataUrl && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-stone-100 px-2.5 py-1.5 text-[11px] text-stone-600">
              <span>{composerHint}</span>
              <button
                type="button"
                onClick={() => setComposerHint(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Attached Image Preview + Vision Model Suggestion */}
          {(isCompressingImage || attachedImageDataUrl) && (
            <div className="mb-2.5 space-y-2">
              {isCompressingImage ? (
                <div className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-800" />
                  正在压缩图片...
                </div>
              ) : (
                attachedImageDataUrl && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-stone-200 bg-[#FAF8F5] p-2">
                    <button
                      type="button"
                      onClick={() => setLightboxImageUrl(attachedImageDataUrl)}
                      className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white"
                    >
                      <img
                        src={attachedImageDataUrl}
                        alt="待发送截图预览"
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-stone-800">
                        {attachedImageName || '已附加图片'}
                      </p>
                      <p className="tabular-nums text-[10px] text-stone-500">
                        已优化压缩 · 约 {estimateDataUrlKb(attachedImageDataUrl)} KB
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachedImageDataUrl(null);
                        setAttachedImageName('');
                      }}
                      title="移除图片"
                      className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              )}

              {shouldSuggestVisionModel && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-950">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Eye className="h-3.5 w-3.5 shrink-0 text-amber-800" />
                    <span className="truncate">
                      已附加图片，建议切换视觉模型{' '}
                      <strong className="font-mono font-semibold">
                        {aiSettings.visionModel}
                      </strong>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedModel(aiSettings.visionModel);
                      setHasUserPickedModel(true);
                    }}
                    className="shrink-0 rounded-md bg-amber-800 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-amber-900 transition-colors"
                  >
                    立即切换
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Input Box */}
          <div className="flex items-end gap-2 rounded-xl border border-stone-300 bg-[#FAF8F5] px-2.5 py-2 focus-within:border-amber-800/70 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-800/10 transition-all">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileInputChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isStreaming || isCompressingImage}
              title="上传买菜截图或小票照片（也支持直接 Ctrl+V 粘贴）"
              className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 disabled:opacity-40 transition-colors"
            >
              <ImagePlus className="h-4 w-4" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              onPaste={handlePaste}
              placeholder="问今晚吃什么、排未来晚餐，或 Ctrl+V 粘贴买菜截图..."
              className="max-h-36 min-h-[32px] flex-1 resize-none bg-transparent py-1 text-[13px] leading-relaxed text-stone-900 placeholder:text-stone-400 focus:outline-none"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={stopGeneration}
                title="停止生成"
                className="mb-0.5 inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-rose-700 px-2.5 text-xs font-medium text-white hover:bg-rose-800 transition-colors"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>停止</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void sendMessage()}
                disabled={
                  isCompressingImage || (!inputText.trim() && !attachedImageDataUrl)
                }
                title="发送 (Enter)"
                className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone-900 text-white hover:bg-amber-900 disabled:cursor-not-allowed disabled:bg-stone-300 transition-colors"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-stone-400">
            <span>Enter 发送 · Shift+Enter 换行 · 支持粘贴/拖拽截图</span>
            <span className="hidden sm:inline">所有修改均需你确认后生效</span>
          </div>
        </footer>
      </aside>

      {/* Lightbox Image Preview */}
      {lightboxImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/80 p-4"
          onClick={() => setLightboxImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImageUrl(null)}
            aria-label="关闭大图预览"
            className="absolute top-4 right-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxImageUrl}
            alt="图片预览"
            className="max-h-[85vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
