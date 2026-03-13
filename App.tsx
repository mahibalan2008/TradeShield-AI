import React, { useState, useMemo, useEffect } from 'react';
import { 
  LayoutDashboard, 
  ShieldAlert,
  Globe,
  FileText,
  BarChart3,
  Plus,
  X,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  Filter,
  Info,
  ChevronRight,
  ExternalLink,
  TrendingUp
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell 
} from 'recharts';
import { 
  ComposableMap, 
  Geographies, 
  Geography, 
  Line, 
  Marker,
  Graticule
} from "react-simple-maps";
import { motion, AnimatePresence } from 'motion/react';
import { TradeTransaction, NetworkData } from './types';
import NetworkGraph from './components/NetworkGraph';

const COLORS = ['#10b981', '#f59e0b', '#ef4444'];

const geoUrl = "https://raw.githubusercontent.com/lotusms/world-map-data/main/world.json";

const COUNTRY_COORDS: Record<string, [number, number]> = {
  "India": [78.9629, 20.5937],
  "UAE": [53.8478, 23.4241],
  "Turkey": [35.2433, 38.9637],
  "Germany": [10.4515, 51.1657],
  "USA": [-95.7129, 37.0902],
  "Taiwan": [120.9605, 23.6978],
  "Russia": [105.3188, 61.5240],
  "Egypt": [30.8025, 26.8206],
  "Norway": [8.4689, 60.4720],
  "Switzerland": [8.2275, 46.8182],
  "Cayman Islands": [-80.5669, 19.5135],
  "Nigeria": [8.6753, 9.0820],
  "Singapore": [103.8198, 1.3521],
  "Hong Kong": [114.1772, 22.3027],
  "Panama": [-80.7821, 8.5380],
  "Bermuda": [-64.7505, 32.3078],
};

export default function App() {
  const [searchTerm, setSearchTerm] = useState('');
  const [activePage, setActivePage] = useState<'Dashboard' | 'TradeRoutes' | 'AuditLogs' | 'Analytics' | 'Network'>('Dashboard');
  const [filterStatus, setFilterStatus] = useState<'All' | 'Flagged' | 'Safe' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [selectedTx, setSelectedTx] = useState<TradeTransaction | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [transactions, setTransactions] = useState<TradeTransaction[]>([]);
  const [networkData, setNetworkData] = useState<NetworkData>({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);

  // Fetch transactions from API
  const fetchTransactions = async () => {
    try {
      const [txRes, netRes] = await Promise.all([
        fetch('/api/transactions'),
        fetch('/api/network')
      ]);
      const txData = await txRes.json();
      const netData = await netRes.json();
      setTransactions(txData);
      setNetworkData(netData);
      setLoading(false);
    } catch (error) {
      console.error('Failed to fetch data:', error);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, []);

  // Form State
  const [formData, setFormData] = useState({
    id: '',
    product: '',
    marketPrice: '',
    transactionPrice: '',
    quantity: '',
    origin: '',
    destination: '',
    route: 'Direct',
    routeStops: '',
    counterparty: '',
    shippingDocId: '',
    invoiceId: ''
  });

  const calculateRisk = (data: typeof formData) => {
    const mPrice = parseFloat(data.marketPrice);
    const tPrice = parseFloat(data.transactionPrice);
    if (isNaN(mPrice) || isNaN(tPrice)) return { score: 0, tags: [], explanations: [], status: 'Safe' as const, fraudType: 'Normal' as const };

    let score = 0;
    const tags: string[] = [];
    const explanations: string[] = [];
    let fraudType: 'Normal' | 'Over-Invoicing' | 'Under-Invoicing' | 'TBML' | 'Duplicate' = 'Normal';

    const isSuspiciousCounterparty = (name: string) => {
      const suspiciousKeywords = ['shell', 'unknown', 'phantom', 'x'];
      return !name || name.trim() === '' || suspiciousKeywords.some(k => name.toLowerCase().includes(k));
    };

    const isComplexRoute = (route: string) => {
      return route === 'Complex Multi-stop' || route === 'Indirect';
    };

    // 1. Price Based Detection
    if (tPrice > mPrice) {
      fraudType = 'Over-Invoicing';
      tags.push('⚠️ Over-Invoicing Detected');
      score = 45;
      
      const percentDiff = Math.round(((tPrice - mPrice) / mPrice) * 100);
      explanations.push(`• Transaction price is ${percentDiff}% higher than market price`);
      if (isSuspiciousCounterparty(data.counterparty)) {
        explanations.push('• Counterparty is new or unverified');
      }
      if (isComplexRoute(data.route)) {
        explanations.push('• Route complexity is high');
      }
    } else if (tPrice < mPrice) {
      fraudType = 'Under-Invoicing';
      tags.push('⚠️ Under-Invoicing Detected');
      score = 45;
      
      explanations.push('• Transaction price is significantly lower than market price');
      explanations.push('• Possible tax evasion or illegal fund transfer');
    }

    // 2. TBML & Route Detection
    let tbml = false;
    const stops = data.routeStops.split(',').map(s => s.trim()).filter(s => s.length > 0);
    const highRiskHubs = ['UAE', 'Turkey', 'Cayman Islands', 'Panama', 'Bermuda', 'Singapore', 'Hong Kong', 'Nigeria'];
    const containsHighRiskHub = stops.some(stop => highRiskHubs.includes(stop));

    if (!data.shippingDocId || data.shippingDocId.trim().length < 3) {
      tags.push('Invalid/Missing Shipping Doc ID');
      explanations.push('• Missing shipping documentation');
      tbml = true;
    }
    if (!data.invoiceId || data.invoiceId.trim().length < 3) {
      tags.push('Missing Invoice ID');
      explanations.push('• Possible fake invoice');
      tbml = true;
    }

    // Route Logic
    if (data.route === 'Direct' && stops.length === 0) {
      // Normal
    } else if (stops.length > 0 && stops.length <= 2 && !containsHighRiskHub) {
      tags.push('⚠️ Abnormal Trade Route Pattern Detected');
      explanations.push('• Route includes unnecessary intermediate countries');
      explanations.push('• Trade path deviates from common shipping routes');
      tbml = true;
      score = Math.max(score, 65);
    } else if (stops.length > 2 || containsHighRiskHub) {
      tags.push('🚨 High Risk Trade Route');
      explanations.push('• Route contains too many intermediate countries');
      if (containsHighRiskHub) explanations.push('• Route includes known high-risk trade hubs');
      explanations.push('• Possible attempt to hide trade-based money laundering');
      tbml = true;
      score = Math.max(score, 90);
    }

    if (isComplexRoute(data.route)) {
      tags.push('Complex/Multi-Country Route');
      if (!explanations.includes('• Suspicious international trade route')) {
        explanations.push('• Suspicious international trade route');
      }
      tbml = true;
    }
    if (isSuspiciousCounterparty(data.counterparty)) {
      tags.push('Suspicious/Empty Counterparty');
      tbml = true;
    }

    if (tbml) {
      fraudType = 'TBML';
      if (!tags.includes('⚠️ Trade-Based Money Laundering Detected')) {
        tags.push('⚠️ Trade-Based Money Laundering Detected');
      }
      score = Math.max(score, 80);
    }

    // 3. Normal
    if (fraudType === 'Normal' && score < 30) {
      score = 15;
      explanations.push('• No suspicious patterns identified');
      explanations.push('• Transaction values within market range');
    }

    const status = (score > 60 ? 'Flagged' : score > 30 ? 'Pending' : 'Safe') as 'Flagged' | 'Pending' | 'Safe';

    return { score, tags, explanations, status, fraudType };
  };

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const { score, tags, explanations, status, fraudType } = calculateRisk(formData);
    
    const newTx: TradeTransaction = {
      id: formData.id || `TRX-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`,
      date: new Date().toISOString().split('T')[0],
      customer: 'User Entry',
      product: formData.product,
      amount: parseFloat(formData.transactionPrice) * parseFloat(formData.quantity),
      unitPrice: parseFloat(formData.transactionPrice),
      marketPrice: parseFloat(formData.marketPrice),
      quantity: parseFloat(formData.quantity),
      origin: formData.origin,
      destination: formData.destination,
      route: formData.route,
      routeStops: formData.routeStops.split(',').map(s => s.trim()).filter(s => s.length > 0),
      counterparty: formData.counterparty,
      shippingDocId: formData.shippingDocId,
      invoiceId: formData.invoiceId,
      riskScore: score,
      anomalyTags: tags,
      explanations: explanations,
      fraudType: fraudType,
      status: status
    };

    try {
      const response = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTx)
      });
      const result = await response.json();
      
      if (result.isDuplicate) {
        setNotification({ message: '⚠️ Duplicate Transaction Detected', type: 'error' });
      }

      fetchTransactions();
      setIsFormOpen(false);
      setFormData({
        id: '',
        product: '',
        marketPrice: '',
        transactionPrice: '',
        quantity: '',
        origin: '',
        destination: '',
        route: 'Direct',
        counterparty: '',
        shippingDocId: '',
        invoiceId: ''
      });
    } catch (error) {
      console.error('Failed to add transaction:', error);
    }
  };

  const [notification, setNotification] = useState<{ message: string, type: 'success' | 'error' } | null>(null);

  const handleDecision = async (id: string, decision: 'Approved' | 'Rejected') => {
    try {
      await fetch('/api/transactions/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: decision })
      });
      
      setTransactions(prev => prev.map(tx => 
        tx.id === id ? { ...tx, status: decision } : tx
      ));
      
      setNotification({
        message: decision === 'Approved' ? 'Transaction Approved' : 'Transaction Rejected & Reported',
        type: decision === 'Approved' ? 'success' : 'error'
      });

      // Auto-close notification and modal after a delay
      setTimeout(() => {
        setNotification(null);
        setSelectedTx(null);
      }, 2000);
    } catch (error) {
      console.error('Failed to save decision:', error);
    }
  };

  const handleResetSystem = async () => {
    try {
      const response = await fetch('/api/transactions', {
        method: 'DELETE'
      });
      if (response.ok) {
        setTransactions([]);
        setIsResetModalOpen(false);
        setNotification({
          message: 'System Reset Successful. Ready for new transactions.',
          type: 'success'
        });
        setTimeout(() => setNotification(null), 3000);
      }
    } catch (error) {
      console.error('Failed to reset system:', error);
      setNotification({
        message: 'Failed to reset system.',
        type: 'error'
      });
    }
  };

  const filteredTransactions = useMemo(() => {
    return transactions.filter(tx => {
      const matchesSearch = 
        tx.customer.toLowerCase().includes(searchTerm.toLowerCase()) ||
        tx.product.toLowerCase().includes(searchTerm.toLowerCase()) ||
        tx.id.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesStatus = filterStatus === 'All' || tx.status === filterStatus;
      
      return matchesSearch && matchesStatus;
    });
  }, [searchTerm, filterStatus, transactions]);

  const stats = useMemo(() => {
    if (transactions.length === 0) return { approved: 0, rejected: 0, highRisk: 0 };
    const approved = transactions.filter(t => t.status === 'Approved').length;
    const rejected = transactions.filter(t => t.status === 'Rejected').length;
    const highRisk = transactions.filter(t => t.riskScore > 60).length;
    
    return { approved, rejected, highRisk };
  }, [transactions]);

  const chartData = useMemo(() => {
    return [
      { name: 'Safe', value: transactions.filter(t => t.status === 'Safe' || t.status === 'Approved').length },
      { name: 'Pending', value: transactions.filter(t => t.status === 'Pending').length },
      { name: 'Flagged', value: transactions.filter(t => t.status === 'Flagged' || t.status === 'Rejected').length },
    ];
  }, [transactions]);

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1A1A1A] font-sans">
      {/* Notification Toast */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 20, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            className={`fixed top-0 left-1/2 -translate-x-1/2 z-[100] px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3 font-bold border ${
              notification.type === 'success' 
                ? 'bg-emerald-500 text-white border-emerald-400' 
                : 'bg-red-500 text-white border-red-400'
            }`}
          >
            {notification.type === 'success' ? <CheckCircle2 size={24} /> : <X size={24} />}
            {notification.message}
          </motion.div>
        )}
      </AnimatePresence>
      {/* Sidebar */}
      <aside className="fixed left-0 top-0 h-full w-64 bg-white border-r border-[#E5E7EB] z-50 hidden lg:block">
        <div className="p-6 border-b border-[#E5E7EB]">
          <div className="flex items-center gap-2 text-[#10b981]">
            <ShieldAlert size={28} />
            <span className="font-bold text-xl tracking-tight text-[#111827]">TradeShield AI</span>
          </div>
        </div>
        <nav className="p-4 space-y-2">
          <NavItem 
            icon={<LayoutDashboard size={20} />} 
            label="Dashboard" 
            active={activePage === 'Dashboard'} 
            onClick={() => setActivePage('Dashboard')}
          />
          <NavItem 
            icon={<Globe size={20} />} 
            label="Trade Routes" 
            active={activePage === 'TradeRoutes'} 
            onClick={() => setActivePage('TradeRoutes')}
          />
          <NavItem 
            icon={<FileText size={20} />} 
            label="Audit Logs" 
            active={activePage === 'AuditLogs'} 
            onClick={() => setActivePage('AuditLogs')}
          />
          <NavItem 
            icon={<BarChart3 size={20} />} 
            label="Analytics" 
            active={activePage === 'Analytics'} 
            onClick={() => setActivePage('Analytics')}
          />
          <NavItem 
            icon={<Globe size={20} />} 
            label="Fraud Network" 
            active={activePage === 'Network'} 
            onClick={() => setActivePage('Network')}
          />
          <button 
            onClick={() => setIsResetModalOpen(true)}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-red-500 hover:bg-red-50 font-semibold mt-4"
          >
            <X size={20} />
            Reset System
          </button>
        </nav>
        <div className="absolute bottom-0 w-full p-6 border-t border-[#E5E7EB]">
          <div className="bg-[#F3F4F6] rounded-xl p-4">
            <p className="text-xs font-semibold text-[#6B7280] uppercase tracking-wider mb-2">System Status</p>
            <div className="flex items-center gap-2 text-sm text-[#10b981]">
              <div className="w-2 h-2 rounded-full bg-[#10b981] animate-pulse" />
              AI Engine Online
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="lg:ml-64 p-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-[#111827]">
              {activePage === 'Dashboard' && 'Trade Compliance Overview'}
              {activePage === 'TradeRoutes' && 'Global Trade Routes'}
              {activePage === 'AuditLogs' && 'System Audit Logs'}
              {activePage === 'Analytics' && 'Trade Analytics'}
              {activePage === 'Network' && 'Fraud Network Detection'}
            </h1>
            <p className="text-[#6B7280]">
              {activePage === 'Dashboard' && 'Monitoring global trade transactions for anomalies and fraud.'}
              {activePage === 'TradeRoutes' && 'Analyzing origin, destination, and route complexity for suspicious patterns.'}
              {activePage === 'AuditLogs' && 'Complete history of all transaction actions and decisions.'}
              {activePage === 'Analytics' && 'Visualizing fraud distribution and risk metrics.'}
              {activePage === 'Network' && 'Analyzing transaction relationships between companies to detect suspicious networks.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {activePage === 'Dashboard' && (
              <button 
                onClick={() => setIsFormOpen(true)}
                className="flex items-center gap-2 px-4 py-2 bg-[#10b981] text-white rounded-lg font-bold hover:bg-[#059669] transition-all shadow-lg shadow-[#10b981]/20"
              >
                <Plus size={18} />
                New Transaction
              </button>
            )}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" size={18} />
              <input 
                type="text" 
                placeholder="Search..."
                className="pl-10 pr-4 py-2 bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] transition-all w-48"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </header>

        {activePage === 'Dashboard' && (
          <>
            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
              <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm flex items-center gap-4">
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl"><CheckCircle2 size={24} /></div>
                <div>
                  <p className="text-sm text-[#6B7280] font-medium">🟢 Approved Transactions</p>
                  <p className="text-2xl font-bold text-[#111827]">{stats.approved}</p>
                </div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm flex items-center gap-4">
                <div className="p-3 bg-red-50 text-red-600 rounded-xl"><X size={24} /></div>
                <div>
                  <p className="text-sm text-[#6B7280] font-medium">🔴 Rejected Transactions</p>
                  <p className="text-2xl font-bold text-[#111827]">{stats.rejected}</p>
                </div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm flex items-center gap-4">
                <div className="p-3 bg-amber-50 text-amber-600 rounded-xl"><AlertTriangle size={24} /></div>
                <div>
                  <p className="text-sm text-[#6B7280] font-medium">⚠️ High Risk Transactions</p>
                  <p className="text-2xl font-bold text-[#111827]">{stats.highRisk}</p>
                </div>
              </div>
            </div>

            {/* Transactions Table */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-sm overflow-hidden">
              <div className="p-6 border-b border-[#E5E7EB] flex items-center justify-between">
                <h3 className="text-lg font-bold">Recent Transactions</h3>
                <div className="flex gap-2">
                  {(['All', 'Flagged', 'Safe', 'Pending'] as const).map((status) => (
                    <button
                      key={status}
                      onClick={() => setFilterStatus(status)}
                      className={`px-3 py-1 text-sm rounded-full transition-all ${
                        filterStatus === status ? 'bg-[#10b981] text-white' : 'bg-[#F3F4F6] text-[#6B7280] hover:bg-[#E5E7EB]'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-[#F9FAFB] text-[#6B7280] text-xs uppercase tracking-wider">
                      <th className="px-6 py-4 font-semibold">Transaction ID</th>
                      <th className="px-6 py-4 font-semibold">Product Name</th>
                      <th className="px-6 py-4 font-semibold">Market Price</th>
                      <th className="px-6 py-4 font-semibold">Transaction Price</th>
                      <th className="px-6 py-4 font-semibold">Fraud Type</th>
                      <th className="px-6 py-4 font-semibold">Risk Score</th>
                      <th className="px-6 py-4 font-semibold">Status</th>
                      <th className="px-6 py-4 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#F9FAFB] transition-colors cursor-pointer" onClick={() => setSelectedTx(tx)}>
                        <td className="px-6 py-4 font-mono text-sm">{tx.id}</td>
                        <td className="px-6 py-4 font-medium">{tx.product}</td>
                        <td className="px-6 py-4 text-sm text-[#6B7280]">${tx.marketPrice?.toLocaleString()}</td>
                        <td className="px-6 py-4 font-semibold">${tx.unitPrice.toLocaleString()}</td>
                        <td className="px-6 py-4">
                          <span className={`text-xs font-bold px-2 py-1 rounded-full ${
                            tx.fraudType === 'Normal' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                          }`}>
                            {tx.fraudType === 'Normal' ? '✅ No Fraud Detected' : 
                             tx.fraudType === 'Over-Invoicing' ? '⚠️ Over-Invoicing Detected' :
                             tx.fraudType === 'Under-Invoicing' ? '⚠️ Under-Invoicing Detected' :
                             tx.fraudType === 'TBML' ? '⚠️ Trade-Based Money Laundering Detected' :
                             tx.fraudType === 'Duplicate' ? '⚠️ Duplicate Transaction Detected' : tx.fraudType}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-2 bg-[#F3F4F6] rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full ${tx.riskScore > 70 ? 'bg-red-500' : tx.riskScore > 30 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                style={{ width: `${tx.riskScore}%` }}
                              />
                            </div>
                            <span className="text-xs font-bold">{tx.riskScore}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4"><StatusBadge status={tx.status} /></td>
                        <td className="px-6 py-4 text-sm text-[#6B7280]">{tx.date}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {activePage === 'TradeRoutes' && (
          <div className="space-y-6">
            <div className="bg-white rounded-3xl border border-[#E5E7EB] shadow-sm overflow-hidden">
              <div className="p-8 border-b border-[#E5E7EB] flex items-center justify-between">
                <div>
                  <h3 className="text-2xl font-bold text-[#111827]">Suspicious Trade Route Detector</h3>
                  <p className="text-[#6B7280] mt-1">Visualizing global trade flows and detecting abnormal routing patterns.</p>
                </div>
                <div className="flex gap-4">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-emerald-500" />
                    <span className="text-xs font-bold text-[#6B7280]">Normal</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-amber-500" />
                    <span className="text-xs font-bold text-[#6B7280]">Suspicious</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-red-500" />
                    <span className="text-xs font-bold text-[#6B7280]">High Risk</span>
                  </div>
                </div>
              </div>
              
              <div className="p-8 bg-[#F9FAFB]">
                <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-inner overflow-hidden relative" style={{ height: '500px' }}>
                  <ComposableMap projectionConfig={{ scale: 140 }}>
                    <Graticule stroke="#E5E7EB" strokeWidth={0.5} />
                    <Geographies geography={geoUrl}>
                      {({ geographies }) =>
                        geographies.map((geo) => (
                          <Geography
                            key={geo.rsmKey}
                            geography={geo}
                            fill="#F3F4F6"
                            stroke="#D1D5DB"
                            strokeWidth={0.5}
                            style={{
                              default: { outline: "none" },
                              hover: { fill: "#E5E7EB", outline: "none" },
                              pressed: { outline: "none" },
                            }}
                          />
                        ))
                      }
                    </Geographies>
                    
                    {transactions.map((tx) => {
                      const originCoord = COUNTRY_COORDS[tx.origin];
                      const destCoord = COUNTRY_COORDS[tx.destination];
                      if (!originCoord || !destCoord) return null;

                      const stopsCoords = tx.routeStops
                        .map(stop => COUNTRY_COORDS[stop])
                        .filter((coord): coord is [number, number] => !!coord);
                      
                      const fullRoute = [originCoord, ...stopsCoords, destCoord];
                      const isHighRisk = tx.riskScore > 80;
                      const isSuspicious = tx.riskScore > 50 && tx.riskScore <= 80;
                      const color = isHighRisk ? "#EF4444" : isSuspicious ? "#F59E0B" : "#10B981";

                      return (
                        <React.Fragment key={tx.id}>
                          {/* Draw Lines */}
                          {fullRoute.map((coord, i) => {
                            if (i === fullRoute.length - 1) return null;
                            return (
                              <Line
                                key={`${tx.id}-line-${i}`}
                                from={coord}
                                to={fullRoute[i + 1]}
                                stroke={color}
                                strokeWidth={isHighRisk ? 3 : 2}
                                strokeLinecap="round"
                                strokeDasharray={isSuspicious ? "4 4" : "none"}
                              />
                            );
                          })}

                          {/* Markers */}
                          <Marker coordinates={originCoord}>
                            <circle r={4} fill="#111827" />
                            <text textAnchor="middle" y={-10} style={{ fontSize: '8px', fontWeight: 'bold', fill: '#111827' }}>{tx.origin}</text>
                          </Marker>
                          
                          {stopsCoords.map((coord, i) => (
                            <Marker key={`${tx.id}-stop-${i}`} coordinates={coord}>
                              <circle r={3} fill={color} />
                              {isHighRisk && (
                                <g transform="translate(-6, -20)">
                                  <AlertTriangle size={12} className="text-red-500" />
                                </g>
                              )}
                            </Marker>
                          ))}

                          <Marker coordinates={destCoord}>
                            <circle r={4} fill="#111827" />
                            <text textAnchor="middle" y={15} style={{ fontSize: '8px', fontWeight: 'bold', fill: '#111827' }}>{tx.destination}</text>
                          </Marker>
                        </React.Fragment>
                      );
                    })}
                  </ComposableMap>
                  
                  {/* Map Overlay Info */}
                  <div className="absolute bottom-6 left-6 bg-white/90 backdrop-blur-md p-4 rounded-xl border border-[#E5E7EB] shadow-lg max-w-xs">
                    <h4 className="text-xs font-black uppercase tracking-widest text-[#6B7280] mb-2">Active Analysis</h4>
                    <p className="text-sm font-bold text-[#111827]">Monitoring {transactions.length} global trade routes in real-time.</p>
                  </div>
                </div>
              </div>

              <div className="p-8">
                <h4 className="text-lg font-bold mb-6 flex items-center gap-2"><Globe size={20} className="text-[#10b981]" /> Route Risk Analysis</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {transactions.filter(t => t.routeStops.length > 0 || t.riskScore > 50).map(tx => (
                    <div key={tx.id} className={`p-6 rounded-2xl border ${tx.riskScore > 80 ? 'bg-red-50 border-red-100' : 'bg-amber-50 border-amber-100'}`}>
                      <div className="flex items-start justify-between mb-4">
                        <div>
                          <span className={`px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-wider ${tx.riskScore > 80 ? 'bg-red-500 text-white' : 'bg-amber-500 text-white'}`}>
                            {tx.riskScore > 80 ? 'High Risk Route' : 'Suspicious Route'}
                          </span>
                          <h5 className="text-sm font-bold mt-2">{tx.origin} → {tx.routeStops.join(' → ')} → {tx.destination}</h5>
                        </div>
                        <span className="text-xs font-mono text-[#6B7280]">{tx.id}</span>
                      </div>
                      <div className="space-y-2">
                        {tx.explanations.filter(e => e.includes('Route') || e.includes('country')).map((exp, i) => (
                          <p key={i} className="text-xs text-[#4B5563] flex items-start gap-2">
                            <span className="mt-1 w-1 h-1 rounded-full bg-current shrink-0" />
                            {exp.replace('• ', '')}
                          </p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activePage === 'AuditLogs' && (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-sm overflow-hidden">
            <div className="p-6 border-b border-[#E5E7EB]">
              <h3 className="text-lg font-bold">Transaction Audit History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-[#F9FAFB] text-[#6B7280] text-xs uppercase tracking-wider">
                    <th className="px-6 py-4 font-semibold">Transaction ID</th>
                    <th className="px-6 py-4 font-semibold">Product Name</th>
                    <th className="px-6 py-4 font-semibold">Fraud Type</th>
                    <th className="px-6 py-4 font-semibold">Risk Score</th>
                    <th className="px-6 py-4 font-semibold">Status</th>
                    <th className="px-6 py-4 font-semibold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-6 py-4 font-mono text-sm">{tx.id}</td>
                      <td className="px-6 py-4 font-medium">{tx.product}</td>
                      <td className="px-6 py-4 text-xs font-bold">{tx.fraudType}</td>
                      <td className="px-6 py-4 font-bold">{tx.riskScore}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded-full text-[10px] font-black uppercase tracking-tighter ${
                          tx.status === 'Approved' ? 'bg-emerald-500 text-white' : 
                          tx.status === 'Rejected' ? 'bg-red-500 text-white' : 'bg-amber-500 text-white'
                        }`}>
                          {tx.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-[#6B7280]">{tx.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activePage === 'Analytics' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm">
                <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
                  <TrendingUp size={20} className="text-[#10b981]" />
                  Risk Distribution by Volume
                </h3>
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={transactions}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                      <XAxis dataKey="id" axisLine={false} tickLine={false} tick={{fill: '#9CA3AF', fontSize: 12}} />
                      <YAxis axisLine={false} tickLine={false} tick={{fill: '#9CA3AF', fontSize: 12}} />
                      <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)' }} />
                      <Bar dataKey="riskScore" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm">
                <h3 className="text-lg font-bold mb-6">Security Status (Approved vs Rejected)</h3>
                <div className="h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={chartData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                        {chartData.map((entry, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-3 mt-4">
                  {chartData.map((item, i) => (
                    <div key={item.name} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{backgroundColor: COLORS[i]}} />
                        <span className="text-[#6B7280]">{item.name}</span>
                      </div>
                      <span className="font-semibold">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            
            <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm">
              <h3 className="text-lg font-bold mb-6">Fraud Type Distribution</h3>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                {['Normal', 'Over-Invoicing', 'Under-Invoicing', 'TBML', 'Duplicate'].map(type => {
                  const count = transactions.filter(t => t.fraudType === type).length;
                  const percentage = transactions.length > 0 ? Math.round((count / transactions.length) * 100) : 0;
                  return (
                    <div key={type} className="p-4 bg-[#F9FAFB] rounded-xl border border-[#E5E7EB]">
                      <p className="text-xs text-[#6B7280] font-bold uppercase mb-1">{type}</p>
                      <p className="text-xl font-bold">{count}</p>
                      <div className="w-full h-1.5 bg-[#E5E7EB] rounded-full mt-2">
                        <div 
                          className={`h-full rounded-full ${type === 'Normal' ? 'bg-emerald-500' : 'bg-red-500'}`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activePage === 'Network' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2">
                <NetworkGraph data={networkData} />
              </div>
              <div className="space-y-6">
                <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm">
                  <h3 className="text-lg font-bold text-[#111827] mb-4 flex items-center gap-2">
                    <AlertTriangle className="text-red-500" size={20} />
                    Network Alerts
                  </h3>
                  <div className="space-y-4">
                    {networkData.nodes.filter(n => n.isSuspicious).map(node => (
                      <div key={node.id} className="p-4 bg-red-50 border border-red-100 rounded-xl">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-red-700">{node.name}</span>
                          <span className="px-2 py-0.5 bg-red-100 text-red-600 text-[10px] font-bold rounded-full uppercase">High Risk</span>
                        </div>
                        <p className="text-xs text-red-600 mb-2 font-semibold">⚠️ Fraud Network Detected</p>
                        <ul className="text-[11px] text-red-500 space-y-1">
                          <li>• Involved in {node.transactionCount} suspicious transactions</li>
                          <li>• Repeated price manipulation detected</li>
                          <li>• Possible trade-based money laundering network</li>
                        </ul>
                      </div>
                    ))}
                    {networkData.nodes.filter(n => n.isSuspicious).length === 0 && (
                      <div className="text-center py-8">
                        <CheckCircle2 className="mx-auto text-green-500 mb-2" size={32} />
                        <p className="text-sm text-[#6B7280]">No suspicious networks detected.</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-[#111827] p-6 rounded-2xl text-white">
                  <h3 className="font-bold mb-4 flex items-center gap-2">
                    <Info size={18} className="text-[#10b981]" />
                    Network Insights
                  </h3>
                  <div className="space-y-4 text-sm text-gray-400">
                    <div className="flex justify-between items-center">
                      <span>Total Entities</span>
                      <span className="text-white font-mono">{networkData.nodes.length}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Active Links</span>
                      <span className="text-white font-mono">{networkData.links.length}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Suspicious Nodes</span>
                      <span className="text-red-400 font-mono">{networkData.nodes.filter(n => n.isSuspicious).length}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* New Transaction Modal */}
      <AnimatePresence>
        {isFormOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsFormOpen(false)} className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[60]" />
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-2xl bg-white shadow-2xl z-[70] rounded-3xl overflow-hidden">
              <div className="p-8">
                <div className="flex items-center justify-between mb-8">
                  <h2 className="text-2xl font-bold">Analyze New Transaction</h2>
                  <button onClick={() => setIsFormOpen(false)} className="p-2 hover:bg-[#F3F4F6] rounded-full transition-colors"><X size={24} /></button>
                </div>

                <form onSubmit={handleAddTransaction} className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Transaction ID</label>
                    <input required type="text" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.id} onChange={e => setFormData({...formData, id: e.target.value})} placeholder="TRX-000" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Product Name</label>
                    <input required type="text" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.product} onChange={e => setFormData({...formData, product: e.target.value})} placeholder="e.g. Copper" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Market Price (Unit)</label>
                    <input required type="number" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.marketPrice} onChange={e => setFormData({...formData, marketPrice: e.target.value})} placeholder="0.00" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Transaction Price (Unit)</label>
                    <input required type="number" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.transactionPrice} onChange={e => setFormData({...formData, transactionPrice: e.target.value})} placeholder="0.00" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Quantity</label>
                    <input required type="number" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.quantity} onChange={e => setFormData({...formData, quantity: e.target.value})} placeholder="0" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Counterparty Name</label>
                    <input required type="text" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.counterparty} onChange={e => setFormData({...formData, counterparty: e.target.value})} placeholder="e.g. Global Trade Co" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Shipping Doc ID</label>
                    <input required type="text" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.shippingDocId} onChange={e => setFormData({...formData, shippingDocId: e.target.value})} placeholder="DOC-000" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Invoice ID</label>
                    <input required type="text" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.invoiceId} onChange={e => setFormData({...formData, invoiceId: e.target.value})} placeholder="INV-000" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Origin Country</label>
                    <input required type="text" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.origin} onChange={e => setFormData({...formData, origin: e.target.value})} placeholder="e.g. India" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Destination Country</label>
                    <input required type="text" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.destination} onChange={e => setFormData({...formData, destination: e.target.value})} placeholder="e.g. UAE" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Route Stops (Intermediate Countries, comma separated)</label>
                    <input type="text" className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:ring-2 focus:ring-[#10b981]/20 focus:border-[#10b981] outline-none" value={formData.routeStops} onChange={e => setFormData({...formData, routeStops: e.target.value})} placeholder="e.g. UAE, Turkey" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-bold text-[#6B7280] uppercase mb-1">Route Complexity</label>
                    <select className="w-full px-4 py-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl outline-none focus:ring-2 focus:ring-[#10b981]/20" value={formData.route} onChange={e => setFormData({...formData, route: e.target.value})}>
                      <option value="Direct">Direct Route (Low Risk)</option>
                      <option value="Indirect">Indirect Route (Medium Risk)</option>
                      <option value="Complex Multi-stop">Complex Multi-stop (High Risk)</option>
                    </select>
                  </div>
                  <div className="col-span-2 pt-2">
                    <button type="submit" className="w-full py-3 bg-[#10b981] text-white rounded-2xl font-bold text-lg hover:bg-[#059669] transition-all shadow-xl shadow-[#10b981]/20">
                      Run Fraud Detection Algorithm
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Transaction Detail Modal */}
      <AnimatePresence>
        {selectedTx && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelectedTx(null)} className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[60]" />
            <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', damping: 25, stiffness: 200 }} className="fixed right-0 top-0 h-full w-full max-w-md bg-white shadow-2xl z-[70] p-8 overflow-y-auto">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-bold">Transaction Details</h2>
                <button onClick={() => setSelectedTx(null)} className="p-2 hover:bg-[#F3F4F6] rounded-full transition-colors"><X size={24} /></button>
              </div>
              <div className="space-y-6">
                <div className="bg-[#F9FAFB] p-6 rounded-2xl border border-[#E5E7EB]">
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-sm text-[#6B7280]">Fraud Type Detected</span>
                    <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                      selectedTx.fraudType === 'Normal' ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'
                    }`}>
                      {selectedTx.fraudType === 'Normal' ? '✅ No Fraud Detected' : `⚠️ ${selectedTx.fraudType} Detected`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-[#6B7280]">Risk Score</span>
                    <div className="text-4xl font-bold">{selectedTx.riskScore}</div>
                  </div>
                  <p className="text-sm text-[#6B7280]">Overall risk score based on price analysis, document verification, and route complexity.</p>
                </div>

                {/* AI Fraud Explanation Section */}
                <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm">
                  <h3 className="text-sm font-bold text-[#111827] uppercase tracking-wider mb-4 flex items-center gap-2">
                    <div className="w-2 h-2 bg-[#10b981] rounded-full" />
                    AI Fraud Explanation
                  </h3>
                  <div className="space-y-3">
                    {selectedTx.explanations && selectedTx.explanations.length > 0 ? (
                      selectedTx.explanations.map((exp, i) => (
                        <div key={i} className="flex items-start gap-3 p-3 bg-[#F9FAFB] rounded-xl border border-[#E5E7EB]">
                          <span className="text-[#10b981] font-bold mt-0.5">•</span>
                          <span className="text-sm text-[#374151] font-medium">{exp.replace('• ', '')}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-[#6B7280] italic">No detailed explanation available for this transaction.</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <DetailItem label="Fraud Type" value={selectedTx.fraudType} />
                  <DetailItem label="Product" value={selectedTx.product} />
                  <DetailItem label="Market Price" value={`$${selectedTx.marketPrice?.toLocaleString()}`} />
                  <DetailItem label="Transaction Price" value={`$${selectedTx.unitPrice.toLocaleString()}`} />
                  <DetailItem label="Quantity" value={selectedTx.quantity.toString()} />
                  <DetailItem label="Counterparty" value={selectedTx.counterparty} />
                  <DetailItem label="Origin" value={selectedTx.origin} />
                  <DetailItem label="Destination" value={selectedTx.destination} />
                  <DetailItem label="Shipping Doc" value={selectedTx.shippingDocId} />
                  <DetailItem label="Invoice ID" value={selectedTx.invoiceId} />
                  <DetailItem label="Total Amount" value={`$${selectedTx.amount.toLocaleString()}`} />
                  <DetailItem label="Route" value={selectedTx.route} />
                </div>
                <div>
                  <h4 className="font-bold mb-3 flex items-center gap-2"><AlertTriangle size={18} className="text-amber-500" />Anomaly Explanation Tags</h4>
                  <div className="flex flex-wrap gap-2">
                    {selectedTx.anomalyTags.length > 0 ? selectedTx.anomalyTags.map(tag => (
                      <span key={tag} className="px-3 py-1 bg-red-50 text-red-600 text-xs font-bold rounded-full border border-red-100">{tag}</span>
                    )) : <span className="text-sm text-[#6B7280]">No anomalies detected.</span>}
                  </div>
                </div>
                <div className="pt-6 border-t border-[#E5E7EB]">
                  <button 
                    disabled={!!notification || selectedTx.status === 'Approved' || selectedTx.status === 'Rejected'}
                    onClick={() => handleDecision(selectedTx.id, 'Approved')}
                    className="w-full py-3 bg-[#10b981] text-white rounded-xl font-bold hover:bg-[#059669] transition-colors mb-3 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {selectedTx.status === 'Approved' ? <CheckCircle2 size={18} /> : null}
                    {selectedTx.status === 'Approved' ? 'Approved' : 'Approve Transaction'}
                  </button>
                  <button 
                    disabled={!!notification || selectedTx.status === 'Approved' || selectedTx.status === 'Rejected'}
                    onClick={() => handleDecision(selectedTx.id, 'Rejected')}
                    className="w-full py-3 bg-white border border-red-200 text-red-600 rounded-xl font-bold hover:bg-red-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {selectedTx.status === 'Rejected' ? <X size={18} /> : null}
                    {selectedTx.status === 'Rejected' ? 'Rejected' : 'Reject & Report'}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Reset Confirmation Modal */}
      <AnimatePresence>
        {isResetModalOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setIsResetModalOpen(false)} 
              className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[80]" 
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }} 
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-sm bg-white shadow-2xl z-[90] rounded-3xl p-8 text-center"
            >
              <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-6">
                <AlertTriangle size={32} />
              </div>
              <h2 className="text-xl font-bold mb-2">Reset System?</h2>
              <p className="text-[#6B7280] mb-8">Are you sure you want to reset all transaction data? This action cannot be undone.</p>
              
              <div className="flex flex-col gap-3">
                <button 
                  onClick={handleResetSystem}
                  className="w-full py-3 bg-red-500 text-white rounded-xl font-bold hover:bg-red-600 transition-all"
                >
                  Confirm Reset
                </button>
                <button 
                  onClick={() => setIsResetModalOpen(false)}
                  className="w-full py-3 bg-[#F3F4F6] text-[#111827] rounded-xl font-bold hover:bg-[#E5E7EB] transition-all"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function NavItem({ icon, label, active = false, onClick }: { icon: React.ReactNode, label: string, active?: boolean, onClick?: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
        active ? 'bg-[#10b981] text-white shadow-lg shadow-[#10b981]/20' : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
      }`}
    >
      {icon}
      <span className="font-semibold">{label}</span>
    </button>
  );
}

function StatCard({ label, value, trend, trendUp, icon }: { label: string, value: string | number, trend: string, trendUp: boolean, icon: React.ReactNode }) {
  return (
    <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div className="p-2 bg-[#F9FAFB] rounded-lg">{icon}</div>
        <div className={`flex items-center text-xs font-bold ${trendUp ? 'text-emerald-600' : 'text-red-600'}`}>
          {trendUp ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
          {trend}
        </div>
      </div>
      <div className="text-2xl font-bold text-[#111827] mb-1">{value}</div>
      <div className="text-sm text-[#6B7280]">{label}</div>
    </div>
  );
}

function StatusBadge({ status }: { status: 'Flagged' | 'Safe' | 'Pending' | 'Approved' | 'Rejected' }) {
  const styles = {
    Flagged: 'bg-red-50 text-red-600 border-red-100',
    Safe: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    Pending: 'bg-amber-50 text-amber-600 border-amber-100',
    Approved: 'bg-emerald-500 text-white border-emerald-600',
    Rejected: 'bg-red-500 text-white border-red-600',
  };
  const icons = {
    Flagged: <AlertTriangle size={14} />,
    Safe: <CheckCircle2 size={14} />,
    Pending: <Clock size={14} />,
    Approved: <CheckCircle2 size={14} />,
    Rejected: <X size={14} />,
  };
  return (
    <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${styles[status]}`}>
      {icons[status]}
      {status}
    </span>
  );
}

function DetailItem({ label, value }: { label: string, value: string }) {
  return (
    <div>
      <p className="text-xs text-[#6B7280] uppercase tracking-wider font-bold mb-1">{label}</p>
      <p className="text-sm font-semibold text-[#111827]">{value}</p>
    </div>
  );
}
