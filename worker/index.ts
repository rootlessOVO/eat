import { Hono } from 'hono';
import type { HealthResponse } from '../shared/types';
import { authMiddleware, createAuthRoutes } from './auth';
import { ensureDatabaseReady } from './db/seed';
import type { HonoAppEnv } from './env';
import { createAiRoutes } from './routes/ai';
import { createBootstrapRoutes, createExportRoutes } from './routes/bootstrap';
import { createCookingLogsRoutes } from './routes/cookingLogs';
import { createEquipmentRoutes } from './routes/equipment';
import { createInventoryRoutes } from './routes/inventory';
import { createMealPlansRoutes } from './routes/mealPlans';
import { createMemoriesRoutes } from './routes/memories';
import { createRecipesRoutes } from './routes/recipes';
import { createSettingsRoutes } from './routes/settings';

export function createApp(): Hono<HonoAppEnv> {
  const app = new Hono<HonoAppEnv>();

  // Ensure D1 schema and initial personal kitchen seed are ready on API requests
  app.use('/api/*', async (c, next) => {
    await ensureDatabaseReady(c.env.DB);
    return next();
  });

  // Public health check endpoint
  app.get('/api/health', async (c) => {
    try {
      await c.env.DB.prepare('SELECT 1 AS ok').first();
      const response: HealthResponse = {
        ok: true,
        service: 'eat-kitchen',
        timestamp: new Date().toISOString(),
        database: 'ok',
      };
      return c.json(response);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'health_check_failed',
          message: err instanceof Error ? err.message : String(err),
        })
      );
      const response: HealthResponse = {
        ok: false,
        service: 'eat-kitchen',
        timestamp: new Date().toISOString(),
        database: 'error',
      };
      return c.json(response, 503);
    }
  });

  // Single-user authentication endpoints (/api/auth/login, /logout, /me)
  app.route('/api/auth', createAuthRoutes());

  // Protect all remaining /api/* endpoints
  app.use('/api/*', authMiddleware);

  // Domain CRUD & utility routes
  app.route('/api/bootstrap', createBootstrapRoutes());
  app.route('/api/export', createExportRoutes());
  app.route('/api/memories', createMemoriesRoutes());
  app.route('/api/equipment', createEquipmentRoutes());
  app.route('/api/inventory', createInventoryRoutes());
  app.route('/api/recipes', createRecipesRoutes());
  app.route('/api/meal-plans', createMealPlansRoutes());
  app.route('/api/cooking-logs', createCookingLogsRoutes());
  app.route('/api/settings', createSettingsRoutes());
  app.route('/api/ai', createAiRoutes());

  app.notFound((c) => {
    if (c.req.path.startsWith('/api/')) {
      return c.json(
        { error: `接口不存在：${c.req.method} ${c.req.path}`, code: 'NOT_FOUND' },
        404
      );
    }
    return c.text('Not Found', 404);
  });

  app.onError((err, c) => {
    console.error(
      JSON.stringify({
        event: 'unhandled_worker_error',
        path: c.req.path,
        method: c.req.method,
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return c.json(
      { error: '服务器内部错误，请稍后重试', code: 'INTERNAL_ERROR' },
      500
    );
  });

  return app;
}

const app = createApp();

export default app;
