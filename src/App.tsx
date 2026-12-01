import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Flame,
  Refrigerator,
  BookOpen,
  CalendarDays,
  Settings2,
  Sparkles,
  RefreshCw,
  AlertCircle,
  UtensilsCrossed,
} from 'lucide-react';
import {
  ApiError,
  type BootstrapResponse,
  fetchBootstrap,
  getAuthMe,
  getDaysLeftUntilExpiry,
  getShanghaiTodayDate,
  logout,
  onUnauthorized,
} from './api/client';
import { LoginScreen } from './components/LoginScreen';
import { TodayCookView } from './components/TodayCookView';
import { MealPlanView } from './components/MealPlanView';
import { FridgeShoppingView } from './components/FridgeShoppingView';
import { RecipeLibraryView } from './components/RecipeLibraryView';
import { MemorySettingsView } from './components/MemorySettingsView';
import { AiKitchenDrawer } from './components/AiKitchenDrawer';

type ActiveView = 'today' | 'fridge' | 'recipes' | 'plan' | 'memory';
type AuthStatus = 'checking' | 'unauthenticated' | 'authenticated';

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'today', label: '今日实操', shortLabel: '今日', icon: Flame },
  { id: 'fridge', label: '冰箱与买菜', shortLabel: '冰箱', icon: Refrigerator },
  { id: 'recipes', label: '食谱库', shortLabel: '食谱', icon: BookOpen },
  { id: 'plan', label: '饮食排期', shortLabel: '排期', icon: CalendarDays },
  { id: 'memory', label: '记忆与设置', shortLabel: '设置', icon: Settings2 },
];

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus>('checking');
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>('today');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);

  // AI Drawer state
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState<boolean>(false);
  const [aiPrefillPrompt, setAiPrefillPrompt] = useState<string | null>(null);

  const loadBootstrap = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadingData(true);
    }
    setLoadError(null);
    try {
      const result = await fetchBootstrap();
      setData(result);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthStatus('unauthenticated');
        setData(null);
        return;
      }
      setLoadError(
        err instanceof ApiError ? err.message : '加载厨房数据失败，请点击重试'
      );
    } finally {
      if (!silent) {
        setLoadingData(false);
      }
    }
  }, []);

  // Listen for global 401 responses
  useEffect(() => {
    return onUnauthorized(() => {
      setAuthStatus('unauthenticated');
      setData(null);
      setIsAiDrawerOpen(false);
    });
  }, []);

  // Initial auth check on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getAuthMe();
        if (cancelled) return;
        const needsLogin = !res.authenticated && res.authRequired !== false;
        if (needsLogin) {
          setAuthStatus('unauthenticated');
        } else {
          setAuthStatus('authenticated');
          await loadBootstrap(false);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setAuthStatus('unauthenticated');
        } else {
          // Network or server error during auth check: show authenticated shell with retry banner
          setAuthStatus('authenticated');
          setLoadError(
            err instanceof ApiError ? err.message : '无法连接厨房服务，请稍后重试'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadBootstrap]);

  const handleLoginSuccess = useCallback(async () => {
    setAuthStatus('authenticated');
    await loadBootstrap(false);
  }, [loadBootstrap]);

  const handleLogout = useCallback(async () => {
    try {
      await logout();
    } catch {
      // ignore logout error and clear local state anyway
    }
    setIsAiDrawerOpen(false);
    setData(null);
    setAuthStatus('unauthenticated');
  }, []);

  const handleRefresh = useCallback(async () => {
    await loadBootstrap(true);
  }, [loadBootstrap]);

  const handleAskAi = useCallback((prompt: string) => {
    setAiPrefillPrompt(prompt);
    setIsAiDrawerOpen(true);
  }, []);

  const handleClearPrefill = useCallback(() => {
    setAiPrefillPrompt(null);
  }, []);

  const handleCookNow = useCallback((recipeId: string) => {
    setSelectedRecipeId(recipeId);
    setActiveView('today');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Compute badges for nav bar
  const shoppingCount = useMemo(() => {
    if (!data) return 0;
    return data.inventory.filter((item) => item.onShoppingList).length;
  }, [data]);

  const expiringCount = useMemo(() => {
    if (!data) return 0;
    const todayStr = getShanghaiTodayDate();
    return data.inventory.filter((item) => {
      if (!item.inStock || item.category !== 'fresh') return false;
      const daysLeft = getDaysLeftUntilExpiry(
        item.purchasedAt,
        item.shelfLifeDays,
        todayStr
      );
      return daysLeft !== null && daysLeft <= 2;
    }).length;
  }, [data]);

  // Effective active recipe ID for AI context
  const resolvedActiveRecipeId = useMemo(() => {
    if (!data) return null;
    if (selectedRecipeId && data.recipes.some((r) => r.id === selectedRecipeId)) {
      return selectedRecipeId;
    }
    const todayStr = getShanghaiTodayDate();
    const todayPlan =
      data.mealPlans.find((p) => p.planDate === todayStr && p.mealType === 'dinner') ??
      data.mealPlans.find((p) => p.planDate === todayStr);
    if (todayPlan?.mode === 'cook' && todayPlan.recipeId) {
      return todayPlan.recipeId;
    }
    const featured = data.recipes.find((r) => r.isFeaturedTonight && !r.isArchived);
    return featured?.id ?? data.recipes[0]?.id ?? null;
  }, [data, selectedRecipeId]);

  // 1. Auth Checking Splash
  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-900 flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl bg-stone-900 text-amber-300 flex items-center justify-center mb-4 shadow-sm animate-pulse">
          <UtensilsCrossed className="w-6 h-6" />
        </div>
        <p className="text-sm font-medium text-stone-600">正在打开一味独食厨房...</p>
      </div>
    );
  }

  // 2. Login Screen
  if (authStatus === 'unauthenticated') {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  // 3. Authenticated Main Application Shell
  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-stone-900">
      {/* Top Sticky Header (Desktop + Mobile Brand/AI Bar) */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-sm border-b border-stone-200">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 px-4 sm:px-6 h-14 sm:h-16">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => {
              setActiveView('today');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 text-left shrink-0 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-xl bg-stone-900 text-amber-300 flex items-center justify-center">
              <UtensilsCrossed className="w-4 h-4" />
            </span>
            <div className="leading-tight">
              <div className="text-base sm:text-lg font-bold tracking-tight text-stone-900 font-serif-display">
                一味独食
              </div>
              <div className="hidden sm:block text-[10px] text-stone-500">
                一人食中式厨房管家
              </div>
            </div>
          </button>

          {/* Desktop 5-Tab Navigation */}
          <nav
            aria-label="主导航"
            className="hidden md:flex items-center gap-1 bg-stone-200/60 p-1 rounded-xl"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`relative px-3.5 py-2 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-white text-stone-900 shadow-2xs font-semibold'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${
                      isActive ? 'text-amber-800' : 'text-stone-500'
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.id === 'fridge' && shoppingCount > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-800 text-white tabular-nums">
                      {shoppingCount}
                    </span>
                  )}
                  {item.id === 'today' && expiringCount > 0 && (
                    <span
                      title={`${expiringCount}项食材临期`}
                      className="w-1.5 h-1.5 rounded-full bg-amber-600"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Action: Prominent AI Kitchen Assistant Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsAiDrawerOpen(true)}
              className="px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 active:scale-[0.98] rounded-xl transition-all inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>AI 厨房管家</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area (extra bottom padding on mobile for bottom nav) */}
      <main className="flex-1 pb-20 md:pb-8">
        {/* Error Retry Banner */}
        {loadError && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5">
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs text-rose-900">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadBootstrap(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-rose-900 bg-white border border-rose-200 hover:bg-rose-100 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重新加载</span>
              </button>
            </div>
          </div>
        )}

        {/* Loading Skeleton */}
        {loadingData && !data ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6 animate-pulse">
            <div className="space-y-3">
              <div className="h-5 w-40 bg-stone-200 rounded-full" />
              <div className="h-9 w-2/3 max-w-md bg-stone-200 rounded-xl" />
              <div className="h-4 w-1/2 max-w-sm bg-stone-200/80 rounded-lg" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 h-[420px] bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                <div className="h-48 bg-stone-200/80 rounded-xl" />
                <div className="h-16 bg-stone-100 rounded-xl" />
                <div className="h-24 bg-stone-100 rounded-xl" />
              </div>
              <div className="lg:col-span-7 h-[420px] bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <div className="h-8 w-56 bg-stone-200/80 rounded-lg" />
                <div className="h-20 bg-stone-100 rounded-xl" />
                <div className="h-20 bg-stone-100 rounded-xl" />
                <div className="h-20 bg-stone-100 rounded-xl" />
              </div>
            </div>
          </div>
        ) : data ? (
          <>
            {activeView === 'today' && (
              <TodayCookView
                recipes={data.recipes}
                inventory={data.inventory}
                equipment={data.equipment}
                mealPlans={data.mealPlans}
                selectedRecipeId={selectedRecipeId}
                onSelectRecipe={setSelectedRecipeId}
                onRefresh={handleRefresh}
                onAskAi={handleAskAi}
                onNavigate={(view) => {
                  setActiveView(view);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {activeView === 'fridge' && (
              <FridgeShoppingView
                inventory={data.inventory}
                equipment={data.equipment}
                mealPlans={data.mealPlans}
                recipes={data.recipes}
                onRefresh={handleRefresh}
                onAskAi={handleAskAi}
              />
            )}

            {activeView === 'recipes' && (
              <RecipeLibraryView
                recipes={data.recipes}
                inventory={data.inventory}
                equipment={data.equipment}
                onRefresh={handleRefresh}
                onCookNow={handleCookNow}
                onAskAi={handleAskAi}
              />
            )}

            {activeView === 'plan' && (
              <MealPlanView
                mealPlans={data.mealPlans}
                recipes={data.recipes}
                inventory={data.inventory}
                onRefresh={handleRefresh}
                onCookNow={handleCookNow}
                onAskAi={handleAskAi}
                onOpenFridge={() => {
                  setActiveView('fridge');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {activeView === 'memory' && (
              <MemorySettingsView
                memories={data.memories}
                aiSettings={data.aiSettings}
                cookingLogs={data.cookingLogs}
                onRefresh={handleRefresh}
                onLogout={handleLogout}
              />
            )}
          </>
        ) : null}
      </main>

      {/* Subtle Desktop Footer */}
      <footer className="hidden md:block border-t border-stone-200 py-5 px-6 text-xs text-stone-400">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <span>一味独食 · 个人独居一人食云端厨房系统（Cloudflare Workers + D1）</span>
          <span>数据实时同步 · 支持自定义中转站多模型 AI 管家</span>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        aria-label="移动端底部导航"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-md border-t border-stone-200 safe-pb"
      >
        <div className="grid grid-cols-5 h-14">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  isActive ? 'text-amber-900 font-semibold' : 'text-stone-500'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.id === 'fridge' && shoppingCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold bg-amber-800 text-white flex items-center justify-center tabular-nums">
                      {shoppingCount}
                    </span>
                  )}
                  {item.id === 'today' && expiringCount > 0 && (
                    <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-600 ring-2 ring-[#FAF8F5]" />
                  )}
                </div>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* AI Kitchen Assistant Slide-over Drawer */}
      {data && (
        <AiKitchenDrawer
          isOpen={isAiDrawerOpen}
          onClose={() => setIsAiDrawerOpen(false)}
          aiSettings={data.aiSettings}
          activeView={activeView}
          activeRecipeId={resolvedActiveRecipeId}
          prefillPrompt={aiPrefillPrompt}
          onClearPrefill={handleClearPrefill}
          onDataMutated={handleRefresh}
        />
      )}
    </div>
  );
}
