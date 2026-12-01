import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  Flame,
  LogOut,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type {
  AiRelaySettings,
  CookingLog,
  CookingRating,
  KitchenMemory,
  MemoryCategory,
} from '../../shared/types';

export interface MemorySettingsViewProps {
  memories: KitchenMemory[];
  aiSettings: AiRelaySettings;
  cookingLogs: CookingLog[];
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
}

type MemoryTab = 'iron_rule' | 'sauce_guide' | 'profile' | 'cooldown';

interface MemoryFormState {
  id?: string;
  category: MemoryCategory;
  title: string;
  content: string;
  isActive: boolean;
  cooldownDays: string;
  cooldownUntil: string;
}

interface RelayTestResult {
  ok: boolean;
  model?: string;
  latencyMs?: number;
  message: string;
}

const RECOMMENDED_PRESETS = [
  'deepseek-chat',
  'deepseek-reasoner',
  'gemini-2.5-flash',
  'gpt-4o-mini',
  'gpt-4o',
];

function getTodayShanghai(offsetDays = 0): string {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  return new Date(Date.now() + chinaOffsetMs + offsetDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function getCooldownRemainingDays(cooldownUntil: string | null | undefined): number | null {
  if (!cooldownUntil) return null;
  const targetParts = cooldownUntil.slice(0, 10).split('-').map(Number);
  const todayParts = getTodayShanghai().split('-').map(Number);
  if (targetParts.length !== 3 || todayParts.length !== 3) return null;
  const targetMs = Date.UTC(targetParts[0], targetParts[1] - 1, targetParts[2]);
  const todayMs = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]);
  return Math.round((targetMs - todayMs) / 86_400_000);
}

function ratingBadgeMeta(rating: CookingRating): {
  label: string;
  badgeClass: string;
} {
  switch (rating) {
    case 'great':
      return {
        label: '封神常驻',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'ok':
      return {
        label: '还可以',
        badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
      };
    case 'fail':
      return {
        label: '翻车复盘',
        badgeClass: 'bg-red-50 text-red-800 border-red-200',
      };
  }
}

async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      if (data.error) msg = data.error;
      else if (data.message) msg = data.message;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

function createEmptyMemoryForm(defaultTab: MemoryTab): MemoryFormState {
  const category: MemoryCategory =
    defaultTab === 'profile' ? 'preference' : defaultTab;
  return {
    category,
    title: '',
    content: '',
    isActive: true,
    cooldownDays: '14',
    cooldownUntil: getTodayShanghai(14),
  };
}

export const MemorySettingsView: React.FC<MemorySettingsViewProps> = ({
  memories,
  aiSettings,
  cookingLogs,
  onRefresh,
  onLogout,
}) => {
  // Memory Section state
  const [memoryTab, setMemoryTab] = useState<MemoryTab>('iron_rule');
  const [showMemModal, setShowMemModal] = useState(false);
  const [memForm, setMemForm] = useState<MemoryFormState>(() =>
    createEmptyMemoryForm('iron_rule')
  );
  const [memSubmitting, setMemSubmitting] = useState(false);
  const [memError, setMemError] = useState<string | null>(null);
  const [confirmDeleteMemId, setConfirmDeleteMemId] = useState<string | null>(null);
  const [busyMemId, setBusyMemId] = useState<string | null>(null);

  // AI Relay Settings state
  const [baseUrl, setBaseUrl] = useState(aiSettings.baseUrl);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [clearApiKey, setClearApiKey] = useState(false);
  const [defaultModel, setDefaultModel] = useState(aiSettings.defaultModel);
  const [visionModel, setVisionModel] = useState(aiSettings.visionModel);
  const [modelPresets, setModelPresets] = useState<string[]>(aiSettings.modelPresets);
  const [newPresetInput, setNewPresetInput] = useState('');
  const [savingAi, setSavingAi] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [testResult, setTestResult] = useState<RelayTestResult | null>(null);

  // Cooking logs expand
  const [showAllLogs, setShowAllLogs] = useState(false);

  // Export & Logout
  const [exportingKind, setExportingKind] = useState<'markdown' | 'json' | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Global toast
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setBaseUrl(aiSettings.baseUrl);
    setDefaultModel(aiSettings.defaultModel);
    setVisionModel(aiSettings.visionModel);
    setModelPresets(aiSettings.modelPresets);
  }, [aiSettings]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Grouped memories
  const ironRules = useMemo(
    () =>
      memories
        .filter((m) => m.category === 'iron_rule')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [memories]
  );

  const sauceGuides = useMemo(
    () =>
      memories
        .filter((m) => m.category === 'sauce_guide')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [memories]
  );

  const preferences = useMemo(
    () =>
      memories
        .filter((m) => m.category === 'preference')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [memories]
  );

  const taboos = useMemo(
    () =>
      memories
        .filter((m) => m.category === 'taboo')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [memories]
  );

  const cooldowns = useMemo(
    () =>
      memories
        .filter((m) => m.category === 'cooldown')
        .sort((a, b) => (b.cooldownUntil ?? '').localeCompare(a.cooldownUntil ?? '')),
    [memories]
  );

  // Cooking log stats
  const logStats = useMemo(() => {
    let great = 0;
    let ok = 0;
    let fail = 0;
    for (const log of cookingLogs) {
      if (log.rating === 'great') great++;
      else if (log.rating === 'ok') ok++;
      else if (log.rating === 'fail') fail++;
    }
    return { total: cookingLogs.length, great, ok, fail };
  }, [cookingLogs]);

  const visibleLogs = useMemo(
    () => (showAllLogs ? cookingLogs : cookingLogs.slice(0, 8)),
    [cookingLogs, showAllLogs]
  );

  // Memory CRUD handlers
  const openCreateMemoryModal = (overrideCategory?: MemoryCategory) => {
    const base = createEmptyMemoryForm(memoryTab);
    if (overrideCategory) base.category = overrideCategory;
    setMemForm(base);
    setMemError(null);
    setShowMemModal(true);
  };

  const openEditMemoryModal = (mem: KitchenMemory) => {
    const remaining = getCooldownRemainingDays(mem.cooldownUntil);
    setMemForm({
      id: mem.id,
      category: mem.category,
      title: mem.title,
      content: mem.content,
      isActive: mem.isActive,
      cooldownDays: remaining !== null && remaining > 0 ? String(remaining) : '14',
      cooldownUntil: mem.cooldownUntil ?? getTodayShanghai(14),
    });
    setMemError(null);
    setShowMemModal(true);
  };

  const handleToggleMemoryActive = async (mem: KitchenMemory) => {
    setBusyMemId(mem.id);
    try {
      await apiRequest(`/api/memories/${encodeURIComponent(mem.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !mem.isActive }),
      });
      await onRefresh();
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : '更新状态失败',
      });
    } finally {
      setBusyMemId(null);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    setBusyMemId(id);
    try {
      await apiRequest(`/api/memories/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteMemId(null);
      await onRefresh();
      setToast({ type: 'success', text: '已删除厨房记忆条目' });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : '删除失败',
      });
    } finally {
      setBusyMemId(null);
    }
  };

  const handleSubmitMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = memForm.title.trim();
    const content = memForm.content.trim();
    if (!title || !content) {
      setMemError('请填写标题和具体内容');
      return;
    }

    const payload = {
      category: memForm.category,
      title,
      content,
      isActive: memForm.isActive,
      cooldownUntil:
        memForm.category === 'cooldown'
          ? memForm.cooldownUntil.trim() ||
            getTodayShanghai(Math.max(1, Number(memForm.cooldownDays) || 14))
          : null,
    };

    setMemSubmitting(true);
    setMemError(null);
    try {
      if (memForm.id) {
        await apiRequest(`/api/memories/${encodeURIComponent(memForm.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setToast({ type: 'success', text: `已更新「${title}」` });
      } else {
        await apiRequest('/api/memories', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setToast({ type: 'success', text: `已新增记忆「${title}」` });
      }
      setShowMemModal(false);
      await onRefresh();
    } catch (err) {
      setMemError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setMemSubmitting(false);
    }
  };

  // AI Relay Settings handlers
  const handleAddPreset = (presetValue?: string) => {
    const val = (presetValue ?? newPresetInput).trim();
    if (!val) return;
    if (!modelPresets.includes(val)) {
      setModelPresets((prev) => [...prev, val]);
    }
    if (!presetValue) setNewPresetInput('');
  };

  const handleRemovePreset = (preset: string) => {
    setModelPresets((prev) => prev.filter((p) => p !== preset));
  };

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUrl = baseUrl.trim();
    const cleanedDefault = defaultModel.trim();
    const cleanedVision = visionModel.trim();

    if (!cleanedUrl) {
      setToast({ type: 'error', text: '请填写 AI 中转站 Base URL' });
      return;
    }
    if (!cleanedDefault) {
      setToast({ type: 'error', text: '请填写默认对话模型名称' });
      return;
    }

    const mergedPresets = Array.from(
      new Set([
        ...modelPresets.map((p) => p.trim()).filter(Boolean),
        cleanedDefault,
        ...(cleanedVision ? [cleanedVision] : []),
      ])
    );

    const payload: Record<string, unknown> = {
      baseUrl: cleanedUrl,
      defaultModel: cleanedDefault,
      visionModel: cleanedVision || cleanedDefault,
      modelPresets: mergedPresets,
    };

    if (clearApiKey) {
      payload.clearApiKey = true;
      payload.apiKey = '';
    } else if (apiKeyInput.trim()) {
      payload.apiKey = apiKeyInput.trim();
    }

    setSavingAi(true);
    try {
      await apiRequest<AiRelaySettings>('/api/settings/ai', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setApiKeyInput('');
      setClearApiKey(false);
      await onRefresh();
      setToast({ type: 'success', text: 'AI 中转站与模型配置已保存' });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : '保存配置失败',
      });
    } finally {
      setSavingAi(false);
    }
  };

  const handleTestAiConnection = async () => {
    setTestingAi(true);
    setTestResult(null);
    try {
      const payload: Record<string, unknown> = {
        baseUrl: baseUrl.trim() || undefined,
        model: defaultModel.trim() || undefined,
      };
      if (!clearApiKey && apiKeyInput.trim()) {
        payload.apiKey = apiKeyInput.trim();
      }
      const res = await apiRequest<RelayTestResult>('/api/settings/ai/test', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '连通性测试失败，请检查地址与 API Key',
      });
    } finally {
      setTestingAi(false);
    }
  };

  // Export download helper
  const handleDownloadExport = async (kind: 'markdown' | 'json') => {
    setExportingKind(kind);
    try {
      const url = kind === 'markdown' ? '/api/export/markdown' : '/api/export/json';
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) {
        throw new Error(`导出失败 (${res.status})`);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download =
        kind === 'markdown'
          ? 'KITCHEN_MEMORY.md'
          : `eat-kitchen-backup-${getTodayShanghai()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      setToast({
        type: 'success',
        text: kind === 'markdown' ? '已下载 KITCHEN_MEMORY.md' : '已下载完整 JSON 备份',
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : '导出备份失败',
      });
    } finally {
      setExportingKind(null);
    }
  };

  const handleLogoutClick = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  const renderMemoryCardActions = (mem: KitchenMemory) => {
    const isConfirmDelete = confirmDeleteMemId === mem.id;
    const isBusy = busyMemId === mem.id;
    return (
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => handleToggleMemoryActive(mem)}
          className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors ${
            mem.isActive
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              : 'bg-stone-100 text-stone-500 border-stone-200 hover:bg-stone-200'
          }`}
        >
          {mem.isActive ? '生效中' : '已停用'}
        </button>
        <button
          type="button"
          onClick={() => openEditMemoryModal(mem)}
          aria-label={`编辑 ${mem.title}`}
          className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg"
        >
          <Edit3 className="w-3.5 h-3.5" />
        </button>
        {isConfirmDelete ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleDeleteMemory(mem.id)}
              className="px-2 py-0.5 text-[11px] font-medium bg-red-600 text-white rounded-md"
            >
              确认
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteMemId(null)}
              className="px-1 text-[11px] text-stone-500"
            >
              取消
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDeleteMemId(mem.id)}
            aria-label={`删除 ${mem.title}`}
            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  };

  return (
    <section
      aria-labelledby="memory-settings-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8"
    >
      {/* Page Title */}
      <div>
        <p className="text-xs font-medium text-amber-800 tracking-wide mb-1.5">
          个人厨房记忆 · AI 中转站配置 · 做饭复盘 · 数据备份
        </p>
        <h1
          id="memory-settings-heading"
          className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight"
        >
          厨房记忆与系统设置
        </h1>
        <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">
          所有铁律、禁忌、酱料分工和冷却名单都会自动注入 AI 厨房管家的系统上下文，越用越懂你的胃。
        </p>
      </div>

      {/* Global Toast */}
      {toast && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-current opacity-60 hover:opacity-100"
            aria-label="关闭提示"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SECTION A: Personal Kitchen Memory Management */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-stone-200">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-stone-900">
              A. 个人厨房记忆管理
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              共 {memories.length} 条记忆（{memories.filter((m) => m.isActive).length} 条生效中），实时同步至 AI 助手与导出文档。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <div
              role="tablist"
              aria-label="厨房记忆分类"
              className="flex items-center gap-1 p-1 bg-stone-100 rounded-xl overflow-x-auto max-w-full"
            >
              {[
                { id: 'iron_rule' as const, label: `防翻车铁律 (${ironRules.length})` },
                { id: 'sauce_guide' as const, label: `酱料分工 (${sauceGuides.length})` },
                {
                  id: 'profile' as const,
                  label: `偏爱与红黑榜 (${preferences.length + taboos.length})`,
                },
                { id: 'cooldown' as const, label: `吃腻冷却 (${cooldowns.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={memoryTab === tab.id}
                  onClick={() => setMemoryTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    memoryTab === tab.id
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => openCreateMemoryModal()}
              className="px-3.5 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新增记忆</span>
            </button>
          </div>
        </div>

        {/* Tab 1: Iron Rules */}
        {memoryTab === 'iron_rule' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ironRules.length === 0 ? (
              <p className="text-xs text-stone-500 col-span-full py-6 text-center">
                暂无防翻车铁律，点击右上角「新增记忆」记录你的实战经验。
              </p>
            ) : (
              ironRules.map((rule, idx) => (
                <article
                  key={rule.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                    rule.isActive
                      ? 'bg-stone-50/80 border-stone-200'
                      : 'bg-stone-50/40 border-stone-200/60 opacity-65'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-800 tabular-nums flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        铁律 {String(idx + 1).padStart(2, '0')}
                      </span>
                      {renderMemoryCardActions(rule)}
                    </div>
                    <h3 className="text-sm font-bold text-stone-900">{rule.title}</h3>
                    <p className="text-xs text-stone-600 leading-relaxed">{rule.content}</p>
                  </div>
                </article>
              ))
            )}
          </div>
        )}

        {/* Tab 2: Sauce Guide */}
        {memoryTab === 'sauce_guide' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {sauceGuides.length === 0 ? (
              <p className="text-xs text-stone-500 col-span-full py-6 text-center">
                暂无酱料分工记录。
              </p>
            ) : (
              sauceGuides.map((sauce) => (
                <article
                  key={sauce.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                    sauce.isActive
                      ? 'bg-amber-50/40 border-amber-200/80'
                      : 'bg-stone-50/40 border-stone-200/60 opacity-65'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-amber-900 flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5" />
                        酱料分工
                      </span>
                      {renderMemoryCardActions(sauce)}
                    </div>
                    <h3 className="text-sm font-bold text-stone-900">{sauce.title}</h3>
                    <p className="text-xs text-stone-700 bg-white border border-amber-200/60 rounded-lg p-3 leading-relaxed">
                      {sauce.content}
                    </p>
                  </div>
                </article>
              ))
            )}
          </div>
        )}

        {/* Tab 3: Preferences & Taboos */}
        {memoryTab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Preferences */}
            <div className="bg-emerald-50/35 border border-emerald-200/80 rounded-xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <ShieldCheck className="w-4 h-4" />
                  <span>偏爱风味与主食红榜 ({preferences.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateMemoryModal('preference')}
                  className="px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg"
                >
                  + 添加偏爱
                </button>
              </div>
              {preferences.length === 0 ? (
                <p className="text-xs text-stone-500">暂无偏爱记录。</p>
              ) : (
                <div className="space-y-2">
                  {preferences.map((item) => (
                    <div
                      key={item.id}
                      className={`bg-white border border-emerald-200/70 rounded-xl p-3 space-y-1 ${
                        item.isActive ? '' : 'opacity-60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-stone-900">{item.title}</span>
                        {renderMemoryCardActions(item)}
                      </div>
                      <p className="text-xs text-stone-600 leading-relaxed">{item.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Taboos */}
            <div className="bg-red-50/35 border border-red-200/80 rounded-xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-red-900">
                  <Ban className="w-4 h-4" />
                  <span>绝对禁忌黑榜 ({taboos.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateMemoryModal('taboo')}
                  className="px-2.5 py-1 text-[11px] font-medium text-red-900 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                >
                  + 添加禁忌
                </button>
              </div>
              {taboos.length === 0 ? (
                <p className="text-xs text-stone-500">暂无禁忌记录。</p>
              ) : (
                <div className="space-y-2">
                  {taboos.map((item) => (
                    <div
                      key={item.id}
                      className={`bg-white border border-red-200/70 rounded-xl p-3 space-y-1 ${
                        item.isActive ? '' : 'opacity-60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-stone-900">{item.title}</span>
                        {renderMemoryCardActions(item)}
                      </div>
                      <p className="text-xs text-stone-600 leading-relaxed">{item.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Cooldown List */}
        {memoryTab === 'cooldown' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cooldowns.length === 0 ? (
              <p className="text-xs text-stone-500 col-span-full py-6 text-center">
                暂无吃腻冷却菜品。如果某道菜最近吃腻了，可以加入冷却名单（如 14 天内不推荐）。
              </p>
            ) : (
              cooldowns.map((item) => {
                const remain = getCooldownRemainingDays(item.cooldownUntil);
                const expired = remain !== null && remain < 0;
                return (
                  <article
                    key={item.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                      item.isActive && !expired
                        ? 'bg-amber-50/40 border-amber-200'
                        : 'bg-stone-50/60 border-stone-200 opacity-70'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border tabular-nums flex items-center gap-1 ${
                            expired
                              ? 'bg-stone-100 text-stone-600 border-stone-200'
                              : 'bg-amber-100 text-amber-900 border-amber-300'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {remain === null
                            ? '长期冷却'
                            : expired
                              ? '冷却已结束'
                              : remain === 0
                                ? '今日解除冷却'
                                : `冷却剩 ${remain} 天`}
                        </span>
                        {renderMemoryCardActions(item)}
                      </div>
                      <h3 className="text-sm font-bold text-stone-900">{item.title}</h3>
                      <p className="text-xs text-stone-600 leading-relaxed">{item.content}</p>
                      {item.cooldownUntil && (
                        <p className="text-[11px] text-stone-500 tabular-nums">
                          冷却截止：{item.cooldownUntil}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* SECTION B: AI Relay & Multi-Model Config */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200">
          <div>
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-amber-800" />
              <h2 className="text-lg sm:text-xl font-bold text-stone-900">
                B. AI 中转站与多模型配置
              </h2>
            </div>
            <p className="text-xs text-stone-500 mt-1">
              兼容 OpenAI 协议中转站，支持在同一渠道内自由切换 DeepSeek / Gemini / GPT 模型（支持识图入库）。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              className={`text-xs font-medium px-2.5 py-1 rounded-lg border ${
                aiSettings.hasApiKey
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-900 border-amber-200'
              }`}
            >
              {aiSettings.hasApiKey
                ? `Key 已配置 (${aiSettings.maskedApiKey})`
                : '尚未配置 API Key'}
            </span>
            <span className="text-xs text-stone-500 bg-stone-100 px-2.5 py-1 rounded-lg">
              来源：{aiSettings.source === 'db' ? '数据库自定义' : '环境变量默认'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveAiSettings} className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                中转站 Base URL *
              </label>
              <input
                type="url"
                required
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.openai.com/v1"
                className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl font-mono focus:outline-none focus:border-stone-500"
              />
              <p className="text-[11px] text-stone-400 mt-1">
                通常以 <code>/v1</code> 结尾，后端会自动拼接 <code>/chat/completions</code>。
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                API Key
              </label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  disabled={clearApiKey}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    aiSettings.hasApiKey
                      ? `已保存 (${aiSettings.maskedApiKey})，留空则保持不变`
                      : '请输入中转站 API Key (sk-...)'
                  }
                  className="w-full pl-3 pr-10 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl font-mono disabled:opacity-50 focus:outline-none focus:border-stone-500"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700"
                  aria-label={showApiKey ? '隐藏 API Key' : '显示 API Key'}
                >
                  {showApiKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {aiSettings.hasApiKey && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-600 mt-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearApiKey}
                    onChange={(e) => {
                      setClearApiKey(e.target.checked);
                      if (e.target.checked) setApiKeyInput('');
                    }}
                    className="rounded border-stone-300 text-red-600"
                  />
                  <span>清空已保存的数据库 API Key（回退至环境变量或未配置）</span>
                </label>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-stone-700 mb-1">
                默认对话模型 (defaultModel) *
              </label>
              <div className="flex gap-2 min-w-0">
                <input
                  type="text"
                  required
                  value={defaultModel}
                  onChange={(e) => setDefaultModel(e.target.value)}
                  placeholder="deepseek-chat"
                  className="flex-1 min-w-0 px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl font-mono focus:outline-none focus:border-stone-500"
                />
                {modelPresets.length > 0 && (
                  <select
                    aria-label="从预设选择默认模型"
                    value={modelPresets.includes(defaultModel) ? defaultModel : ''}
                    onChange={(e) => e.target.value && setDefaultModel(e.target.value)}
                    className="w-28 sm:w-36 shrink-0 px-2 py-2 text-xs bg-stone-100 border border-stone-200 rounded-xl text-stone-700 truncate"
                  >
                    <option value="">快捷选</option>
                    {modelPresets.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-medium text-stone-700 mb-1">
                识图入库模型 (visionModel)
              </label>
              <div className="flex gap-2 min-w-0">
                <input
                  type="text"
                  value={visionModel}
                  onChange={(e) => setVisionModel(e.target.value)}
                  placeholder="gemini-2.5-flash"
                  className="flex-1 min-w-0 px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl font-mono focus:outline-none focus:border-stone-500"
                />
                {modelPresets.length > 0 && (
                  <select
                    aria-label="从预设选择识图模型"
                    value={modelPresets.includes(visionModel) ? visionModel : ''}
                    onChange={(e) => e.target.value && setVisionModel(e.target.value)}
                    className="w-28 sm:w-36 shrink-0 px-2 py-2 text-xs bg-stone-100 border border-stone-200 rounded-xl text-stone-700 truncate"
                  >
                    <option value="">快捷选</option>
                    {modelPresets.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-[11px] text-stone-400 mt-1">
                在 AI 抽屉里发送盒马/小票截图时，会自动切换或推荐使用该多模态模型。
              </p>
            </div>
          </div>

          {/* Model Presets Editor */}
          <div className="bg-stone-50 border border-stone-200/80 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-stone-800">
                常用模型预设列表（AI 抽屉顶部下拉框可一键切换）
              </span>
              <span className="text-[11px] text-stone-500 tabular-nums">
                {modelPresets.length} 个模型
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {modelPresets.map((preset) => (
                <span
                  key={preset}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-white border border-stone-200 rounded-lg text-stone-800"
                >
                  <span>{preset}</span>
                  {preset === defaultModel && (
                    <span className="text-[10px] font-sans px-1.5 py-0.2 bg-stone-900 text-white rounded">
                      默认
                    </span>
                  )}
                  {preset === visionModel && (
                    <span className="text-[10px] font-sans px-1.5 py-0.2 bg-amber-100 text-amber-900 rounded">
                      识图
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemovePreset(preset)}
                    aria-label={`移除模型 ${preset}`}
                    className="text-stone-400 hover:text-red-600 ml-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 min-w-0">
              <input
                type="text"
                value={newPresetInput}
                onChange={(e) => setNewPresetInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPreset();
                  }
                }}
                placeholder="输入自定义模型 ID，例如：claude-3-7-sonnet / qwen-max"
                className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg font-mono focus:outline-none focus:border-stone-500"
              />
              <button
                type="button"
                onClick={() => handleAddPreset()}
                className="px-3.5 py-1.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:bg-stone-100 rounded-lg whitespace-nowrap"
              >
                + 添加预设
              </button>
            </div>

            {/* Quick suggestions for models not yet added */}
            {RECOMMENDED_PRESETS.some((p) => !modelPresets.includes(p)) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-stone-500">常用渠道模型：</span>
                {RECOMMENDED_PRESETS.filter((p) => !modelPresets.includes(p)).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleAddPreset(p)}
                    className="px-2 py-0.5 text-[11px] font-mono text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md"
                  >
                    + {p}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Test Result Banner */}
          {testResult && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {testResult.ok ? '中转站连通性测试通过' : '中转站连接失败'}
                  {testResult.latencyMs !== undefined && (
                    <span className="ml-2 font-mono tabular-nums">
                      延迟 {testResult.latencyMs} ms
                    </span>
                  )}
                  {testResult.model && (
                    <span className="ml-2 font-mono opacity-80">
                      ({testResult.model})
                    </span>
                  )}
                </div>
                <p className="opacity-90 leading-relaxed">{testResult.message}</p>
              </div>
            </div>
          )}

          {/* Save & Test Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={savingAi}
              className="px-5 py-2.5 text-xs sm:text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-50 rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{savingAi ? '保存中...' : '保存配置'}</span>
            </button>

            <button
              type="button"
              disabled={testingAi}
              onClick={handleTestAiConnection}
              className="px-4 py-2.5 text-xs sm:text-sm font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 disabled:opacity-50 border border-amber-200 rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <Wifi className="w-4 h-4" />
              <span>{testingAi ? '正在测试连通性...' : '测试中转站连通性'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* SECTION C: Recent Cooking Logs & Lightweight Stats */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-stone-900">
              C. 近期做饭复盘记录与统计
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              每次在「今日实操」完成打卡后自动沉淀，用于追踪菜品口碑与防翻车经验。
            </p>
          </div>

          <div className="grid grid-cols-4 gap-3 bg-stone-50 border border-stone-200 rounded-xl px-4 py-2.5 text-center shrink-0">
            <div>
              <div className="text-[11px] text-stone-500">累计打卡</div>
              <div className="text-base font-bold text-stone-900 tabular-nums">
                {logStats.total}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-emerald-700">封神常驻</div>
              <div className="text-base font-bold text-emerald-700 tabular-nums">
                {logStats.great}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-600">还可以</div>
              <div className="text-base font-bold text-stone-800 tabular-nums">
                {logStats.ok}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-red-700">翻车复盘</div>
              <div className="text-base font-bold text-red-700 tabular-nums">
                {logStats.fail}
              </div>
            </div>
          </div>
        </div>

        {cookingLogs.length === 0 ? (
          <div className="text-center py-8 text-xs text-stone-500 space-y-1">
            <Sparkles className="w-5 h-5 mx-auto text-stone-400" />
            <p>还没有做饭打卡记录。今晚做完饭去「今日实操」点一次「做完打卡」吧！</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {visibleLogs.map((log) => {
                const badge = ratingBadgeMeta(log.rating);
                return (
                  <article
                    key={log.id}
                    className="bg-stone-50/70 border border-stone-200/80 rounded-xl p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-stone-900">
                          {log.recipeTitle}
                        </h3>
                        <p className="text-[11px] text-stone-500 tabular-nums mt-0.5">
                          {log.cookedAt.slice(0, 10)}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md border shrink-0 ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    {log.notes && (
                      <p className="text-xs text-stone-700 leading-relaxed">{log.notes}</p>
                    )}

                    {log.consumedItems && log.consumedItems.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {log.consumedItems.map((ci, idx) => (
                          <span
                            key={`${log.id}-ci-${idx}`}
                            className="text-[11px] text-stone-600 bg-white border border-stone-200 px-2 py-0.5 rounded-md tabular-nums"
                          >
                            消耗：{ci.name}
                            {ci.deltaQuantity ? ` -${ci.deltaQuantity}` : ''}
                            {ci.newStockStatus ? ` → ${ci.newStockStatus}` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {cookingLogs.length > 8 && (
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setShowAllLogs((v) => !v)}
                  className="text-xs font-medium text-stone-700 hover:text-stone-900 underline"
                >
                  {showAllLogs
                    ? '收起较早记录'
                    : `展开全部 ${cookingLogs.length} 条记录`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION D: Data Backup & Account */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <h2 className="text-lg font-bold text-stone-900">D. 数据备份与账号安全</h2>
          <p className="text-xs text-stone-500 mt-1 leading-relaxed">
            随时将当前实时数据库导出为可读的 Markdown 厨房档案（KITCHEN_MEMORY.md）或完整 JSON 快照，数据永远掌握在自己手中。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={exportingKind !== null}
            onClick={() => handleDownloadExport('markdown')}
            className="px-4 py-2 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 disabled:opacity-50 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>
              {exportingKind === 'markdown' ? '导出中...' : '导出 KITCHEN_MEMORY.md'}
            </span>
            <Download className="w-3 h-3 opacity-60" />
          </button>

          <button
            type="button"
            disabled={exportingKind !== null}
            onClick={() => handleDownloadExport('json')}
            className="px-4 py-2 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 disabled:opacity-50 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>{exportingKind === 'json' ? '导出中...' : '导出 JSON 完整备份'}</span>
            <Download className="w-3 h-3 opacity-60" />
          </button>

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogoutClick}
            className="px-4 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-50 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{loggingOut ? '正在退出...' : '退出登录'}</span>
          </button>
        </div>
      </div>

      {/* Modal: Add / Edit Kitchen Memory */}
      {showMemModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !memSubmitting && setShowMemModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="memory-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-stone-200 rounded-2xl shadow-xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="memory-modal-title" className="text-lg font-bold text-stone-900">
                {memForm.id ? '编辑厨房记忆' : '新增厨房记忆'}
              </h2>
              <button
                type="button"
                onClick={() => setShowMemModal(false)}
                className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg"
                aria-label="关闭弹窗"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitMemory} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  记忆类别
                </label>
                <select
                  value={memForm.category}
                  onChange={(e) =>
                    setMemForm({
                      ...memForm,
                      category: e.target.value as MemoryCategory,
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                >
                  <option value="iron_rule">防翻车铁律 (iron_rule)</option>
                  <option value="sauce_guide">酱料分工 (sauce_guide)</option>
                  <option value="preference">口味偏爱红榜 (preference)</option>
                  <option value="taboo">绝对禁忌黑榜 (taboo)</option>
                  <option value="cooldown">吃腻冷却名单 (cooldown)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  标题 *
                </label>
                <input
                  type="text"
                  required
                  value={memForm.title}
                  onChange={(e) => setMemForm({ ...memForm, title: e.target.value })}
                  placeholder={
                    memForm.category === 'cooldown'
                      ? '例如：土豆烧肉 / 辣椒炒肉'
                      : '例如：炒饭必须用冷藏隔夜饭且单蛋控湿'
                  }
                  className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  详细说明 *
                </label>
                <textarea
                  rows={4}
                  required
                  value={memForm.content}
                  onChange={(e) => setMemForm({ ...memForm, content: e.target.value })}
                  placeholder="写下具体规则、原因或避坑方法，AI 排菜和写步骤时会严格遵守..."
                  className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                />
              </div>

              {memForm.category === 'cooldown' && (
                <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
                  <label className="block text-xs font-semibold text-amber-950">
                    冷却天数与截止日期
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[7, 14, 21, 30].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() =>
                          setMemForm({
                            ...memForm,
                            cooldownDays: String(days),
                            cooldownUntil: getTodayShanghai(days),
                          })
                        }
                        className={`px-2.5 py-1 text-xs font-medium rounded-lg border tabular-nums transition-colors ${
                          memForm.cooldownDays === String(days)
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-white text-stone-700 border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        冷却 {days} 天
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="block text-[11px] text-stone-600 mb-1">
                        自定义天数
                      </span>
                      <input
                        type="number"
                        min="1"
                        max="365"
                        value={memForm.cooldownDays}
                        onChange={(e) => {
                          const d = Math.max(1, Number(e.target.value) || 1);
                          setMemForm({
                            ...memForm,
                            cooldownDays: e.target.value,
                            cooldownUntil: getTodayShanghai(d),
                          });
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-200 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-stone-600 mb-1">
                        冷却截止日期
                      </span>
                      <input
                        type="date"
                        value={memForm.cooldownUntil}
                        onChange={(e) =>
                          setMemForm({ ...memForm, cooldownUntil: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-200 rounded-lg tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memForm.isActive}
                  onChange={(e) =>
                    setMemForm({ ...memForm, isActive: e.target.checked })
                  }
                  className="rounded border-stone-300 text-stone-900"
                />
                <span>立即生效（同步给 AI 厨房管家）</span>
              </label>

              {memError && (
                <p role="alert" className="text-xs text-red-600">
                  {memError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  disabled={memSubmitting}
                  onClick={() => setShowMemModal(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-xl"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={memSubmitting}
                  className="px-5 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-50 rounded-xl"
                >
                  {memSubmitting ? '保存中...' : memForm.id ? '保存修改' : '确认保存'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
