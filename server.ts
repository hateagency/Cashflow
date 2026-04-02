import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { readState, writeState, pushLog } from './src/data-store.js';
import { TrackerSyncService } from './src/tracker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = 3000;
  const allowedDomain = process.env.ALLOWED_DOMAIN || 'hate.agency';

  const syncService = new TrackerSyncService({
    readState,
    writeState
  });

  app.use(cors());
  app.use(express.json());

  // Middleware to mock auth for MVP
  // In production, this would be real Google OAuth
  app.use((req, res, next) => {
    const email = (req.query.as as string || req.headers['x-user-email'] as string || '').toLowerCase();
    if (email) {
      const state = readState();
      const user = state.users.find(u => u.email.toLowerCase() === email);
      if (user) {
        (req as any).user = user;
      } else if (email.endsWith(`@${allowedDomain}`)) {
        (req as any).user = { email, role: 'user', isActive: true };
      }
    }
    next();
  });

  const authGuard = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!(req as any).user) {
      return res.status(401).json({ error: 'Unauthorized. Please provide ?as=email@hate.agency' });
    }
    next();
  };

  const adminGuard = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if ((req as any).user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    next();
  };

  // API Routes
  app.get('/api/auth/me', authGuard, (req, res) => {
    res.json((req as any).user);
  });

  app.get('/api/production/2026', authGuard, (req, res) => {
    const state = readState();
    res.json(state.production2026);
  });

  app.get('/api/calendar/2026', authGuard, (req, res) => {
    const state = readState();
    res.json(state.paymentCalendar2026);
  });

  app.get('/api/admin/state', authGuard, adminGuard, (req, res) => {
    const state = readState();
    res.json({
      users: state.users,
      settings: state.settings,
      meta: state.meta,
      logs: state.logs,
      prodBuhMapCount: state.prodBuhMap.length
    });
  });

  app.post('/api/admin/users', authGuard, adminGuard, (req, res) => {
    const { email, role } = req.body;
    if (!email || !email.endsWith(`@${allowedDomain}`)) {
      return res.status(400).json({ error: `Invalid email. Must be @${allowedDomain}` });
    }
    const state = readState();
    const existingIdx = state.users.findIndex(u => u.email.toLowerCase() === email.toLowerCase());
    if (existingIdx >= 0) {
      state.users[existingIdx].role = role;
    } else {
      state.users.push({ email: email.toLowerCase(), role, isActive: true });
    }
    writeState(state);
    res.json({ success: true });
  });

  app.patch('/api/admin/settings', authGuard, adminGuard, (req, res) => {
    const patch = req.body || {};
    const state = readState();
    state.settings = { ...state.settings, ...patch };
    writeState(state);
    res.json({ success: true, settings: state.settings });
  });

  app.post('/api/admin/tracker/verify', authGuard, adminGuard, async (req, res) => {
    const { token, orgId } = req.body;
    try {
      const myself = await syncService.verifyConnection(token, orgId);
      res.json({ success: true, user: myself.display });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  const activeJobs = new Map<string, { type: string, progress: number, status: 'running' | 'completed' | 'error', result?: any, error?: string }>();

  app.post('/api/admin/sync/new', authGuard, adminGuard, (req, res) => {
    const jobId = 'new_' + Date.now();
    activeJobs.set(jobId, { type: 'new', progress: 0, status: 'running' });
    
    syncService.collectNewChainsAsync(req.body, (progress, message) => {
      const job = activeJobs.get(jobId);
      if (job) {
        job.progress = progress;
        if (message) job.result = { ...job.result, message };
      }
    }).then(result => {
      const job = activeJobs.get(jobId);
      if (job) {
        job.status = 'completed';
        job.result = result;
        job.progress = 100;
      }
      
      // Save the fetched data to the global state
      const state = readState();
      if (result.productionData) state.productionData = result.productionData;
      if (result.calendarData) state.calendarData = result.calendarData;
      writeState(state);

      pushLog({
        scope: 'sync:new',
        payload: result,
        actor: (req as any).user.email
      });
    }).catch(err => {
      const job = activeJobs.get(jobId);
      if (job) {
        job.status = 'error';
        job.error = err.message;
      }
      pushLog({
        scope: 'sync:new:error',
        payload: { error: err.message, stack: err.stack },
        actor: (req as any).user.email
      });
    });

    res.json({ jobId });
  });

  app.post('/api/admin/sync/update', authGuard, adminGuard, (req, res) => {
    const jobId = 'update_' + Date.now();
    activeJobs.set(jobId, { type: 'update', progress: 0, status: 'running' });

    syncService.updateExistingChainsAsync((progress) => {
      const job = activeJobs.get(jobId);
      if (job) job.progress = progress;
    }).then(result => {
      const job = activeJobs.get(jobId);
      if (job) {
        job.status = 'completed';
        job.result = result;
        job.progress = 100;
      }
      pushLog({
        scope: 'sync:update',
        payload: result,
        actor: (req as any).user.email
      });
    }).catch(err => {
      const job = activeJobs.get(jobId);
      if (job) {
        job.status = 'error';
        job.error = err.message;
      }
    });

    res.json({ jobId });
  });

  app.get('/api/admin/sync/status/:jobId', authGuard, adminGuard, (req, res) => {
    const job = activeJobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }
    res.json(job);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

startServer();
