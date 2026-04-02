import { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  Calendar, 
  Settings, 
  Users, 
  RefreshCw, 
  LogOut, 
  ShieldCheck,
  ChevronRight,
  Search,
  Filter,
  AlertCircle,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { AppState, User, ProductionRow, CalendarRow, LogEntry } from './types';

type View = 'production' | 'calendar' | 'admin';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<View>('production');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [demoEmail, setDemoEmail] = useState('kochelaev@hate.agency');
  
  // Data states
  const [productionData, setProductionData] = useState<ProductionRow[]>([]);
  const [calendarData, setCalendarData] = useState<CalendarRow[]>([]);
  const [adminState, setAdminState] = useState<any>(null);
  const [trackerToken, setTrackerToken] = useState('');
  const [trackerOrgId, setTrackerOrgId] = useState('');
  const [trackerStatus, setTrackerStatus] = useState<'idle' | 'checking' | 'success' | 'error'>('idle');
  const [trackerMessage, setTrackerMessage] = useState('');
  const [selectedLog, setSelectedLog] = useState<LogEntry | null>(null);
  
  // Sync settings
  const [manualProdFrom, setManualProdFrom] = useState('');
  const [manualProdTo, setManualProdTo] = useState('');
  
  // Job states
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState<number>(0);
  const [jobType, setJobType] = useState<'new' | 'update' | null>(null);

  const fetchUser = async (email: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/auth/me?as=${email}`);
      if (!res.ok) throw new Error('Auth failed');
      const data = await res.json();
      setUser(data);
      setError(null);
    } catch (err: any) {
      setError(err.message);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchData = async () => {
    if (!user) return;
    try {
      const prodRes = await fetch(`/api/production/2026?as=${user.email}`);
      const calRes = await fetch(`/api/calendar/2026?as=${user.email}`);
      
      if (prodRes.ok) setProductionData(await prodRes.ok ? await prodRes.json() : []);
      if (calRes.ok) setCalendarData(await calRes.ok ? await calRes.json() : []);
      
      if (user.role === 'admin') {
        const adminRes = await fetch(`/api/admin/state?as=${user.email}`);
        if (adminRes.ok) {
          const data = await adminRes.json();
          setAdminState(data);
          setTrackerToken(data.settings.yandexTrackerToken || '');
          setTrackerOrgId(data.settings.yandexTrackerOrgId || '');
        }
      }
    } catch (err) {
      console.error('Failed to fetch data', err);
    }
  };

  useEffect(() => {
    fetchUser(demoEmail);
  }, []);

  useEffect(() => {
    if (user) fetchData();
  }, [user]);

  const handleLogin = () => fetchUser(demoEmail);

  useEffect(() => {
    if (!activeJobId) return;
    
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/admin/sync/status/${activeJobId}?as=${user?.email}`);
        if (res.ok) {
          const data = await res.json();
          setJobProgress(data.progress);
          if (data.status === 'completed') {
            clearInterval(interval);
            setActiveJobId(null);
            setJobType(null);
            setJobProgress(0);
            alert(`${jobType?.toUpperCase()} Sync completed successfully`);
            fetchData();
          } else if (data.status === 'error') {
            clearInterval(interval);
            setActiveJobId(null);
            setJobType(null);
            setJobProgress(0);
            alert(`Sync failed: ${data.error}`);
          }
        }
      } catch (err) {
        console.error('Failed to poll job status', err);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [activeJobId, user, jobType]);

  const runSync = async (type: 'new' | 'update') => {
    if (!user || user.role !== 'admin' || activeJobId) return;
    try {
      const payload = type === 'new' ? { manualProdFrom, manualProdTo } : {};
      const res = await fetch(`/api/admin/sync/${type}?as=${user.email}`, { 
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        setActiveJobId(data.jobId);
        setJobType(type);
        setJobProgress(0);
      }
    } catch (err) {
      alert('Failed to start sync');
    }
  };

  const saveSettings = async () => {
    if (!user || user.role !== 'admin') return;
    setTrackerStatus('checking');
    setTrackerMessage('Сохранение и проверка...');
    try {
      const res = await fetch(`/api/admin/settings?as=${user.email}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          yandexTrackerToken: trackerToken,
          yandexTrackerOrgId: trackerOrgId
        })
      });
      if (res.ok) {
        const verifyRes = await fetch(`/api/admin/tracker/verify?as=${user.email}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: trackerToken, orgId: trackerOrgId })
        });
        const verifyData = await verifyRes.json();
        
        if (verifyData.success) {
          setTrackerStatus('success');
          setTrackerMessage(`Подключено: ${verifyData.user}`);
        } else {
          setTrackerStatus('error');
          setTrackerMessage(`Ошибка: ${verifyData.error}`);
        }
        fetchData();
      } else {
        setTrackerStatus('error');
        setTrackerMessage('Ошибка при сохранении настроек');
      }
    } catch (err) {
      setTrackerStatus('error');
      setTrackerMessage('Ошибка сети');
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0b1020] text-white flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full bg-[#121934] border border-[#2a3568] rounded-2xl p-8 shadow-2xl"
        >
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-2">HATE Cashflow</h1>
            <p className="text-[#aab8df]">Internal Service Login</p>
          </div>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#aab8df] mb-1">Email (Demo Mode)</label>
              <input 
                type="email" 
                value={demoEmail}
                onChange={(e) => setDemoEmail(e.target.value)}
                className="w-full bg-[#0f1736] border border-[#2a3568] rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#6ea8fe]"
                placeholder="user@hate.agency"
              />
            </div>
            <button 
              onClick={handleLogin}
              className="w-full bg-[#6ea8fe] hover:bg-[#5a96e8] text-white font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <ShieldCheck size={20} />
              Войти через Google
            </button>
            {error && <p className="text-red-400 text-sm text-center">{error}</p>}
            <p className="text-xs text-[#aab8df] text-center">
              Только для сотрудников @hate.agency
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b1020] text-[#eef3ff] flex">
      {/* Sidebar */}
      <aside className="w-64 border-right border-[#2a3568] bg-[#0d1430] p-6 flex flex-col">
        <div className="brand text-2xl font-bold mb-10 flex items-center gap-2">
          <div className="w-8 h-8 bg-[#6ea8fe] rounded-lg flex items-center justify-center text-white text-sm">H</div>
          Cashflow
        </div>

        <nav className="flex-1 space-y-2">
          <NavItem 
            icon={<LayoutDashboard size={20} />} 
            label="Продакшн" 
            active={view === 'production'} 
            onClick={() => setView('production')} 
          />
          <NavItem 
            icon={<Calendar size={20} />} 
            label="Календарь оплат" 
            active={view === 'calendar'} 
            onClick={() => setView('calendar')} 
          />
          {user.role === 'admin' && (
            <NavItem 
              icon={<Settings size={20} />} 
              label="Админка" 
              active={view === 'admin'} 
              onClick={() => setView('admin')} 
            />
          )}
        </nav>

        <div className="mt-auto pt-6 border-t border-[#2a3568]">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-[#2a3568] flex items-center justify-center text-xs font-bold">
              {user.email.substring(0, 2).toUpperCase()}
            </div>
            <div className="overflow-hidden">
              <p className="text-sm font-medium truncate">{user.email}</p>
              <p className="text-xs text-[#aab8df] capitalize">{user.role}</p>
            </div>
          </div>
          <button 
            onClick={() => setUser(null)}
            className="w-full flex items-center gap-2 text-[#aab8df] hover:text-white transition-colors text-sm"
          >
            <LogOut size={16} /> Выйти
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-auto p-8">
        <header className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold">
              {view === 'production' ? 'Продакшн 2026' : view === 'calendar' ? 'Календарь оплат' : 'Администрирование'}
            </h1>
            <p className="text-[#aab8df]">
              {view === 'production' ? 'Реестр проектов и подрядчиков' : view === 'calendar' ? 'График платежей' : 'Настройки системы и логи'}
            </p>
          </div>
          
          <div className="flex gap-3">
            <button className="p-2 bg-[#121934] border border-[#2a3568] rounded-xl hover:bg-[#1a244a] transition-colors">
              <Search size={20} />
            </button>
            <button className="p-2 bg-[#121934] border border-[#2a3568] rounded-xl hover:bg-[#1a244a] transition-colors">
              <Filter size={20} />
            </button>
            <button 
              onClick={fetchData}
              className="flex items-center gap-2 px-4 py-2 bg-[#6ea8fe] text-white rounded-xl hover:bg-[#5a96e8] transition-colors font-medium"
            >
              <RefreshCw size={18} /> Обновить
            </button>
          </div>
        </header>

        <AnimatePresence mode="wait">
          {view === 'production' && (
            <motion.div 
              key="prod"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <StatCard label="Всего проектов" value={productionData.length} icon={<LayoutDashboard className="text-[#6ea8fe]" />} />
                <StatCard label="Активных подрядчиков" value={new Set(productionData.map(r => r.contractor)).size} icon={<Users className="text-[#7ee787]" />} />
                <StatCard label="Ожидает оплаты" value={productionData.filter(r => r.paymentStatus !== 'Оплачен').length} icon={<Clock className="text-[#ff7b7b]" />} />
              </div>

              <div className="bg-[#121934] border border-[#2a3568] rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0f1736] text-[#aab8df] text-xs uppercase tracking-wider">
                      <th className="px-6 py-4 font-semibold">ID</th>
                      <th className="px-6 py-4 font-semibold">Проект</th>
                      <th className="px-6 py-4 font-semibold">Клиент</th>
                      <th className="px-6 py-4 font-semibold">Подрядчик</th>
                      <th className="px-6 py-4 font-semibold">Сумма</th>
                      <th className="px-6 py-4 font-semibold">Статус</th>
                      <th className="px-6 py-4 font-semibold">Оплата</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2a3568]">
                    {productionData.length > 0 ? productionData.map((row, i) => (
                      <tr key={i} className="hover:bg-[#1a244a] transition-colors">
                        <td className="px-6 py-4 font-mono text-sm">{row.id}</td>
                        <td className="px-6 py-4 font-medium">{row.project}</td>
                        <td className="px-6 py-4 text-[#aab8df]">{row.client}</td>
                        <td className="px-6 py-4">{row.contractor}</td>
                        <td className="px-6 py-4 font-bold text-[#7ee787]">{row.amount?.toLocaleString('ru-RU')} ₽</td>
                        <td className="px-6 py-4">
                          <span className="px-2 py-1 bg-[#0f1736] border border-[#2a3568] rounded-lg text-xs">
                            {row.status}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded-lg text-xs ${row.paymentStatus === 'Нет счета' ? 'bg-[#ff7b7b]/10 text-[#ff7b7b]' : 'bg-[#6ea8fe]/10 text-[#6ea8fe]'}`}>
                            {row.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={6} className="px-6 py-12 text-center text-[#aab8df]">
                          Нет данных. Запустите синхронизацию в админке.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {view === 'calendar' && (
            <motion.div 
              key="cal"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              <div className="bg-[#121934] border border-[#2a3568] rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0f1736] text-[#aab8df] text-xs uppercase tracking-wider">
                      <th className="px-6 py-4 font-semibold">Дата</th>
                      <th className="px-6 py-4 font-semibold">Проект</th>
                      <th className="px-6 py-4 font-semibold">Подрядчик</th>
                      <th className="px-6 py-4 font-semibold">Тип</th>
                      <th className="px-6 py-4 font-semibold">Сумма</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2a3568]">
                    {calendarData.length > 0 ? calendarData.map((row, i) => (
                      <tr key={i} className="hover:bg-[#1a244a] transition-colors">
                        <td className="px-6 py-4">{row.payment_date}</td>
                        <td className="px-6 py-4 font-medium">{row.project_name}</td>
                        <td className="px-6 py-4">{row.contractor_name}</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded-lg text-xs ${row.payment_type === 'prepayment' ? 'bg-blue-900/30 text-blue-400' : 'bg-purple-900/30 text-purple-400'}`}>
                            {row.payment_type}
                          </span>
                        </td>
                        <td className="px-6 py-4 font-bold">{row.amount.toLocaleString()} ₽</td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={5} className="px-6 py-12 text-center text-[#aab8df]">
                          Календарь пуст.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {view === 'admin' && adminState && (
            <motion.div 
              key="admin"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-8"
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Tracker Settings */}
                <div className="bg-[#121934] border border-[#2a3568] rounded-2xl p-6 lg:col-span-2">
                  <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                    <Settings className="text-[#6ea8fe]" size={20} />
                    Интеграция Yandex Tracker
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-medium text-[#aab8df] mb-1">OAuth Token</label>
                      <input 
                        type="password" 
                        value={trackerToken}
                        onChange={(e) => setTrackerToken(e.target.value)}
                        className="w-full bg-[#0f1736] border border-[#2a3568] rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#6ea8fe]"
                        placeholder="y0_AgAAAA..."
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#aab8df] mb-1">Organization ID (X-Org-ID / X-Cloud-Org-ID)</label>
                      <input 
                        type="text" 
                        value={trackerOrgId}
                        onChange={(e) => setTrackerOrgId(e.target.value)}
                        className="w-full bg-[#0f1736] border border-[#2a3568] rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#6ea8fe]"
                        placeholder="123456"
                      />
                    </div>
                  </div>
                  <div className="mt-6 flex items-center justify-between">
                    <div className="flex-1 mr-4">
                      {trackerStatus === 'checking' && <span className="text-[#aab8df] text-sm flex items-center gap-2"><RefreshCw size={14} className="animate-spin" /> {trackerMessage}</span>}
                      {trackerStatus === 'success' && <span className="text-[#7ee787] text-sm flex items-center gap-2"><CheckCircle2 size={14} /> {trackerMessage}</span>}
                      {trackerStatus === 'error' && <span className="text-[#ff7b7b] text-sm flex items-center gap-2"><AlertCircle size={14} /> {trackerMessage}</span>}
                    </div>
                    <button 
                      onClick={saveSettings}
                      disabled={trackerStatus === 'checking'}
                      className="px-6 py-3 bg-[#6ea8fe] text-white rounded-xl hover:bg-[#5a96e8] transition-colors font-bold flex items-center gap-2 disabled:opacity-50"
                    >
                      <CheckCircle2 size={18} /> Сохранить и проверить
                    </button>
                  </div>
                </div>

                {/* Sync Controls */}
                <div className="bg-[#121934] border border-[#2a3568] rounded-2xl p-6">
                  <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                    <RefreshCw className="text-[#6ea8fe]" size={20} />
                    Синхронизация Tracker
                  </h3>
                  <div className="space-y-6">
                    <div className="p-4 bg-[#0f1736] border border-[#2a3568] rounded-xl relative overflow-hidden">
                      {jobType === 'new' && activeJobId && (
                        <div 
                          className="absolute top-0 left-0 h-full bg-[#6ea8fe]/10 transition-all duration-500 ease-out"
                          style={{ width: `${jobProgress}%` }}
                        />
                      )}
                      <div className="relative z-10">
                        <div className="flex justify-between items-center mb-4">
                          <div>
                            <h4 className="font-bold">Collect NEW Chains</h4>
                            <p className="text-xs text-[#aab8df]">Сбор новых задач (PROD -{'>'} BUH -{'>'} PAY/DOC)</p>
                          </div>
                          <button 
                            onClick={() => runSync('new')}
                            disabled={!!activeJobId}
                            className={`px-4 py-2 rounded-lg transition-colors text-sm font-bold ${
                              activeJobId 
                                ? 'bg-[#2a3568] text-[#aab8df] cursor-not-allowed' 
                                : 'bg-[#6ea8fe] text-white hover:bg-[#5a96e8]'
                            }`}
                          >
                            {jobType === 'new' ? `${jobProgress}%` : 'Запустить'}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[#2a3568]">
                          <div>
                            <label className="block text-xs font-medium text-[#aab8df] mb-1">Создано ОТ (YYYY-MM-DD)</label>
                            <input 
                              type="date" 
                              value={manualProdFrom}
                              onChange={e => setManualProdFrom(e.target.value)}
                              className="w-full bg-[#121934] border border-[#2a3568] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#6ea8fe] text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#aab8df] mb-1">Создано ДО (YYYY-MM-DD)</label>
                            <input 
                              type="date" 
                              value={manualProdTo}
                              onChange={e => setManualProdTo(e.target.value)}
                              className="w-full bg-[#121934] border border-[#2a3568] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#6ea8fe] text-white"
                            />
                          </div>
                        </div>
                        <p className="text-xs text-[#aab8df] mt-2 mb-4">Если даты не указаны, будет использовано авто-окно (последние 3 дня или с момента прошлого запуска).</p>

                        <div className="text-xs text-[#aab8df] flex items-center gap-2">
                          <Clock size={12} /> Последний запуск: {adminState.meta.lastNewRunAt || 'Никогда'}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 bg-[#0f1736] border border-[#2a3568] rounded-xl relative overflow-hidden">
                      {jobType === 'update' && activeJobId && (
                        <div 
                          className="absolute top-0 left-0 h-full bg-[#6ea8fe]/10 transition-all duration-500 ease-out"
                          style={{ width: `${jobProgress}%` }}
                        />
                      )}
                      <div className="relative z-10">
                        <div className="flex justify-between items-center mb-4">
                          <div>
                            <h4 className="font-bold">Update EXISTING Chains</h4>
                            <p className="text-xs text-[#aab8df]">Обновление статусов (каждые 3ч)</p>
                          </div>
                          <button 
                            onClick={() => runSync('update')}
                            disabled={!!activeJobId}
                            className={`px-4 py-2 rounded-lg transition-colors text-sm font-bold ${
                              activeJobId 
                                ? 'bg-[#2a3568] text-[#aab8df] cursor-not-allowed' 
                                : 'border border-[#2a3568] text-white hover:bg-[#2a3568]'
                            }`}
                          >
                            {jobType === 'update' ? `${jobProgress}%` : 'Запустить'}
                          </button>
                        </div>
                        <div className="text-xs text-[#aab8df] flex items-center gap-2">
                          <Clock size={12} /> Последний запуск: {adminState.meta.lastUpdateRunAt || 'Никогда'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* User Management */}
                <div className="bg-[#121934] border border-[#2a3568] rounded-2xl p-6">
                  <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                    <Users className="text-[#7ee787]" size={20} />
                    Пользователи
                  </h3>
                  <div className="space-y-4">
                    {adminState.users.map((u: User, i: number) => (
                      <div key={i} className="flex justify-between items-center p-3 bg-[#0f1736] border border-[#2a3568] rounded-xl">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-[#2a3568] flex items-center justify-center text-[10px] font-bold">
                            {u.email.substring(0, 2).toUpperCase()}
                          </div>
                          <span className="text-sm">{u.email}</span>
                        </div>
                        <span className={`text-[10px] uppercase font-bold px-2 py-1 rounded-md ${u.role === 'admin' ? 'bg-red-900/30 text-red-400' : 'bg-blue-900/30 text-blue-400'}`}>
                          {u.role}
                        </span>
                      </div>
                    ))}
                    <button className="w-full py-2 border border-dashed border-[#2a3568] text-[#aab8df] rounded-xl hover:text-white hover:border-[#6ea8fe] transition-all text-sm">
                      + Добавить пользователя
                    </button>
                  </div>
                </div>
              </div>

              {/* Logs */}
              <div className="bg-[#121934] border border-[#2a3568] rounded-2xl p-6">
                <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                  <AlertCircle className="text-[#aab8df]" size={20} />
                  Логи системы
                </h3>
                <div className="space-y-2 max-h-96 overflow-auto pr-2">
                  {adminState.logs.map((log: LogEntry) => (
                    <div 
                      key={log.id} 
                      onClick={() => setSelectedLog(log)}
                      className="p-3 bg-[#0f1736] border border-[#2a3568] rounded-xl text-xs font-mono flex gap-4 cursor-pointer hover:bg-[#1a244a] transition-colors"
                    >
                      <span className="text-[#aab8df] shrink-0">{new Date(log.createdAt).toLocaleTimeString()}</span>
                      <span className="text-[#6ea8fe] shrink-0">[{log.scope}]</span>
                      <span className="truncate flex-1">{JSON.stringify(log.payload)}</span>
                      <span className="text-[#aab8df] shrink-0">{log.actor}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {selectedLog && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-[#121934] border border-[#2a3568] rounded-2xl p-6 w-full max-w-3xl max-h-[80vh] flex flex-col shadow-2xl"
              >
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-xl font-bold flex items-center gap-2">
                    <AlertCircle className="text-[#6ea8fe]" size={20} />
                    Детали лога
                  </h3>
                  <button onClick={() => setSelectedLog(null)} className="text-[#aab8df] hover:text-white p-1">✕</button>
                </div>
                <div className="mb-4 text-sm text-[#aab8df] flex gap-6 bg-[#0f1736] p-3 rounded-lg border border-[#2a3568]">
                  <span><strong>Время:</strong> {new Date(selectedLog.createdAt).toLocaleString()}</span>
                  <span><strong>Scope:</strong> {selectedLog.scope}</span>
                  <span><strong>Actor:</strong> {selectedLog.actor}</span>
                </div>
                <div className="flex-1 overflow-auto bg-[#0f1736] border border-[#2a3568] rounded-xl p-4">
                  <pre className="text-xs font-mono text-[#eef3ff] whitespace-pre-wrap break-words">
                    {JSON.stringify(selectedLog.payload, null, 2)}
                  </pre>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

function NavItem({ icon, label, active, onClick }: { icon: any, label: string, active: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
        active 
          ? 'bg-[#6ea8fe] text-white shadow-lg shadow-[#6ea8fe]/20' 
          : 'text-[#aab8df] hover:bg-[#1a244a] hover:text-white'
      }`}
    >
      {icon}
      <span className="font-medium">{label}</span>
      {active && <motion.div layoutId="activeNav" className="ml-auto"><ChevronRight size={16} /></motion.div>}
    </button>
  );
}

function StatCard({ label, value, icon }: { label: string, value: any, icon: any }) {
  return (
    <div className="bg-[#121934] border border-[#2a3568] rounded-2xl p-6">
      <div className="flex justify-between items-start mb-4">
        <div className="p-2 bg-[#0f1736] border border-[#2a3568] rounded-xl">
          {icon}
        </div>
      </div>
      <h4 className="text-3xl font-bold mb-1">{value}</h4>
      <p className="text-sm text-[#aab8df]">{label}</p>
    </div>
  );
}
