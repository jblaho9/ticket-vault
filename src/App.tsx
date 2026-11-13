import React, { useState, useEffect } from 'react';
import { supabase } from './lib/supabase';
import {
  LayoutDashboard,
  Calendar,
  Plus,
  Settings,
  DollarSign,
  TrendingUp,
  Box,
  Search,
  Edit3,
  Trash2,
  Copy,
  AlertCircle,
  ArrowUpRight,
  ArrowDownRight,
  User,
  LogOut,
  Download,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';

// --- TYPES ---
interface TicketItem {
  id: string;
  user_id: string;
  event_name: string;
  artist?: string;
  venue: string;
  event_date: string;
  section?: string;
  row?: string;
  seat?: string;
  quantity: number;
  ticket_source: 'BOUGHT' | 'PULLED_FOR_ME';
  purchase_price: number;
  pull_fee: number;
  purchase_date?: string;
  account_id?: string;
  seller_person?: string;
  sale_price?: number;
  sale_date?: string;
  selling_platform?: string;
  selling_fees?: number;
  buyer?: string;
  amount_received?: number;
  payment_status: 'Waiting for Payment' | 'Partially Paid' | 'Paid';
  transfer_status: 'Not Transferred' | 'Pending Transfer' | 'Transferred';
  payment_date?: string;
  transfer_date?: string;
  notes?: string;
}

interface PullItem {
  id: string;
  user_id: string;
  event_name: string;
  event_date: string;
  person_pulled_for: string;
  account_id?: string;
  quantity: number;
  pull_date: string;
  pull_earnings: number;
  direct_costs: number;
  payment_status: 'Waiting for Payment' | 'Partially Paid' | 'Paid';
  transfer_status: 'Not Transferred' | 'Pending Transfer' | 'Transferred';
  transfer_date?: string;
  notes?: string;
}

interface FinancialTransaction {
  id: string;
  user_id: string;
  description: string;
  amount: number;
  category: string;
  transaction_date: string;
  transaction_type: 'INCOME' | 'EXPENSE';
  notes?: string;
}

interface Account {
  id: string;
  user_id: string;
  account_name: string;
  platform: string;
  account_type: string;
  email_identifier?: string;
  notes?: string;
}

const formatDate = (dateStr?: string) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'inventory' | 'calendar' | 'pulls' | 'add' | 'settings'
  >('dashboard');

  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [pulls, setPulls] = useState<PullItem[]>([]);
  const [editingPullId, setEditingPullId] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [_loadingData, setLoadingData] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [inventoryFilter, setInventoryFilter] = useState('All');

  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [ticketForm, setTicketForm] = useState<Partial<TicketItem>>({
    event_name: '',
    artist: '',
    venue: '',
    event_date: new Date().toISOString().split('T')[0],
    section: '',
    row: '',
    seat: '',
    quantity: 1,
    ticket_source: 'BOUGHT',
    purchase_price: 0,
    pull_fee: 0,
    purchase_date: new Date().toISOString().split('T')[0],
    seller_person: '',
    sale_price: 0,
    selling_platform: '',
    selling_fees: 0,
    buyer: '',
    amount_received: 0,
    payment_status: 'Waiting for Payment',
    transfer_status: 'Not Transferred',
    notes: '',
  });

  const [pullForm, setPullForm] = useState<Partial<PullItem>>({
    event_name: '',
    event_date: new Date().toISOString().split('T')[0],
    person_pulled_for: '',
    quantity: 1,
    pull_date: new Date().toISOString().split('T')[0],
    pull_earnings: 0,
    direct_costs: 0,
    payment_status: 'Waiting for Payment',
    transfer_status: 'Not Transferred',
    notes: '',
  });

  const [txForm, setTxForm] = useState<Partial<FinancialTransaction>>({
    description: '',
    amount: 0,
    category: 'Subscriptions',
    transaction_date: new Date().toISOString().split('T')[0],
    transaction_type: 'EXPENSE',
    notes: '',
  });

  const [accountForm, setAccountForm] = useState<Partial<Account>>({
    account_name: '',
    platform: '',
    account_type: 'Primary',
    email_identifier: '',
    notes: '',
  });

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoadingAuth(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) {
      fetchAllData();
    }
  }, [session]);

  const fetchAllData = async () => {
    setLoadingData(true);
    try {
      const [tRes, pRes, txRes, aRes] = await Promise.all([
        supabase
          .from('tickets')
          .select('*')
          .order('event_date', { ascending: true }),
        supabase
          .from('pulls')
          .select('*')
          .order('event_date', { ascending: true }),
        supabase
          .from('financial_transactions')
          .select('*')
          .order('transaction_date', { ascending: false }),
        supabase
          .from('accounts')
          .select('*')
          .order('account_name', { ascending: true }),
      ]);

      if (tRes.error) throw tRes.error;
      if (pRes.error) throw pRes.error;
      if (txRes.error) throw txRes.error;
      if (aRes.error) throw aRes.error;

      setTickets(tRes.data || []);
      setPulls(pRes.data || []);
      setTransactions(txRes.data || []);
      setAccounts(aRes.data || []);
    } catch (err: any) {
      console.error('Error fetching data:', err.message);
    } finally {
      setLoadingData(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const { error } = isSignUp
      ? await supabase.auth.signUp({
          email: emailInput,
          password: passwordInput,
        })
      : await supabase.auth.signInWithPassword({
          email: emailInput,
          password: passwordInput,
        });

    if (error) setAuthError(error.message);
  };

  const handleLogout = () => supabase.auth.signOut();

  const calculateTicketProfit = (t: TicketItem) => {
    const sale = t.sale_price || 0;
    const fees = t.selling_fees || 0;
    if (t.ticket_source === 'BOUGHT') {
      const cost = t.purchase_price || 0;
      return sale - cost - fees;
    } else {
      const cost = t.purchase_price || 0;
      const pullFee = t.pull_fee || 0;
      return sale - cost - pullFee - fees;
    }
  };

  const totalBoughtProfit = tickets
    .filter(
      (t) => t.ticket_source === 'BOUGHT' && t.sale_price && t.sale_price > 0
    )
    .reduce((acc, t) => acc + calculateTicketProfit(t), 0);

  const totalPulledForMeProfit = tickets
    .filter(
      (t) =>
        t.ticket_source === 'PULLED_FOR_ME' && t.sale_price && t.sale_price > 0
    )
    .reduce((acc, t) => acc + calculateTicketProfit(t), 0);

  const totalPullEarningsNet = pulls.reduce(
    (acc, p) => acc + (p.pull_earnings - (p.direct_costs || 0)),
    0
  );

  const totalOtherIncome = transactions
    .filter((tx) => tx.transaction_type === 'INCOME')
    .reduce((acc, tx) => acc + tx.amount, 0);

  const totalOtherExpenses = transactions
    .filter((tx) => tx.transaction_type === 'EXPENSE')
    .reduce((acc, tx) => acc + tx.amount, 0);

  const netProfit =
    totalBoughtProfit +
    totalPulledForMeProfit +
    totalPullEarningsNet +
    totalOtherIncome -
    totalOtherExpenses;

  const inventoryValue = tickets
    .filter((t) => !t.sale_price || t.sale_price === 0)
    .reduce(
      (acc, t) =>
        acc +
        (t.ticket_source === 'BOUGHT'
          ? t.purchase_price
          : t.purchase_price + t.pull_fee),
      0
    );

  const totalRevenue = tickets.reduce((acc, t) => acc + (t.sale_price || 0), 0);

  const totalExpenses =
    tickets.reduce(
      (acc, t) =>
        acc +
        (t.ticket_source === 'BOUGHT'
          ? t.purchase_price
          : t.purchase_price + t.pull_fee) +
        (t.selling_fees || 0),
      0
    ) + totalOtherExpenses;

  const soldTicketsCount = tickets.filter(
    (t) => t.sale_price && t.sale_price > 0
  ).length;
  const unsoldTicketsCount = tickets.length - soldTicketsCount;
  const pendingTransfersCount =
    tickets.filter((t) => t.transfer_status === 'Pending Transfer').length +
    pulls.filter((p) => p.transfer_status === 'Pending Transfer').length;
  const pendingPaymentsCount =
    tickets.filter((t) => t.payment_status !== 'Paid').length +
    pulls.filter((p) => p.payment_status !== 'Paid').length;

  const saveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user) return;

    try {
      const payload = {
        ...ticketForm,
        user_id: session.user.id,
        purchase_price: Number(ticketForm.purchase_price) || 0,
        pull_fee: Number(ticketForm.pull_fee) || 0,
        sale_price: Number(ticketForm.sale_price) || 0,
        selling_fees: Number(ticketForm.selling_fees) || 0,
        amount_received: Number(ticketForm.amount_received) || 0,
        quantity: Number(ticketForm.quantity) || 1,
      };

      if (editingTicketId) {
        const { error } = await supabase
          .from('tickets')
          .update(payload)
          .eq('id', editingTicketId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('tickets').insert([payload]);
        if (error) throw error;
      }

      setEditingTicketId(null);
      setTicketForm({
        event_name: '',
        artist: '',
        venue: '',
        event_date: new Date().toISOString().split('T')[0],
        section: '',
        row: '',
        seat: '',
        quantity: 1,
        ticket_source: 'BOUGHT',
        purchase_price: 0,
        pull_fee: 0,
        purchase_date: new Date().toISOString().split('T')[0],
        seller_person: '',
        sale_price: 0,
        selling_platform: '',
        selling_fees: 0,
        buyer: '',
        amount_received: 0,
        payment_status: 'Waiting for Payment',
        transfer_status: 'Not Transferred',
        notes: '',
      });
      fetchAllData();
      setActiveTab('inventory');
    } catch (err: any) {
      alert('Error saving ticket: ' + err.message);
    }
  };

  const deleteTicket = async (id: string) => {
    if (!confirm('Are you sure you want to delete this ticket?')) return;
    await supabase.from('tickets').delete().eq('id', id);
    fetchAllData();
  };

  const duplicateTicket = async (t: TicketItem) => {
    const { id, ...rest } = t;
    await supabase
      .from('tickets')
      .insert([{ ...rest, event_name: `${rest.event_name} (Copy)` }]);
    fetchAllData();
  };

  const savePull = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user) return;
    try {
      const payload = {
        ...pullForm,
        user_id: session.user.id,
        pull_earnings: Number(pullForm.pull_earnings) || 0,
        direct_costs: Number(pullForm.direct_costs) || 0,
        quantity: Number(pullForm.quantity) || 1,
        account_id: pullForm.account_id || null,
      };

      if (editingPullId) {
        const { error } = await supabase
          .from('pulls')
          .update(payload)
          .eq('id', editingPullId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('pulls').insert([payload]);
        if (error) throw error;
      }

      setEditingPullId(null);
      setPullForm({
        event_name: '',
        event_date: new Date().toISOString().split('T')[0],
        person_pulled_for: '',
        quantity: 1,
        pull_date: new Date().toISOString().split('T')[0],
        pull_earnings: 0,
        direct_costs: 0,
        payment_status: 'Waiting for Payment',
        transfer_status: 'Not Transferred',
        notes: '',
        account_id: '',
      });
      fetchAllData();
    } catch (err: any) {
      alert('Error saving pull: ' + err.message);
    }
  };

  const deletePull = async (id: string) => {
    if (!confirm('Are you sure you want to delete this pull?')) return;
    await supabase.from('pulls').delete().eq('id', id);
    fetchAllData();
  };

  const saveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user) return;
    try {
      const payload = {
        ...txForm,
        user_id: session.user.id,
        amount: Number(txForm.amount) || 0,
      };
      const { error } = await supabase
        .from('financial_transactions')
        .insert([payload]);
      if (error) throw error;
      setTxForm({
        description: '',
        amount: 0,
        category: 'Subscriptions',
        transaction_date: new Date().toISOString().split('T')[0],
        transaction_type: 'EXPENSE',
        notes: '',
      });
      fetchAllData();
    } catch (err: any) {
      alert('Error saving transaction: ' + err.message);
    }
  };

  const deleteTransaction = async (id: string) => {
    await supabase.from('financial_transactions').delete().eq('id', id);
    fetchAllData();
  };

  const saveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user) return;
    try {
      const payload = { ...accountForm, user_id: session.user.id };
      const { error } = await supabase.from('accounts').insert([payload]);
      if (error) throw error;
      setAccountForm({
        account_name: '',
        platform: '',
        account_type: 'Primary',
        email_identifier: '',
        notes: '',
      });
      fetchAllData();
    } catch (err: any) {
      alert('Error saving account: ' + err.message);
    }
  };

  const deleteAccount = async (id: string) => {
    await supabase.from('accounts').delete().eq('id', id);
    fetchAllData();
  };

  const exportCSV = () => {
    const headers = [
      'Event Name,Artist,Venue,Date,Source,Purchase Price,Sale Price,Payment Status,Transfer Status',
    ];
    const rows = tickets.map((t) =>
      [
        `"${t.event_name}"`,
        `"${t.artist || ''}"`,
        `"${t.venue}"`,
        t.event_date,
        t.ticket_source,
        t.purchase_price,
        t.sale_price || 0,
        t.payment_status,
        t.transfer_status,
      ].join(',')
    );
    const csvContent =
      'data:text/csv;charset=utf-8,' + [headers, ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `ticketvault_export_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-purple-500"></div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl w-full max-w-md shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="bg-purple-600 p-3 rounded-xl text-white">
              <Box className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">TicketVault</h1>
              <p className="text-sm text-slate-400">
                Professional Ticket Resale Management
              </p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-300 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-purple-500"
                placeholder="name@example.com"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-purple-500"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-purple-600 hover:bg-purple-500 text-white font-medium py-2.5 rounded-xl transition duration-200 shadow-lg shadow-purple-600/20"
            >
              {isSignUp ? 'Create Account' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-slate-400">
            {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              onClick={() => setIsSignUp(!isSignUp)}
              className="text-purple-400 hover:underline font-medium"
            >
              {isSignUp ? 'Sign In' : 'Sign Up'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row font-sans">
      <aside className="w-full md:w-64 bg-slate-900 border-r border-slate-800 flex flex-col justify-between p-4">
        <div>
          <div className="flex items-center gap-3 px-2 py-3 mb-6">
            <div className="bg-purple-600 p-2.5 rounded-xl text-white">
              <Box className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-bold text-lg tracking-tight">TicketVault</h1>
              <p className="text-xs text-slate-400">Resale Management</p>
            </div>
          </div>

          <nav className="space-y-1">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
              { id: 'inventory', label: 'Inventory & Sales', icon: Box },
              { id: 'calendar', label: 'Calendar & Events', icon: Calendar },
              { id: 'pulls', label: 'Pull Earnings', icon: DollarSign },
              { id: 'add', label: 'Add Ticket', icon: Plus },
              { id: 'settings', label: 'Settings', icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id as any)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/20'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 truncate">
            <div className="bg-slate-800 p-2 rounded-lg text-slate-300">
              <User className="w-4 h-4" />
            </div>
            <span className="text-xs text-slate-300 truncate">
              {session.user.email}
            </span>
          </div>
          <button
            onClick={handleLogout}
            title="Sign Out"
            className="p-2 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-red-400 transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      <main className="flex-1 p-4 md:p-8 overflow-y-auto max-h-screen">
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Dashboard Overview
                </h2>
                <p className="text-sm text-slate-400">
                  Real-time financial performance and inventory status.
                </p>
              </div>
              <button
                onClick={exportCSV}
                className="flex items-center gap-2 bg-slate-900 border border-slate-800 hover:bg-slate-800 px-4 py-2 rounded-xl text-sm font-medium transition"
              >
                <Download className="w-4 h-4" /> Export CSV
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                {
                  label: 'Net Profit',
                  val: `${netProfit.toFixed(2)} €`,
                  color: 'text-emerald-400',
                  bg: 'bg-emerald-950/20 border-emerald-900/50',
                  icon: TrendingUp,
                },
                {
                  label: 'Total Revenue',
                  val: `${totalRevenue.toFixed(2)} €`,
                  color: 'text-blue-400',
                  bg: 'bg-blue-950/20 border-blue-900/50',
                  icon: ArrowUpRight,
                },
                {
                  label: 'Total Expenses',
                  val: `${totalExpenses.toFixed(2)} €`,
                  color: 'text-orange-400',
                  bg: 'bg-orange-950/20 border-orange-900/50',
                  icon: ArrowDownRight,
                },
                {
                  label: 'Inventory Value',
                  val: `${inventoryValue.toFixed(2)} €`,
                  color: 'text-purple-400',
                  bg: 'bg-purple-950/20 border-purple-900/50',
                  icon: Box,
                },
                {
                  label: 'Pull Earnings',
                  val: `${totalPullEarningsNet.toFixed(2)} €`,
                  color: 'text-emerald-400',
                  bg: 'bg-emerald-950/20 border-emerald-900/50',
                  icon: DollarSign,
                },
              ].map((s, idx) => {
                const Icon = s.icon;
                return (
                  <div
                    key={idx}
                    className={`p-4 rounded-2xl border ${s.bg} backdrop-blur flex flex-col justify-between`}
                  >
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs text-slate-400 font-medium">
                        {s.label}
                      </span>
                      <Icon className={`w-4 h-4 ${s.color}`} />
                    </div>
                    <div className={`text-xl font-bold ${s.color}`}>
                      {s.val}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-slate-400 mb-1">Sold Tickets</div>
                <div className="text-lg font-bold text-slate-100">
                  {soldTicketsCount}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-slate-400 mb-1">
                  Unsold Tickets
                </div>
                <div className="text-lg font-bold text-slate-100">
                  {unsoldTicketsCount}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-slate-400 mb-1">
                  Pending Transfers
                </div>
                <div className="text-lg font-bold text-orange-400">
                  {pendingTransfersCount}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-slate-400 mb-1">
                  Pending Payments
                </div>
                <div className="text-lg font-bold text-orange-400">
                  {pendingPaymentsCount}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
                <h3 className="text-sm font-semibold mb-4 text-slate-300">
                  Revenue vs Expenses
                </h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        {
                          name: 'Financials',
                          Revenue: totalRevenue,
                          Expenses: totalExpenses,
                        },
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" stroke="#64748b" />
                      <YAxis stroke="#64748b" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '12px',
                        }}
                      />
                      <Legend />
                      <Bar
                        dataKey="Revenue"
                        fill="#3b82f6"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="Expenses"
                        fill="#f97316"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
                <h3 className="text-sm font-semibold mb-4 text-slate-300">
                  Ticket Sources Distribution
                </h3>
                <div className="h-64 flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        {
                          name: 'Bought',
                          count: tickets.filter(
                            (t) => t.ticket_source === 'BOUGHT'
                          ).length,
                        },
                        {
                          name: 'Pulled for Me',
                          count: tickets.filter(
                            (t) => t.ticket_source === 'PULLED_FOR_ME'
                          ).length,
                        },
                        { name: 'Pulls for Others', count: pulls.length },
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" stroke="#64748b" />
                      <YAxis stroke="#64748b" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '12px',
                        }}
                      />
                      <Bar
                        dataKey="count"
                        fill="#8b5cf6"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'inventory' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Inventory & Sales
                </h2>
                <p className="text-sm text-slate-400">
                  Manage your ticket stock, sales statuses, and tracking.
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingTicketId(null);
                  setActiveTab('add');
                }}
                className="bg-purple-600 hover:bg-purple-500 text-white font-medium px-4 py-2.5 rounded-xl transition shadow-lg shadow-purple-600/20 flex items-center gap-2"
              >
                <Plus className="w-4 h-4" /> Add Ticket
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 items-center justify-between bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search event, venue, buyer..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                {[
                  'All',
                  'In Stock',
                  'Listed',
                  'Sold',
                  'Pending Transfer',
                  'BOUGHT',
                  'PULLED_FOR_ME',
                ].map((filter) => (
                  <button
                    key={filter}
                    onClick={() => setInventoryFilter(filter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      inventoryFilter === filter
                        ? 'bg-purple-600 text-white'
                        : 'bg-slate-950 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400 bg-slate-950/50">
                      <th className="p-4">Event</th>
                      <th className="p-4">Date</th>
                      <th className="p-4">Source</th>
                      <th className="p-4">Sec / Row / Seat</th>
                      <th className="p-4">Cost / Sell</th>
                      <th className="p-4">Profit</th>
                      <th className="p-4">Payment</th>
                      <th className="p-4">Transfer</th>
                      <th className="p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 text-sm">
                    {tickets
                      .filter((t) => {
                        const matchQuery =
                          t.event_name
                            .toLowerCase()
                            .includes(searchQuery.toLowerCase()) ||
                          t.venue
                            .toLowerCase()
                            .includes(searchQuery.toLowerCase());
                        if (!matchQuery) return false;
                        if (inventoryFilter === 'In Stock')
                          return !t.sale_price || t.sale_price === 0;
                        if (inventoryFilter === 'Sold')
                          return t.sale_price && t.sale_price > 0;
                        if (inventoryFilter === 'Pending Transfer')
                          return t.transfer_status === 'Pending Transfer';
                        if (inventoryFilter === 'BOUGHT')
                          return t.ticket_source === 'BOUGHT';
                        if (inventoryFilter === 'PULLED_FOR_ME')
                          return t.ticket_source === 'PULLED_FOR_ME';
                        return true;
                      })
                      .map((t) => {
                        const profit = calculateTicketProfit(t);
                        return (
                          <tr
                            key={t.id}
                            className="hover:bg-slate-800/40 transition"
                          >
                            <td className="p-4 font-medium text-slate-100">
                              {t.event_name}
                              <div className="text-xs text-slate-400">
                                {t.venue}
                              </div>
                            </td>
                            <td className="p-4 text-slate-300">
                              {formatDate(t.event_date)}
                            </td>
                            <td className="p-4">
                              <span
                                className={`px-2 py-1 rounded-md text-xs font-semibold ${
                                  t.ticket_source === 'BOUGHT'
                                    ? 'bg-blue-950 text-blue-400 border border-blue-900'
                                    : 'bg-purple-950 text-purple-400 border border-purple-900'
                                }`}
                              >
                                {t.ticket_source}
                              </span>
                            </td>
                            <td className="p-4 text-slate-300">
                              {t.section || '-'} / {t.row || '-'} /{' '}
                              {t.seat || '-'}
                            </td>
                            <td className="p-4">
                              <div className="text-slate-100">
                                {(t.ticket_source === 'BOUGHT'
                                  ? t.purchase_price
                                  : t.purchase_price + t.pull_fee
                                ).toFixed(2)}{' '}
                                €
                              </div>
                              <div className="text-xs text-emerald-400">
                                {t.sale_price
                                  ? `${t.sale_price.toFixed(2)} €`
                                  : 'Unsold'}
                              </div>
                            </td>
                            <td
                              className={`p-4 font-semibold ${
                                profit >= 0
                                  ? 'text-emerald-400'
                                  : 'text-red-400'
                              }`}
                            >
                              {t.sale_price ? `${profit.toFixed(2)} €` : '-'}
                            </td>
                            <td className="p-4">
                              <span
                                className={`px-2 py-1 rounded-md text-xs font-medium ${
                                  t.payment_status === 'Paid'
                                    ? 'bg-emerald-950 text-emerald-400'
                                    : 'bg-amber-950 text-amber-400'
                                }`}
                              >
                                {t.payment_status}
                              </span>
                            </td>
                            <td className="p-4">
                              <span
                                className={`px-2 py-1 rounded-md text-xs font-medium ${
                                  t.transfer_status === 'Transferred'
                                    ? 'bg-emerald-950 text-emerald-400'
                                    : 'bg-orange-950 text-orange-400'
                                }`}
                              >
                                {t.transfer_status}
                              </span>
                            </td>
                            <td className="p-4 text-right space-x-2">
                              <button
                                onClick={() => {
                                  setEditingTicketId(t.id);
                                  setTicketForm(t);
                                  setActiveTab('add');
                                }}
                                className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 transition"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => duplicateTicket(t)}
                                className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 transition"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => deleteTicket(t.id)}
                                className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-red-400 transition"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'calendar' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">
                Calendar & Events
              </h2>
              <p className="text-sm text-slate-400">
                Scheduled events for purchased tickets and client pulls.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="bg-slate-900 border border-slate-800 p-5 rounded-2xl flex flex-col justify-between"
                >
                  <div>
                    <div className="flex justify-between items-start mb-3">
                      <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-950 text-purple-400 border border-purple-900">
                        {t.ticket_source}
                      </span>
                      <span className="text-xs font-medium text-slate-400">
                        {formatDate(t.event_date)}
                      </span>
                    </div>
                    <h3 className="font-bold text-lg text-slate-100 mb-1">
                      {t.event_name}
                    </h3>
                    <p className="text-sm text-slate-400 mb-4">{t.venue}</p>
                  </div>
                  <div className="pt-4 border-t border-slate-800 flex justify-between items-center text-xs">
                    <span className="text-slate-400">
                      Transfer:{' '}
                      <strong className="text-slate-200">
                        {t.transfer_status}
                      </strong>
                    </span>
                    <span className="text-emerald-400 font-semibold">
                      {t.sale_price
                        ? `${t.sale_price.toFixed(2)} €`
                        : 'In Stock'}
                    </span>
                  </div>
                </div>
              ))}

              {pulls.map((p) => (
                <div
                  key={p.id}
                  className="bg-slate-900 border border-orange-900/40 p-5 rounded-2xl flex flex-col justify-between"
                >
                  <div>
                    <div className="flex justify-between items-start mb-3">
                      <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-orange-950 text-orange-400 border border-orange-900">
                        PULLED FOR SOMEONE
                      </span>
                      <span className="text-xs font-medium text-slate-400">
                        {formatDate(p.event_date)}
                      </span>
                    </div>
                    <h3 className="font-bold text-lg text-slate-100 mb-1">
                      {p.event_name}
                    </h3>
                    <p className="text-sm text-slate-400 mb-4">
                      For: {p.person_pulled_for}
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-800 flex justify-between items-center text-xs">
                    <span className="text-slate-400">
                      Transfer:{' '}
                      <strong className="text-slate-200">
                        {p.transfer_status}
                      </strong>
                    </span>
                    <span className="text-emerald-400 font-semibold">
                      Earnings: {p.pull_earnings.toFixed(2)} €
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'pulls' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Pull Earnings & Management
                </h2>
                <p className="text-sm text-slate-400">
                  Track client pulls, transfer statuses, and account sources.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <div className="text-xs text-slate-400 mb-1">
                  Total Pull Earnings
                </div>
                <div className="text-2xl font-bold text-emerald-400">
                  {totalPullEarningsNet.toFixed(2)} €
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <div className="text-xs text-slate-400 mb-1">
                  Total Pulls Completed
                </div>
                <div className="text-2xl font-bold text-slate-100">
                  {pulls.length}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <div className="text-xs text-slate-400 mb-1">
                  Pending Transfers
                </div>
                <div className="text-2xl font-bold text-orange-400">
                  {
                    pulls.filter(
                      (p) => p.transfer_status === 'Pending Transfer'
                    ).length
                  }
                </div>
              </div>
            </div>

            {/* ADD / EDIT PULL FORM */}
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
              <h3 className="text-lg font-semibold mb-4 text-slate-200">
                {editingPullId ? 'Edit Pull Record' : 'Record New Client Pull'}
              </h3>
              <form
                onSubmit={savePull}
                className="grid grid-cols-1 sm:grid-cols-3 gap-4"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Event Name
                  </label>
                  <input
                    type="text"
                    required
                    value={pullForm.event_name}
                    onChange={(e) =>
                      setPullForm({ ...pullForm, event_name: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Event Date
                  </label>
                  <input
                    type="date"
                    required
                    value={
                      pullForm.event_date
                        ? pullForm.event_date.split('T')[0]
                        : ''
                    }
                    onChange={(e) =>
                      setPullForm({ ...pullForm, event_date: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Person Pulled For
                  </label>
                  <input
                    type="text"
                    required
                    value={pullForm.person_pulled_for}
                    onChange={(e) =>
                      setPullForm({
                        ...pullForm,
                        person_pulled_for: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Account Used
                  </label>
                  <select
                    value={pullForm.account_id || ''}
                    onChange={(e) =>
                      setPullForm({ ...pullForm, account_id: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  >
                    <option value="">Select Account / Email</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.account_name} ({acc.platform})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Pull Earnings (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={pullForm.pull_earnings}
                    onChange={(e) =>
                      setPullForm({
                        ...pullForm,
                        pull_earnings: Number(e.target.value),
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Transfer Status
                  </label>
                  <select
                    value={pullForm.transfer_status}
                    onChange={(e) =>
                      setPullForm({
                        ...pullForm,
                        transfer_status: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  >
                    <option value="Not Transferred">Not Transferred</option>
                    <option value="Pending Transfer">Pending Transfer</option>
                    <option value="Transferred">Transferred</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Payment Status
                  </label>
                  <select
                    value={pullForm.payment_status}
                    onChange={(e) =>
                      setPullForm({
                        ...pullForm,
                        payment_status: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  >
                    <option value="Waiting for Payment">
                      Waiting for Payment
                    </option>
                    <option value="Partially Paid">Partially Paid</option>
                    <option value="Paid">Paid</option>
                  </select>
                </div>
                <div className="sm:col-span-3 flex justify-end gap-2">
                  {editingPullId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPullId(null);
                        setPullForm({
                          event_name: '',
                          event_date: new Date().toISOString().split('T')[0],
                          person_pulled_for: '',
                          quantity: 1,
                          pull_date: new Date().toISOString().split('T')[0],
                          pull_earnings: 0,
                          direct_costs: 0,
                          payment_status: 'Waiting for Payment',
                          transfer_status: 'Not Transferred',
                          notes: '',
                          account_id: '',
                        });
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-800 text-sm"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className="bg-purple-600 hover:bg-purple-500 text-white font-medium px-6 py-2 rounded-xl transition"
                  >
                    {editingPullId ? 'Update Pull' : 'Save Pull Record'}
                  </button>
                </div>
              </form>
            </div>

            {/* PULLS TABLE WITH QUICK TOGGLE ACTIONS */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400 bg-slate-950/50">
                    <th className="p-4">Event</th>
                    <th className="p-4">Date</th>
                    <th className="p-4">Pulled For</th>
                    <th className="p-4">Account / Email</th>
                    <th className="p-4">Earnings</th>
                    <th className="p-4">Payment Status (Click to Toggle)</th>
                    <th className="p-4">Transfer Status (Click to Toggle)</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-sm">
                  {pulls.map((p) => {
                    const acc = accounts.find((a) => a.id === p.account_id);

                    // Quick Toggle Payment Status function
                    const togglePaymentStatus = async () => {
                      const nextStatus =
                        p.payment_status === 'Waiting for Payment'
                          ? 'Partially Paid'
                          : p.payment_status === 'Partially Paid'
                          ? 'Paid'
                          : 'Waiting for Payment';
                      await supabase
                        .from('pulls')
                        .update({ payment_status: nextStatus })
                        .eq('id', p.id);
                      fetchAllData();
                    };

                    // Quick Toggle Transfer Status function
                    const toggleTransferStatus = async () => {
                      const nextStatus =
                        p.transfer_status === 'Not Transferred'
                          ? 'Pending Transfer'
                          : p.transfer_status === 'Pending Transfer'
                          ? 'Transferred'
                          : 'Not Transferred';
                      await supabase
                        .from('pulls')
                        .update({ transfer_status: nextStatus })
                        .eq('id', p.id);
                      fetchAllData();
                    };

                    return (
                      <tr
                        key={p.id}
                        className="hover:bg-slate-800/40 transition"
                      >
                        <td className="p-4 font-medium text-slate-100">
                          {p.event_name}
                        </td>
                        <td className="p-4 text-slate-300">
                          {formatDate(p.event_date)}
                        </td>
                        <td className="p-4 text-slate-300">
                          {p.person_pulled_for}
                        </td>
                        <td className="p-4 text-purple-400 font-medium">
                          {acc
                            ? `${acc.account_name} (${acc.platform})`
                            : 'Unassigned'}
                        </td>
                        <td className="p-4 font-semibold text-emerald-400">
                          {p.pull_earnings.toFixed(2)} €
                        </td>
                        <td className="p-4">
                          <button
                            onClick={togglePaymentStatus}
                            title="Click to cycle payment status"
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer hover:opacity-80 ${
                              p.payment_status === 'Paid'
                                ? 'bg-emerald-950 text-emerald-400 border border-emerald-900'
                                : p.payment_status === 'Partially Paid'
                                ? 'bg-blue-950 text-blue-400 border border-blue-900'
                                : 'bg-amber-950 text-amber-400 border border-amber-900'
                            }`}
                          >
                            {p.payment_status} 🔄
                          </button>
                        </td>
                        <td className="p-4">
                          <button
                            onClick={toggleTransferStatus}
                            title="Click to cycle transfer status"
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer hover:opacity-80 ${
                              p.transfer_status === 'Transferred'
                                ? 'bg-emerald-950 text-emerald-400 border border-emerald-900'
                                : p.transfer_status === 'Pending Transfer'
                                ? 'bg-orange-950 text-orange-400 border border-orange-900'
                                : 'bg-slate-800 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {p.transfer_status} 🔄
                          </button>
                        </td>
                        <td className="p-4 text-right space-x-2">
                          <button
                            onClick={() => {
                              setEditingPullId(p.id);
                              setPullForm(p);
                            }}
                            className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 transition"
                            title="Edit Pull"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => deletePull(p.id)}
                            className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-red-400 transition"
                            title="Delete Pull"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'add' && (
          <div className="space-y-6 max-w-4xl mx-auto">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">
                {editingTicketId ? 'Edit Ticket' : 'Add New Ticket'}
              </h2>
              <p className="text-sm text-slate-400">
                Configure ticket details, source type, pricing, and statuses.
              </p>
            </div>

            <form
              onSubmit={saveTicket}
              className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Ticket Source Type
                  </label>
                  <select
                    value={ticketForm.ticket_source}
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        ticket_source: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  >
                    <option value="BOUGHT">BOUGHT (My Ticket)</option>
                    <option value="PULLED_FOR_ME">
                      PULLED FOR ME (Someone pulled for me)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Event Name
                  </label>
                  <input
                    type="text"
                    required
                    value={ticketForm.event_name}
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        event_name: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Artist
                  </label>
                  <input
                    type="text"
                    value={ticketForm.artist || ''}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, artist: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Venue
                  </label>
                  <input
                    type="text"
                    required
                    value={ticketForm.venue}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, venue: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Event Date
                  </label>
                  <input
                    type="date"
                    required
                    value={
                      ticketForm.event_date
                        ? ticketForm.event_date.split('T')[0]
                        : ''
                    }
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        event_date: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Quantity
                  </label>
                  <input
                    type="number"
                    required
                    value={ticketForm.quantity}
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        quantity: Number(e.target.value),
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Section
                  </label>
                  <input
                    type="text"
                    value={ticketForm.section || ''}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, section: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Row / Seat
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Row"
                      value={ticketForm.row || ''}
                      onChange={(e) =>
                        setTicketForm({ ...ticketForm, row: e.target.value })
                      }
                      className="w-1/2 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Seat"
                      value={ticketForm.seat || ''}
                      onChange={(e) =>
                        setTicketForm({ ...ticketForm, seat: e.target.value })
                      }
                      className="w-1/2 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Purchase Price (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={ticketForm.purchase_price}
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        purchase_price: Number(e.target.value),
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                {ticketForm.ticket_source === 'PULLED_FOR_ME' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Pull Fee (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={ticketForm.pull_fee}
                      onChange={(e) =>
                        setTicketForm({
                          ...ticketForm,
                          pull_fee: Number(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Sale Price (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={ticketForm.sale_price}
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        sale_price: Number(e.target.value),
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Selling Fees (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={ticketForm.selling_fees}
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        selling_fees: Number(e.target.value),
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Payment Status
                  </label>
                  <select
                    value={ticketForm.payment_status}
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        payment_status: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  >
                    <option value="Waiting for Payment">
                      Waiting for Payment
                    </option>
                    <option value="Partially Paid">Partially Paid</option>
                    <option value="Paid">Paid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Transfer Status
                  </label>
                  <select
                    value={ticketForm.transfer_status}
                    onChange={(e) =>
                      setTicketForm({
                        ...ticketForm,
                        transfer_status: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm"
                  >
                    <option value="Not Transferred">Not Transferred</option>
                    <option value="Pending Transfer">Pending Transfer</option>
                    <option value="Transferred">Transferred</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className="px-6 py-2.5 rounded-xl border border-slate-800 hover:bg-slate-800 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-purple-600 hover:bg-purple-500 text-white font-medium px-6 py-2.5 rounded-xl transition shadow-lg shadow-purple-600/20 text-sm"
                >
                  Save Ticket
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-6 max-w-4xl mx-auto">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">
                Settings & Accounts
              </h2>
              <p className="text-sm text-slate-400">
                Manage accounts, proxies, other expenses, and system
                preferences.
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
              <h3 className="text-lg font-semibold mb-4 text-slate-200">
                Add Account / Profile
              </h3>
              <form
                onSubmit={saveAccount}
                className="grid grid-cols-1 sm:grid-cols-3 gap-4"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Account Name
                  </label>
                  <input
                    type="text"
                    required
                    value={accountForm.account_name}
                    onChange={(e) =>
                      setAccountForm({
                        ...accountForm,
                        account_name: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Platform
                  </label>
                  <input
                    type="text"
                    required
                    value={accountForm.platform}
                    onChange={(e) =>
                      setAccountForm({
                        ...accountForm,
                        platform: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Email / Identifier
                  </label>
                  <input
                    type="text"
                    value={accountForm.email_identifier}
                    onChange={(e) =>
                      setAccountForm({
                        ...accountForm,
                        email_identifier: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-3 flex justify-end">
                  <button
                    type="submit"
                    className="bg-purple-600 hover:bg-purple-500 text-white font-medium px-6 py-2 rounded-xl transition"
                  >
                    Save Account
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
              <h3 className="text-lg font-semibold mb-4 text-slate-200">
                Active Accounts
              </h3>
              <div className="space-y-3">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex justify-between items-center p-3 bg-slate-950 border border-slate-800 rounded-xl"
                  >
                    <div>
                      <div className="font-medium text-slate-100">
                        {acc.account_name}{' '}
                        <span className="text-xs text-purple-400">
                          ({acc.platform})
                        </span>
                      </div>
                      <div className="text-xs text-slate-400">
                        {acc.email_identifier}
                      </div>
                    </div>
                    <button
                      onClick={() => deleteAccount(acc.id)}
                      className="p-2 text-red-400 hover:bg-slate-800 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
              <h3 className="text-lg font-semibold mb-4 text-slate-200">
                Other Income & Expenses
              </h3>
              <form
                onSubmit={saveTransaction}
                className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    required
                    value={txForm.description}
                    onChange={(e) =>
                      setTxForm({ ...txForm, description: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Amount (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={txForm.amount}
                    onChange={(e) =>
                      setTxForm({ ...txForm, amount: Number(e.target.value) })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Type
                  </label>
                  <select
                    value={txForm.transaction_type}
                    onChange={(e) =>
                      setTxForm({
                        ...txForm,
                        transaction_type: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm"
                  >
                    <option value="EXPENSE">Expense</option>
                    <option value="INCOME">Income</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full bg-purple-600 hover:bg-purple-500 text-white font-medium py-2 rounded-xl transition"
                  >
                    Add Transaction
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex justify-between items-center p-3 bg-slate-950 border border-slate-800 rounded-xl"
                  >
                    <div>
                      <div className="font-medium text-slate-100">
                        {tx.description}
                      </div>
                      <div className="text-xs text-slate-400">
                        {formatDate(tx.transaction_date)} • {tx.category}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span
                        className={`font-semibold ${
                          tx.transaction_type === 'INCOME'
                            ? 'text-emerald-400'
                            : 'text-red-400'
                        }`}
                      >
                        {tx.transaction_type === 'INCOME' ? '+' : '-'}
                        {tx.amount.toFixed(2)} €
                      </span>
                      <button
                        onClick={() => deleteTransaction(tx.id)}
                        className="p-1.5 text-red-400 hover:bg-slate-800 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
