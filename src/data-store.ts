import fs from 'fs';
import path from 'path';
import { AppState } from './types.js';

const DATA_DIR = path.resolve('data');
const STATE_FILE = path.join(DATA_DIR, 'app-state.json');

const DEFAULT_ADMINS = ['kochelaev@hate.agency', 'gevorg@hate.agency'];

const DEFAULT_STATE: AppState = {
  users: DEFAULT_ADMINS.map(email => ({ email, role: 'admin', isActive: true })),
  settings: {
    newProdDateFrom: '',
    newProdDateTo: '',
    newProdLookbackDays: 3,
    newProdOverlapHours: 24,
    newContractorBuhDateFrom: '',
    newContractorBuhDateTo: '',
    newContractorBuhLookbackDays: 7,
    newContractorBuhOverlapHours: 24,
    updateRetryBatchSize: 2,
    updateKnownChainCheckBatchSize: 3,
    updateChangedProdOverlapHours: 6,
    newProdDateField: 'createdAt',
    newContractorBuhDateField: 'createdAt',
    yandexTrackerToken: '',
    yandexTrackerOrgId: ''
  },
  meta: { lastNewRunAt: '', lastUpdateRunAt: '' },
  logs: [],
  production2026: [],
  paymentCalendar2026: [],
  prodBuhMap: []
};

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function readState(): AppState {
  ensureDir();
  if (!fs.existsSync(STATE_FILE)) return JSON.parse(JSON.stringify(DEFAULT_STATE));
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
}

export function writeState(state: AppState) {
  ensureDir();
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

export function pushLog(entry: Omit<import('./types.js').LogEntry, 'id' | 'createdAt'>) {
  const state = readState();
  state.logs.unshift({
    id: String(Date.now()) + Math.random().toString(16).slice(2),
    createdAt: new Date().toISOString(),
    ...entry
  });
  state.logs = state.logs.slice(0, 500);
  writeState(state);
}
