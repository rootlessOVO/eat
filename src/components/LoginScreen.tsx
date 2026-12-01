import React, { useState } from 'react';
import { Eye, EyeOff, Lock, UtensilsCrossed, Loader2, AlertCircle } from 'lucide-react';
import { ApiError, login } from '../api/client';

export interface LoginScreenProps {
  onLoginSuccess: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    if (!trimmed) {
      setError('请输入访问密码');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await login(trimmed);
      if (res.authenticated) {
        onLoginSuccess();
      } else {
        setError('登录未成功，请确认密码后重试');
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('登录失败，请检查网络连接');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900 flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-stone-900 text-amber-300 shadow-sm mb-4">
            <UtensilsCrossed className="w-7 h-7" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900 font-serif-display">
            一味独食
          </h1>
          <p className="text-sm text-stone-500 mt-2">
            个人独居一人食 · 中式日常厨房与 AI 管家
          </p>
        </div>

        {/* Password Card */}
        <div className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs">
          <div className="mb-6">
            <h2 className="text-lg font-bold text-stone-900">私密厨房入口</h2>
            <p className="text-xs text-stone-500 mt-1 leading-relaxed">
              输入你的个人访问密码，同步 D1 云端食谱、冰箱库存、饮食排期与厨房记忆。
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="kitchen-password"
                className="block text-xs font-semibold text-stone-700 mb-1.5"
              >
                访问密码
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="kitchen-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  autoComplete="current-password"
                  autoFocus
                  placeholder="请输入访问密码"
                  disabled={submitting}
                  className="w-full pl-10 pr-11 py-3 text-sm bg-stone-50 border border-stone-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-700 rounded-lg transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在验证进入厨房...</span>
                </>
              ) : (
                <span>进入我的厨房</span>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-stone-400 mt-6">
          登录状态将通过安全 Cookie 自动保持 30 天
        </p>
      </div>
    </div>
  );
};
