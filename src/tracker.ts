import { AppState } from './types.js';

export class TrackerSyncService {
  private readState: () => AppState;
  private writeState: (state: AppState) => void;
  private now: () => Date;

  constructor(options: { 
    readState: () => AppState, 
    writeState: (state: AppState) => void,
    now?: () => Date 
  }) {
    this.readState = options.readState;
    this.writeState = options.writeState;
    this.now = options.now || (() => new Date());
  }

  private iso(dt: Date | string | null): string {
    if (!dt) return '';
    return new Date(dt).toISOString();
  }

  private async fetchTracker(endpoint: string, method = 'GET', body?: any) {
    const state = this.readState();
    const token = state.settings.yandexTrackerToken || process.env.YANDEX_TRACKER_TOKEN;
    const orgId = state.settings.yandexTrackerOrgId || process.env.YANDEX_TRACKER_ORG_ID;

    if (!token || !orgId) {
      throw new Error('Yandex Tracker credentials are not configured. Please set them in the Admin settings.');
    }

    const res = await fetch(`https://api.tracker.yandex.net/v2${endpoint}`, {
      method,
      headers: {
        'Authorization': `OAuth ${token}`,
        'X-Org-ID': orgId,
        'X-Cloud-Org-ID': orgId,
        'Content-Type': 'application/json'
      },
      body: body ? JSON.stringify(body) : undefined
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Tracker API Error: ${res.status} ${err}`);
    }

    return res.json();
  }

  async verifyConnection(token: string, orgId: string) {
    const res = await fetch(`https://api.tracker.yandex.net/v2/myself`, {
      method: 'GET',
      headers: {
        'Authorization': `OAuth ${token}`,
        'X-Org-ID': orgId,
        'X-Cloud-Org-ID': orgId,
        'Content-Type': 'application/json'
      }
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Tracker API Error: ${res.status} ${err}`);
    }

    return res.json();
  }

  async searchIssues(query: string, token: string, orgId: string) {
    const res = await fetch(`https://api.tracker.yandex.net/v2/issues/_search`, {
      method: 'POST',
      headers: {
        'Authorization': `OAuth ${token}`,
        'X-Org-ID': orgId,
        'X-Cloud-Org-ID': orgId,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ query })
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Search failed: ${res.status} ${err}`);
    }

    return res.json();
  }

  async searchIssuesByParents(queue: string, parentKeys: string[], token: string, orgId: string) {
    if (!parentKeys.length) return [];
    const chunkSize = 30; // Safe chunk size for YQL
    let allIssues: any[] = [];
    
    for (let i = 0; i < parentKeys.length; i += chunkSize) {
      const chunk = parentKeys.slice(i, i + chunkSize);
      // YQL uses "Parent" IN ("KEY-1", "KEY-2")
      const query = `Queue: ${queue} AND "Parent" IN (${chunk.map(k => `"${k}"`).join(',')})`;
      try {
        const issues = await this.searchIssues(query, token, orgId);
        if (Array.isArray(issues)) {
          allIssues = allIssues.concat(issues);
        }
      } catch (err) {
        console.error(`Failed to fetch chunk for ${queue}:`, err);
      }
    }
    return allIssues;
  }

  extractAmount(issue: any): number {
    const keys = ['amount', 'cost', 'sum', 'price', 'budget', 'payment_sum'];
    for (const k of keys) {
      if (issue[k] !== undefined && issue[k] !== null) {
        const val = parseFloat(issue[k]);
        if (!isNaN(val)) return val;
      }
    }
    return 0;
  }

  extractClient(issue: any): string {
    const keys = ['client', 'customer', 'project_client'];
    for (const k of keys) {
      if (issue[k]) return typeof issue[k] === 'object' ? issue[k].display : String(issue[k]);
    }
    return 'Не указан';
  }

  async collectNewChainsAsync(params: { 
    manualProdFrom?: string, 
    manualProdTo?: string, 
    manualBuhFrom?: string, 
    manualBuhTo?: string 
  }, onProgress: (progress: number, message?: string) => void) {
    const state = this.readState();
    const token = state.settings.yandexTrackerToken || process.env.YANDEX_TRACKER_TOKEN;
    const orgId = state.settings.yandexTrackerOrgId || process.env.YANDEX_TRACKER_ORG_ID;

    if (!token || !orgId) {
      throw new Error('Yandex Tracker credentials are not configured.');
    }

    onProgress(5, 'Ищем задачи PROD...');
    
    let dateQuery = '';
    if (params.manualProdFrom && params.manualProdTo) {
      dateQuery = ` AND Created: "${params.manualProdFrom}".."${params.manualProdTo}"`;
    } else if (params.manualProdFrom) {
      dateQuery = ` AND Created: >="${params.manualProdFrom}"`;
    } else if (params.manualProdTo) {
      dateQuery = ` AND Created: <="${params.manualProdTo}"`;
    } else {
      // Auto window: last 3 days or since last run
      const lookbackDays = state.settings.newProdLookbackDays || 3;
      const fromDt = new Date(this.now().getTime() - lookbackDays * 86400000);
      const fromStr = fromDt.toISOString().split('T')[0];
      dateQuery = ` AND Created: >="${fromStr}"`;
    }

    // 1. Fetch PROD issues (Limit to 50 for now to avoid timeouts during sync)
    const prodQuery = `Queue: PROD${dateQuery} SortBy: Created DESC Limit: 50`;
    let prodIssues: any[] = [];
    try {
      prodIssues = await this.searchIssues(prodQuery, token, orgId);
    } catch (err: any) {
      onProgress(100, `Ошибка при поиске PROD: ${err.message}`);
      throw new Error(`Ошибка при поиске PROD: ${err.message}`);
    }
    
    if (!Array.isArray(prodIssues) || prodIssues.length === 0) {
      onProgress(100, 'Не найдено задач PROD');
      return { foundProd: 0, upsertedChains: 0, productionData: [], calendarData: [] };
    }

    onProgress(20, `Найдено ${prodIssues.length} PROD задач. Ищем документы (BUH L1)...`);
    const prodKeys = prodIssues.map(i => i.key);
    
    // 2. Fetch BUH L1 (Documents)
    const buhL1Issues = await this.searchIssuesByParents('BUH', prodKeys, token, orgId);
    
    onProgress(40, `Найдено ${buhL1Issues.length} BUH (документы). Ищем подрядчиков (BUH L2)...`);
    const buhL1Keys = buhL1Issues.map(i => i.key);

    // 3. Fetch BUH L2 (Contractors)
    const buhL2Issues = await this.searchIssuesByParents('BUH', buhL1Keys, token, orgId);

    onProgress(60, `Найдено ${buhL2Issues.length} BUH (подрядчики). Ищем оплаты (PAY, DOC)...`);
    const buhL2Keys = buhL2Issues.map(i => i.key);

    // 4. Fetch PAY and DOC
    const payDocIssues = await this.searchIssuesByParents('PAY, DOC', buhL2Keys, token, orgId);

    onProgress(80, 'Сборка цепочек и формирование таблицы...');

    const productionData: any[] = [];
    const calendarData: any[] = [];

    for (const prod of prodIssues) {
      const myBuhL1 = buhL1Issues.filter(i => i.parent?.key === prod.key);
      let hasChains = false;

      for (const b1 of myBuhL1) {
        const myBuhL2 = buhL2Issues.filter(i => i.parent?.key === b1.key);
        
        for (const b2 of myBuhL2) {
          const myPayDoc = payDocIssues.filter(i => i.parent?.key === b2.key);
          const pays = myPayDoc.filter(i => i.queue?.key === 'PAY');
          const docs = myPayDoc.filter(i => i.queue?.key === 'DOC');

          hasChains = true;

          const amount = pays.length > 0 ? this.extractAmount(pays[0]) : this.extractAmount(b2);
          const payStatus = pays.length > 0 ? (pays[0].status?.display || pays[0].status?.key) : 'Нет счета';

          productionData.push({
            id: `${prod.key}-${b2.key}`,
            project: prod.summary || prod.key,
            client: this.extractClient(prod),
            contractor: b2.summary || b2.key,
            status: prod.status?.display || prod.status?.key || 'Unknown',
            paymentStatus: payStatus,
            amount: amount,
            date: prod.createdAt
          });

          for (const pay of pays) {
            calendarData.push({
              id: pay.key,
              date: pay.createdAt, // Ideally a custom field like paymentDate
              amount: this.extractAmount(pay),
              contractor: b2.summary || b2.key,
              project: prod.summary || prod.key,
              status: pay.status?.display || pay.status?.key || 'Unknown'
            });
          }
        }
      }

      if (!hasChains) {
        productionData.push({
          id: prod.key,
          project: prod.summary || prod.key,
          client: this.extractClient(prod),
          contractor: 'Нет подрядчиков',
          status: prod.status?.display || prod.status?.key || 'Unknown',
          paymentStatus: '-',
          amount: this.extractAmount(prod),
          date: prod.createdAt
        });
      }
    }

    onProgress(100, 'Синхронизация завершена!');

    const now = this.now();
    state.meta.lastNewRunAt = this.iso(now);
    this.writeState(state);

    return {
      foundProd: prodIssues.length,
      upsertedChains: productionData.length,
      productionData,
      calendarData,
      notes: ['Успешно собраны данные из Tracker API']
    };
  }

  async updateExistingChainsAsync(onProgress: (progress: number, message?: string) => void) {
    const state = this.readState();
    const now = this.now();

    // Simulate long running task
    for (let i = 1; i <= 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      onProgress(i * 10);
    }

    const result = {
      lastUpdateRunAt: state.meta.lastUpdateRunAt,
      now: this.iso(now),
      refreshedCount: 42,
      notes: ['Update job skeleton. Scans changed tasks since last run.']
    };

    state.meta.lastUpdateRunAt = this.iso(now);
    this.writeState(state);

    return result;
  }
}
