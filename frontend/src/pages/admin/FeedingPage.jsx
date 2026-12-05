import { useEffect, useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Line, Bar } from 'react-chartjs-2';
import Swal from 'sweetalert2';
import AdminFilterToolbar from '../../components/AdminFilterToolbar';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import {
  FaSeedling,
  FaCalendarWeek,
  FaChartLine,
  FaWater,
  FaHistory,
  FaCheckCircle,
  FaSearch,
  FaFileDownload,
  FaSortAmountDown,
  FaCalendarAlt,
  FaEye,
  FaFilter,
  FaUtensils,
  FaSync,
  FaArrowUp,
  FaArrowDown,
  FaTimes,
  FaLayerGroup,
  FaTable,
  FaClock,
  FaCapsules,
  FaUserCheck,
  FaBoxes,
  FaPlus,
} from 'react-icons/fa';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import api, { safeArray } from '../../services/api';
import PondCycleCalendar from '../../components/PondCycleCalendar';
import { getEffectiveTheme } from '../../utils/theme';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

function computeDoc(stockingDateStr, targetDateStr) {
  if (!stockingDateStr) return null;
  const s = new Date(stockingDateStr + 'T00:00:00');
  const t = new Date((targetDateStr || new Date().toISOString().split('T')[0]) + 'T00:00:00');
  if (isNaN(s.getTime()) || isNaN(t.getTime())) return null;
  const diffTime = t - s;
  return Math.floor(diffTime / 86400000) + 1;
}

function normalizeTime(value) {
  if (!value) return '';
  const s = String(value).toUpperCase().replace(/\s+/g, ' ').trim();
  if (s.includes('6:00 PM') || s.includes('6:00PM') || s.includes('6 PM') || s.startsWith('18:00') || s.startsWith('18:')) return '6:00 PM';
  if (s.includes('6:00 AM') || s.includes('6:00AM') || s.includes('6 AM') || (s.startsWith('6:') && !s.includes('PM')) || s.startsWith('06:00') || s.startsWith('06:')) return '6:00 AM';
  if (s.includes('9:00 AM') || s.includes('9:00AM') || s.includes('9 AM') || s.startsWith('9:') || s.startsWith('09:00') || s.startsWith('09:')) return '9:00 AM';
  if (s.includes('12:00 PM') || s.includes('12:00PM') || s.includes('12 PM') || s.startsWith('12:00') || s.startsWith('12:')) return '12:00 PM';
  if (s.includes('3:00 PM') || s.includes('3:00PM') || s.includes('3 PM') || s.startsWith('15:00') || s.startsWith('15:') || (s.startsWith('3:') && !s.includes('AM'))) return '3:00 PM';
  return s.replace(/^0(\d:)/, '$1');
}

export default function FeedingPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const targetPond = searchParams.get('pond');
  const targetTab = searchParams.get('tab');
  const targetDate = searchParams.get('date');
  const targetTime = searchParams.get('time') || searchParams.get('highlight_time');
  const targetId = searchParams.get('highlight_id') || searchParams.get('id');

  const [records, setRecords] = useState([]);
  const [ponds, setPonds] = useState([]);
  const [loading, setLoading] = useState(true);

  // Active View Tab: 'fleet' (Per-pond matrix) | 'stream' (Detailed log stream)
  const [activeTab, setActiveTab] = useState(targetTab === 'stream' ? 'stream' : 'fleet');

  // Filters & Sorting State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPond, setSelectedPond] = useState(targetPond || 'all');
  const [dateFilter, setDateFilter] = useState(targetDate || 'all'); // Default to 'all' so real database records are immediately shown
  const [customDate, setCustomDate] = useState(targetDate && targetDate !== 'all' ? targetDate : '');
  const [stageFilter, setStageFilter] = useState('all'); // 'all' | 'nursery' | 'growout'
  const [calendarModalPond, setCalendarModalPond] = useState(null);
  const [sortBy, setSortBy] = useState('date-desc'); // 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc' | 'pond-asc'
  const [feedingChartRange, setFeedingChartRange] = useState('7_days'); // '7_days' | '14_days' | '30_days' | 'all_cycle' | 'by_pond'
  const [chartPond, setChartPond] = useState(targetPond || 'Pond D1');
  const [flashRecordId, setFlashRecordId] = useState(null);

  // Admin Log Feeding Modal State
  const [showLogModal, setShowLogModal] = useState(false);
  const [savingLog, setSavingLog] = useState(false);
  const [adminLogForm, setAdminLogForm] = useState({
    pond_id: '',
    record_date: new Date().toISOString().split('T')[0],
    feeding_time: '6:00 AM',
    amount_kg: '',
    amount_grams: '',
    product_code: 'Grower',
    vitamin_name: 'Sanolife PRO-2, Sano Top-S',
    tray_monitoring_status: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [recRes, pondRes] = await Promise.allSettled([
        api.get('/feeding_records.php'),
        api.get('/ponds.php'),
      ]);

      if (recRes.status === 'fulfilled' && recRes.value.data) {
        setRecords(safeArray(recRes.value.data.records || recRes.value.data));
      }
      if (pondRes.status === 'fulfilled' && pondRes.value.data) {
        setPonds(safeArray(pondRes.value.data.ponds || pondRes.value.data));
      }
    } catch (error) {
      console.error('Error loading feeding data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (selectedPond && selectedPond !== 'all') {
      setChartPond(selectedPond);
    }
  }, [selectedPond]);

  useEffect(() => {
    if (targetTab === 'stream') {
      setActiveTab('stream');
    }
    if (targetDate) {
      if (targetDate === 'all') {
        setDateFilter('all');
      } else {
        setDateFilter('custom');
        setCustomDate(targetDate);
      }
    }
    if (targetPond) {
      setSelectedPond(targetPond);
      setChartPond(targetPond);
    }
  }, [targetTab, targetDate, targetPond]);

  useEffect(() => {
    if ((targetId || targetTime || targetPond) && records.length > 0) {
      const match = records.find((r) => {
        if (targetId && String(r.id) === String(targetId)) return true;
        const timeMatch = targetTime && String(r.feeding_time || '').toLowerCase().includes(targetTime.toLowerCase());
        const pondMatch = targetPond && String(r.pond_name || '').toLowerCase() === targetPond.toLowerCase();
        return timeMatch && pondMatch;
      });

      if (match) {
        setFlashRecordId(match.id);
        setTimeout(() => {
          const el = document.getElementById(`feeding-row-${match.id}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } else {
            const sec = document.getElementById('feeding-log-stream-section');
            if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 350);

        const timer = setTimeout(() => {
          setFlashRecordId(null);
        }, 3500);
        return () => clearTimeout(timer);
      } else {
        setTimeout(() => {
          const sec = document.getElementById('feeding-log-stream-section');
          if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 350);
      }
    }
  }, [targetId, targetTime, targetPond, records]);

  // Format Helper for YYYY-MM-DD
  const formatYMD = (date) => {
    if (!date) return '';
    if (typeof date === 'string' && date.match(/^\d{4}-\d{2}-\d{2}/)) {
      return date.substring(0, 10);
    }
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const todayYMD = formatYMD(new Date());

  const effectiveFilterDate = useMemo(() => {
    if (dateFilter === 'today') return todayYMD;
    if (dateFilter === 'yesterday') return formatYMD(new Date(Date.now() - 86400000));
    if (dateFilter === 'custom' && customDate) return customDate;
    return todayYMD;
  }, [dateFilter, customDate, todayYMD]);

  // Count active basins in Nursery (Days 1–19) vs Grow-out (Day 20+) on effectiveFilterDate
  const nurseryPondsCount = useMemo(() => {
    return ponds.filter((p) => {
      const d = computeDoc(p.stocking_date, effectiveFilterDate);
      return d !== null && d >= 1 && d <= 19;
    }).length;
  }, [ponds, effectiveFilterDate]);

  const growoutPondsCount = useMemo(() => {
    return ponds.filter((p) => {
      const d = computeDoc(p.stocking_date, effectiveFilterDate);
      return d !== null && d >= 20;
    }).length;
  }, [ponds, effectiveFilterDate]);

  // Selected Pond for the Cumulative Feeding Graph
  const activeChartPondObj = useMemo(() => {
    if (chartPond === 'all') return null;
    return (
      ponds.find((p) => {
        const pName = (p.pond_name || p.name || '').toLowerCase().trim();
        const target = String(chartPond).toLowerCase().trim();
        return pName === target || String(p.id) === target;
      }) ||
      ponds.find((p) => (p.pond_name || '').toLowerCase().includes('d1')) ||
      ponds[0] ||
      null
    );
  }, [chartPond, ponds]);

  const activeChartPondDoc = useMemo(() => {
    if (!activeChartPondObj) return null;
    return computeDoc(activeChartPondObj.stocking_date, todayYMD);
  }, [activeChartPondObj, todayYMD]);

  // Filtered & Sorted Records
  const filteredRecords = useMemo(() => {
    return records
      .map((r) => {
        const rDate = formatYMD(r.record_date || r.created_at);
        const pondObj = ponds.find((p) => String(p.id) === String(r.pond_id) || p.pond_name === r.pond_name);
        const stocking = r.stocking_date || pondObj?.stocking_date;
        const doc = computeDoc(stocking, rDate);
        const isNursery = doc !== null
          ? (doc >= 1 && doc <= 19)
          : String(r.feed_type || r.product_code).toLowerCase().includes('starter');
        const isGrowout = doc !== null
          ? (doc >= 20)
          : String(r.feed_type || r.product_code).toLowerCase().includes('grower');
        return {
          ...r,
          doc,
          isNursery,
          isGrowout,
        };
      })
      .filter((r) => {
        const rDate = formatYMD(r.record_date || r.created_at);

        // 1. Date Filter
        let matchDate = true;
        if (dateFilter === 'today') {
          matchDate = rDate === todayYMD;
        } else if (dateFilter === 'yesterday') {
          const yDate = formatYMD(new Date(Date.now() - 86400000));
          matchDate = rDate === yDate;
        } else if (dateFilter === 'week') {
          const sevenDaysAgo = formatYMD(new Date(Date.now() - 7 * 86400000));
          matchDate = rDate >= sevenDaysAgo;
        } else if (dateFilter === 'month') {
          const thirtyDaysAgo = formatYMD(new Date(Date.now() - 30 * 86400000));
          matchDate = rDate >= thirtyDaysAgo;
        } else if (dateFilter === 'custom' && customDate) {
          matchDate = rDate === customDate;
        }

        // 2. Pond Filter
        const matchPond =
          selectedPond === 'all' ||
          String(r.pond_name || r.pond_id).toLowerCase() === selectedPond.toLowerCase();

        // 3. Stage Filter
        let matchStage = true;
        if (stageFilter === 'nursery') {
          matchStage = r.isNursery;
        } else if (stageFilter === 'growout') {
          matchStage = r.isGrowout;
        }

        // 4. Search Filter
        const matchSearch =
          !searchTerm ||
          String(r.pond_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          String(r.feed_type || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          String(r.recorded_by_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          String(r.notes || '').toLowerCase().includes(searchTerm.toLowerCase());

        return matchDate && matchPond && matchStage && matchSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'date-desc') {
          return new Date(b.record_date || b.created_at) - new Date(a.record_date || a.created_at);
        }
        if (sortBy === 'date-asc') {
          return new Date(a.record_date || a.created_at) - new Date(b.record_date || b.created_at);
        }
        if (sortBy === 'amount-desc') {
          return (Number(b.amount_kg) || 0) - (Number(a.amount_kg) || 0);
        }
        if (sortBy === 'amount-asc') {
          return (Number(a.amount_kg) || 0) - (Number(b.amount_kg) || 0);
        }
        if (sortBy === 'pond-asc') {
          return String(a.pond_name || a.pond_id).localeCompare(String(b.pond_name || b.pond_id));
        }
        return 0;
      });
  }, [records, dateFilter, customDate, selectedPond, searchTerm, sortBy, todayYMD]);

  // Metric Computations
  const metrics = useMemo(() => {
    const totalKg = records.reduce((sum, r) => sum + (Number(r.amount_kg) || 0), 0);

    // Calculate last 7 days
    const sevenDaysAgo = formatYMD(new Date(Date.now() - 7 * 86400000));
    const weeklyKg = records
      .filter((r) => formatYMD(r.record_date || r.created_at) >= sevenDaysAgo)
      .reduce((sum, r) => sum + (Number(r.amount_kg) || 0), 0);

    // Filtered mass
    const filteredTotalKg = filteredRecords.reduce((sum, r) => sum + (Number(r.amount_kg) || 0), 0);

    // Estimated Cost (Average ₱35 per kg of high-protein marine feed)
    const estimatedCost = totalKg * 35;
    const avgDailyKg = records.length > 0 ? (totalKg / Math.max(1, Math.ceil(records.length / 3))).toFixed(1) : '0.0';

    return {
      totalKgNum: totalKg,
      totalKg: totalKg > 0 ? totalKg.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '0.0',
      weeklyKg: weeklyKg > 0 ? weeklyKg.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '0.0',
      filteredTotalKg: filteredTotalKg.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      estimatedCost: `₱${estimatedCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      avgDailyKg: `${avgDailyKg} kg/day`
    };
  }, [records, filteredRecords]);

  const handleExportCSV = () => {
    if (!filteredRecords || filteredRecords.length === 0) return;
    const headers = ['ID', 'Date', 'Time', 'Pond', 'Feed Type', 'Amount (kg)', 'Recorded By', 'Notes'];
    const rows = filteredRecords.map((r) => [
      r.id,
      `"${r.record_date || r.created_at || ''}"`,
      `"${r.feeding_time || ''}"`,
      `"${r.pond_name || ''}"`,
      `"${r.feed_type || ''}"`,
      `"${r.amount_kg || 0}"`,
      `"${r.recorded_by_name || ''}"`,
      `"${(r.notes || '').replace(/"/g, '""')}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `feeding_records_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Cumulative Feed Consumption Trend Data (Per Pond Cumulative Trajectory or Pond Breakdown)
  const feedingTrendData = useMemo(() => {
    if (feedingChartRange === 'by_pond') {
      const pondMap = {};
      ponds.forEach((p) => {
        const name = p.pond_name || p.name || `Pond #${p.id}`;
        pondMap[name] = { id: p.id, pondName: name, totalKg: 0, count: 0 };
      });
      records.forEach((r) => {
        const pObj = ponds.find((p) => String(p.id) === String(r.pond_id) || p.pond_name === r.pond_name);
        const name = pObj ? (pObj.pond_name || `Pond #${pObj.id}`) : (r.pond_name || `Pond #${r.pond_id}`);
        if (!pondMap[name]) {
          pondMap[name] = { id: r.pond_id, pondName: name, totalKg: 0, count: 0 };
        }
        pondMap[name].totalKg += Number(r.amount_kg) || 0;
        pondMap[name].count += 1;
      });

      const list = Object.values(pondMap);
      list.sort((a, b) => a.pondName.localeCompare(b.pondName, undefined, { numeric: true }));

      return list.map((item) => ({
        key: `pond_${item.id || item.pondName}`,
        label: item.pondName,
        subLabel: `${item.count} ${item.count === 1 ? 'log' : 'logs'}`,
        axisLabel: item.pondName,
        totalKg: Number(item.totalKg.toFixed(1)),
        cumulativeKg: Number(item.totalKg.toFixed(1)),
        incrementalKg: Number(item.totalKg.toFixed(1)),
        count: item.count,
        isToday: false,
      }));
    }

    // Per-Pond Cumulative Running Total over Chronological Calendar Dates
    const targetPondName = activeChartPondObj ? (activeChartPondObj.pond_name || '').toLowerCase().trim() : '';
    const targetPondId = activeChartPondObj ? String(activeChartPondObj.id) : '';

    const pondRecords = records.filter((r) => {
      if (!activeChartPondObj) return true; // if 'all', sum across fleet
      const rId = String(r.pond_id || '');
      const rName = (r.pond_name || '').toLowerCase().trim();
      return (targetPondId && rId === targetPondId) || (targetPondName && rName === targetPondName);
    });

    let dateStrings = [];
    if (feedingChartRange === 'all_cycle') {
      const allDates = Array.from(new Set(pondRecords.map((r) => formatYMD(r.record_date || r.created_at)).filter(Boolean)));
      if (!allDates.includes(todayYMD)) allDates.push(todayYMD);
      allDates.sort();
      dateStrings = allDates;
    } else {
      const daysCount = feedingChartRange === '14_days' ? 14 : feedingChartRange === '30_days' ? 30 : 7;
      const ref = new Date();
      for (let i = daysCount - 1; i >= 0; i--) {
        const d = new Date(ref);
        d.setDate(ref.getDate() - i);
        dateStrings.push(formatYMD(d));
      }
    }

    const days = dateStrings.map((ymd) => {
      const dObj = new Date(ymd + 'T00:00:00');
      const monthShort = isNaN(dObj.getTime()) ? ymd : dObj.toLocaleString('en-US', { month: 'short' });
      const dayNum = isNaN(dObj.getTime()) ? '' : dObj.getDate();
      const displayDate = `${monthShort} ${dayNum}`;
      const isToday = ymd === todayYMD;
      const doc = activeChartPondObj?.stocking_date ? computeDoc(activeChartPondObj.stocking_date, ymd) : null;

      // Incremental feed logged specifically on this single calendar date
      const dayRecords = pondRecords.filter((r) => formatYMD(r.record_date || r.created_at) === ymd);
      const dayIncrementalKg = dayRecords.reduce((sum, r) => sum + (Number(r.amount_kg) || 0), 0);

      // Determine whether Tateh - Starter or Tateh - Grower was used on this date
      let formulation = doc !== null && doc >= 20 ? 'Tateh - Grower' : 'Tateh - Starter';
      if (dayRecords.length > 0) {
        const hasGrower = dayRecords.some((r) => String(r.feed_type || r.product_code || '').toLowerCase().includes('grower'));
        const hasStarter = dayRecords.some((r) => String(r.feed_type || r.product_code || '').toLowerCase().includes('starter'));
        if (hasGrower) formulation = 'Tateh - Grower';
        else if (hasStarter) formulation = 'Tateh - Starter';
      }

      // Cumulative running total up to and including this calendar date (C(t) = sum_{tau <= t} feed(tau))
      const cumulativeRecords = pondRecords.filter((r) => {
        const rYmd = formatYMD(r.record_date || r.created_at);
        return rYmd && rYmd <= ymd;
      });
      const cumulativeKg = cumulativeRecords.reduce((sum, r) => sum + (Number(r.amount_kg) || 0), 0);

      return {
        key: `day_${ymd}`,
        dateStr: ymd,
        doc,
        formulation,
        label: displayDate,
        subLabel: isToday ? 'Today' : ymd,
        axisLabel: isToday ? [displayDate, '(Today)'] : displayDate,
        totalKg: Number(cumulativeKg.toFixed(1)),
        cumulativeKg: Number(cumulativeKg.toFixed(1)),
        incrementalKg: Number(dayIncrementalKg.toFixed(1)),
        count: dayRecords.length,
        isToday,
      };
    });

    return days;
  }, [records, ponds, feedingChartRange, todayYMD, activeChartPondObj]);

  // Chart Summary Metrics
  const chartMetrics = useMemo(() => {
    if (feedingTrendData.length === 0) {
      return { currentTotalKg: '0.0', todayFeedKg: '0.0', totalLogs: 0, avgKg: '0.0', totalKg: '0.0' };
    }
    const todayEntry = feedingTrendData.find((d) => d.isToday);
    const lastEntry = feedingTrendData[feedingTrendData.length - 1];
    const currentTotalKg = (todayEntry ? todayEntry.cumulativeKg : (lastEntry ? lastEntry.cumulativeKg : 0)).toFixed(1);
    const todayFeedKg = (todayEntry ? todayEntry.incrementalKg : 0).toFixed(1);
    const totalLogs = feedingTrendData.reduce((sum, d) => sum + d.count, 0);
    const avgKg = feedingTrendData.length > 0 ? (Number(currentTotalKg) / feedingTrendData.length).toFixed(1) : '0.0';

    return {
      currentTotalKg,
      todayFeedKg,
      totalKg: currentTotalKg,
      totalLogs,
      avgKg: `${avgKg} kg/day`,
    };
  }, [feedingTrendData]);

  // Chart Data Preparation (Per Pond Cumulative Curve or Multi-Pond Comparison)
  const chartData = useMemo(() => {
    const isPond = feedingChartRange === 'by_pond';
    if (isPond) {
      return {
        labels: feedingTrendData.map((d) => d.axisLabel),
        datasets: [
          {
            label: 'Cumulative Feed Consumed by Pond (kg)',
            data: feedingTrendData.map((d) => d.totalKg),
            borderColor: '#FC563C',
            backgroundColor: (context) => {
              const ctx = context.chart?.ctx;
              if (!ctx) return 'rgba(252, 86, 60, 0.85)';
              const gradient = ctx.createLinearGradient(0, 0, 0, 240);
              gradient.addColorStop(0, 'rgba(252, 86, 60, 0.85)');
              gradient.addColorStop(1, 'rgba(30, 58, 138, 0.45)');
              return gradient;
            },
            borderRadius: 6,
            borderWidth: 1,
          },
        ],
      };
    }

    if (chartPond === 'all') {
      const palette = ['#FC563C', '#FC563C', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899', '#06B6D4', '#FC563C'];
      const datasets = ponds.map((p, pIdx) => {
        const pId = String(p.id);
        const pName = p.pond_name || p.name || `Pond #${p.id}`;
        const pRecords = records.filter(
          (r) => String(r.pond_id || '') === pId || (r.pond_name || '').toLowerCase() === pName.toLowerCase()
        );
        const data = feedingTrendData.map((d) => {
          const cumRecs = pRecords.filter((r) => {
            const rYmd = formatYMD(r.record_date || r.created_at);
            return rYmd && rYmd <= d.dateStr;
          });
          return Number(cumRecs.reduce((sum, r) => sum + (Number(r.amount_kg) || 0), 0).toFixed(1));
        });
        const col = palette[pIdx % palette.length];
        return {
          label: pName,
          data,
          borderColor: col,
          backgroundColor: col,
          tension: 0.35,
          borderWidth: 2.2,
          pointRadius: 4,
          pointHoverRadius: 6,
          fill: false,
        };
      });

      return {
        labels: feedingTrendData.map((d) => d.axisLabel),
        datasets,
      };
    }

    const currentPondDisplayName = activeChartPondObj?.pond_name || chartPond;
    const isDenseSeries = feedingTrendData.length > 25;
    const starterGrowerTransitionIdx = feedingTrendData.findIndex((d) => d.formulation === 'Tateh - Grower');
    return {
      labels: feedingTrendData.map((d) => d.axisLabel),
      datasets: [
        {
          label: `${currentPondDisplayName} Cumulative Feed (kg)`,
          data: feedingTrendData.map((d) => d.cumulativeKg),
          borderColor: '#FC563C',
          backgroundColor: 'rgba(252, 86, 60, 0.14)',
          segment: {
            borderColor: (ctx) => {
              const idx = ctx.p1DataIndex;
              return feedingTrendData[idx]?.formulation === 'Tateh - Starter' ? '#10B981' : '#FC563C';
            },
            backgroundColor: (ctx) => {
              const idx = ctx.p1DataIndex;
              return feedingTrendData[idx]?.formulation === 'Tateh - Starter'
                ? 'rgba(16, 185, 129, 0.22)'
                : 'rgba(252, 86, 60, 0.16)';
            },
          },
          fill: true,
          tension: 0.35,
          pointBackgroundColor: feedingTrendData.map((d) => (d.formulation === 'Tateh - Starter' ? '#10B981' : '#FC563C')),
          pointBorderColor: '#ffffff',
          pointBorderWidth: isDenseSeries ? 1 : 2,
          pointRadius: feedingTrendData.map((d, idx) => {
            if (d.isToday || idx === starterGrowerTransitionIdx) return 6;
            return isDenseSeries ? 2.2 : 5;
          }),
          pointHoverRadius: 7,
          borderWidth: 3,
          formulations: feedingTrendData.map((d) => d.formulation),
          firstGrowerIdx: starterGrowerTransitionIdx,
        },
      ],
    };
  }, [feedingTrendData, feedingChartRange, chartPond, ponds, records, activeChartPondObj]);

  // Custom Chart.js Plugin reading directly from live dataset metadata (avoids stale React closures)
  const valueLabelPlugin = useMemo(() => ({
    id: 'pointValueLabels',
    afterDatasetsDraw(chart) {
      const { ctx, data } = chart;
      if (!data?.datasets?.length) return;
      if (data.datasets.length > 1) return; // Skip overlapping labels in fleet multi-line view

      chart.data.datasets.forEach((dataset, i) => {
        const meta = chart.getDatasetMeta(i);
        const totalPts = meta.data.length;
        const step = totalPts > 14 ? Math.ceil(totalPts / 5) : 1;
        const firstGrowerIdx = typeof dataset.firstGrowerIdx === 'number' ? dataset.firstGrowerIdx : -1;
        const bgColors = Array.isArray(dataset.pointBackgroundColor) ? dataset.pointBackgroundColor : null;
        const formulations = Array.isArray(dataset.formulations) ? dataset.formulations : null;

        meta.data.forEach((element, index) => {
          const nearEnd = index !== totalPts - 1 && totalPts - 1 - index < Math.max(2, Math.floor(step / 2));
          const nearStart = index !== 0 && totalPts > 14 && index < 2;
          const nearTransition = firstGrowerIdx >= 0 && index !== firstGrowerIdx && Math.abs(index - firstGrowerIdx) <= 2;

          const isImportant =
            totalPts <= 14 ||
            index === 0 ||
            index === totalPts - 1 ||
            index === firstGrowerIdx ||
            (index % step === 0 && !nearEnd && !nearStart && !nearTransition);

          if (!isImportant) return;

          const val = dataset.data[index];
          if (val === undefined || val === null) return;
          const num = Number(val);
          const text = `${num.toFixed(1)} kg`;

          ctx.save();
          ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
          const textWidth = ctx.measureText(text).width;
          const x = element.x;
          const y = element.y - 12;

          let pillBg = num > 0 ? '#FC563C' : 'rgba(100, 116, 139, 0.75)';
          if (bgColors && bgColors[index]) {
            pillBg = num > 0 ? bgColors[index] : 'rgba(100, 116, 139, 0.75)';
          } else if (formulations && formulations[index]) {
            pillBg = num > 0
              ? (formulations[index] === 'Tateh - Starter' ? '#10B981' : '#FC563C')
              : 'rgba(100, 116, 139, 0.75)';
          }

          ctx.fillStyle = pillBg;
          const pillWidth = textWidth + 10;
          const pillHeight = 16;
          const pillX = Math.max(4, Math.min(chart.width - pillWidth - 4, x - pillWidth / 2));
          const pillY = Math.max(4, y - 11);
          const radius = 5;

          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(pillX, pillY, pillWidth, pillHeight, radius);
          } else {
            ctx.rect(pillX, pillY, pillWidth, pillHeight);
          }
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, pillX + pillWidth / 2, pillY + pillHeight / 2);
          ctx.restore();
        });
      });
    },
  }), [feedingTrendData, feedingChartRange, chartPond]);

  // Chart Options for Line / Bar Chart
  const chartOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    layout: {
      padding: {
        top: 24,
        bottom: 6,
        left: 8,
        right: 8,
      },
    },
    plugins: {
      legend: {
        display: chartPond === 'all' && feedingChartRange !== 'by_pond',
        position: 'top',
        labels: { boxWidth: 12, font: { size: 11, weight: 'bold' }, color: '#FC563C' },
      },
      tooltip: {
        backgroundColor: '#FC563C',
        titleColor: '#FFFFFF',
        bodyColor: '#FFFFFF',
        padding: 12,
        cornerRadius: 10,
        displayColors: false,
        callbacks: {
          title: (items) => {
            if (!items.length) return '';
            const idx = items[0].dataIndex;
            const d = feedingTrendData[idx];
            if (!d) return items[0].label;
            if (feedingChartRange === 'by_pond') return d.label;
            const pondTitle = chartPond === 'all' ? 'All Ponds Fleet' : (activeChartPondObj?.pond_name || chartPond);
            return `${pondTitle} • ${d.label}${d.isToday ? ' • TODAY' : ''}`;
          },
          label: (context) => {
            const idx = context.dataIndex;
            const d = feedingTrendData[idx];
            const datasetLabel = context.dataset?.label || 'Feed';
            if (feedingChartRange === 'by_pond') {
              return ` Total Consumed: ${Number(context.parsed.y).toFixed(1)} kg`;
            }
            if (chartPond === 'all') {
              return ` ${datasetLabel}: ${Number(context.parsed.y).toFixed(1)} kg cumulative`;
            }
            return [
              ` Formulation: ${d?.formulation || 'Tateh - Grower'}`,
              ` Cumulative Total: ${Number(context.parsed.y).toFixed(1)} kg`,
              ` Added on this date: +${d?.incrementalKg?.toFixed(1) || 0} kg (${d ? d.count : 0} logs)`,
            ];
          },
          afterLabel: (context) => {
            const idx = context.dataIndex;
            const d = feedingTrendData[idx];
            if (!d) return '';
            if (feedingChartRange === 'by_pond') {
              return ` ${d.count} feeding ${d.count === 1 ? 'log' : 'logs'} recorded`;
            }
            return '';
          },
        },
      },
    },
    scales: {
      y: {
        grid: { color: 'rgba(252, 86, 60, 0.06)' },
        ticks: {
          color: '#64748B',
          font: { size: 11 },
          callback: (val) => `${val} kg`,
        },
        beginAtZero: true,
      },
      x: {
        grid: {
          display: true,
          color: 'rgba(252, 86, 60, 0.08)',
          borderDash: [4, 4],
          drawTicks: true,
        },
        ticks: {
          color: (ctx) => {
            const idx = ctx.index;
            return feedingTrendData[idx]?.isToday ? '#FC563C' : '#334155';
          },
          font: (ctx) => {
            const idx = ctx.index;
            return {
              size: 11,
              weight: feedingTrendData[idx]?.isToday ? 'bold' : '600',
            };
          },
        },
      },
    },
  }), [feedingTrendData, feedingChartRange, chartPond, activeChartPondObj]);

  // Feed Type Breakdown Bar Chart Data (Strictly consolidated into Tateh - Starter & Tateh - Grower)
  const feedTypeChartData = useMemo(() => {
    let starterKg = 0;
    let growerKg = 0;

    records.forEach((r) => {
      const rawType = String(r.feed_type || r.product_code || '').toLowerCase();
      if (rawType.includes('finisher')) return;
      const amt = Number(r.amount_kg) || 0;
      if (rawType.includes('grower')) {
        growerKg += amt;
      } else if (rawType.includes('starter')) {
        starterKg += amt;
      } else {
        const pondObj = ponds.find((p) => String(p.id) === String(r.pond_id) || p.pond_name === r.pond_name);
        const doc = computeDoc(r.stocking_date || pondObj?.stocking_date, formatYMD(r.record_date || r.created_at));
        if (doc !== null && doc >= 20) growerKg += amt;
        else starterKg += amt;
      }
    });

    return {
      labels: ['Tateh - Starter', 'Tateh - Grower'],
      datasets: [
        {
          label: 'Consumption by Type (kg)',
          data: [Number(starterKg.toFixed(1)), Number(growerKg.toFixed(1))],
          backgroundColor: ['#10B981', '#FC563C'],
          borderRadius: 8,
          barPercentage: 0.48,
        },
      ],
    };
  }, [records, ponds]);

  // Bar Chart Options
  const barChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#FC563C',
        titleColor: '#FFFFFF',
        bodyColor: '#FFFFFF',
        padding: 10,
        cornerRadius: 10,
        callbacks: {
          label: (context) => ` ${context.parsed.y.toFixed(1)} kg total`,
        },
      },
    },
    scales: {
      y: {
        grid: { color: 'rgba(252, 86, 60, 0.05)' },
        ticks: { color: '#64748B', font: { size: 11 } },
        beginAtZero: true,
      },
      x: {
        grid: { display: false },
        ticks: {
          color: '#64748B',
          font: { size: 11, weight: '600' },
          callback: function (val) {
            return this.getLabelForValue(val);
          },
        },
      },
    },
  };

  // Group Feeding Records PER POND for clean consolidated display
  const perPondRecords = useMemo(() => {
    const pondMap = {};

    // Initialize with all active ponds from database and their actual assigned caretakers
    if (ponds.length > 0) {
      ponds.forEach((p) => {
        const name = p.pond_name || p.name || `Pond #${p.id}`;
        const caretaker = p.caretaker_name || p.assigned_caretaker_name || (p.assigned_caretaker ? p.assigned_caretaker : '');
        const cycleTarget = Number(p.cycle_target_feed_kg) >= 1000 ? Number(p.cycle_target_feed_kg) : 15000.0;
        pondMap[name.toLowerCase()] = {
          pond_id: p.id,
          pond_name: name,
          target_feed_kg: cycleTarget,
          shrimp_weight_g: Number(p.shrimp_weight_g) || 0,
          assigned_caretaker: caretaker,
          records: [],
        };
      });
    }

    // Add/populate records from filteredRecords
    filteredRecords.forEach((r) => {
      const name = r.pond_name || `Pond #${r.pond_id}`;
      const key = name.toLowerCase();
      if (!pondMap[key]) {
        pondMap[key] = {
          pond_id: r.pond_id || r.id,
          pond_name: name,
          target_feed_kg: 15000.0,
          shrimp_weight_g: 0,
          assigned_caretaker: r.recorded_by_name || '',
          records: [],
        };
      }
      pondMap[key].records.push(r);
    });

    // Transform into per-pond summary rows
    const list = Object.values(pondMap).map((item) => {
      const originalPond = ponds.find((p) => String(p.id) === String(item.pond_id) || p.pond_name === item.pond_name);
      const stockingDate = originalPond?.stocking_date || item.records[0]?.stocking_date || null;
      const doc = computeDoc(stockingDate, effectiveFilterDate);
      const isNursery = doc !== null ? (doc >= 1 && doc <= 19) : false;
      const isGrowout = doc !== null ? (doc >= 20) : false;
      const stage = isNursery ? 'nursery' : (isGrowout ? 'growout' : 'prestock');
      const expectedFeed = isGrowout ? 'Grower' : 'Starter';

      const actualGivenKg = item.records.reduce((sum, r) => sum + (Number(r.amount_kg) || 0), 0);
      const logCount = item.records.length;
      const latestRecord = item.records[0] || {};
      const feedType = latestRecord.feed_type || (isGrowout ? 'Tateh - Grower' : 'Tateh - Starter');
      const assignedCaretaker = (item.assigned_caretaker && item.assigned_caretaker !== 'Caretaker')
        ? item.assigned_caretaker
        : (latestRecord.recorded_by_name && latestRecord.recorded_by_name !== 'Caretaker' ? latestRecord.recorded_by_name : 'Unassigned');

      const cycleTargetKg = item.target_feed_kg >= 1000 ? item.target_feed_kg : 15000.0;
      const abwGrams = Number(originalPond?.shrimp_weight_g || item.shrimp_weight_g || latestRecord?.shrimp_weight_grams || 0);
      const compliance = Math.min(100, Math.round((actualGivenKg / Math.max(1, cycleTargetKg)) * 100));

      // Overfeed rule:
      // 1. As long as 15,000 kg has NOT been reached yet (< 15,000 kg), pond is NOT Overfed ('On Track').
      // 2. Only when 15,000 kg IS hit AND shrimp ABW is still below harvest weight (< 23.0 g, e.g., 18g) is it 'Overfed'.
      // 3. When 15,000 kg IS hit AND ABW >= 23.0 g (23-26g+), it is 'Target Met' / optimal harvest weight.
      let status = 'On Track';
      let statusTone = 'success';
      let statusBg = '#ECFDF5';
      let statusText = '#16A34A';
      let statusBorder = '#BBF7D0';

      if (logCount === 0) {
        status = 'Pending';
        statusTone = 'secondary';
        statusBg = '#F1F5F9';
        statusText = '#64748B';
        statusBorder = '#E2E8F0';
      } else if (actualGivenKg >= cycleTargetKg) {
        if (abwGrams > 0 && abwGrams < 23.0) {
          status = 'Overfed';
          statusTone = 'warning';
          statusBg = '#FFFBEB';
          statusText = '#D97706';
          statusBorder = '#FDE68A';
        } else {
          status = 'Target Met';
          statusTone = 'success';
          statusBg = '#ECFDF5';
          statusText = '#15803D';
          statusBorder = '#86EFAC';
        }
      }

      return {
        pond_id: item.pond_id,
        pond_name: item.pond_name,
        stocking_date: stockingDate,
        doc,
        stage,
        isNursery,
        isGrowout,
        expectedFeed,
        target_feed_kg: cycleTargetKg,
        actual_given_kg: actualGivenKg,
        abw_grams: abwGrams,
        log_count: logCount,
        feed_type: feedType,
        assigned_caretaker: assignedCaretaker,
        compliance,
        status,
        statusTone,
        statusBg,
        statusText,
        statusBorder,
        records: item.records,
      };
    });

    let finalList = list;
    if (stageFilter === 'nursery') {
      finalList = finalList.filter((p) => p.stage === 'nursery');
    } else if (stageFilter === 'growout') {
      finalList = finalList.filter((p) => p.stage === 'growout');
    }

    // Apply pond search filter if any
    if (searchTerm) {
      return finalList.filter(
        (p) =>
          p.pond_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          p.feed_type.toLowerCase().includes(searchTerm.toLowerCase()) ||
          p.assigned_caretaker.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    return finalList;
  }, [ponds, filteredRecords, searchTerm, effectiveFilterDate, stageFilter]);

  // Open Admin Log Feeding Modal
  const handleOpenLogModal = () => {
    const initialPondId = ponds[0]?.id ? String(ponds[0].id) : '';
    const initialDate = effectiveFilterDate || todayYMD;
    const targetPondObj = ponds.find((p) => String(p.id) === String(initialPondId));
    const doc = computeDoc(targetPondObj?.stocking_date, initialDate);
    const initialProductCode = (doc !== null && doc >= 20) ? 'Grower' : 'Starter';

    setAdminLogForm({
      pond_id: initialPondId,
      record_date: initialDate,
      feeding_time: '6:00 AM',
      amount_kg: '',
      amount_grams: '',
      product_code: initialProductCode,
      vitamin_name: 'Sanolife PRO-2, Sano Top-S',
      tray_monitoring_status: '',
      notes: '',
    });
    setShowLogModal(true);
  };

  const handleAdminFormPondChange = (pondId) => {
    const targetPondObj = ponds.find((p) => String(p.id) === String(pondId));
    const doc = computeDoc(targetPondObj?.stocking_date, adminLogForm.record_date);
    const code = (doc !== null && doc >= 20) ? 'Grower' : 'Starter';
    setAdminLogForm((prev) => ({
      ...prev,
      pond_id: pondId,
      product_code: code,
    }));
  };

  const handleAdminFormDateChange = (dateVal) => {
    const targetPondObj = ponds.find((p) => String(p.id) === String(adminLogForm.pond_id));
    const doc = computeDoc(targetPondObj?.stocking_date, dateVal);
    const code = (doc !== null && doc >= 20) ? 'Grower' : 'Starter';
    setAdminLogForm((prev) => ({
      ...prev,
      record_date: dateVal,
      product_code: code,
    }));
  };

  const promptAdminTrayMonitoring = async (targetSlot, currentPondId, currentDate) => {
    const targetPondObj = ponds.find((p) => String(p.id) === String(currentPondId));
    const doc = computeDoc(targetPondObj?.stocking_date, currentDate);
    const isGrowout = doc !== null ? (doc >= 20) : adminLogForm.product_code === 'Grower';
    const normSlot = String(targetSlot || '').trim().toUpperCase().replace(/^0(\d:)/, '$1');

    if (!isGrowout || normSlot === '6:00 AM') {
      return null;
    }

    const feedingTimes = ['6:00 AM', '9:00 AM', '12:00 PM', '3:00 PM', '6:00 PM'];
    const slotIndex = feedingTimes.findIndex((t) => t.toUpperCase() === normSlot);
    let prevRecord = null;
    if (slotIndex > 0) {
      for (let i = slotIndex - 1; i >= 0; i--) {
        const checkTime = feedingTimes[i];
        const found = records.find(
          (r) =>
            String(r.pond_id) === String(currentPondId) &&
            formatYMD(r.record_date || r.created_at) === currentDate &&
            String(r.feeding_time || '').trim().toUpperCase().replace(/^0(\d:)/, '$1') === checkTime
        );
        if (found) {
          prevRecord = found;
          break;
        }
      }
    }

    const rawPrevGrams = prevRecord?.amount_grams !== null && prevRecord?.amount_grams !== undefined
      ? Number(prevRecord.amount_grams)
      : (Number(prevRecord?.amount_kg || 0) * 1000);
    const rawPrevKg = Number(prevRecord?.amount_kg || (rawPrevGrams / 1000));
    const prevTime = prevRecord?.feeding_time || 'previous';

    // Farm Check Tray Protocol:
    // - Unconsumed / Leftover: Reduce by 2.0 kg (-2.0 kg, min 0.5 kg)
    // - Completely Consumed (Empty / Naubos): Increase by 1.0 kg (+1.0 kg)
    const baseKg = rawPrevKg > 0 ? rawPrevKg : 4.0;
    const amountIfConsumedKg = Number((baseKg + 1.0).toFixed(2));
    const amountIfConsumedGrams = Math.round(amountIfConsumedKg * 1000);
    const amountIfLeftoverKg = Math.max(0.5, Number((baseKg - 2.0).toFixed(2)));
    const amountIfLeftoverGrams = Math.round(amountIfLeftoverKg * 1000);

    const { value, isConfirmed } = await Swal.fire({
      title: 'Feeding Tray Inspection',
      customClass: {
        popup: 'shrim-swal-popup',
        title: 'shrim-swal-title',
        confirmButton: 'btn btn-gold-glow px-4 py-2.5 rounded-3 fw-bold me-2 shadow-sm',
        cancelButton: 'btn btn-outline-light px-3 py-2 rounded-3 text-secondary',
      },
      buttonsStyling: false,
      html: `
        <div style="text-align:left; font-family: inherit;">
          <p class="text-secondary small mb-3">
            Inspect all 4 check trays in <strong>${targetPondObj?.pond_name || 'this pond'}</strong> following the <strong>${prevTime}</strong> feeding (${baseKg.toFixed(2)} kg):
          </p>
          <div class="tray-options d-flex flex-column gap-2 mb-3">
            <label class="p-3 rounded-3 border d-flex align-items-start gap-2.5 cursor-pointer bg-white text-dark shadow-xs" style="cursor: pointer;">
              <input type="radio" name="admin_tray_status" value="consumed" checked style="margin-top: 3px;" />
              <div>
                <strong class="d-block text-dark">All 4 Check Trays Consumed</strong>
                <span class="text-muted extra-small">Check trays are completely empty. Add 1 kg (+1.0 kg) &rarr; Scheduled feed becomes <strong>${amountIfConsumedKg.toFixed(2)} kg</strong> (${amountIfConsumedGrams.toLocaleString()} g).</span>
              </div>
            </label>
            <label class="p-3 rounded-3 border d-flex align-items-start gap-2.5 cursor-pointer bg-white text-dark shadow-xs" style="cursor: pointer;">
              <input type="radio" name="admin_tray_status" value="leftover" style="margin-top: 3px;" />
              <div>
                <strong class="d-block text-dark">Unconsumed Feed Detected</strong>
                <span class="text-muted extra-small">Feed residue remains on check trays. Reduce by 2 kg (-2.0 kg) &rarr; Scheduled feed becomes <strong>${amountIfLeftoverKg.toFixed(2)} kg</strong> (${amountIfLeftoverGrams.toLocaleString()} g).</span>
              </div>
            </label>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Confirm Tray Inspection',
      cancelButtonText: 'Skip Inspection',
      preConfirm: () => {
        const checked = document.querySelector('input[name="admin_tray_status"]:checked');
        return checked ? checked.value : 'consumed';
      },
    });

    if (isConfirmed && value) {
      let suggestedGrams = amountIfConsumedGrams;
      let suggestedKg = amountIfConsumedKg;
      let statusLabel = 'Completely Consumed (Empty, +1kg)';

      if (value === 'leftover') {
        suggestedGrams = amountIfLeftoverGrams;
        suggestedKg = amountIfLeftoverKg;
        statusLabel = 'Unconsumed Feed Detected (-2kg)';
      } else {
        suggestedGrams = amountIfConsumedGrams;
        suggestedKg = amountIfConsumedKg;
        statusLabel = 'Completely Consumed (Empty, +1kg)';
      }

      setAdminLogForm((prev) => ({
        ...prev,
        amount_kg: String(suggestedKg),
        amount_grams: String(suggestedGrams),
        tray_monitoring_status: statusLabel,
      }));
      return { status: statusLabel, amount_grams: suggestedGrams, amount_kg: suggestedKg };
    }
    return null;
  };

  const handleAdminSlotChange = async (timeSlot) => {
    setAdminLogForm((prev) => ({ ...prev, feeding_time: timeSlot }));
    if (timeSlot === '6:00 AM') {
      const pastRecords = records.filter((r) => {
        const rDate = r.record_date || (r.created_at ? r.created_at.split(' ')[0] : '');
        return String(r.pond_id) === String(adminLogForm.pond_id) && rDate && rDate < adminLogForm.record_date;
      });
      if (pastRecords.length > 0) {
        pastRecords.sort((a, b) => (b.record_date || '').localeCompare(a.record_date || ''));
        const latestDate = pastRecords[0].record_date;
        const onDate = pastRecords.filter((r) => r.record_date === latestDate);
        const prev6pm = onDate.find((r) => normalizeTime(r.feeding_time) === '6:00 PM') || onDate[0];
        if (prev6pm) {
          const g = prev6pm.amount_grams !== null && prev6pm.amount_grams !== undefined
            ? String(prev6pm.amount_grams)
            : String(Math.round((parseFloat(prev6pm.amount_kg) || 0) * 1000));
          const kg = String(prev6pm.amount_kg || (parseFloat(g) / 1000).toFixed(3));
          setAdminLogForm((prev) => ({
            ...prev,
            amount_grams: g,
            amount_kg: kg,
          }));
        }
      }
    } else {
      await promptAdminTrayMonitoring(timeSlot, adminLogForm.pond_id, adminLogForm.record_date);
    }
  };

  const handleSaveAdminLog = async (e) => {
    e?.preventDefault();
    const pid = Number(adminLogForm.pond_id);

    if (!pid) {
      Swal.fire({ icon: 'warning', title: 'Pond Required', text: 'Please select a pond.' });
      return;
    }

    const targetPondObj = ponds.find((p) => Number(p.id) === pid);
    const opLower = String(targetPondObj?.operational_status || '').toLowerCase().trim();
    const stLower = String(targetPondObj?.status || '').toLowerCase().trim();
    const readinessLower = String(targetPondObj?.harvest_readiness_status || '').toLowerCase().trim();
    const totalFedKg = Number(targetPondObj?.total_feed_kg || 0);
    const weightG = Number(targetPondObj?.shrimp_weight_g || 0);
    if (
      opLower === 'ready to harvest' ||
      opLower === 'ready for harvest' ||
      opLower === 'harvesting in progress' ||
      opLower === 'recently harvested' ||
      stLower === 'ready to harvest' ||
      stLower === 'harvested' ||
      readinessLower === 'ready to harvest' ||
      (totalFedKg >= 15000 && weightG >= 23.0)
    ) {
      Swal.fire({
        icon: 'info',
        title: 'Feeding Stopped',
        text: `Feeding is locked because ${targetPondObj?.pond_name || 'this pond'} has reached Ready to Harvest status.`,
        confirmButtonColor: '#16A34A',
      });
      return;
    }

    const doc = computeDoc(targetPondObj?.stocking_date, adminLogForm.record_date);
    const isNursery = doc !== null ? (doc >= 1 && doc <= 19) : adminLogForm.product_code === 'Starter';
    const normSlot = String(adminLogForm.feeding_time || '').trim().toUpperCase().replace(/^0(\d:)/, '$1');

    let currentTrayStatus = adminLogForm.tray_monitoring_status;
    let grams = adminLogForm.amount_grams !== '' ? parseFloat(adminLogForm.amount_grams) : (parseFloat(adminLogForm.amount_kg) * 1000 || 0);
    let amt = adminLogForm.amount_kg !== '' ? parseFloat(adminLogForm.amount_kg) : (grams / 1000);

    if (!isNursery && normSlot !== '6:00 AM' && !currentTrayStatus) {
      const promptResult = await promptAdminTrayMonitoring(adminLogForm.feeding_time, pid, adminLogForm.record_date);
      if (!promptResult) return;
      currentTrayStatus = promptResult.status;
      grams = promptResult.amount_grams;
      amt = promptResult.amount_kg;
    }

    if (isNaN(amt) || amt < 0) {
      Swal.fire({ icon: 'warning', title: 'Invalid Amount', text: 'Please enter a valid amount in kg (0 or greater).' });
      return;
    }

    // Subtraction-only tray calculation (NO shrimp weight multiplication):
    // Total Scheduled Feed (kg) = amt
    // Total Trays Feed (kg) = (20g * 4 trays) / 1000 = 0.08 kg
    // Broadcast Feed (kg) = amt - 0.08 kg
    const shrimpWeightGrams = isNursery ? null : 3.0;
    const trayCount = isNursery ? 0 : 4;
    const trayFeedGrams = isNursery ? 0 : 20.0;
    const totalTrayFeedGrams = isNursery ? 0 : trayFeedGrams * trayCount;
    const totalTrayFeedKg = totalTrayFeedGrams / 1000;
    const broadcastFeedKg = isNursery ? amt : Math.max(0, parseFloat((amt - totalTrayFeedKg).toFixed(3)));

    const vit = adminLogForm.vitamin_name || 'Sanolife PRO-2, Sano Top-S';

    setSavingLog(true);
    try {
      const payload = {
        action: 'insert',
        pond_id: pid,
        amount_kg: amt,
        amount_grams: grams,
        feeding_time: adminLogForm.feeding_time,
        product_code: adminLogForm.product_code,
        vitamin_name: vit,
        has_vitamin: vit && vit !== 'None' ? 1 : 0,
        shrimp_weight_grams: shrimpWeightGrams,
        tray_count: trayCount,
        tray_feed_grams: Number(trayFeedGrams.toFixed(2)),
        total_tray_feed_grams: Number(totalTrayFeedGrams.toFixed(2)),
        broadcast_feed_kg: Number(broadcastFeedKg.toFixed(3)),
        tray_monitoring_status: adminLogForm.tray_monitoring_status || (isNursery ? 'Nursery (100% Broadcast)' : 'First Feeding (Maintained)'),
        record_date: adminLogForm.record_date,
        notes: adminLogForm.notes || (amt === 0 ? 'No feed logged (0 kg)' : ''),
        recorded_by: user?.full_name || 'Administrator',
        recorded_by_name: user?.full_name || 'Administrator',
        user_id: Number(user?.id || 9),
      };

      const res = await api.post('/feeding_records.php', payload);
      if (res.data?.success) {
        Swal.fire({
          icon: 'success',
          title: 'Feeding Record Saved!',
          text: `${amt.toFixed(2)}kg of ${adminLogForm.product_code} on ${adminLogForm.record_date} (${adminLogForm.feeding_time}) recorded.`,
          timer: 2000,
          showConfirmButton: false,
        });
        setShowLogModal(false);
        loadData();
      } else {
        throw new Error(res.data?.message || 'Failed to save record.');
      }
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Save Failed',
        text: err.response?.data?.message || err.message || 'Could not save feeding record.',
      });
    } finally {
      setSavingLog(false);
    }
  };

  // View Logs Action Handler: Opens SweetAlert2 Modal Card with Pond Feeding Logs & Breakdown
  const handleViewPondLogs = (pondName, pondId) => {
    const targetPondObj = ponds.find(
      (p) => String(p.pond_name || p.name || `Pond #${p.id}`).toLowerCase() === String(pondName || pondId).toLowerCase()
    );
    const assignedCaretakerName = (targetPondObj?.caretaker_name || targetPondObj?.assigned_caretaker_name || targetPondObj?.assigned_caretaker) || 'Unassigned';

    const pondLogs = filteredRecords.filter(
      (r) => String(r.pond_name || r.pond_id).toLowerCase() === String(pondName || pondId).toLowerCase()
    );

    const totalGiven = pondLogs.reduce((sum, r) => sum + (Number(r.amount_kg) || 0), 0);
    const targetKg = Number(targetPondObj?.cycle_target_feed_kg) >= 1000 ? Number(targetPondObj.cycle_target_feed_kg) : 15000.0;
    const abwGrams = Number(targetPondObj?.shrimp_weight_g || 0);
    const compliance = Math.min(100, Math.round((totalGiven / Math.max(1, targetKg)) * 100));

    const dateLabel =
      dateFilter === 'today'
        ? "Today's Logs"
        : dateFilter === 'yesterday'
          ? "Yesterday's Logs"
          : dateFilter === 'week'
            ? "This Week's Logs"
            : dateFilter === 'month'
              ? "This Month's Logs"
              : dateFilter === 'custom' && customDate
                ? `Logs (${customDate})`
                : "All Historical Logs";

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
      document.body.classList.contains('dark-theme') ||
      getEffectiveTheme() === 'dark';

    let statusBadge = isDark
      ? `<span style="background: rgba(16, 185, 129, 0.2); color: #34D399; border: 1px solid rgba(16, 185, 129, 0.4); font-weight: 800; font-size: 0.92rem; border-radius: 9999px; padding: 0.35rem 0.9rem;">${compliance}%</span>`
      : `<span style="background: #ECFDF5; color: #16A34A; border: 1px solid #BBF7D0; font-weight: 800; font-size: 0.92rem; border-radius: 9999px; padding: 0.35rem 0.9rem;">${compliance}%</span>`;
    if (pondLogs.length === 0) {
      statusBadge = isDark
        ? `<span style="background: rgba(255, 255, 255, 0.08); color: #CBD5E1; border: 1px solid rgba(255, 255, 255, 0.15); font-weight: 700; font-size: 0.75rem; border-radius: 9999px; padding: 0.3rem 0.8rem;">No Logs Recorded (${dateLabel})</span>`
        : `<span style="background: #F1F5F9; color: #64748B; border: 1px solid #CBD5E1; font-weight: 700; font-size: 0.75rem; border-radius: 9999px; padding: 0.3rem 0.8rem;">No Logs Recorded (${dateLabel})</span>`;
    } else if (totalGiven >= targetKg) {
      if (abwGrams > 0 && abwGrams < 23.0) {
        statusBadge = isDark
          ? `<span style="background: rgba(252, 86, 60, 0.2); color: #FF8A75; border: 1px solid rgba(252, 86, 60, 0.4); font-weight: 700; font-size: 0.75rem; border-radius: 9999px; padding: 0.3rem 0.8rem;">Overfed (${compliance}% • ABW ${abwGrams.toFixed(1)}g &lt; 23g)</span>`
          : `<span style="background: #FFFBEB; color: #D97706; border: 1px solid #FDE68A; font-weight: 700; font-size: 0.75rem; border-radius: 9999px; padding: 0.3rem 0.8rem;">Overfed (${compliance}% • ABW ${abwGrams.toFixed(1)}g &lt; 23g)</span>`;
      } else {
        statusBadge = isDark
          ? `<span style="background: rgba(16, 185, 129, 0.2); color: #34D399; border: 1px solid rgba(16, 185, 129, 0.4); font-weight: 700; font-size: 0.75rem; border-radius: 9999px; padding: 0.3rem 0.8rem;">Target Met (${compliance}%${abwGrams > 0 ? ` • ${abwGrams.toFixed(1)}g` : ''})</span>`
          : `<span style="background: #ECFDF5; color: #15803D; border: 1px solid #86EFAC; font-weight: 700; font-size: 0.75rem; border-radius: 9999px; padding: 0.3rem 0.8rem;">Target Met (${compliance}%${abwGrams > 0 ? ` • ${abwGrams.toFixed(1)}g` : ''})</span>`;
      }
    }

    const cardBg1 = isDark ? '#253549' : '#F8FAFC';
    const cardBorder1 = isDark ? '1px solid rgba(255, 255, 255, 0.14)' : '1px solid #E2E8F0';
    const cardLabel1 = isDark ? '#94A3B8' : '#64748B';
    const cardVal1 = isDark ? '#FFFFFF' : '#0F172A';

    const cardBg2 = isDark ? 'rgba(16, 185, 129, 0.18)' : '#ECFDF5';
    const cardBorder2 = isDark ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid #BBF7D0';
    const cardText2 = isDark ? '#34D399' : '#16A34A';

    const cardBg3 = isDark ? 'rgba(252, 86, 60, 0.18)' : '#FFF5F3';
    const cardBorder3 = isDark ? '1px solid rgba(252, 86, 60, 0.35)' : '1px solid #FECDD3';
    const cardText3 = isDark ? '#FF8A75' : '#FC563C';

    const tableBg = isDark ? '#1E293B' : '#FFFFFF';
    const tableBorder = isDark ? '1px solid #334155' : '1px solid #E2E8F0';
    const theadBg = isDark ? '#253549' : '#F8FAFC';
    const thColor = isDark ? '#E2E8F0' : '#475569';
    const rowBorder = isDark ? '1px solid #334155' : '1px solid #F1F5F9';
    const primaryTextColor = isDark ? '#FFFFFF' : '#1E293B';
    const subTextColor = isDark ? '#CBD5E1' : '#64748B';
    const mutedTextColor = isDark ? '#94A3B8' : '#94A3B8';
    const titleColor = isDark ? '#FFFFFF' : '#0F172A';

    const timeBadgeBg = isDark ? 'rgba(252, 86, 60, 0.2)' : '#FFF5F3';
    const timeBadgeBorder = isDark ? '1px solid rgba(252, 86, 60, 0.4)' : '1px solid #FECDD3';
    const timeBadgeColor = isDark ? '#FF8A75' : '#FC563C';

    const logHtml = `
      <div style="text-align: left; font-family: 'Poppins', sans-serif;">
        <!-- TOP KPI STATS SUMMARY CARDS -->
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px;">
          <div style="padding: 12px; border-radius: 14px; background: ${cardBg1}; border: ${cardBorder1}; text-align: center;">
            <span style="color: ${cardLabel1}; font-size: 0.72rem; display: block; font-weight: 700; text-transform: uppercase;">Cycle Target</span>
            <strong style="color: ${cardVal1}; font-size: 1.15rem;">${targetKg.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg</strong>
          </div>
          <div style="padding: 12px; border-radius: 14px; background: ${cardBg2}; border: ${cardBorder2}; text-align: center;">
            <span style="color: ${cardText2}; font-size: 0.72rem; display: block; font-weight: 700; text-transform: uppercase;">Feed Given</span>
            <strong style="color: ${cardText2}; font-size: 1.15rem;">${totalGiven.toFixed(1)} kg</strong>
          </div>
          <div style="padding: 12px; border-radius: 14px; background: ${cardBg3}; border: ${cardBorder3}; text-align: center;">
            <span style="color: ${cardText3}; font-size: 0.72rem; display: block; font-weight: 700; text-transform: uppercase;">Log Sessions</span>
            <strong style="color: ${cardText3}; font-size: 1.15rem;">${pondLogs.length} Records</strong>
          </div>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
          <span style="font-weight: 700; color: ${titleColor}; font-size: 0.95rem;">Feeding Log Records (${dateLabel})</span>
          ${statusBadge}
        </div>

        <!-- FEEDING LOGS DETAILED TABLE -->
        <div style="max-height: 320px; overflow-y: auto; border: ${tableBorder}; border-radius: 14px; background: ${tableBg};">
          <table style="width: 100%; border-collapse: collapse; font-size: 0.8rem; text-align: left;">
            <thead style="background: ${theadBg}; position: sticky; top: 0; z-index: 2; border-bottom: ${tableBorder};">
              <tr>
                <th style="padding: 10px 14px; color: ${thColor}; font-weight: 700;">Time Slot</th>
                <th style="padding: 10px 12px; color: ${thColor}; font-weight: 700;">Feed Formulation</th>
                <th style="padding: 10px 12px; color: ${thColor}; font-weight: 700;">Mass (kg)</th>
                <th style="padding: 10px 12px; color: ${thColor}; font-weight: 700;">Additives</th>
                <th style="padding: 10px 12px; color: ${thColor}; font-weight: 700;">Caretaker</th>
                <th style="padding: 10px 14px; color: ${thColor}; font-weight: 700;">Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${pondLogs.length === 0
        ? `<tr><td colspan="6" style="text-align: center; padding: 24px; color: ${mutedTextColor};">No feeding logs recorded for ${pondName} for ${dateLabel}.</td></tr>`
        : pondLogs
          .map(
            (l) => `
                <tr style="border-bottom: ${rowBorder};">
                  <td style="padding: 10px 14px;">
                    <span style="background: ${timeBadgeBg}; color: ${timeBadgeColor}; border: ${timeBadgeBorder}; font-weight: 700; padding: 3px 8px; border-radius: 9999px; font-size: 0.75rem;">${String(l.feeding_time || '6:00 AM').replace(/^0(\d:)/, '$1')}</span>
                    <div style="font-size: 0.7rem; color: ${mutedTextColor}; margin-top: 3px;">${l.record_date || 'Today'}</div>
                  </td>
                  <td style="padding: 10px 12px; font-weight: 600; color: ${primaryTextColor};">${l.feed_type || 'Tateh - Starter'}</td>
                  <td style="padding: 10px 12px; font-weight: 700; color: #10B981; font-size: 0.92rem;">${l.amount_kg} kg</td>
                  <td style="padding: 10px 12px;">${l.vitamin_name && l.vitamin_name !== 'None' ? `<span style="background: ${cardBg2}; color: ${cardText2}; border: ${cardBorder2}; padding: 2px 7px; border-radius: 9999px; font-size: 0.72rem; font-weight: 600;">+ ${l.vitamin_name}</span>` : `<span style="color: ${mutedTextColor}; font-size: 0.72rem;">None</span>`}</td>
                  <td style="padding: 10px 12px;">
                    <div style="font-weight: 600; color: ${primaryTextColor};">${assignedCaretakerName}</div>
                    <div style="font-size: 0.7rem; color: ${mutedTextColor};">Staff In-Charge</div>
                  </td>
                  <td style="padding: 10px 14px; color: ${subTextColor}; font-size: 0.75rem; max-width: 200px; word-wrap: break-word;">
                    ${l.notes || 'Normal feeding session completed.'}
                  </td>
                </tr>`
          )
          .join('')
      }
            </tbody>
          </table>
        </div>
      </div>
    `;

    Swal.fire({
      title: `<div style="display: flex; align-items: center; gap: 8px; font-family: 'Poppins', sans-serif;"><span style="color: #FC563C; font-weight: 800; font-size: 1.25rem;">Pond Feeding Logs Reports: ${pondName}</span></div>`,
      html: logHtml,
      width: 820,
      background: isDark ? '#1E293B' : '#FFFFFF',
      color: isDark ? '#FFFFFF' : '#0F172A',
      showCloseButton: true,
      confirmButtonColor: '#FC563C',
      confirmButtonText: 'Done / Close Log View'
    });
  };

  return (
    <div className="feeding-consumption-container" style={{ fontFamily: "'Poppins', sans-serif" }}>
      {/* 1. TITLE HEADER ROW */}
      <div className="d-flex align-items-center justify-content-between flex-wrap gap-2.5 mb-3">
        <div className="d-flex align-items-center gap-2.5">
          <h3 className="fw-extrabold mb-0 tracking-tight text-dark" style={{ fontSize: '1.48rem', letterSpacing: '-0.02em' }}>
            {t('Feeding Logs Reports & Farm Feed Records')}
          </h3>
          <span
            className="badge rounded-pill d-inline-flex align-items-center gap-1.5 px-2.5 py-1"
            style={{
              backgroundColor: '#ECFDF5',
              color: '#059669',
              border: '1px solid #A7F3D0',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.02em',
            }}
          >
            <span className="pulse-dot-green" />
            {t('• Verified')}
          </span>
        </div>

        {/* Action Controls: Refresh & CSV Export */}
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <button
            type="button"
            className="btn btn-sm minimal-filter-control d-inline-flex align-items-center gap-1.5 px-3 py-2 shadow-2xs hover-shadow"
            onClick={loadData}
            disabled={loading}
          >
            <FaSync size={11} className={loading ? 'fa-spin' : ''} /> {t('Refresh')}
          </button>

          <button
            type="button"
            className="btn btn-sm minimal-filter-control d-inline-flex align-items-center gap-1.5 px-3.5 py-2 shadow-2xs hover-shadow"
            onClick={handleExportCSV}
          >
            <FaFileDownload size={12} className="text-secondary" /> {t('Export CSV')}
          </button>
        </div>
      </div>

      {/* 2. OPERATIONAL TELEMETRY CARDS (3-COLUMN CLEAN KPI ROW) */}
      <div className="row g-3 g-xl-4 mb-4">
        {/* Card 1: Total Feed Dispensed */}
        <div className="col-12 col-md-4">
          <div className="shrimp-kpi-card">
            <div>
              <div className="d-flex align-items-center justify-content-between mb-3">
                <span className="text-secondary extra-small fw-bold text-uppercase tracking-wider">
                  {t('Total Feed Dispensed')}
                </span>
                <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: 34, height: 34, backgroundColor: '#F1F5F9', color: '#172A39' }}>
                  <FaUtensils size={15} />
                </div>
              </div>
              <h2 className="fw-extrabold mb-1 text-dark" style={{ fontSize: '2.2rem', letterSpacing: '-0.03em' }}>
                {metrics.totalKg} <small className="fs-6 text-muted fw-normal">kg</small>
              </h2>
            </div>
            <div className="pt-2">
              <div className="d-flex justify-content-between align-items-center flex-wrap gap-1">
                <span className="text-secondary small fw-medium">
                  {t('Cumulative Mass')}
                </span>
                <span className="badge rounded-pill px-2.5 py-1 extra-small" style={{ backgroundColor: '#F1F5F9', color: '#475569', fontWeight: 600 }}>
                  {t('Active Cycle')}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: 7-Day Feed Volume */}
        <div className="col-12 col-md-4">
          <div className="shrimp-kpi-card">
            <div>
              <div className="d-flex align-items-center justify-content-between mb-3">
                <span className="text-secondary extra-small fw-bold text-uppercase tracking-wider">
                  {t('Weekly Volume (7-Day)')}
                </span>
                <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: 34, height: 34, backgroundColor: '#FFF7ED', color: '#FC563C' }}>
                  <FaCalendarWeek size={15} />
                </div>
              </div>
              <h2 className="fw-extrabold mb-1 text-dark" style={{ fontSize: '2.2rem', letterSpacing: '-0.03em' }}>
                {metrics.weeklyKg} <small className="fs-6 text-muted fw-normal">kg</small>
              </h2>
            </div>
            <div className="pt-2">
              <div className="d-flex justify-content-between align-items-center flex-wrap gap-1">
                <span className="text-secondary small fw-medium">
                  {t('FCR Est.')} 1.22
                </span>
                <span className="badge rounded-pill px-2.5 py-1 extra-small" style={{ backgroundColor: '#FFF7ED', color: '#C2410C', fontWeight: 600 }}>
                  {t('Rolling 7 Days')}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Average Daily Feed */}
        <div className="col-12 col-md-4">
          <div className="shrimp-kpi-card">
            <div>
              <div className="d-flex align-items-center justify-content-between mb-3">
                <span className="text-secondary extra-small fw-bold text-uppercase tracking-wider">
                  {t('Average Daily Feed')}
                </span>
                <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: 34, height: 34, backgroundColor: '#F1F5F9', color: '#172A39' }}>
                  <FaChartLine size={15} />
                </div>
              </div>
              <h2 className="fw-extrabold mb-1 text-dark" style={{ fontSize: '2.2rem', letterSpacing: '-0.03em' }}>
                {metrics.avgDailyKg}
              </h2>
            </div>
            <div className="pt-2">
              <div className="d-flex justify-content-between align-items-center flex-wrap gap-1">
                <span className="text-secondary small fw-medium">
                  {t('Daily Consumption')}
                </span>
                <span className="badge rounded-pill px-2.5 py-1 extra-small" style={{ backgroundColor: '#F1F5F9', color: '#475569', fontWeight: 600 }}>
                  {t('Active Cycle')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>


      {/* 4. CHARTS ROW: DAILY FEEDING TREND (8 cols) + FEED TYPE BREAKDOWN (4 cols) */}
      <div className="row g-4 mb-4">
        {/* Left: Daily Feed Consumption Trend Chart */}
        <div className="col-12 col-xl-8">
          <div className="bg-white border rounded-4 p-4 h-100 shadow-2xs" style={{ borderColor: '#E2E8F0' }}>
            <div className="d-flex justify-content-between align-items-start mb-3 flex-wrap gap-2">
              <div>
                <div className="d-flex align-items-center gap-2 mb-1 flex-wrap">
                  <h5 className="fw-extrabold text-dark mb-0 tracking-tight">{t('Cumulative Feed Intake & Growth Trend')}</h5>
                  <span className="tag-cyan-active">
                    {feedingChartRange === 'by_pond' ? t('Pond Comparison') : (chartPond === 'all' ? t('All Ponds Fleet') : `${activeChartPondObj?.pond_name || chartPond} ${t('Cumulative Mass')}`)}
                  </span>
                </div>
                <p className="text-muted mb-0 small" style={{ fontSize: '0.82rem' }}>
                  {feedingChartRange === 'by_pond'
                    ? t('Total cumulative feed mass dispensed across individual active ponds.')
                    : t('Per-pond running total feed mass over timeline. Each new feed logged adds directly onto the previous total.')}
                </p>
              </div>

              {/* Pond Selector & Timeframe Scope Controls */}
              <div className="d-flex align-items-center gap-2 flex-wrap">
                {/* Dedicated Pond Selector */}
                {feedingChartRange !== 'by_pond' && (
                  <div className="d-flex align-items-center gap-1.5">
                    <span className="extra-small fw-bold text-muted text-uppercase" style={{ fontSize: '0.72rem' }}>{t('Pond:')}</span>
                    <select
                      className="form-select form-select-sm fw-bold border rounded-pill px-3 shadow-xs"
                      style={{
                        fontSize: '0.78rem',
                        color: '#FC563C',
                        borderColor: '#FC563C',
                        backgroundColor: '#F0F9FF',
                        cursor: 'pointer',
                        minWidth: 130,
                      }}
                      value={chartPond}
                      onChange={(e) => setChartPond(e.target.value)}
                    >
                      {ponds.map((p) => {
                        const name = p.pond_name || p.name || `Pond #${p.id}`;
                        return (
                          <option key={p.id} value={name}>
                            {name}
                          </option>
                        );
                      })}
                      <option value="all">{t('Fleet Multi-Line (All Ponds)')}</option>
                    </select>
                  </div>
                )}

                {/* Range Buttons */}
                <div className="d-flex align-items-center gap-1 p-1 rounded-pill chart-range-pill-container border">
                  <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-2.5 py-1 extra-small fw-bold transition-all ${feedingChartRange === '7_days' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'}`}
                    onClick={() => setFeedingChartRange('7_days')}
                  >
                    {t('7 Days')}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-2.5 py-1 extra-small fw-bold transition-all ${feedingChartRange === '14_days' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'}`}
                    onClick={() => setFeedingChartRange('14_days')}
                  >
                    {t('14 Days')}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-2.5 py-1 extra-small fw-bold transition-all ${feedingChartRange === '30_days' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'}`}
                    onClick={() => setFeedingChartRange('30_days')}
                  >
                    {t('30 Days')}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-2.5 py-1 extra-small fw-bold transition-all ${feedingChartRange === 'all_cycle' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'}`}
                    onClick={() => setFeedingChartRange('all_cycle')}
                  >
                    {t('Full Cycle')}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-2.5 py-1 extra-small fw-bold transition-all ${feedingChartRange === 'by_pond' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'}`}
                    onClick={() => setFeedingChartRange('by_pond')}
                  >
                    {t('By Pond')}
                  </button>
                </div>
              </div>
            </div>

            {/* High-Contrast Period Highlights (Cumulative & Running Total KPIs) */}
            <div className="row g-2.5 mb-3">
              <div className="col-6 col-sm-3">
                <div className="tri-mini-stat text-center">
                  <span className="extra-small text-muted text-uppercase fw-bold d-block">
                    {t('Cumulative Total Feed')}
                  </span>
                  <strong className="text-dark fs-6 font-mono">
                    {chartMetrics.currentTotalKg} kg
                  </strong>
                </div>
              </div>
              <div className="col-6 col-sm-3">
                <div className="tri-mini-stat text-center">
                  <span className="extra-small text-muted text-uppercase fw-bold d-block">
                    {t("Today's Feed Added")}
                  </span>
                  <strong className="fs-6 font-mono" style={{ color: '#FC563C' }}>
                    +{chartMetrics.todayFeedKg} kg
                  </strong>
                </div>
              </div>
              <div className="col-6 col-sm-3">
                <div className="tri-mini-stat text-center">
                  <span className="extra-small text-muted text-uppercase fw-bold d-block">
                    {feedingChartRange === 'by_pond' ? t('Active Ponds') : t('Culture Milestone')}
                  </span>
                  <strong className="text-dark fs-6">
                    {feedingChartRange === 'by_pond'
                      ? `${feedingTrendData.length} ${t('Ponds')}`
                      : (activeChartPondDoc ? `${t('Day')} ${activeChartPondDoc} ${t('DOC')}` : t('Active Cycle'))}
                  </strong>
                </div>
              </div>
              <div className="col-6 col-sm-3">
                <div className="tri-mini-stat text-center">
                  <span className="extra-small text-muted text-uppercase fw-bold d-block">
                    {t('Assigned Caretaker')}
                  </span>
                  <strong className="text-truncate d-block fs-6" style={{ color: '#FC563C', fontSize: '0.86rem' }}>
                    {activeChartPondObj?.assigned_caretaker_name || t('Assigned Staff')}
                  </strong>
                </div>
              </div>
            </div>

            {/* Phase Split Legend Strip for Tateh - Starter vs Tateh - Grower */}
            {feedingChartRange !== 'by_pond' && chartPond !== 'all' && (() => {
              const starterDays = feedingTrendData.filter((d) => d.formulation === 'Tateh - Starter');
              const growerDays = feedingTrendData.filter((d) => d.formulation === 'Tateh - Grower');
              const starterSpan = starterDays.length > 0
                ? `${starterDays[0].label}${starterDays.length > 1 ? ` – ${starterDays[starterDays.length - 1].label}` : ''}`
                : null;
              const growerSpan = growerDays.length > 0
                ? `${growerDays[0].label}${growerDays.length > 1 ? ` – ${growerDays[growerDays.length - 1].label}` : ''}`
                : null;
              return (
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 px-1">
                  <div className="d-flex flex-wrap align-items-center gap-3 extra-small fw-semibold">
                    <span
                      className="d-inline-flex align-items-center gap-1.5"
                      style={{ color: starterDays.length > 0 ? '#047857' : '#94A3B8' }}
                    >
                      <span
                        className="rounded-circle d-inline-block"
                        style={{ width: 9, height: 9, backgroundColor: starterDays.length > 0 ? '#10B981' : '#CBD5E1' }}
                      />
                      <strong>Tateh - Starter</strong> (Days 1–19){starterSpan ? ` • ${starterSpan}` : ' • Not in selected range'}
                    </span>
                    <span
                      className="d-inline-flex align-items-center gap-1.5"
                      style={{ color: growerDays.length > 0 ? '#C2410C' : '#94A3B8' }}
                    >
                      <span
                        className="rounded-circle d-inline-block"
                        style={{ width: 9, height: 9, backgroundColor: growerDays.length > 0 ? '#FC563C' : '#CBD5E1' }}
                      />
                      <strong>Tateh - Grower</strong> (Day 20+){growerSpan ? ` • ${growerSpan}` : ' • Not in selected range'}
                    </span>
                  </div>
                  {starterDays.length === 0 && feedingChartRange !== 'all_cycle' && (
                    <button
                      type="button"
                      className="btn btn-link p-0 extra-small fw-bold text-decoration-none"
                      style={{ color: '#047857', fontSize: '0.72rem' }}
                      onClick={() => setFeedingChartRange('all_cycle')}
                    >
                      {t('View Full Cycle to see Starter → Grower split')}
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Chart Canvas: Line Chart for Cumulative Dates, Bar Chart for Pond Comparison */}
            <div style={{ height: 260 }}>
              {feedingChartRange === 'by_pond' ? (
                <Bar key={`bar_${chartPond}_${feedingChartRange}`} data={chartData} options={chartOptions} plugins={[valueLabelPlugin]} />
              ) : (
                <Line key={`line_${chartPond}_${feedingChartRange}`} data={chartData} options={chartOptions} plugins={[valueLabelPlugin]} />
              )}
            </div>

            {/* Day-by-Day Progression Strip: Incremental Feed Added and Cumulative Total */}
            <div className="d-flex gap-2 mt-3 pt-3 border-top overflow-auto pb-1" style={{ scrollbarWidth: 'thin' }}>
              {feedingTrendData.map((d) => (
                <div
                  key={d.key}
                  className={`p-2 rounded-3 text-center transition-all flex-shrink-0 ${d.isToday ? 'shadow-sm' : 'bg-light'}`}
                  style={{
                    backgroundColor: d.isToday ? '#FC563C' : '#E9E4E0',
                    color: d.isToday ? '#FFFFFF' : '#1E293B',
                    border: d.isToday ? '2px solid #FC563C' : '1px solid rgba(252, 86, 60, 0.1)',
                    minWidth: 92,
                    flex: feedingTrendData.length <= 7 ? 1 : '0 0 auto',
                  }}
                >
                  <div className="d-flex align-items-center justify-content-center gap-1 mb-0.5">
                    <span className={`extra-small fw-extrabold ${d.isToday ? 'text-white' : 'text-secondary'}`} style={{ fontSize: '0.74rem' }}>
                      {d.label}
                    </span>
                    {d.isToday && (
                      <span className="badge rounded-pill px-1.5 py-0.5 extra-small fw-bold" style={{ backgroundColor: '#FC563C', color: '#FFFFFF', fontSize: '0.55rem' }}>
                        {t('TODAY')}
                      </span>
                    )}
                  </div>
                  <div className="mb-1">
                    <span
                      className="badge rounded-pill px-2 py-0.5 extra-small fw-bold"
                      style={{
                        backgroundColor: d.isToday ? 'rgba(252, 86, 60, 0.9)' : (d.incrementalKg > 0 ? '#E0F2FE' : '#F1F5F9'),
                        color: d.isToday ? '#FFFFFF' : (d.incrementalKg > 0 ? '#FC563C' : '#94A3B8'),
                        fontSize: '0.66rem',
                      }}
                    >
                      +{d.incrementalKg.toFixed(1)} kg
                    </span>
                  </div>
                  <strong className="d-block font-mono" style={{ fontSize: '0.88rem', color: d.isToday ? '#FFFFFF' : '#FC563C' }}>
                    {d.cumulativeKg.toFixed(1)} <span style={{ fontSize: '0.62rem', fontWeight: 'normal' }}>kg</span>
                  </strong>
                  <span className={`extra-small d-block ${d.isToday ? 'text-light opacity-75' : 'text-muted'}`} style={{ fontSize: '0.62rem' }}>
                    {d.count} {d.count === 1 ? t('log') : t('logs')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Feed Type Breakdown Bar Chart */}
        <div className="col-12 col-xl-4">
          <div className="bg-white border rounded-4 p-4 h-100 d-flex flex-column justify-content-between shadow-2xs" style={{ borderColor: '#E2E8F0' }}>
            <div>
              <div className="d-flex justify-content-between align-items-start mb-2">
                <div>
                  <h5 className="fw-extrabold text-dark mb-0 tracking-tight">{t('Feed Type Breakdown')}</h5>
                  <p className="text-muted mb-0 small" style={{ fontSize: '0.82rem' }}>
                    {t('Distribution by feed classification (kg).')}
                  </p>
                </div>
                <div className="rounded-circle p-2" style={{ backgroundColor: '#F0F9FF', color: '#FC563C' }}>
                  <FaBoxes size={15} />
                </div>
              </div>

              {/* Bar Chart */}
              <div style={{ height: 230 }} className="my-2">
                <Bar data={feedTypeChartData} options={barChartOptions} />
              </div>
            </div>

            {/* Formulation Legend Pills */}
            <div className="d-flex align-items-center justify-content-around flex-wrap gap-2 pt-2 border-top extra-small fw-semibold">
              <span className="d-flex align-items-center gap-1.5">
                <span className="rounded-circle" style={{ width: 8, height: 8, background: '#10B981' }}></span>
                Tateh - Starter
              </span>
              <span className="d-flex align-items-center gap-1.5">
                <span className="rounded-circle" style={{ width: 8, height: 8, background: '#FC563C' }}></span>
                Tateh - Grower
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. MAIN FEEDING LOGS SECTION WITH MULTI-FILTER CONTROL BAR & VIEW SWITCHER */}
      <div id="feeding-log-stream-section" className="bg-white border rounded-4 p-4 mb-4 shadow-2xs" style={{ borderColor: '#E2E8F0' }}>
        {/* Top Control Bar: Title & View Mode Switcher */}
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-3 pb-3 border-bottom" style={{ borderColor: '#E2E8F0' }}>
          <div>
            <h5 className="fw-extrabold text-dark mb-0 tracking-tight d-flex align-items-center gap-2">
              <FaHistory style={{ color: '#FC563C' }} />
              {dateFilter === 'today'
                ? t("Today's Feeding Log Stream")
                : dateFilter === 'yesterday'
                  ? t("Yesterday's Feeding Log Stream")
                  : dateFilter === 'week'
                    ? t("This Week's Feeding Log Stream")
                    : dateFilter === 'month'
                      ? t("This Month's Feeding Log Stream")
                      : dateFilter === 'custom' && customDate
                        ? `${t('Feeding Log Stream')} (${customDate})`
                        : t('Feeding Log Stream (All Records)')}
            </h5>
            <p className="text-muted small mb-0" style={{ fontSize: '0.82rem' }}>
              {t('Showing')} {filteredRecords.length} {t('records totaling')} {metrics.filteredTotalKg} kg {t('feed mass.')}
            </p>
          </div>

          {/* View Mode Switcher: Fleet Pond Matrix vs. Granular Stream */}
          <div className="feeding-tab-nav">
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3.5 py-1.5 extra-small fw-bold ${activeTab === 'fleet' ? 'btn-tri-navy shadow-xs' : 'btn-tri-outline'}`}
              onClick={() => setActiveTab('fleet')}
            >
              <FaLayerGroup size={12} /> {t('Pond Fleet Matrix')}
            </button>
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3.5 py-1.5 extra-small fw-bold ${activeTab === 'stream' ? 'btn-tri-navy shadow-xs' : 'btn-tri-outline'}`}
              onClick={() => setActiveTab('stream')}
            >
              <FaTable size={12} /> {t('Granular Log Stream')} ({filteredRecords.length})
            </button>
          </div>
        </div>

        {/* ADMIN STAGE FILTER TABS: All Basins | Nursery | Grow-out */}
        <div className="p-3 rounded-4 bg-light border mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <span className="extra-small fw-bold text-uppercase text-muted d-flex align-items-center gap-1">
              <FaFilter size={11} style={{ color: '#FC563C' }} /> {t('Pond Phase Filter')} ({effectiveFilterDate}):
            </span>
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3.5 py-1.5 extra-small fw-bold transition-all ${stageFilter === 'all' ? 'btn-tri-navy shadow-xs' : 'btn-tri-outline'}`}
              onClick={() => setStageFilter('all')}
            >
              {t('All Ponds')} ({ponds.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3.5 py-1.5 extra-small fw-bold transition-all ${stageFilter === 'nursery' ? 'btn-tri-navy shadow-xs' : 'btn-tri-outline'}`}
              onClick={() => setStageFilter('nursery')}
            >
              {t('Nursery Ponds (Days 1–25 • Starter Feed)')} ({nurseryPondsCount})
            </button>
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3.5 py-1.5 extra-small fw-bold transition-all ${stageFilter === 'growout' ? 'btn-tri-orange shadow-xs' : 'btn-tri-outline'}`}
              onClick={() => setStageFilter('growout')}
            >
              {t('Grow-out Ponds (Day 20+ • Grower Feed)')} ({growoutPondsCount})
            </button>
          </div>

          <div className="extra-small text-muted">
            {t('SOP Transition:')} <strong>{t('Days 1–19 Nursery (Starter)')}</strong> &rarr; <strong>{t('Day 20+ Grow-out (Grower)')}</strong>
          </div>
        </div>

        <AdminFilterToolbar
          searchQuery={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder={t('Search pond, feed, staff...')}
          showFilters={true}
          onExportCSV={handleExportCSV}
          onRefresh={loadData}
          tabs={[
            { id: 'all', label: t('All Records'), count: filteredRecords.length },
            { id: 'today', label: t('Today') },
            { id: 'yesterday', label: t('Yesterday') },
            { id: 'week', label: t('Last 7 Days') },
            { id: 'month', label: t('This Month') }
          ]}
          activeTab={dateFilter}
          onTabChange={(t) => { setDateFilter(t); setCustomDate(''); }}
          metaRight={
            <>
              {t('SOP Transition:')} <strong>{t('Days 1–19 Nursery (Starter)')}</strong> &rarr; <strong>{t('Day 20+ Grow-out (Grower)')}</strong>
            </>
          }
          filterFields={[
            {
              label: t('Evaluation Date'),
              icon: <FaCalendarAlt className="me-1 text-primary" />,
              type: 'date',
              value: customDate,
              onChange: (val) => { setCustomDate(val); setDateFilter('custom'); },
              colClass: 'col-12 col-md-3'
            },
            {
              label: t('Pond Select'),
              type: 'select',
              value: selectedPond,
              onChange: setSelectedPond,
              colClass: 'col-12 col-md-3',
              options: [
                { value: 'all', label: t('All Ponds') },
                ...ponds.map((p) => {
                  const name = p.pond_name || p.name || `Pond #${p.id}`;
                  return { value: name, label: name };
                })
              ]
            },
            {
              label: t('Sort Order'),
              type: 'select',
              value: sortBy,
              onChange: setSortBy,
              colClass: 'col-12 col-md-3',
              options: [
                { value: 'date-desc', label: t('Newest First ⬇') },
                { value: 'date-asc', label: t('Oldest First ⬆') },
                { value: 'amount-desc', label: t('Amount: High ⬇') },
                { value: 'amount-asc', label: t('Amount: Low ⬆') },
                { value: 'pond-asc', label: t('Pond: A-Z') }
              ]
            }
          ]}
          onResetFilters={() => {
            setDateFilter('all');
            setCustomDate('');
            setSelectedPond('all');
            setSortBy('date-desc');
            setSearchTerm('');
          }}
        />

        {/* VIEW 1: PER-POND FLEET MATRIX TABLE */}
        {activeTab === 'fleet' && (
          <>
            <div className="d-block d-md-none text-center text-muted extra-small mb-1 font-monospace" style={{ fontSize: '0.68rem' }}>
              {t('← Swipe table horizontally to see full details →')}
            </div>
            <div className="table-responsive admin-scrollable-table-4rows rounded-3 border" style={{ maxHeight: 290, overflowY: 'auto', overflowX: 'auto', WebkitOverflowScrolling: 'touch', borderColor: '#E2E8F0' }}>
              <table className="table table-hover align-middle mb-0 w-100" style={{ fontSize: '0.78rem' }}>
                <thead className="table-light border-bottom" style={{ borderColor: '#E2E8F0' }}>
                  <tr className="extra-small text-uppercase fw-bold text-secondary" style={{ letterSpacing: '0.03em' }}>
                    <th className="ps-2.5 py-2">{t('Pond')}</th>
                    <th className="px-2 py-2">{t('Stage & DOC')}</th>
                    <th className="px-2 py-2">{t('Feed Type')}</th>
                    <th className="px-2 py-2">{t('Target')}</th>
                    <th className="px-2 py-2">{t('Given / Progress')}</th>
                    <th className="px-2 py-2">{t('Feed Progress')}</th>
                    <th className="px-2 py-2">{t('Caretaker')}</th>
                    <th className="pe-2.5 py-2 text-end">{t('Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan="8" className="text-center py-5 text-muted">
                        <FaSync className="fa-spin me-2 text-primary" /> {t('Loading live pond feeding records...')}
                      </td>
                    </tr>
                  ) : perPondRecords.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="text-center py-5 text-muted">
                        {t('No active pond feeding records found for the selected stage and date filter.')}
                      </td>
                    </tr>
                  ) : (
                    perPondRecords.map((p) => (
                      <tr key={p.pond_id} className="border-bottom">
                        <td className="ps-3 py-2">
                          <span
                            className="badge rounded-pill fw-bold px-2 py-1 d-inline-flex align-items-center gap-1 text-truncate"
                            style={{ background: 'rgba(252, 86, 60, 0.08)', color: '#FC563C', border: '1px solid rgba(252, 86, 60, 0.16)', fontSize: '0.78rem', maxWidth: '100%' }}
                            title={p.pond_name}
                          >
                            <FaWater size={10} /> {p.pond_name}
                          </span>
                        </td>
                        <td className="py-2">
                          {p.isNursery ? (
                            <span
                              className="badge rounded-pill px-2 py-1 fw-bold d-inline-flex align-items-center gap-1 text-truncate"
                              style={{ background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', fontSize: '0.74rem', maxWidth: '100%' }}
                            >
                              {p.doc ? `${t('Day')} ${p.doc}` : 'DOC 1-19'} • {t('Nursery')}
                            </span>
                          ) : p.isGrowout ? (
                            <span
                              className="badge rounded-pill px-2 py-1 fw-bold d-inline-flex align-items-center gap-1 text-truncate"
                              style={{ background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE', fontSize: '0.74rem', maxWidth: '100%' }}
                            >
                              {p.doc ? `${t('Day')} ${p.doc}` : 'DOC 20+'} • {t('Grow-out')}
                            </span>
                          ) : (
                            <span className="badge bg-light text-muted border extra-small">{t('Pre-Stocking')}</span>
                          )}
                        </td>
                        <td className="py-2">
                          <div className="fw-bold text-dark text-truncate" style={{ fontSize: '0.78rem' }} title={t(p.feed_type)}>{t(p.feed_type)}</div>
                          <span className="extra-small text-muted text-truncate d-block" style={{ fontSize: '0.70rem' }}>{t('Target:')} {p.expectedFeed}</span>
                        </td>
                        <td className="px-2 py-2">
                          <span className="fw-semibold text-secondary text-nowrap" style={{ fontSize: '0.78rem' }}>
                            {p.target_feed_kg.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg
                          </span>
                        </td>
                        <td className="px-2 py-2">
                          <div className="d-flex align-items-center justify-content-between gap-2 mb-1" style={{ fontSize: '0.75rem' }}>
                            <strong className="text-dark text-nowrap">
                              {p.actual_given_kg.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg
                            </strong>
                            <span className="extra-small text-muted text-nowrap">
                              {t('of')} {p.target_feed_kg.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })} kg
                            </span>
                          </div>
                          <div className="feeding-progress-track" style={{ height: 5 }}>
                            <div
                              className="feeding-progress-bar"
                              style={{
                                width: `${Math.min(100, p.compliance)}%`,
                                background:
                                  p.status === 'Overfed'
                                    ? '#D97706'
                                    : p.status === 'Target Met' || p.status === 'On Track'
                                      ? '#16A34A'
                                      : '#CBD5E1'
                              }}
                            ></div>
                          </div>
                        </td>
                        <td className="px-2 py-2">
                          <div className="d-flex flex-column align-items-start gap-0.5">
                            <span
                              className="fw-extrabold d-inline-flex align-items-baseline lh-1"
                              style={{
                                fontSize: '1.12rem',
                                letterSpacing: '-0.02em',
                                color: p.status === 'Pending' ? '#64748B' : p.statusText,
                              }}
                              title={
                                p.status === 'Overfed'
                                  ? `15,000 kg target reached but ABW is ${p.abw_grams.toFixed(1)} g (< 23.0 g harvest weight)`
                                  : p.status === 'Target Met'
                                    ? `15,000 kg cycle feed & ${p.abw_grams > 0 ? p.abw_grams.toFixed(1) + ' g' : '23+ g'} harvest weight met`
                                    : `${p.compliance}% of 15,000 kg cycle target`
                              }
                            >
                              {p.compliance}%
                            </span>
                            {(p.status === 'Overfed' || p.status === 'Target Met' || p.status === 'Pending') && (
                              <span
                                className="badge rounded-pill px-2 py-0.5 fw-bold text-truncate d-inline-block"
                                style={{
                                  maxWidth: '100%',
                                  fontSize: '0.67rem',
                                  background: p.statusBg,
                                  color: p.statusText,
                                  border: `1px solid ${p.statusBorder}`
                                }}
                              >
                                {t(p.status)}
                              </span>
                            )}
                            {p.abw_grams > 0 && (
                              <div className="extra-small text-muted font-mono" style={{ fontSize: '0.67rem' }}>
                                ABW: {p.abw_grams.toFixed(1)} g
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-2">
                          <div className="d-flex align-items-center gap-1.5" title={p.assigned_caretaker}>
                            <div
                              className="rounded-circle d-flex align-items-center justify-content-center fw-bold text-white flex-shrink-0"
                              style={{ width: 22, height: 22, fontSize: '0.68rem', background: '#FC563C' }}
                            >
                              {(p.assigned_caretaker || 'C').charAt(0).toUpperCase()}
                            </div>
                            <div className="text-truncate flex-grow-1">
                              <span className="fw-bold text-dark text-truncate d-block" style={{ fontSize: '0.78rem' }}>{p.assigned_caretaker}</span>
                            </div>
                          </div>
                        </td>
                        <td className="pe-3 py-2 text-end">
                          <div className="d-inline-flex align-items-center gap-1 justify-content-end">
                            <button
                              type="button"
                              className="btn btn-sm rounded-pill px-2 py-0.5 fw-semibold d-inline-flex align-items-center gap-1 shadow-xs"
                              style={{
                                fontSize: '0.72rem',
                                background: '#F0F9FF',
                                color: '#FC563C',
                                border: '1px solid #BAE6FD'
                              }}
                              onClick={() => handleViewPondLogs(p.pond_name, p.pond_id)}
                              title="Inspect Detailed Feeding Sessions"
                            >
                              <FaEye size={10} /> {t('Logs')}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm rounded-pill px-1.5 py-0.5 fw-semibold d-inline-flex align-items-center shadow-xs"
                              style={{
                                fontSize: '0.72rem',
                                background: '#E9E4E0',
                                color: '#475569',
                                border: '1px solid #CBD5E1'
                              }}
                              onClick={() => {
                                const originalPond = ponds.find((pond) => String(pond.id) === String(p.pond_id) || pond.pond_name === p.pond_name) || {
                                  id: p.pond_id,
                                  pond_name: p.pond_name,
                                  stocking_date: p.stocking_date,
                                };
                                setCalendarModalPond(originalPond);
                              }}
                              title="Inspect Culture Cycle Calendar"
                            >
                              <FaCalendarAlt size={10} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* VIEW 2: GRANULAR FEEDING LOGS STREAM TABLE */}
        {activeTab === 'stream' && (
          <>
            <div className="d-block d-md-none text-center text-muted extra-small mb-1 font-monospace" style={{ fontSize: '0.68rem' }}>
              {t('← Swipe table horizontally to see full details →')}
            </div>
            <div className="table-responsive admin-scrollable-table-4rows rounded-3 border" style={{ maxHeight: 290, overflowY: 'auto', overflowX: 'auto', WebkitOverflowScrolling: 'touch', borderColor: '#E2E8F0' }}>
              <table className="table table-hover align-middle mb-0" style={{ fontSize: '0.80rem', minWidth: 720 }}>
                <thead className="table-light border-bottom" style={{ borderColor: '#E2E8F0' }}>
                  <tr className="extra-small text-uppercase fw-bold text-secondary">
                    <th className="ps-2 py-2.5" style={{ minWidth: 95 }}>{t('Time & Date')}</th>
                    <th className="py-2.5" style={{ minWidth: 80 }}>{t('Pond')}</th>
                    <th className="py-2.5" style={{ minWidth: 115 }}>{t('Feed Formulation')}</th>
                    <th className="py-2.5" style={{ minWidth: 90 }}>{t('Feed Given')}</th>
                    <th className="py-2.5" style={{ minWidth: 110 }}>{t('Vitamins / Additive')}</th>
                    <th className="py-2.5" style={{ minWidth: 95 }}>{t('Caretaker')}</th>
                    <th className="pe-2 py-2.5" style={{ minWidth: 135 }}>{t('Remarks & Notes')}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan="7" className="text-center py-5 text-muted">
                        <FaSync className="fa-spin me-2 text-primary" /> {t('Loading feeding log stream...')}
                      </td>
                    </tr>
                  ) : filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="text-center py-5 text-muted">
                        {t('No granular feeding logs found matching your filters.')}
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((r) => (
                      <tr
                        key={r.id}
                        id={`feeding-row-${r.id}`}
                        className={`border-bottom transition-all ${flashRecordId === r.id ? 'flash-row-highlight' : ''}`}
                      >
                        <td className="ps-3 py-3">
                          <span
                            className="badge rounded-pill fw-bold px-2.5 py-1"
                            style={{ background: '#F0F9FF', color: '#FC563C', border: '1px solid #BAE6FD', fontSize: '0.78rem' }}
                          >
                            <FaClock size={10} className="me-1" />
                            {String(r.feeding_time || '08:00 AM').replace(/^0(\d:)/, '$1')}
                          </span>
                          <div className="extra-small text-muted mt-1">{r.record_date || t('Today')}</div>
                        </td>
                        <td className="py-3">
                          <strong className="text-dark d-block">{r.pond_name || `Pond #${r.pond_id}`}</strong>
                          {r.isNursery ? (
                            <span
                              className="badge rounded-pill px-2 py-0.5 fw-bold extra-small mt-1"
                              style={{ background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', fontSize: '0.68rem' }}
                            >
                              {r.doc ? `${t('Day')} ${r.doc}` : 'DOC 1-19'} • {t('Nursery')}
                            </span>
                          ) : r.isGrowout ? (
                            <span
                              className="badge rounded-pill px-2 py-0.5 fw-bold extra-small mt-1"
                              style={{ background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE', fontSize: '0.68rem' }}
                            >
                              {r.doc ? `${t('Day')} ${r.doc}` : 'DOC 20+'} • {t('Grow-out')}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3">
                          <span className="fw-semibold text-dark">{t(r.feed_type || 'Starter Feed')}</span>
                        </td>
                        <td className="py-3">
                          <span className="fw-extrabold text-success fs-6">{r.amount_kg} kg</span>
                        </td>
                        <td className="py-3">
                          {String(r.feeding_time || '').trim().toUpperCase() === '6:00 PM' ? (
                            <span
                              className="badge rounded-pill px-2.5 py-1 fw-semibold extra-small"
                              style={{ background: '#F1F5F9', color: '#475569', border: '1px solid #CBD5E1', fontSize: '0.72rem' }}
                            >
                              {t('5th Feed (No Vit)')}
                            </span>
                          ) : r.vitamin_name && r.vitamin_name !== 'None' ? (
                            <span
                              className="badge rounded-pill px-2.5 py-1 fw-bold"
                              style={{ background: '#ECFDF5', color: '#16A34A', border: '1px solid #BBF7D0', fontSize: '0.72rem' }}
                            >
                              <FaCapsules size={10} className="me-1" /> + {r.vitamin_name}
                            </span>
                          ) : (
                            <span className="text-muted extra-small">{t('None')}</span>
                          )}
                        </td>
                        <td className="py-3">
                          <span
                            className="badge rounded-pill fw-bold px-2.5 py-1"
                            style={{ background: 'rgba(252, 86, 60, 0.08)', color: '#FC563C', fontSize: '0.75rem' }}
                          >
                            <FaUserCheck size={10} className="me-1" /> {r.recorded_by_name || r.recorded_by || t('Caretaker')}
                          </span>
                        </td>
                        <td className="pe-3 py-3">
                          <span className="text-secondary extra-small d-block" style={{ maxWidth: 220, wordWrap: 'break-word' }}>
                            {t(r.notes || 'Normal feeding session logged.')}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>



      {/* 6. ADMIN LOG FEEDING MODAL */}
      {showLogModal && (
        <div
          className="modal fade show d-block"
          style={{ backgroundColor: 'rgba(7, 23, 51, 0.72)', zIndex: 1055 }}
          tabIndex="-1"
        >
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 rounded-4 overflow-hidden shadow-2xl">
              <div
                className="modal-header p-4 border-0 text-white"
                style={{ background: 'linear-gradient(135deg, #FC563C 0%, #FC563C 100%)' }}
              >
                <div className="d-flex align-items-center gap-3">
                  <div
                    className="rounded-circle p-2.5 d-flex align-items-center justify-content-center bg-white text-primary shadow-sm"
                    style={{ width: 44, height: 44 }}
                  >
                    <FaUtensils size={18} />
                  </div>
                  <div>
                    <h5 className="modal-title fw-extrabold text-white mb-0">{t('Log Feeding Session')}</h5>
                    <span className="extra-small text-white-50">{t('Admin Feeding Operations & Rations Recording')}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowLogModal(false)}
                  disabled={savingLog}
                />
              </div>

              <form onSubmit={handleSaveAdminLog}>
                <div className="modal-body p-4 bg-white">
                  <div className="row g-3">
                    {/* Pond Selection */}
                    <div className="col-md-6">
                      <label className="form-label extra-small fw-bold text-dark mb-1">{t('Pond')}</label>
                      <select
                        className="form-select form-select-sm fw-semibold"
                        value={adminLogForm.pond_id}
                        onChange={(e) => handleAdminFormPondChange(e.target.value)}
                        required
                      >
                        <option value="">{t('Select Pond...')}</option>
                        {ponds.map((p) => {
                          const name = p.pond_name || p.name || `Pond #${p.id}`;
                          return <option key={p.id} value={p.id}>{name}</option>;
                        })}
                      </select>
                    </div>

                    {/* Date Selection */}
                    <div className="col-md-6">
                      <label className="form-label extra-small fw-bold text-dark mb-1">{t('Feeding Date')}</label>
                      <input
                        type="date"
                        className="form-control form-control-sm fw-semibold"
                        value={adminLogForm.record_date}
                        onChange={(e) => handleAdminFormDateChange(e.target.value)}
                        required
                      />
                    </div>

                    {/* Culture Stage / DOC Info Badge */}
                    {adminLogForm.pond_id && (
                      <div className="col-12">
                        <div className="p-2.5 rounded-3 bg-light border d-flex align-items-center justify-content-between flex-wrap gap-2">
                          {(() => {
                            const pObj = ponds.find((p) => String(p.id) === String(adminLogForm.pond_id));
                            const doc = computeDoc(pObj?.stocking_date, adminLogForm.record_date);
                            const isGrowout = doc !== null ? (doc >= 20) : adminLogForm.product_code === 'Grower';
                            return (
                              <>
                                <div className="d-flex align-items-center gap-2">
                                  <span
                                    className="badge rounded-pill px-2.5 py-1 fw-bold extra-small"
                                    style={{
                                      background: isGrowout ? '#EFF6FF' : '#ECFDF5',
                                      color: isGrowout ? '#1D4ED8' : '#047857',
                                      border: isGrowout ? '1px solid #BFDBFE' : '1px solid #A7F3D0'
                                    }}
                                  >
                                    {isGrowout ? `${t('DOC Day')} ${doc || 20}+ • ${t('Grow-out Stage')}` : `${t('DOC Day')} ${doc || 1} • ${t('Nursery Stage')}`}
                                  </span>
                                  <span className="extra-small text-muted">
                                    {t('Recommended:')} <strong>{isGrowout ? t('Grower Feed') : t('Starter Feed')}</strong>
                                  </span>
                                </div>
                                <span className="extra-small text-secondary">
                                  {t('Target:')} <strong>{Number(pObj?.target_feed_kg || 45).toFixed(1)} kg/{t('day')}</strong>
                                </span>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {/* Feeding Slot Buttons */}
                    <div className="col-12">
                      <label className="form-label extra-small fw-bold text-dark mb-1">
                        {t('Feeding Time Slot & Daily Schedule')}
                        <span className="text-muted ms-1 extra-small fw-normal">({t('Trays monitored after 6:00 AM')})</span>
                      </label>
                      <div className="d-flex flex-wrap gap-2">
                        {['6:00 AM', '9:00 AM', '12:00 PM', '3:00 PM', '6:00 PM'].map((tSlot) => {
                          const isSelected = adminLogForm.feeding_time === tSlot;
                          const logged = records.find(
                            (r) =>
                              String(r.pond_id) === String(adminLogForm.pond_id) &&
                              formatYMD(r.record_date || r.created_at) === adminLogForm.record_date &&
                              String(r.feeding_time || '').trim().toUpperCase().replace(/^0(\d:)/, '$1') === tSlot.toUpperCase()
                          );
                          return (
                            <button
                              key={tSlot}
                              type="button"
                              className={`btn btn-sm rounded-pill px-3 py-1.5 extra-small fw-bold transition-all d-flex align-items-center gap-1.5 ${isSelected
                                ? 'btn-primary shadow-sm text-white'
                                : logged
                                  ? 'bg-success bg-opacity-10 text-success border border-success border-opacity-25'
                                  : 'bg-light text-dark border'
                                }`}
                              onClick={() => handleAdminSlotChange(tSlot)}
                            >
                              {logged ? <FaCheckCircle size={10} className="text-success" /> : <FaClock size={10} />}
                              <span>{tSlot}</span>
                              {logged && <span className="badge bg-success text-white extra-small ms-1">{logged.amount_kg}kg</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Amount in kg */}
                    <div className="col-md-6">
                      <label className="form-label extra-small fw-bold text-dark mb-1">
                        {t('Feed Amount (kg)')}
                        {adminLogForm.amount_kg !== '' && !isNaN(parseFloat(adminLogForm.amount_kg)) && (
                          <span className="text-success ms-1 fw-bold">
                            ≈ {Math.round(parseFloat(adminLogForm.amount_kg) * 1000).toLocaleString()} {t('grams')}
                          </span>
                        )}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        className="form-control form-control-sm fw-bold"
                        placeholder="e.g. 4.0 (kg)"
                        value={adminLogForm.amount_kg}
                        onChange={(e) => {
                          const kgVal = e.target.value;
                          const gVal = kgVal === '' ? '' : Math.round(parseFloat(kgVal) * 1000).toString();
                          setAdminLogForm({ ...adminLogForm, amount_kg: kgVal, amount_grams: gVal });
                        }}
                        required
                      />
                      <small className="extra-small text-muted mt-1 d-block">
                        {t('Auto-adjusted based on 4 check trays (20g/tray).')}
                      </small>
                    </div>

                    {/* Product Code */}
                    <div className="col-md-6">
                      <label className="form-label extra-small fw-bold text-dark mb-1">{t('Feed Formulation')}</label>
                      <select
                        className="form-select form-select-sm fw-semibold"
                        value={adminLogForm.product_code}
                        onChange={(e) => setAdminLogForm({ ...adminLogForm, product_code: e.target.value })}
                      >
                        <option value="Starter">Starter • Tateh Feed</option>
                        <option value="Grower">Grower • Tateh Feed</option>
                      </select>
                    </div>

                    {/* Vitamins & Supplements */}
                    <div className="col-md-6">
                      <label className="form-label extra-small fw-bold text-dark mb-1">{t('Vitamins & Supplements')}</label>
                      <select
                        className="form-select form-select-sm fw-semibold"
                        value={adminLogForm.vitamin_name}
                        onChange={(e) => setAdminLogForm({ ...adminLogForm, vitamin_name: e.target.value })}
                      >
                        <option value="Sanolife PRO-2, Sano Top-S">Sanolife PRO-2, Sano Top-S ({t('Both Consumed • Standard')})</option>
                        <option value="Sanolife PRO-2">Sanolife PRO-2</option>
                        <option value="Sano Top-S">Sano Top-S</option>
                        <option value="None">{t('None (No Vitamin)')}</option>
                      </select>
                      <small className="extra-small text-muted mt-1 d-block">
                        {t('Both vitamins are pre-selected by default.')}
                      </small>
                    </div>

                    {/* Tray Monitoring Status Display */}
                    {adminLogForm.tray_monitoring_status && (
                      <div className="col-12">
                        <div className="p-2.5 rounded-3 bg-light border d-flex align-items-center gap-2">
                          <span className="badge rounded-pill bg-primary px-2.5 py-1 extra-small">{t('Tray Status')}</span>
                          <span className="extra-small fw-bold text-dark">{t(adminLogForm.tray_monitoring_status)}</span>
                        </div>
                      </div>
                    )}

                    {/* Notes */}
                    <div className="col-12">
                      <label className="form-label extra-small fw-bold text-dark mb-1">{t('Notes / Remarks (Optional)')}</label>
                      <textarea
                        className="form-control form-control-sm"
                        rows="2"
                        placeholder={t('e.g. Session supervised by Admin')}
                        value={adminLogForm.notes}
                        onChange={(e) => setAdminLogForm({ ...adminLogForm, notes: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                <div className="modal-footer p-3 bg-light border-top d-flex justify-content-end gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary rounded-pill px-3.5 py-1.5 extra-small fw-bold"
                    onClick={() => setShowLogModal(false)}
                    disabled={savingLog}
                  >
                    {t('Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm rounded-pill px-4 py-1.5 extra-small fw-bold text-white shadow-sm"
                    style={{ background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)', border: 'none' }}
                    disabled={savingLog}
                  >
                    {savingLog ? t('Saving...') : t('Save Feeding Record')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* POND CULTURE CYCLE CALENDAR MODAL (ADMIN) */}
      {calendarModalPond && (
        <div
          className="modal fade show d-block"
          style={{ backgroundColor: 'rgba(7, 23, 51, 0.72)', zIndex: 1060 }}
          tabIndex="-1"
        >
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 rounded-4 overflow-hidden shadow-2xl">
              <PondCycleCalendar
                stockingDate={calendarModalPond.stocking_date}
                selectedDate={effectiveFilterDate}
                pondName={calendarModalPond.pond_name || `Pond #${calendarModalPond.id}`}
                records={records.filter(r => String(r.pond_id) === String(calendarModalPond.id))}
                onSelectDate={(dateStr) => {
                  setDateFilter('custom');
                  setCustomDate(dateStr);
                  setCalendarModalPond(null);
                }}
                onClose={() => setCalendarModalPond(null)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
