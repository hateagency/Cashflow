export interface User {
  email: string;
  role: 'admin' | 'user';
  isActive: boolean;
}

export interface SyncSettings {
  newProdDateFrom: string;
  newProdDateTo: string;
  newProdLookbackDays: number;
  newProdOverlapHours: number;
  newContractorBuhDateFrom: string;
  newContractorBuhDateTo: string;
  newContractorBuhLookbackDays: number;
  newContractorBuhOverlapHours: number;
  updateRetryBatchSize: number;
  updateKnownChainCheckBatchSize: number;
  updateChangedProdOverlapHours: number;
  newProdDateField: string;
  newContractorBuhDateField: string;
  yandexTrackerToken?: string;
  yandexTrackerOrgId?: string;
}

export interface SyncMeta {
  lastNewRunAt: string;
  lastUpdateRunAt: string;
}

export interface LogEntry {
  id: string;
  createdAt: string;
  scope: string;
  payload: any;
  actor: string;
}

export interface ProductionRow {
  buh_task_key: string;
  project_name: string;
  contractor_name: string;
  client_name: string;
  pay_task_key: string;
  task_status: string;
  amount?: number;
  prepayment?: number;
  postpayment?: number;
  due_date?: string;
  producer?: string;
  comments?: string;
}

export interface CalendarRow {
  payment_date: string;
  project_name: string;
  contractor_name: string;
  payment_type: 'prepayment' | 'postpayment';
  amount: number;
  pay_task_key: string;
}

export interface ChainMap {
  prod_task_key: string;
  buh_master_key: string;
  buh_task_key: string;
  pay_task_key: string;
  doc_task_key: string;
  prod_updated_at: string;
  buh_master_updated_at: string;
  buh_task_updated_at: string;
  pay_updated_at: string;
  doc_updated_at: string;
  map_status: string;
  last_synced_at: string;
}

export interface AppState {
  users: User[];
  settings: SyncSettings;
  meta: SyncMeta;
  logs: LogEntry[];
  production2026: ProductionRow[];
  paymentCalendar2026: CalendarRow[];
  prodBuhMap: ChainMap[];
}
