import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Swal from 'sweetalert2';
import {
  FaCheckCircle,
  FaClipboardList,
  FaClock,
  FaPlus,
  FaWater,
  FaLock,
  FaUnlock,
  FaCamera,
  FaEye,
  FaSync,
  FaTimes,
  FaExclamationTriangle,
  FaThermometerHalf,
  FaFlask,
  FaVial,
  FaMicrochip,
  FaCalendarAlt,
  FaSeedling,
  FaFilter,
  FaBan,
  FaHistory,
  FaEdit,
  FaTrash,
  FaUtensils,
  FaBalanceScale,
  FaShieldAlt,
  FaClipboardCheck
} from 'react-icons/fa';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { getEffectiveTheme } from '../../utils/theme';
import api from '../../services/api';
import WaterQualityOcrModal from '../../components/WaterQualityOcrModal';
import WaterQualityHistoryModal from '../../components/WaterQualityHistoryModal';
import PondCycleCalendar from '../../components/PondCycleCalendar';

const resolveImageUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    if (url.includes('localhost') || url.includes('127.0.0.1')) {
      const cleaned = url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/shrim_predict_api)?/i, '');
      return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
    }
    return url;
  }
  const cleanPath = url.startsWith('/') ? url : `/${url}`;
  if (cleanPath.startsWith('/shrim_predict_api')) {
    return cleanPath.replace(/^\/shrim_predict_api/, '');
  }
  return cleanPath;
};

const feedingTimes = ['6:00 AM', '9:00 AM', '12:00 PM', '3:00 PM', '6:00 PM'];
const productCodes = ['Starter', 'Grower'];
const defaultVitamins = 'Sanolife PRO-2, Sano Top-S';
const vitaminOptions = [
  'Sanolife PRO-2, Sano Top-S',
  'Sanolife PRO-2',
  'Sano Top-S',
  'None'
];
const feedingTrayCount = 4;
const emptyForm = {
  feedingTime: '6:00 AM',
  amountGrams: '',
  amountKg: '',
  productCode: 'Starter',
  vitaminName: defaultVitamins,
  notes: '',
};

function getWeekKey(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 1);
  const day = Math.floor((date - start) / 86400000) + 1;
  const week = Math.ceil((day + start.getDay()) / 7);
  return `${date.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

function getSamplingStorageKey(userId, pondId, dateValue) {
  const samplingDate = dateValue ? new Date(`${dateValue}T00:00:00`) : new Date();
  return `shrim-sampling-${userId || 'guest'}-${pondId}-${getWeekKey(samplingDate)}`;
}

function formatKg(value) {
  if (!Number.isFinite(value)) return '0';
  return value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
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

const getLocalDateString = (d = new Date()) => {
  const dateObj = d instanceof Date ? d : new Date(d);
  if (isNaN(dateObj.getTime())) return '';
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function computeDoc(stockingDateStr, targetDateStr) {
  if (!stockingDateStr) return 1;
  const s = new Date(stockingDateStr + 'T00:00:00');
  const t = new Date((targetDateStr || getLocalDateString(new Date())) + 'T00:00:00');
  if (isNaN(s.getTime()) || isNaN(t.getTime())) return 1;
  const diffTime = t - s;
  return Math.floor(diffTime / 86400000) + 1;
}

export default function MyPondPage() {
  const { t, isFilipino } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [currentTheme, setCurrentTheme] = useState(() => (typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') || getEffectiveTheme() : getEffectiveTheme()));
  useEffect(() => {
    const readTheme = () => (typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') || getEffectiveTheme() : getEffectiveTheme());
    const handleThemeChange = (e) => {
      const t = e?.detail?.theme || readTheme();
      setCurrentTheme(t);
    };
    window.addEventListener('shrim-theme-changed', handleThemeChange);
    window.addEventListener('themeChanged', handleThemeChange);

    const observer = new MutationObserver(() => setCurrentTheme(readTheme()));
    if (typeof document !== 'undefined' && document.documentElement) {
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    }

    return () => {
      window.removeEventListener('shrim-theme-changed', handleThemeChange);
      window.removeEventListener('themeChanged', handleThemeChange);
      observer.disconnect();
    };
  }, []);
  const isDark = currentTheme === 'dark';

  const suppressAutoTrayPromptRef = useRef(false);
  const trayPromptOpenRef = useRef(false);
  const justSubmittedRef = useRef(false);
  const hasJustSubmittedFeedRef = useRef(false);

  const [dbPonds, setDbPonds] = useState([]);
  const [selectedPondId, setSelectedPondId] = useState('');
  const [formState, setFormState] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [showFeedingModal, setShowFeedingModal] = useState(false);
  const pendingTaskSlotRef = useRef(null);
  const handledTaskNavigationRef = useRef(false);
  const [todayLogs, setTodayLogs] = useState([]);
  const [weeklySampling, setWeeklySampling] = useState(null);
  const [previousDayLastFeed, setPreviousDayLastFeed] = useState(null);
  const [trayMonitoringBySlot, setTrayMonitoringBySlot] = useState({});
  const [editingRecord, setEditingRecord] = useState(null);

  const defaultDateStr = useMemo(() => getLocalDateString(new Date()), []);
  const [recordDate, setRecordDate] = useState(defaultDateStr);
  const todayDateStr = recordDate || defaultDateStr;
  const isPastDate = todayDateStr !== defaultDateStr;

  // Missed days lockout state for sequential logging integrity
  const [missedDaysInfo, setMissedDaysInfo] = useState({
    hasMissedDays: false,
    missedDates: [],
    firstMissedDate: null,
  });

  const fetchMissedDays = useCallback(async (pondId, targetDate) => {
    if (!pondId) {
      setMissedDaysInfo({ hasMissedDays: false, missedDates: [], firstMissedDate: null });
      return;
    }
    try {
      const res = await api.get('/feeding_records.php', {
        params: {
          action: 'check_missed_days',
          pond_id: pondId,
          target_date: targetDate || defaultDateStr,
        },
      });
      if (res.data?.success) {
        setMissedDaysInfo({
          hasMissedDays: Boolean(res.data.has_missed_days),
          missedDates: Array.isArray(res.data.missed_dates) ? res.data.missed_dates : [],
          firstMissedDate: res.data.first_missed_date || null,
        });
      }
    } catch (err) {
      console.error('Error checking missed days:', err);
    }
  }, [defaultDateStr]);

  const isLockedByMissedDays = Boolean(
    missedDaysInfo.hasMissedDays &&
    missedDaysInfo.firstMissedDate &&
    todayDateStr !== missedDaysInfo.firstMissedDate
  );

  // Filter ponds by culture stage relative to selected date: 'all' | 'nursery' | 'growout'
  const [stageFilter, setStageFilter] = useState('all');
  const [showCycleCalendar, setShowCycleCalendar] = useState(false);

  // Fetch updated ponds from backend to ensure stocking_date is present
  useEffect(() => {
    let isMounted = true;
    const loadPonds = async () => {
      try {
        if (user?.id) {
          const res = await api.get('/caretaker_ponds.php', { params: { user_id: user.id } });
          if (isMounted && res.data?.success && Array.isArray(res.data.ponds) && res.data.ponds.length > 0) {
            setDbPonds(res.data.ponds);
          }
        }
      } catch (e) {
        console.error('Error fetching caretaker ponds:', e);
      }
    };
    loadPonds();
    return () => { isMounted = false; };
  }, [user?.id]);

  const assignedPonds = useMemo(() => {
    if (dbPonds.length > 0) return dbPonds;
    if (user?.assigned_ponds?.length) return user.assigned_ponds;
    if (user?.pond_id) return [{ id: user.pond_id, pond_name: 'Assigned Pond', status: 'Healthy' }];
    return [];
  }, [dbPonds, user?.assigned_ponds, user?.pond_id]);

  useEffect(() => {
    const taskEntry = location.state?.feedingTask;
    if (!taskEntry || !assignedPonds.length) return;

    const targetPond = assignedPonds.find((pond) => String(pond.id) === String(taskEntry.pondId));
    if (!targetPond) return;

    pendingTaskSlotRef.current = {
      pondId: String(targetPond.id),
      slot: taskEntry.slot,
    };
    setRecordDate(taskEntry.targetDate || defaultDateStr);
    setSelectedPondId(String(targetPond.id));
    setShowFeedingModal(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [assignedPonds, defaultDateStr, location.pathname, location.state, navigate]);

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    if (searchParams.get('openFeed') === '1' && assignedPonds.length > 0) {
      if (!selectedPondId && assignedPonds[0]?.id) {
        setSelectedPondId(String(assignedPonds[0].id));
      }
      setShowFeedingModal(true);
    }
  }, [location.search, assignedPonds, selectedPondId]);

  // Water Quality Inspection Protocol States
  const [waterQualityStatus, setWaterQualityStatus] = useState({}); // { [pondId]: { is_verified, record } }
  const [loadingWaterQuality, setLoadingWaterQuality] = useState(false);
  const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [editingWqRecord, setEditingWqRecord] = useState(null);
  const [ocrTargetDate, setOcrTargetDate] = useState('');
  const [inspectProofModal, setInspectProofModal] = useState(null);

  // Enrich assigned ponds with DOC and Stage (Nursery: Days 1–19, Grow-out: Day 20+) relative to recordDate
  const pondsWithStage = useMemo(() => {
    return assignedPonds.map((pond) => {
      const doc = computeDoc(pond.stocking_date, todayDateStr);
      const isNursery = doc >= 1 && doc <= 19;
      const isGrowout = doc >= 20;
      return {
        ...pond,
        doc,
        stage: isNursery ? 'nursery' : (isGrowout ? 'growout' : 'prestock'),
        recommendedFeed: isGrowout ? 'Grower' : 'Starter',
      };
    });
  }, [assignedPonds, todayDateStr]);

  const nurseryCount = useMemo(() => pondsWithStage.filter((p) => p.stage === 'nursery').length, [pondsWithStage]);
  const growoutCount = useMemo(() => pondsWithStage.filter((p) => p.stage === 'growout').length, [pondsWithStage]);

  const filteredPonds = useMemo(() => {
    if (stageFilter === 'nursery') return pondsWithStage.filter((p) => p.stage === 'nursery');
    if (stageFilter === 'growout') return pondsWithStage.filter((p) => p.stage === 'growout');
    return pondsWithStage;
  }, [pondsWithStage, stageFilter]);

  const fetchWaterQualityStatus = useCallback(async (pondId) => {
    if (!pondId) return;
    try {
      setLoadingWaterQuality(true);
      const res = await api.get('/water_quality_records.php', {
        params: {
          pond_id: pondId,
        },
      });

      const newData = res.data && typeof res.data === 'object'
        ? {
          ...res.data,
          is_verified: Boolean(res.data.is_verified ?? res.data.record),
          record: res.data.record || null,
        }
        : { is_verified: false, record: null };

      setWaterQualityStatus((prev) => ({
        ...prev,
        [pondId]: newData,
      }));
    } catch (e) {
      console.error('Error fetching water quality status:', e);
    } finally {
      setLoadingWaterQuality(false);
    }
  }, []);

  useEffect(() => {
    if (!assignedPonds.length) {
      setSelectedPondId('');
      return;
    }

    const currentPondExists = assignedPonds.some((pond) => String(pond.id) === String(selectedPondId));
    if (!currentPondExists) {
      setSelectedPondId(String(assignedPonds[0].id));
    }
  }, [assignedPonds, selectedPondId]);

  const selectedPond = assignedPonds.find((pond) => String(pond.id) === String(selectedPondId)) || assignedPonds[0] || null;
  const selectedPondWithStage = pondsWithStage.find((pond) => String(pond.id) === String(selectedPondId)) || pondsWithStage[0] || null;

  const currentDoc = selectedPondWithStage?.doc ?? 1;
  const currentStage = selectedPondWithStage?.stage ?? 'nursery';
  const autoProductCode = currentDoc >= 20 ? 'Grower' : 'Starter';

  const currentForm = formState[selectedPondId] || emptyForm;
  const samplingStorageKey = selectedPondId ? `shrim-abw-sampling-pond-${selectedPondId}` : '';
  const legacySamplingKey = selectedPondId ? getSamplingStorageKey(user?.id, selectedPondId, todayDateStr) : '';

  // Current selected pond water quality status
  const currentPondWq = selectedPondId ? waterQualityStatus[selectedPondId] : null;
  const isPondWqVerified = Boolean(currentPondWq?.is_verified);
  const activeWqRecord = currentPondWq?.record;

  // Helper to resolve the active sampling for a given pond and date (valid for 7 days)
  const resolveActiveSampling = useCallback((pondId, targetDateStr, allRecords = []) => {
    if (!pondId || !targetDateStr) return null;

    // 1. Check local sampling history
    try {
      const historyRaw = localStorage.getItem(`shrim-abw-sampling-history-pond-${pondId}`);
      if (historyRaw) {
        const history = JSON.parse(historyRaw);
        if (Array.isArray(history) && history.length > 0) {
          const validHistory = history
            .filter((s) => s && s.sampledDate && s.sampledDate <= targetDateStr && Number(s.shrimpWeightGrams) > 0)
            .sort((a, b) => b.sampledDate.localeCompare(a.sampledDate));
          if (validHistory.length > 0) {
            return validHistory[0];
          }
        }
      }
    } catch (e) { }

    // 2. Check feeding records from database on or before targetDateStr
    if (Array.isArray(allRecords) && allRecords.length > 0) {
      const pastFeeds = allRecords
        .filter((r) => {
          const rDate = r.record_date || (r.created_at ? r.created_at.split(' ')[0] : '');
          const w = parseFloat(r.shrimp_weight_grams);
          return rDate && rDate <= targetDateStr && Number.isFinite(w) && w > 0;
        })
        .sort((a, b) => (b.record_date || '').localeCompare(a.record_date || ''));

      if (pastFeeds.length > 0) {
        const latestWeight = parseFloat(pastFeeds[0].shrimp_weight_grams);
        // Trace back the start date of this specific sampling weight streak
        let streakStartDate = pastFeeds[0].record_date;
        for (let i = 0; i < pastFeeds.length; i++) {
          const currentWeight = parseFloat(pastFeeds[i].shrimp_weight_grams);
          if (Math.abs(currentWeight - latestWeight) < 0.05) {
            streakStartDate = pastFeeds[i].record_date;
          } else {
            break;
          }
        }

        return {
          shrimpWeightGrams: latestWeight,
          pondId: pondId,
          sampledDate: streakStartDate,
          sampledDoc: null,
          source: 'database',
        };
      }
    }

    // 3. Fallback to standard localStorage keys
    try {
      const singleKey = `shrim-abw-sampling-pond-${pondId}`;
      const stored = JSON.parse(localStorage.getItem(singleKey) || 'null');
      if (stored?.shrimpWeightGrams && (!stored.sampledDate || stored.sampledDate <= targetDateStr)) {
        return stored;
      }
    } catch (e) { }

    return null;
  }, []);

  useEffect(() => {
    if (!selectedPondId) {
      setWeeklySampling(null);
      return;
    }

    const resolved = resolveActiveSampling(selectedPondId, todayDateStr);
    if (resolved?.shrimpWeightGrams) {
      setWeeklySampling(resolved);
      return;
    }

    try {
      const stored = JSON.parse(localStorage.getItem(samplingStorageKey) || 'null');
      if (stored?.shrimpWeightGrams) {
        setWeeklySampling(stored);
        return;
      }
      const legacyStored = JSON.parse(localStorage.getItem(legacySamplingKey) || 'null');
      if (legacyStored?.shrimpWeightGrams) {
        setWeeklySampling({
          ...legacyStored,
          sampledDate: legacyStored.sampledDate || todayDateStr,
          sampledDoc: legacyStored.sampledDoc || currentDoc,
        });
        return;
      }
      setWeeklySampling(null);
    } catch (e) {
      setWeeklySampling(null);
    }
  }, [samplingStorageKey, legacySamplingKey, selectedPondId, todayDateStr, currentDoc, resolveActiveSampling]);

  const daysSinceSample = useMemo(() => {
    if (!weeklySampling?.sampledDate) return Infinity;
    const s = new Date(weeklySampling.sampledDate + 'T00:00:00');
    const t = new Date(todayDateStr + 'T00:00:00');
    if (isNaN(s.getTime()) || isNaN(t.getTime())) return Infinity;
    const diffDays = Math.floor((t - s) / 86400000);
    return Math.max(0, diffDays);
  }, [weeklySampling?.sampledDate, todayDateStr]);

  const isDoc35Plus = currentDoc >= 35;
  const isSamplingDue = Boolean(isDoc35Plus && (!weeklySampling?.shrimpWeightGrams || daysSinceSample >= 7));

  // Fetch today's feeding logs for the active pond
  const fetchTodayLogs = useCallback(async (pondId) => {
    if (!pondId) return;
    try {
      const res = await api.get('/feeding_records.php', {
        params: {
          pond_id: pondId,
          date: todayDateStr,
        },
      });
      if (Array.isArray(res.data)) {
        setTodayLogs(res.data);
        const loggedTimes = res.data.map((r) => normalizeTime(r.feeding_time));
        // Auto-advance away from any already-logged slot so completed slots can never be selected
        const availableSlot = feedingTimes.find((time) => !loggedTimes.includes(normalizeTime(time)));
        if (availableSlot) {
          setFormState((prev) => {
            const current = prev[pondId] || emptyForm;
            if (loggedTimes.includes(normalizeTime(current.feedingTime))) {
              return {
                ...prev,
                [pondId]: {
                  ...current,
                  feedingTime: availableSlot,
                },
              };
            }
            return prev;
          });
        }
      } else {
        setTodayLogs([]);
      }
    } catch (e) {
      console.error('Error fetching today feeding logs:', e);
      setTodayLogs([]);
    }
  }, [todayDateStr]);

  // Fetch previous day's last feeding (prioritizing 6:00 PM) for the active pond
  const fetchPreviousDayLastFeed = useCallback(async (pondId, targetDateStr) => {
    if (!pondId) {
      setPreviousDayLastFeed(null);
      return null;
    }
    try {
      const res = await api.get('/feeding_records.php', {
        params: { pond_id: pondId },
      });
      if (Array.isArray(res.data)) {
        // Resolve active sampling dynamically from database records
        const activeSampling = resolveActiveSampling(pondId, targetDateStr, res.data);
        if (activeSampling?.shrimpWeightGrams) {
          setWeeklySampling(activeSampling);
        }

        const pastRecords = res.data.filter((r) => {
          const rDate = r.record_date || (r.created_at ? r.created_at.split(' ')[0] : '');
          return rDate && rDate < targetDateStr;
        });

        if (pastRecords.length > 0) {
          pastRecords.sort((a, b) => {
            const dA = a.record_date || '';
            const dB = b.record_date || '';
            return dB.localeCompare(dA);
          });

          const latestPastDate = pastRecords[0].record_date;
          const recordsOnLatestPastDate = pastRecords.filter((r) => r.record_date === latestPastDate);
          const sixPmLog = recordsOnLatestPastDate.find((r) => normalizeTime(r.feeding_time) === '6:00 PM');
          const lastLog = sixPmLog || recordsOnLatestPastDate[0];
          setPreviousDayLastFeed(lastLog);



          return lastLog;
        }
      }
      setPreviousDayLastFeed(null);
      return null;
    } catch (e) {
      console.error('Error fetching previous day last feed:', e);
      setPreviousDayLastFeed(null);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!selectedPondId) return;
    setTrayMonitoringBySlot({});
    setEditingRecord(null);
    setFormState((prev) => ({
      ...prev,
      [selectedPondId]: {
        ...emptyForm,
        productCode: autoProductCode,
        feedingTime: '6:00 AM',
      },
    }));
    fetchTodayLogs(selectedPondId);
    fetchWaterQualityStatus(selectedPondId);
    fetchPreviousDayLastFeed(selectedPondId, todayDateStr);
    fetchMissedDays(selectedPondId, defaultDateStr);

    const handleUpdate = (event) => {
      const { pond_id, record } = event?.detail || {};

      if (pond_id && String(pond_id) === String(selectedPondId)) {
        setWaterQualityStatus((prev) => ({
          ...prev,
          [pond_id]: {
            ...(prev[pond_id] || {}),
            is_verified: true,
            record: record || prev[pond_id]?.record || null,
            data: record || prev[pond_id]?.data || null,
          },
        }));
      }

      fetchTodayLogs(selectedPondId);
      fetchWaterQualityStatus(selectedPondId);
      fetchPreviousDayLastFeed(selectedPondId, todayDateStr);
      fetchMissedDays(selectedPondId, defaultDateStr);
    };

    window.addEventListener('shrim-feed-updated', handleUpdate);
    window.addEventListener('shrim-water-quality-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    return () => {
      window.removeEventListener('shrim-feed-updated', handleUpdate);
      window.removeEventListener('shrim-water-quality-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, [selectedPondId, todayDateStr, defaultDateStr, fetchTodayLogs, fetchWaterQualityStatus, fetchPreviousDayLastFeed, fetchMissedDays]);

  // When previous day last feed is loaded and 6:00 AM is unlogged, auto-fill 6:00 AM feed amount
  useEffect(() => {
    if (!previousDayLastFeed || !selectedPondId) return;
    const isSixAmLogged = todayLogs.some((l) => normalizeTime(l.feeding_time) === '6:00 AM');
    if (isSixAmLogged) return;

    setFormState((prev) => {
      const current = prev[selectedPondId] || emptyForm;
      if (normalizeTime(current.feedingTime) === '6:00 AM') {
        const rawG = previousDayLastFeed.amount_grams !== null && previousDayLastFeed.amount_grams !== undefined
          ? parseFloat(previousDayLastFeed.amount_grams)
          : Math.round((parseFloat(previousDayLastFeed.amount_kg) || 0) * 1000);
        const prevGrams = String(rawG);
        const prevKg = String(previousDayLastFeed.amount_kg || (rawG / 1000).toFixed(3));

        return {
          ...prev,
          [selectedPondId]: {
            ...current,
            feedingTime: '6:00 AM',
            amountGrams: prevGrams,
            amountKg: prevKg,
          },
        };
      }
      return prev;
    });
  }, [previousDayLastFeed, todayLogs, selectedPondId]);

  // Extract list of feeding_time strings logged today for the active pond
  const loggedTimesForPond = useMemo(() => {
    return todayLogs.map((log) => log.feeding_time);
  }, [todayLogs]);

  const previousFeedingLogForSelectedSlot = useMemo(() => {
    const selectedIndex = feedingTimes.findIndex((time) => normalizeTime(time) === normalizeTime(currentForm.feedingTime));
    if (selectedIndex <= 0) return null;

    for (let index = selectedIndex - 1; index >= 0; index -= 1) {
      const previousTime = feedingTimes[index];
      const matchingLog = todayLogs.find((log) => normalizeTime(log.feeding_time) === normalizeTime(previousTime));
      if (matchingLog) return matchingLog;
    }

    return null;
  }, [currentForm.feedingTime, todayLogs]);

  const isNurseryStage = currentStage === 'nursery' || currentDoc <= 19;

  const isSelectedPondHarvestReady = useMemo(() => {
    if (!selectedPond) return false;
    const opStatus = String(selectedPond.operational_status || '').toLowerCase().trim();
    const pondStatus = String(selectedPond.status || '').toLowerCase().trim();
    const readiness = String(selectedPond.harvest_readiness_status || '').toLowerCase().trim();
    const totalFeed = Number(selectedPond.total_feed_kg || 0);
    const weightG = Number(selectedPond.shrimp_weight_g || 0);
    return Boolean(
      opStatus === 'ready to harvest' ||
      opStatus === 'ready for harvest' ||
      opStatus === 'harvesting in progress' ||
      opStatus === 'recently harvested' ||
      pondStatus === 'ready to harvest' ||
      pondStatus === 'harvested' ||
      readiness === 'ready to harvest' ||
      (totalFeed >= 15000 && weightG >= 23.0)
    );
  }, [selectedPond]);

  const selectedSlotRequiresMonitoring = Boolean(
    !isNurseryStage
    && previousFeedingLogForSelectedSlot
    && !loggedTimesForPond.some((logged) => normalizeTime(logged) === normalizeTime(currentForm.feedingTime))
  );

  const trayMonitoringKey = selectedPondId && currentForm.feedingTime
    ? `${selectedPondId}-${todayDateStr}-${normalizeTime(currentForm.feedingTime)}`
    : '';

  const feedingPlan = useMemo(() => {
    // Caretaker inputs kilograms directly
    const rawKg = currentForm.amountKg !== undefined && currentForm.amountKg !== ''
      ? parseFloat(currentForm.amountKg)
      : (currentForm.amountGrams ? parseFloat(currentForm.amountGrams) / 1000 : NaN);
    if (isNaN(rawKg) || rawKg < 0) {
      return null;
    }
    const amountKg = rawKg;

    if (isNurseryStage) {
      return {
        amountKg,
        amountGrams: amountKg * 1000,
        isNursery: true,
        trayCount: 0,
        trayFeedGrams: 0,
        totalTrayFeedGrams: 0,
        totalTrayFeedKg: 0,
        broadcastFeedKg: amountKg,
        formulaText: `${amountKg.toFixed(2)}kg (100% Broadcast • Nursery)`,
      };
    }

    // GROW-OUT STAGE (SUBTRACTION ONLY):
    // 1. Total Scheduled Feed (kg) = Input Value ng Caretaker (hal. 4.0 kg)
    // 2. Total Trays Feed (kg) = (Grams per Tray × 4 Trays) ÷ 1000 = (20g × 4) ÷ 1000 = 0.08 kg
    // 3. Broadcast Feed (kg) = Total Scheduled Feed (kg) - Total Trays Feed (kg)
    // Verification: Broadcast + All Trays = Total Scheduled Feed
    const trayFeedGrams = 20; // 20g per check tray
    const totalTrayFeedGrams = trayFeedGrams * feedingTrayCount; // 20 * 4 = 80g
    const totalTrayFeedKg = totalTrayFeedGrams / 1000; // 0.08 kg
    const broadcastFeedKg = Math.max(0, parseFloat((amountKg - totalTrayFeedKg).toFixed(3)));
    const formulaText = `${amountKg.toFixed(2)}kg - ${totalTrayFeedKg.toFixed(2)}kg = ${broadcastFeedKg.toFixed(2)}kg`;

    return {
      amountKg,
      amountGrams: amountKg * 1000,
      isNursery: false,
      trayCount: feedingTrayCount,
      trayFeedGrams,
      totalTrayFeedGrams,
      totalTrayFeedKg,
      broadcastFeedKg,
      formulaText,
    };
  }, [currentForm.amountKg, currentForm.amountGrams, isNurseryStage]);

  // Auto-select first un-logged feeding time slot when changing pond or after log submission
  useEffect(() => {
    if (!selectedPondId) return;
    if (pendingTaskSlotRef.current?.pondId === String(selectedPondId)) {
      const requestedSlot = pendingTaskSlotRef.current.slot;
      setFormState((prev) => {
        const current = prev[selectedPondId] || emptyForm;
        return {
          ...prev,
          [selectedPondId]: {
            ...current,
            feedingTime: requestedSlot,
            amountKg: '',
            amountGrams: '',
          },
        };
      });
      return;
    }
    const availableSlot = feedingTimes.find((time) => !loggedTimesForPond.includes(time));
    if (availableSlot) {
      setFormState((prev) => {
        const current = prev[selectedPondId] || emptyForm;
        if (current.feedingTime !== availableSlot) {
          return {
            ...prev,
            [selectedPondId]: {
              ...current,
              feedingTime: availableSlot,
              amountKg: '',
              amountGrams: '',
            },
          };
        }
        return prev;
      });
    }
  }, [selectedPondId, loggedTimesForPond]);

  // Farm Rule 1: Auto-switch feed between Starter (Days 1–19 Nursery) and Grower (Day 20+ Grow-out)
  useEffect(() => {
    if (!selectedPondId) return;
    setFormState((prev) => {
      const current = prev[selectedPondId] || emptyForm;
      if (current.productCode !== autoProductCode) {
        return {
          ...prev,
          [selectedPondId]: {
            ...current,
            productCode: autoProductCode,
          },
        };
      }
      return prev;
    });
  }, [selectedPondId, autoProductCode]);

  // Farm SOP: Vitamins are consumed consistently across both Nursery and Grow-out stages.
  const isFifthFeeding = useMemo(() => {
    const slotNormalized = normalizeTime(currentForm.feedingTime);
    return slotNormalized === '6:00 PM';
  }, [currentForm.feedingTime]);

  const handleChange = (field, value) => {
    if (!selectedPondId) return;

    setFormState((prev) => {
      const current = prev[selectedPondId] || emptyForm;
      const updated = { ...current, [field]: value };
      if (field === 'amountGrams') {
        const g = parseFloat(value);
        updated.amountKg = isNaN(g) ? '' : (g / 1000).toFixed(3);
      } else if (field === 'amountKg') {
        const kg = parseFloat(value);
        updated.amountGrams = isNaN(kg) ? '' : String(Math.round(kg * 1000));
      }
      return {
        ...prev,
        [selectedPondId]: updated,
      };
    });
  };

  // Reset tray prompt suppression whenever pond, date, or feeding time changes
  useEffect(() => {
    if (!justSubmittedRef.current) {
      suppressAutoTrayPromptRef.current = false;
    }
  }, [recordDate, selectedPondId, currentForm.feedingTime]);

  const requestWeeklySampling = async (isMandatory = false) => {
    const { value, isConfirmed } = await Swal.fire({
      title: 'Weekly Shrimp Sampling',
      text: 'Weekly shrimp sampling is required before you can log feeding. Please enter the average shrimp weight in grams:',
      input: 'number',
      inputValue: weeklySampling?.shrimpWeightGrams || '',
      inputPlaceholder: 'Average shrimp weight in grams (e.g. 15.0)',
      inputAttributes: {
        min: '0.5',
        step: '0.1',
      },
      showCancelButton: true,
      confirmButtonText: 'Save Sample',
      cancelButtonText: 'Cancel',
      customClass: {
        popup: 'shrim-swal-popup',
        title: 'shrim-swal-title',
        confirmButton: 'btn btn-tri-navy px-4 py-2.5 rounded-pill fw-bold me-2 shadow-sm',
        cancelButton: 'btn btn-tri-outline px-3.5 py-2.5 rounded-pill fw-semibold',
      },
      buttonsStyling: false,
      inputValidator: (inputValue) => {
        const grams = Number(inputValue);
        if (!grams || grams <= 0) return 'Please enter a valid weight in grams.';
        return null;
      },
    });

    if (!isConfirmed || !value) return null;

    const nextSampling = {
      shrimpWeightGrams: Number(value),
      pondId: selectedPondId,
      pondName: selectedPond?.pond_name || '',
      sampledDate: todayDateStr,
      sampledDoc: currentDoc,
      sampledAt: new Date().toISOString(),
    };

    if (samplingStorageKey) {
      localStorage.setItem(samplingStorageKey, JSON.stringify(nextSampling));
    }
    try {
      const historyKey = `shrim-abw-sampling-history-pond-${selectedPondId}`;
      const historyRaw = localStorage.getItem(historyKey);
      const history = historyRaw ? JSON.parse(historyRaw) : [];
      const updatedHistory = Array.isArray(history) ? history.filter((s) => s.sampledDate !== todayDateStr) : [];
      updatedHistory.push(nextSampling);
      localStorage.setItem(historyKey, JSON.stringify(updatedHistory));
    } catch (e) { }
    setWeeklySampling(nextSampling);

    Swal.fire({
      icon: 'success',
      title: 'ABW Sample Recorded',
      text: `Average Body Weight set to ${value}g for ${selectedPond?.pond_name || 'this pond'}. Valid for the next 7 days.`,
      timer: 2000,
      showConfirmButton: false,
    });

    return nextSampling;
  };

  const handleSelectSlot = async (time) => {
    const matchingLog = todayLogs.find((log) => normalizeTime(log.feeding_time) === normalizeTime(time));
    // Once a time slot is logged (e.g. 6:00 AM), it is crossed out and can NEVER be chosen as an option
    if (matchingLog) {
      return;
    }

    // If DOC >= 35 and sampling is due (not set or >= 7 days), prompt for ABW sample before selecting slot
    if (isDoc35Plus && isSamplingDue) {
      const sample = await requestWeeklySampling(true);
      if (!sample) return;
    }

    setEditingRecord(null);
    suppressAutoTrayPromptRef.current = false;

    // If selecting 6:00 AM (first feeding of the day) and unlogged, auto-fill from previous day's 6:00 PM feed
    if (normalizeTime(time) === '6:00 AM' && previousDayLastFeed) {
      const rawG = previousDayLastFeed.amount_grams !== null && previousDayLastFeed.amount_grams !== undefined
        ? parseFloat(previousDayLastFeed.amount_grams)
        : Math.round((parseFloat(previousDayLastFeed.amount_kg) || 0) * 1000);
      const prevG = String(rawG);
      const prevK = String(previousDayLastFeed.amount_kg || (rawG / 1000).toFixed(3));
      setFormState((prev) => {
        const current = prev[selectedPondId] || emptyForm;
        return {
          ...prev,
          [selectedPondId]: {
            ...current,
            feedingTime: '6:00 AM',
            amountGrams: prevG,
            amountKg: prevK,
          },
        };
      });
    } else {
      setFormState((prev) => {
        const current = prev[selectedPondId] || emptyForm;
        return {
          ...prev,
          [selectedPondId]: {
            ...current,
            feedingTime: time,
            amountKg: '',
            amountGrams: '',
          },
        };
      });

      // Prompt tray inspection immediately when clicking an unlogged grow-out slot
      if (!isNurseryStage && normalizeTime(time) !== '6:00 AM') {
        setTimeout(() => {
          requestTrayMonitoring(true, time);
        }, 60);
      }
    }
  };

  const handleCancelEdit = () => {
    setEditingRecord(null);
    suppressAutoTrayPromptRef.current = false;
    const unloggedTime = feedingTimes.find((t) => !loggedTimesForPond.includes(t)) || '6:00 AM';
    setFormState((prev) => ({
      ...prev,
      [selectedPondId]: {
        ...emptyForm,
        feedingTime: unloggedTime,
      },
    }));
  };

  const handleDeleteRecord = async (record) => {
    if (!record?.id) return;
    const confirm = await Swal.fire({
      title: 'Delete Feeding Record?',
      text: `Are you sure you want to delete the ${record.feeding_time} feeding entry (${record.amount_kg}kg) for ${selectedPond?.pond_name} on ${todayDateStr}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'Yes, delete',
      cancelButtonText: 'Cancel',
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await api.post('/feeding_records.php', {
        action: 'delete',
        id: record.id,
      });
      if (res.data?.success) {
        Swal.fire({
          icon: 'success',
          title: 'Deleted!',
          text: 'Feeding record has been removed.',
          timer: 1500,
          showConfirmButton: false,
        });
        if (editingRecord?.id === record.id) {
          handleCancelEdit();
        }
        if (selectedPondId) {
          fetchTodayLogs(selectedPondId);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('shrim-feed-updated'));
        }
      } else {
        throw new Error(res.data?.message || 'Failed to delete record.');
      }
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Delete Failed',
        text: err.response?.data?.message || err.message || 'Could not delete feeding record.',
      });
    }
  };

  const requestTrayMonitoring = async (forceOpen = false, targetTime = null) => {
    const activeTime = targetTime || currentForm.feedingTime;
    const activeSlotNorm = normalizeTime(activeTime);
    if (activeSlotNorm === '6:00 AM' || isNurseryStage) return 'first_feeding';

    const slotMonitoringKey = selectedPondId && activeTime
      ? `${selectedPondId}-${todayDateStr}-${activeSlotNorm}`
      : '';

    if (!forceOpen && slotMonitoringKey && trayMonitoringBySlot[slotMonitoringKey]) {
      return trayMonitoringBySlot[slotMonitoringKey];
    }

    // Resolve previous feeding log on the same date (e.g. 6:00 AM before 9:00 AM)
    const selectedIndex = feedingTimes.findIndex((t) => normalizeTime(t) === activeSlotNorm);
    let previousLog = null;
    if (selectedIndex > 0) {
      for (let i = selectedIndex - 1; i >= 0; i--) {
        const pTime = feedingTimes[i];
        const match = todayLogs.find((l) => normalizeTime(l.feeding_time) === normalizeTime(pTime));
        if (match) {
          previousLog = match;
          break;
        }
      }
    }

    const prevKg = Number(
      previousLog?.amount_kg !== null && previousLog?.amount_kg !== undefined
        ? previousLog.amount_kg
        : (previousLog?.amount_grams ? Number(previousLog.amount_grams) / 1000 : (previousFeedingLogForSelectedSlot?.amount_kg || 0))
    );
    const previousTime = previousLog?.feeding_time || previousFeedingLogForSelectedSlot?.feeding_time || 'previous';

    // Farm Check Tray Protocol:
    // - 4/4 Trays Naubos: Increase by 2.0 kg (+2.0 kg)
    // - 3/4 Trays Naubos: Maintain same ration (+0.0 kg)
    // - 2/4 or less Trays Naubos: Reduce by 2.0 kg (-2.0 kg, min 0.5 kg)
    const baseKg = prevKg > 0 ? prevKg : (previousDayLastFeed?.amount_kg ? Number(previousDayLastFeed.amount_kg) : 4.0);
    const amountIf4TraysKg = Number((baseKg + 2.0).toFixed(2));
    const amountIf4TraysGrams = Math.round(amountIf4TraysKg * 1000);
    const amountIf3TraysKg = Number(baseKg.toFixed(2));
    const amountIf3TraysGrams = Math.round(amountIf3TraysKg * 1000);
    const amountIf2TraysKg = Math.max(0.5, Number((baseKg - 2.0).toFixed(2)));
    const amountIf2TraysGrams = Math.round(amountIf2TraysKg * 1000);

    const { value, isConfirmed } = await Swal.fire({
      title: 'Feeding Tray Inspection',
      customClass: {
        popup: 'shrim-swal-popup',
        title: 'shrim-swal-title',
        confirmButton: 'btn btn-tri-navy px-4 py-2.5 rounded-pill fw-bold me-2 shadow-sm',
        cancelButton: 'btn btn-tri-outline px-3.5 py-2.5 rounded-pill fw-semibold',
      },
      buttonsStyling: false,
      html: `
        <div style="text-align:left; font-family: inherit;">
          <p class="text-secondary small mb-2.5">
            Inspect all 4 check trays for <strong>${selectedPond?.pond_name || 'this pond'}</strong> prior to the <strong>${activeTime}</strong> feeding (from ${previousTime} feed):
          </p>
          <div class="tray-options d-flex flex-column gap-2 mb-3">
            <label id="lbl-tray-4" for="opt_tray_4" class="p-2.5 rounded-3 border d-flex align-items-center gap-2.5 cursor-pointer bg-white text-dark shadow-xs" style="cursor: pointer; border: 2px solid #16A34A !important; transition: all 0.2s ease;">
              <input type="radio" name="tray_status" id="opt_tray_4" value="4_trays" checked style="accent-color: #16A34A; width: 18px; height: 18px; cursor: pointer;" />
              <div>
                <strong class="d-block" style="color: #16A34A; font-size: 0.92rem; font-weight: 700;">4/4 Check Trays Consumed (Empty)</strong>
                <small class="text-muted extra-small">High appetite &bull; +2.00 kg added for next feeding (${amountIf4TraysKg.toFixed(2)} kg)</small>
              </div>
            </label>
            <label id="lbl-tray-3" for="opt_tray_3" class="p-2.5 rounded-3 border d-flex align-items-center gap-2.5 cursor-pointer bg-white text-dark shadow-xs" style="cursor: pointer; border: 1.5px solid #CBD5E1; transition: all 0.2s ease;">
              <input type="radio" name="tray_status" id="opt_tray_3" value="3_trays" style="accent-color: #2563EB; width: 18px; height: 18px; cursor: pointer;" />
              <div>
                <strong class="d-block text-dark" style="font-size: 0.92rem; font-weight: 700;">3/4 Check Trays Consumed (1 tray leftover)</strong>
                <small class="text-muted extra-small">Moderate appetite &bull; Maintain previous ration (${amountIf3TraysKg.toFixed(2)} kg)</small>
              </div>
            </label>
            <label id="lbl-tray-2" for="opt_tray_2" class="p-2.5 rounded-3 border d-flex align-items-center gap-2.5 cursor-pointer bg-white text-dark shadow-xs" style="cursor: pointer; border: 1.5px solid #CBD5E1; transition: all 0.2s ease;">
              <input type="radio" name="tray_status" id="opt_tray_2" value="2_trays" style="accent-color: #DC2626; width: 18px; height: 18px; cursor: pointer;" />
              <div>
                <strong class="d-block text-dark" style="font-size: 0.92rem; font-weight: 700;">2/4 Check Trays Consumed (2 trays unconsumed)</strong>
                <small class="text-muted extra-small">Low appetite &bull; -2.00 kg reduced for next feeding (${amountIf2TraysKg.toFixed(2)} kg)</small>
              </div>
            </label>
          </div>
          <div id="tray_consumption_preview" class="extra-small fw-semibold text-muted text-center p-2 rounded-2" style="background:#F8FAFC; border:1px solid #E2E8F0;">
            Result: 4/4 trays consumed &bull; Next dosage: ${amountIf4TraysKg.toFixed(2)} kg (+2.00 kg)
          </div>
        </div>
      `,
      didOpen: () => {
        const l4 = document.getElementById('lbl-tray-4');
        const l3 = document.getElementById('lbl-tray-3');
        const l2 = document.getElementById('lbl-tray-2');
        const r4 = document.getElementById('opt_tray_4');
        const r3 = document.getElementById('opt_tray_3');
        const r2 = document.getElementById('opt_tray_2');
        const previewEl = document.getElementById('tray_consumption_preview');

        const updateStyles = () => {
          if (r4 && r4.checked) {
            if (l4) l4.style.border = '2px solid #16A34A';
            if (l3) l3.style.border = '1.5px solid #CBD5E1';
            if (l2) l2.style.border = '1.5px solid #CBD5E1';
            if (previewEl) previewEl.innerHTML = `<span class="text-success fw-bold">4/4 Trays Consumed</span> &bull; Added: <strong>+2.00 kg</strong> &bull; Next dosage: <strong>${amountIf4TraysKg.toFixed(2)} kg</strong>`;
          } else if (r3 && r3.checked) {
            if (l3) l3.style.border = '2px solid #2563EB';
            if (l4) l4.style.border = '1.5px solid #CBD5E1';
            if (l2) l2.style.border = '1.5px solid #CBD5E1';
            if (previewEl) previewEl.innerHTML = `<span class="text-primary fw-bold">3/4 Trays Consumed</span> &bull; Maintained: <strong>0.00 kg</strong> &bull; Next dosage: <strong>${amountIf3TraysKg.toFixed(2)} kg</strong>`;
          } else if (r2 && r2.checked) {
            if (l2) l2.style.border = '2px solid #DC2626';
            if (l4) l4.style.border = '1.5px solid #CBD5E1';
            if (l3) l3.style.border = '1.5px solid #CBD5E1';
            if (previewEl) previewEl.innerHTML = `<span class="text-danger fw-bold">2/4 Trays Consumed</span> &bull; Reduced: <strong>-2.00 kg</strong> &bull; Next dosage: <strong>${amountIf2TraysKg.toFixed(2)} kg</strong>`;
          }
        };

        if (l4 && r4) { l4.onclick = () => { r4.checked = true; updateStyles(); }; r4.onchange = updateStyles; }
        if (l3 && r3) { l3.onclick = () => { r3.checked = true; updateStyles(); }; r3.onchange = updateStyles; }
        if (l2 && r2) { l2.onclick = () => { r2.checked = true; updateStyles(); }; r2.onchange = updateStyles; }
      },
      showCancelButton: true,
      confirmButtonText: 'Confirm Tray Inspection',
      cancelButtonText: 'Skip Inspection',
      preConfirm: () => {
        const checked = document.querySelector('input[name="tray_status"]:checked');
        return checked ? checked.value : '4_trays';
      },
    });

    if (!isConfirmed) {
      setFormState((prev) => {
        const current = prev[selectedPondId] || emptyForm;
        if (!current.amountKg || current.amountKg === '42' || current.amountKg === '42.00') {
          return {
            ...prev,
            [selectedPondId]: {
              ...current,
              feedingTime: activeTime,
              amountKg: String(amountIf3TraysKg),
              amountGrams: String(amountIf3TraysGrams),
            },
          };
        }
        return prev;
      });
      return null;
    }

    const statusChoice = typeof value === 'object' ? value.statusValue : value;
    let suggestedGrams = amountIf4TraysGrams;
    let suggestedKg = amountIf4TraysKg;
    let statusLabel = '4/4 Check Trays Consumed (+2kg Next Feed)';
    let remG = 0;
    let consumptionPct = 100;

    if (statusChoice === '3_trays') {
      suggestedGrams = amountIf3TraysGrams;
      suggestedKg = amountIf3TraysKg;
      statusLabel = '3/4 Check Trays Consumed (Maintain Feed)';
      remG = 20;
      consumptionPct = 75;
    } else if (statusChoice === '2_trays' || statusChoice === 'leftover') {
      suggestedGrams = amountIf2TraysGrams;
      suggestedKg = amountIf2TraysKg;
      statusLabel = '2/4 Check Trays Consumed (-2kg Next Feed)';
      remG = 40;
      consumptionPct = 50;
    }

    const monitoringResult = {
      status: statusLabel,
      trayStatusValue: statusChoice,
      remainingTrayFeedGrams: remG,
      consumptionPercentage: consumptionPct,
      suggestedAmountKg: suggestedKg,
      suggestedAmountGrams: suggestedGrams,
    };

    if (slotMonitoringKey) {
      setTrayMonitoringBySlot((prev) => ({
        ...prev,
        [slotMonitoringKey]: monitoringResult,
      }));
    }

    // Automatically update the form input fields with the calculated amount
    setFormState((prev) => {
      const current = prev[selectedPondId] || emptyForm;
      return {
        ...prev,
        [selectedPondId]: {
          ...current,
          feedingTime: activeTime,
          amountKg: String(suggestedKg),
          amountGrams: String(suggestedGrams),
        },
      };
    });

    return monitoringResult;
  };

  useEffect(() => {
    // Suppress automatic tray monitoring prompt immediately after submitting feed
    if (hasJustSubmittedFeedRef.current || suppressAutoTrayPromptRef.current || justSubmittedRef.current) return;
    if (!selectedSlotRequiresMonitoring || !trayMonitoringKey || trayMonitoringBySlot[trayMonitoringKey]) return;
    if (submitting || trayPromptOpenRef.current || editingRecord) return;

    trayPromptOpenRef.current = true;
    requestTrayMonitoring().finally(() => {
      trayPromptOpenRef.current = false;
    });
  }, [selectedSlotRequiresMonitoring, trayMonitoringKey, trayMonitoringBySlot, submitting, editingRecord]);


  const handleSubmit = async () => {
    if (!selectedPond) return;

    // For live feeding, require pre-stocking baseline water quality verification if not done yet
    if (!isPastDate && !isPondWqVerified) {
      const choice = await Swal.fire({
        icon: 'info',
        title: 'Initial Water Quality Scan Required',
        html: `Pre-stocking water quality testing for <strong>${selectedPond.pond_name}</strong> has not been verified yet.<br/><br/>O&B Aqua Farm requires a one-time baseline water quality scan before initiating pond monitoring. Would you like to launch the OCR scanner now?`,
        confirmButtonText: 'Launch OCR Scanner',
        cancelButtonText: 'Continue Anyway',
        customClass: {
          popup: 'shrim-swal-popup',
          title: 'shrim-swal-title',
          confirmButton: 'btn btn-tri-navy px-4 py-2.5 rounded-pill fw-bold me-2 shadow-sm',
          cancelButton: 'btn btn-tri-outline px-3.5 py-2.5 rounded-pill fw-semibold',
        },
        buttonsStyling: false,
      });
      if (choice.isConfirmed) {
        setIsOcrModalOpen(true);
        return;
      }
    }

    if (isLockedByMissedDays) {
      Swal.fire({
        icon: 'warning',
        title: "Today's Logs Are Locked",
        text: `You missed logging feeding entries for past day(s) (${missedDaysInfo.firstMissedDate}). Farm protocol requires logging missed days before recording today.`,
        confirmButtonText: `Log for ${missedDaysInfo.firstMissedDate}`,
        showCancelButton: true,
        confirmButtonColor: '#FC563C',
      }).then((result) => {
        if (result.isConfirmed && missedDaysInfo.firstMissedDate) {
          setRecordDate(missedDaysInfo.firstMissedDate);
        }
      });
      return;
    }

    const form = formState[selectedPondId] || emptyForm;
    const rawKg = form.amountKg !== undefined && form.amountKg !== ''
      ? parseFloat(form.amountKg)
      : (form.amountGrams ? parseFloat(form.amountGrams) / 1000 : 0);
    let amount = isNaN(rawKg) ? 0 : parseFloat(rawKg.toFixed(3));
    let grams = Math.round(amount * 1000);

    if (isNaN(amount) || amount < 0) {
      Swal.fire({ icon: 'warning', title: 'Invalid Amount', text: 'Please enter a valid feeding amount in kg (0 or more).' });
      return;
    }

    // Only reject duplicate slot if NOT currently editing that slot
    const isEditingCurrentSlot = editingRecord && normalizeTime(editingRecord.feeding_time) === normalizeTime(form.feedingTime);
    if (!isEditingCurrentSlot && loggedTimesForPond.includes(form.feedingTime)) {
      Swal.fire({
        icon: 'warning',
        title: 'Time Slot Already Logged',
        text: `Feeding record for ${form.feedingTime} has already been logged on ${todayDateStr} for ${selectedPond.pond_name}. Click on the slot to edit it instead.`,
      });
      return;
    }

    let sampling = weeklySampling;
    let trayMonitoring = null;

    if (isNurseryStage) {
      // Nursery stage (DOC 1-19): No sampling, no tray monitoring (100% broadcast)
      sampling = null;
      trayMonitoring = { status: 'Nursery (No Trays • 100% Broadcast)' };
    } else if (editingRecord) {
      // Edit mode: keep existing status
      sampling = weeklySampling?.shrimpWeightGrams ? weeklySampling : { shrimpWeightGrams: 3.0 };
      trayMonitoring = { status: editingRecord.tray_monitoring_status || 'Manual Entry' };
    } else {
      // For DOC >= 35, weekly ABW sampling is strictly required every 7 days before logging
      if (isDoc35Plus && isSamplingDue) {
        sampling = await requestWeeklySampling(true);
        if (!sampling) {
          Swal.fire({
            icon: 'warning',
            title: 'Sampling Required',
            text: 'Weekly shrimp sampling is required before you can log feeding.',
          });
          return;
        }
      } else {
        sampling = weeklySampling?.shrimpWeightGrams ? weeklySampling : (isDoc35Plus ? null : { shrimpWeightGrams: 3.0 });
      }

      if (selectedSlotRequiresMonitoring) {
        trayMonitoring = await requestTrayMonitoring();
        if (!trayMonitoring) return;

        if (trayMonitoring?.suggestedAmountKg !== undefined) {
          amount = trayMonitoring.suggestedAmountKg;
          grams = Math.round(amount * 1000);
        }
        if (trayMonitoring?.suggestedAmountGrams !== undefined && trayMonitoring?.suggestedAmountKg === undefined) {
          grams = trayMonitoring.suggestedAmountGrams;
          amount = parseFloat((grams / 1000).toFixed(3));
        }
      } else {
        trayMonitoring = { status: 'First Feeding (Maintained)' };
      }
    }

    // Subtraction-only check tray logic:
    // Total Scheduled Feed (kg) = input ($amount)
    // Total Trays Feed (kg) = (20g × 4 trays) ÷ 1000 = 0.08 kg (80g)
    // Broadcast Feed (kg) = Total Scheduled Feed - Total Trays Feed
    const shrimpWeightGrams = isNurseryStage ? null : Number(sampling?.shrimpWeightGrams || 3.0);
    const trayFeedGrams = isNurseryStage ? 0 : 20.0;
    const totalTrayFeedGrams = isNurseryStage ? 0 : trayFeedGrams * feedingTrayCount;
    const totalTrayFeedKg = totalTrayFeedGrams / 1000;
    const broadcastFeedKg = isNurseryStage ? amount : Math.max(0, parseFloat((amount - totalTrayFeedKg).toFixed(3)));
    const formulaDisplay = isNurseryStage
      ? `${amount.toFixed(2)}kg (100% Broadcast • Nursery)`
      : `${amount.toFixed(2)}kg - ${totalTrayFeedKg.toFixed(2)}kg = ${broadcastFeedKg.toFixed(2)}kg`;
    const getPriorSlotLabel = (slot) => {
      const s = (slot || '').toUpperCase();
      if (s.includes('6:00 AM') || s === '06:00 AM' || s === '6:00') return '6:00 PM (Last Night)';
      if (s.includes('9:00 AM') || s === '09:00 AM' || s === '9:00') return '6:00 AM';
      if (s.includes('12:00 PM') || s === '12:00') return '9:00 AM';
      if (s.includes('3:00 PM') || s === '15:00' || s === '3:00') return '12:00 PM';
      if (s.includes('6:00 PM') || s === '18:00' || s === '6:00') return '3:00 PM';
      return 'previous';
    };

    const priorSlotName = getPriorSlotLabel(form.feedingTime);
    let trayNotes = '';
    if (isNurseryStage) {
      trayNotes = `Nursery stage (0/0 check trays): 100% direct broadcast feeding, no check trays deployed`;
    } else {
      const is4 = trayMonitoring?.trayStatusValue === '4_trays' || /4\/4|4_trays/i.test(trayMonitoring?.status || '');
      const is3 = trayMonitoring?.trayStatusValue === '3_trays' || /3\/4|3_trays/i.test(trayMonitoring?.status || '');
      if (is4) {
        trayNotes = `Check tray monitoring prior to ${form.feedingTime} feeding (from ${priorSlotName} feed): 4/4 check trays consumed (100% consumed / 0g leftover • +2.00 kg added to next feeding)`;
      } else if (is3) {
        trayNotes = `Check tray monitoring prior to ${form.feedingTime} feeding (from ${priorSlotName} feed): 3/4 check trays consumed (1 tray leftover • Previous ration maintained / 0.00 kg adjustment)`;
      } else {
        trayNotes = `Check tray monitoring prior to ${form.feedingTime} feeding (from ${priorSlotName} feed): 2/4 check trays consumed (2 trays unconsumed • -2.00 kg reduced for next feeding)`;
      }
    }

    const cleanUserRemarks = (form.notes || '')
      .replace(/Scheduled:\s*[\d\.]+\s*kg/gi, '')
      .replace(/Trays?\s*(\(\d+\))?:\s*[^|]+/gi, '')
      .replace(/Broadcast:\s*[\d\.]+\s*kg/gi, '')
      .replace(/Tray check:\s*[^|]+/gi, '')
      .replace(/Tray monitoring[^\n|]+/gi, '')
      .replace(/\d+(st|nd|rd|th)\s*feeding session[^\n|]*/gi, '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' | ');

    const finalNotes = cleanUserRemarks ? `${trayNotes} | ${cleanUserRemarks}` : trayNotes;

    setSubmitting(true);
    try {
      const payload = {
        action: editingRecord ? 'update' : 'insert',
        record_id: editingRecord ? editingRecord.id : undefined,
        is_update: Boolean(editingRecord),
        pond_id: Number(selectedPond.id),
        amount_kg: amount,
        amount_grams: grams,
        feeding_time: form.feedingTime || '6:00 AM',
        product_code: form.productCode || autoProductCode,
        vitamin_name: form.vitaminName || 'None',
        has_vitamin: form.vitaminName && form.vitaminName !== 'None' ? 1 : 0,
        shrimp_weight_grams: shrimpWeightGrams,
        tray_count: isNurseryStage ? 0 : feedingTrayCount,
        tray_feed_grams: Number(trayFeedGrams.toFixed(2)),
        total_tray_feed_grams: Number(totalTrayFeedGrams.toFixed(2)),
        broadcast_feed_kg: Number(broadcastFeedKg.toFixed(3)),
        tray_monitoring_status: trayMonitoring?.status || trayMonitoring,
        remaining_tray_feed_grams: trayMonitoring?.remainingTrayFeedGrams ?? undefined,
        consumption_percentage: trayMonitoring?.consumptionPercentage ?? undefined,
        recommended_next_feed_kg: trayMonitoring?.suggestedAmountKg ?? undefined,
        notes: finalNotes,
        record_date: todayDateStr,
        recorded_by: user?.full_name || 'Caretaker',
        recorded_by_name: user?.full_name || 'Caretaker',
        user_id: Number(user?.id || 0),
      };

      const response = await api.post('/feeding_records.php', payload);
      const responseData = response?.data && typeof response.data === 'object' ? response.data : {};
      if (!responseData.success && responseData.message) throw new Error(responseData.message);
      if (!responseData.success) throw new Error('Unable to save feeding record.');

      suppressAutoTrayPromptRef.current = true;
      justSubmittedRef.current = true;
      hasJustSubmittedFeedRef.current = true;

      if (typeof window !== 'undefined') {
        localStorage.setItem('shrim-feed-updated', String(Date.now()));
        localStorage.setItem('shrim-notification-updated', String(Date.now()));
        window.dispatchEvent(new Event('shrim-feed-updated'));
        window.dispatchEvent(new Event('shrim-notification-updated'));
      }

      const wasEditing = Boolean(editingRecord);
      setEditingRecord(null);

      // Re-fetch today's logs so todayLogs immediately contains this new record
      if (selectedPond?.id) {
        await fetchTodayLogs(selectedPond.id);
      }

      if (wasEditing) {
        await Swal.fire({
          icon: 'success',
          title: `${form.feedingTime} Updated!`,
          text: `Feeding entry for ${selectedPond.pond_name || 'Pond'} on ${todayDateStr} has been successfully updated.`,
          confirmButtonText: 'OK',
          confirmButtonColor: '#FC563C',
          showCancelButton: false,
          customClass: {
            popup: 'shrim-swal-popup',
            title: 'shrim-swal-title',
          },
        });
        return;
      }

      // Check whether all slots for this date have now been completed
      const updatedLoggedTimes = Array.from(new Set([...loggedTimesForPond, form.feedingTime]));
      const nextUnloggedSlot = feedingTimes.find((time) => !updatedLoggedTimes.includes(time));
      const isFullDayComplete = !nextUnloggedSlot || updatedLoggedTimes.length >= feedingTimes.length;

      if (!isFullDayComplete) {
        // Pop-up notification like in Picture 2 for each intermediate time entry
        // No additional options (no cancel / return buttons), just the notification before doing the next time log entry
        await Swal.fire({
          icon: 'success',
          title: `${form.feedingTime} Feeding Recorded!`,
          text: `The ${form.feedingTime} feeding session for ${todayDateStr} has been successfully saved for ${selectedPond.pond_name || 'Pond'} (${updatedLoggedTimes.length} of ${feedingTimes.length} completed). Ready to record the next scheduled feeding entry.`,
          confirmButtonText: nextUnloggedSlot ? `Continue to ${nextUnloggedSlot}` : 'Continue',
          confirmButtonColor: '#FC563C',
          showCancelButton: false,
          allowOutsideClick: false,
          customClass: {
            popup: 'shrim-swal-popup',
            title: 'shrim-swal-title',
          },
        });

        // Advance to next time slot in the modal
        if (nextUnloggedSlot) {
          handleSelectSlot(nextUnloggedSlot);
        }
      } else {
        // All scheduled slots for this day are finished
        const missedCheck = await api.get('/feeding_records.php', {
          params: {
            action: 'check_missed_days',
            pond_id: selectedPond.id,
            target_date: defaultDateStr,
          },
        }).catch(() => null);

        if (missedCheck?.data?.success) {
          setMissedDaysInfo({
            hasMissedDays: Boolean(missedCheck.data.has_missed_days),
            missedDaysCount: missedCheck.data.total_missed_count || 0,
            missedDates: Array.isArray(missedCheck.data.missed_dates) ? missedCheck.data.missed_dates : [],
            firstMissedDate: missedCheck.data.first_missed_date || null,
          });
        }

        const stillHasMissed = Boolean(missedCheck?.data?.has_missed_days);
        const nextMissed = missedCheck?.data?.first_missed_date;

        if (isPastDate && stillHasMissed && nextMissed) {
          await Swal.fire({
            icon: 'success',
            title: `Full Day Completed for ${todayDateStr}!`,
            text: `All ${feedingTimes.length} feeding sessions for ${todayDateStr} have been recorded! Next missed day is ${nextMissed}. Would you like to continue logging for ${nextMissed}?`,
            showCancelButton: true,
            confirmButtonText: `Continue to ${nextMissed}`,
            cancelButtonText: 'Return to My Tasks',
            confirmButtonColor: '#FC563C',
            cancelButtonColor: '#64748B',
            customClass: {
              popup: 'shrim-swal-popup',
              title: 'shrim-swal-title',
            },
          }).then((dialogRes) => {
            if (dialogRes.isConfirmed) {
              setRecordDate(nextMissed);
              handleSelectSlot('6:00 AM');
            } else {
              pendingTaskSlotRef.current = null;
              setShowFeedingModal(false);
              navigate('/caretaker/my-tasks', { replace: true });
            }
          });
        } else {
          await Swal.fire({
            icon: 'success',
            title: isPastDate ? 'Missed Days Caught Up!' : 'Full Day Completed!',
            text: isPastDate
              ? `All past missed feeding records have been successfully logged! Today's routine logs are now unlocked.`
              : `All ${feedingTimes.length} scheduled feeding logs for ${todayDateStr} have been recorded for ${selectedPond.pond_name || 'Pond'}.`,
            confirmButtonText: 'Return to My Tasks',
            confirmButtonColor: '#FC563C',
            showCancelButton: false,
            customClass: {
              popup: 'shrim-swal-popup',
              title: 'shrim-swal-title',
            },
          });
          pendingTaskSlotRef.current = null;
          setShowFeedingModal(false);
          navigate('/caretaker/my-tasks', { replace: true });
        }
      }

    } catch (error) {
      const backendMessage = error.response?.data?.message || error.response?.data?.error || error.message || 'Unable to save feeding record.';
      console.error('Feeding save error', error);
      Swal.fire({ icon: 'error', title: 'Save failed', text: backendMessage });
    } finally {
      setSubmitting(false);
    }
  };

  if (!assignedPonds.length) {
    return (
      <div className="caretaker-mypond-page">
        <div className="caretaker-empty-state">
          <p className="text-muted mb-0">No ponds assigned to you yet. Please contact your admin.</p>
        </div>
      </div>
    );
  }

  const allSlotsCompleted = feedingTimes.every((time) => loggedTimesForPond.includes(time));

  return (
    <div className="caretaker-mypond-hub">
      {/* 1. TITLE HEADER */}
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-3">
        <div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <h3 className="fw-extrabold text-dark mb-0 tracking-tight" style={{ letterSpacing: '-0.02em' }}>
              {isFilipino ? `${selectedPond?.pond_name || t('My Pond')} — Operasyon` : `${selectedPond?.pond_name || 'My Pond'} Operations`}
            </h3>
            <span className="badge rounded-pill extra-small px-2.5 py-1 fw-bold bg-white border text-secondary d-inline-flex align-items-center gap-1.5 shadow-2xs">
              <span className="pulse-dot-green"></span>
              {t('hero.myPondBadge', 'Daily Pond Operations & Feeding')}
            </span>
          </div>
          <p className="text-muted mb-0 small mt-0.5">
            {t('hero.myPondSub', 'O&B Aquafarm • Daily Pond Feeding, 5-Time Schedule & Water Quality Checks')}
          </p>
        </div>

        {/* Action Controls */}
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <button
            type="button"
            className="btn btn-sm btn-understated-view shadow-2xs"
            onClick={() => setShowCycleCalendar(true)}
            title="Open Cycle Calendar showing Nursery and Grow-out highlights"
          >
            <FaCalendarAlt size={12} /> {t('Pond Cycle Calendar', 'Pond Cycle Calendar')}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-understated-view shadow-2xs"
            onClick={() => setRecordDate(defaultDateStr)}
          >
            {t('Reset to Today')}
          </button>
        </div>
      </div>

      {/* 2. UNIFIED FILTER TOOLBAR */}
      <div className="unified-filter-toolbar mb-3 d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center justify-content-between gap-2.5">
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <span className="extra-small fw-bold text-secondary text-uppercase tracking-wider">Date:</span>
          <input
            type="date"
            className="minimal-filter-control fw-semibold"
            value={todayDateStr}
            onChange={(event) => setRecordDate(event.target.value || defaultDateStr)}
            style={{ width: 'auto', minWidth: 130 }}
            title="Filter ponds by date to inspect Nursery vs Grow-out stages"
          />
        </div>

        <div className="chart-range-pill-container d-flex align-items-center gap-1 p-1 rounded-3 border w-100 w-sm-auto justify-content-between justify-content-sm-start">
          <button
            type="button"
            className={`btn btn-sm py-1 px-2.5 rounded-2 extra-small fw-bold transition-all flex-grow-1 flex-sm-grow-0 text-center ${stageFilter === 'all' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'}`}
            onClick={() => setStageFilter('all')}
          >
            All Ponds <span className="badge rounded-pill ms-1" style={{ backgroundColor: stageFilter === 'all' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.08)', color: stageFilter === 'all' ? '#FFFFFF' : 'inherit' }}>{assignedPonds.length}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm py-1 px-2.5 rounded-2 extra-small fw-bold transition-all flex-grow-1 flex-sm-grow-0 text-center ${stageFilter === 'nursery' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'}`}
            onClick={() => setStageFilter('nursery')}
          >
            Nursery <span className="badge rounded-pill ms-1" style={{ backgroundColor: stageFilter === 'nursery' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.08)', color: stageFilter === 'nursery' ? '#FFFFFF' : 'inherit' }}>{nurseryCount}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm py-1 px-2.5 rounded-2 extra-small fw-bold transition-all flex-grow-1 flex-sm-grow-0 text-center ${stageFilter === 'growout' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'}`}
            onClick={() => setStageFilter('growout')}
          >
            Grow-out <span className="badge rounded-pill ms-1" style={{ backgroundColor: stageFilter === 'growout' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.08)', color: stageFilter === 'growout' ? '#FFFFFF' : 'inherit' }}>{growoutCount}</span>
          </button>
        </div>

        <div className="extra-small text-muted ms-auto d-none d-lg-block">
          <span className="fw-semibold text-dark">Nursery:</span> Days 1–19 • <span className="fw-semibold text-dark">Grow-out:</span> Day 20+
        </div>
      </div>

      {/* POND SELECTOR PILL TABS */}
      <div className="bg-white border rounded-4 p-3 mb-4 shadow-2xs" style={{ borderColor: '#E2E8F0' }}>
        <div className="d-flex align-items-center gap-2 flex-wrap tri-pond-pill-strip">
          {filteredPonds.length === 0 ? (
            <div className="py-2 px-1 text-muted extra-small">
              No ponds match the "{stageFilter === 'nursery' ? 'Nursery' : 'Grow-out'}" phase on {todayDateStr}.
              <button
                type="button"
                className="btn btn-link btn-sm p-0 ms-2 text-decoration-none fw-bold extra-small"
                style={{ color: '#FC563C' }}
                onClick={() => setStageFilter('all')}
              >
                Show all ponds
              </button>
            </div>
          ) : (
            filteredPonds.map((pond) => {
              const pondWq = waterQualityStatus[pond.id];
              const isVerified = Boolean(pondWq?.is_verified);
              const isSelected = String(pond.id) === String(selectedPondId);
              const isNursery = pond.stage === 'nursery';

              return (
                <button
                  type="button"
                  key={pond.id}
                  className="tri-pond-pill"
                  style={{
                    backgroundColor: isSelected ? (isNursery ? '#FC563C' : '#FC563C') : '#FFFFFF',
                    borderColor: isSelected ? (isNursery ? '#FC563C' : '#FC563C') : 'rgba(252, 86, 60, 0.12)',
                    color: isSelected ? '#FFFFFF' : '#FC563C',
                    borderWidth: '1px',
                    borderStyle: 'solid',
                  }}
                  onClick={() => setSelectedPondId(String(pond.id))}
                >
                  <FaWater size={12} style={{ color: isSelected ? '#FFFFFF' : (isNursery ? '#FC563C' : '#FC563C') }} />
                  <span>{pond.pond_name}</span>

                  {/* Culture Stage Badge */}
                  <span
                    className="badge rounded-pill px-2 py-0.5"
                    style={{
                      backgroundColor: isSelected
                        ? 'rgba(255, 255, 255, 0.22)'
                        : (pond.operational_status === 'Harvesting in Progress' ? '#FEF3C7' : pond.operational_status === 'Ready for Harvest' ? '#FEF9C3' : isNursery ? (isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9') : 'rgba(252, 86, 60, 0.06)'),
                      color: isSelected
                        ? '#FFFFFF'
                        : (pond.operational_status === 'Harvesting in Progress' ? '#92400E' : pond.operational_status === 'Ready for Harvest' ? '#854D0E' : '#FC563C'),
                      border: isSelected
                        ? '1px solid rgba(255, 255, 255, 0.35)'
                        : (pond.operational_status === 'Harvesting in Progress' ? '1px solid #FCD34D' : pond.operational_status === 'Ready for Harvest' ? '1px solid #FDE047' : isNursery ? (isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #CBD5E1') : '1px solid rgba(252, 86, 60, 0.14)'),
                      fontSize: '0.67rem',
                      fontWeight: 700,
                    }}
                  >
                    {pond.operational_status === 'Harvesting in Progress'
                      ? `🌾 Day ${pond.doc} • Harvesting in Progress`
                      : pond.operational_status === 'Ready for Harvest'
                        ? `🟡 Day ${pond.doc} • Ready for Harvest`
                        : (isNursery ? `Day ${pond.doc} • Nursery` : `Day ${pond.doc} • Grow-out`)}
                  </span>

                  {isVerified ? (
                    <span
                      className="d-inline-flex align-items-center gap-1 px-2 py-0.5 rounded-pill"
                      style={{
                        backgroundColor: isSelected ? 'rgba(255, 255, 255, 0.2)' : (isDark ? 'rgba(22, 163, 74, 0.2)' : '#DCFCE7'),
                        color: isSelected ? '#FFFFFF' : '#15803D',
                        border: isSelected ? 'none' : '1px solid #86EFAC',
                        fontSize: '0.68rem',
                        fontWeight: 600,
                      }}
                    >
                      <span className="rounded-circle" style={{ width: 5, height: 5, backgroundColor: isSelected ? '#FFFFFF' : '#16A34A' }} />
                      Verified
                    </span>
                  ) : (
                    <span
                      className="d-inline-flex align-items-center gap-1 px-2 py-0.5 rounded-pill"
                      style={{
                        backgroundColor: isSelected ? 'rgba(255, 255, 255, 0.2)' : (isDark ? 'rgba(239, 68, 68, 0.18)' : '#FEE2E2'),
                        color: isSelected ? '#FFFFFF' : '#B91C1C',
                        border: isSelected ? '1px solid rgba(255, 255, 255, 0.3)' : '1px solid #FCA5A5',
                        fontSize: '0.68rem',
                        fontWeight: 600,
                      }}
                    >
                      <span className="rounded-circle" style={{ width: 5, height: 5, backgroundColor: isSelected ? '#FFFFFF' : '#EF4444' }} />
                      Needs Test
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* ACTIVE BASIN CULTURE STAGE BANNER */}
      {selectedPond && (
        <div
          className="bg-white border rounded-4 p-3.5 mb-4 d-flex justify-content-between align-items-center flex-wrap gap-2 shadow-2xs"
          style={{
            borderColor: '#E2E8F0',
            borderLeft: '4px solid #FC563C',
          }}
        >
          <div className="d-flex align-items-center gap-3">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
              style={{
                width: 40,
                height: 40,
                backgroundColor: currentDoc >= 20 ? 'rgba(252, 86, 60, 0.08)' : '#F1F5F9',
                color: '#FC563C',
              }}
            >
              {currentDoc >= 20 ? <FaWater size={17} /> : <FaSeedling size={17} />}
            </div>
            <div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <strong className="text-dark" style={{ fontSize: '1.02rem' }}>{selectedPond.pond_name}</strong>
                <span
                  className="badge rounded-pill px-2.5 py-0.5 fw-bold"
                  style={{
                    backgroundColor: isDark ? 'rgba(252, 86, 60, 0.18)' : '#172A39',
                    border: isDark ? '1px solid rgba(252, 86, 60, 0.35)' : 'none',
                    color: isDark ? '#FC563C' : '#FFFFFF',
                    fontSize: '0.72rem',
                  }}
                >
                  Day {currentDoc} • {currentDoc >= 20 ? 'Grow-out Phase' : 'Nursery Phase'}
                </span>
                {selectedPond.stocking_date && (
                  <span className="extra-small text-muted">
                    Stocked on {selectedPond.stocking_date}
                  </span>
                )}
              </div>
              <p className="extra-small text-muted mb-0 mt-0.5">
                {currentDoc >= 20 ? (
                  <>
                    <strong className="text-dark">Grow-out Pond Active</strong>: Shrimp transferred on Day 20. Required feed formulation is <strong>Tateh Grower</strong>.
                  </>
                ) : (
                  <>
                    <strong className="text-dark">Nursery Pond Active</strong>: Days 1–19 culture window. Required feed formulation is <strong>Tateh Starter</strong>.
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-sm btn-understated-view shadow-2xs"
            onClick={() => setShowCycleCalendar(true)}
          >
            <FaCalendarAlt size={11} /> View Full Cycle Calendar
          </button>
        </div>
      )}

      {/* HARVESTING IN PROGRESS / PRE-HARVEST PREPARATION OPERATIONS CARD */}
      {selectedPond && (selectedPond.operational_status === 'Harvesting in Progress' || selectedPond.operational_status === 'Ready for Harvest') && (
        <div
          className="bg-white border rounded-4 p-4 mb-4 shadow-sm"
          style={{
            borderColor: '#FDE047',
            background: 'linear-gradient(135deg, #FFFDF0 0%, #FFFFFF 100%)',
            borderLeft: '5px solid #D97706',
          }}
        >
          <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
            <div className="d-flex align-items-center gap-2">
              <span
                className="rounded-circle d-flex align-items-center justify-content-center"
                style={{ width: 36, height: 36, backgroundColor: '#FEF3C7', color: '#D97706', fontSize: '1.2rem' }}
              >
                🌾
              </span>
              <div>
                <h5 className="fw-extrabold mb-0" style={{ color: '#92400E' }}>
                  {selectedPond.operational_status === 'Harvesting in Progress'
                    ? `${selectedPond.pond_name} — Harvesting in Progress`
                    : `${selectedPond.pond_name} — Ready for Harvest`}
                </h5>
                <span className="extra-small text-muted">
                  {selectedPond.operational_status === 'Harvesting in Progress'
                    ? 'Pre-Harvest Fasting Protocol Active • Field Preparations Underway'
                    : 'Admin Harvest Alert Issued • Awaiting Caretaker Acknowledgment'}
                </span>
              </div>
            </div>

            <span
              className="badge rounded-pill fw-bold px-3 py-1.5"
              style={{
                backgroundColor: selectedPond.operational_status === 'Harvesting in Progress' ? '#D97706' : '#DC2626',
                color: '#FFFFFF',
                fontSize: '0.75rem',
              }}
            >
              {selectedPond.operational_status === 'Harvesting in Progress'
                ? '✓ Admin Harvest Alert Acknowledged'
                : '⚠️ Action Required • Awaiting Acknowledgment'}
            </span>
          </div>

          {/* Notice Banner */}
          <div className="p-3 rounded-3 mb-3 border" style={{ backgroundColor: selectedPond.operational_status === 'Harvesting in Progress' ? '#FEF9C3' : '#FFFBEB', borderColor: selectedPond.operational_status === 'Harvesting in Progress' ? '#FDE68A' : '#FCD34D' }}>
            <div className="extra-small fw-bold text-dark mb-1 d-flex align-items-center gap-1.5">
              <span>{selectedPond.operational_status === 'Harvesting in Progress' ? '⚠️' : '📢'}</span>
              <span>
                {selectedPond.operational_status === 'Harvesting in Progress'
                  ? 'Pre-Harvest Feeding Guard (Gut Evacuation Phase Active):'
                  : 'Action Required • Harvest Alert from Administrator:'}
              </span>
            </div>
            <div className="extra-small text-secondary" style={{ lineHeight: 1.5 }}>
              {selectedPond.operational_status === 'Harvesting in Progress'
                ? 'Standard daily feeding is paused for this pond to allow shrimp digestive tracts to clear before netting. This prevents black veins, ensures prime export grade, and saves feeding cost.'
                : 'Administrator has marked this pond ready for harvest based on target biomass and weight. Please go to your Notifications to click "Acknowledge & Start Pre-Harvest Prep" to officially transition into harvesting.'}
            </div>
          </div>

          {/* Preparation Status Grid */}
          <div className="row g-2">
            <div className="col-12 col-md-6 col-lg-3">
              <div className="p-2.5 rounded-3 border bg-white h-100 shadow-2xs">
                <div className="extra-small text-muted fw-semibold mb-1">1. Water Level &amp; Sluice Gate</div>
                <div className="small fw-bold text-success d-flex align-items-center gap-1">
                  <FaCheckCircle size={12} /> Filter Screen Ready
                </div>
              </div>
            </div>
            <div className="col-12 col-md-6 col-lg-3">
              <div className="p-2.5 rounded-3 border bg-white h-100 shadow-2xs">
                <div className="extra-small text-muted fw-semibold mb-1">2. Ice Supply &amp; Crates</div>
                <div className="small fw-bold text-success d-flex align-items-center gap-1">
                  <FaCheckCircle size={12} /> Slurry Ice Positioned
                </div>
              </div>
            </div>
            <div className="col-12 col-md-6 col-lg-3">
              <div className="p-2.5 rounded-3 border bg-white h-100 shadow-2xs">
                <div className="extra-small text-muted fw-semibold mb-1">3. Shell Hardness</div>
                <div className="small fw-bold text-success d-flex align-items-center gap-1">
                  <FaCheckCircle size={12} /> Post-Molt Verified
                </div>
              </div>
            </div>
            <div className="col-12 col-md-6 col-lg-3">
              <div className="p-2.5 rounded-3 border bg-white h-100 shadow-2xs">
                <div className="extra-small text-muted fw-semibold mb-1">4. Field Lead</div>
                <div className="small fw-bold text-primary d-flex align-items-center gap-1">
                  <span>👤</span> {user?.full_name || 'Cj Arroyo'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WATER QUALITY GATE PROTOCOL CARD OR VERIFIED STATUS BANNER */}
      {!isPondWqVerified ? (
        <div
          className="bg-white border rounded-4 mb-4 overflow-hidden shadow-2xs"
          style={{
            borderColor: '#E2E8F0',
            borderLeft: '4px solid #FC563C',
          }}
        >
          <div className="p-4" style={{ color: isDark ? '#FFFFFF' : '#0F172A' }}>
            <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3.5">
              <div className="d-flex align-items-start gap-3">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{
                    width: 44,
                    height: 44,
                    background: '#FFF5F2',
                    border: '1px solid #FECDD3',
                    color: '#FC563C',
                    fontSize: '1.2rem',
                  }}
                >
                  <FaLock />
                </div>
                <div>
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <h5 className="fw-bold mb-0 text-dark tracking-tight">
                      Pre-Stocking Water Quality Scan Required
                    </h5>
                    <span
                      className="d-inline-flex align-items-center gap-1.5 px-2.5 py-0.5 rounded-pill extra-small fw-bold"
                      style={{
                        backgroundColor: '#FEF2F2',
                        color: '#DC2626',
                        border: '1px solid #FECACA',
                      }}
                    >
                      <span className="rounded-circle" style={{ width: 6, height: 6, backgroundColor: '#EF4444' }} />
                      Initial Baseline Pending
                    </span>
                  </div>
                  <p className="extra-small text-muted mb-0 mt-1" style={{ maxWidth: 640, lineHeight: 1.5 }}>
                    O&B Aqua Farm Protocol: An initial one-time water quality scan (DO, Temp, pH, Salinity) must be verified before stocking shrimp and logging daily feeding records for <strong>{selectedPond?.pond_name}</strong>.
                  </p>
                </div>
              </div>

              <div className="flex-shrink-0 d-flex align-items-center gap-2 flex-wrap">
                <button
                  type="button"
                  className="btn btn-sm btn-understated-view shadow-2xs"
                  onClick={() => setIsHistoryModalOpen(true)}
                  title="Browse historical logs and edit past dates"
                >
                  <FaHistory size={11} /> Past Logs &amp; History
                </button>
                <button
                  type="button"
                  className="btn btn-sm text-white px-3.5 py-1.5 extra-small fw-bold shadow-2xs rounded-3"
                  style={{ backgroundColor: '#FC563C' }}
                  onClick={() => {
                    setEditingWqRecord(null);
                    setOcrTargetDate(todayDateStr);
                    setIsOcrModalOpen(true);
                  }}
                >
                  <FaCamera size={13} className="me-1.5" /> Verify Pre-Stocking WQ (OCR)
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="bg-white border rounded-4 mb-4 overflow-hidden shadow-2xs"
          style={{
            borderColor: '#E2E8F0',
            borderLeft: '4px solid #059669',
          }}
        >
          <div className="p-3.5 p-md-4 d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-3">
            <div className="d-flex align-items-center gap-3">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                style={{ width: 40, height: 40, background: '#ECFDF5', color: '#059669', fontSize: '1.15rem' }}
              >
                <FaCheckCircle />
              </div>
              <div>
                <div className="d-flex align-items-center gap-2 flex-wrap">
                  <h6 className="fw-bold mb-0 text-dark">
                    Pre-Stocking Water Quality Verified for {selectedPond?.pond_name}
                  </h6>
                  <span
                    className="badge rounded-pill extra-small fw-bold px-2.5 py-0.5"
                    style={{ backgroundColor: '#ECFDF5', color: '#059669', border: '1px solid #A7F3D0' }}
                  >
                    Verified Baseline
                  </span>
                  {activeWqRecord?.status && (
                    <span
                      className="badge rounded-pill extra-small fw-bold px-2.5 py-0.5"
                      style={
                        String(activeWqRecord.status).toLowerCase() === 'critical'
                          ? { backgroundColor: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA' }
                          : { backgroundColor: '#ECFDF5', color: '#059669', border: '1px solid #A7F3D0' }
                      }
                    >
                      {String(activeWqRecord.status).toLowerCase() === 'critical' ? 'Critical' : 'Safe'}
                    </span>
                  )}
                </div>
                <div className="d-flex align-items-center gap-3 flex-wrap mt-1 extra-small text-muted">
                  <span>DO: <strong className="text-dark">{activeWqRecord?.dissolved_oxygen}</strong> mg/L</span>
                  <span>•</span>
                  <span>Temp: <strong className="text-dark">{activeWqRecord?.temperature}</strong>°C</span>
                  <span>•</span>
                  <span>pH: <strong className="text-dark">{activeWqRecord?.ph_level}</strong></span>
                  <span>•</span>
                  <span>Salinity: <strong className="text-dark">{activeWqRecord?.salinity}</strong> ppt</span>
                  <span>•</span>
                  <span className="badge rounded-pill extra-small bg-light border text-secondary">
                    {activeWqRecord?.capture_mode === 'device_screen' ? 'LCD Meter Scan' : 'Logsheet Table Scan'}
                  </span>
                </div>
              </div>
            </div>

            <div className="d-flex align-items-center gap-2 flex-wrap">
              {activeWqRecord?.image_path && (
                <button
                  type="button"
                  className="btn btn-sm btn-understated-view shadow-2xs"
                  onClick={() => setInspectProofModal(activeWqRecord)}
                >
                  <FaEye size={12} /> View Photo Proof
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-understated-view shadow-2xs"
                onClick={() => setIsHistoryModalOpen(true)}
                title="Browse and manage all historical logs for this pond"
              >
                <FaHistory size={11} /> History &amp; Past Logs
              </button>
              <button
                type="button"
                className="btn btn-sm btn-understated-view shadow-2xs"
                onClick={() => {
                  setEditingWqRecord(activeWqRecord || null);
                  setOcrTargetDate(todayDateStr);
                  setIsOcrModalOpen(true);
                }}
              >
                <FaEdit size={11} /> Re-scan / Edit
              </button>
              <button
                type="button"
                className="btn btn-sm text-white px-3.5 py-1.5 extra-small fw-bold shadow-2xs rounded-3 d-flex align-items-center gap-1.5"
                style={{ backgroundColor: isLockedByMissedDays ? '#DC2626' : '#FC563C' }}
                onClick={() => {
                  if (missedDaysInfo.hasMissedDays && missedDaysInfo.firstMissedDate) {
                    setRecordDate(missedDaysInfo.firstMissedDate);
                  }
                  setShowFeedingModal(true);
                }}
              >
                {isLockedByMissedDays ? <FaLock size={11} /> : <FaUtensils size={11} />}
                {isLockedByMissedDays ? `Catch Up (${missedDaysInfo.firstMissedDate})` : 'Log Feeding'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MISSED DAYS LOCKOUT ALERT BANNER (PAGE LEVEL) */}
      {isLockedByMissedDays && (
        <div
          className="bg-white border rounded-4 p-3.5 mb-4 d-flex justify-content-between align-items-center flex-wrap gap-3 shadow-2xs"
          style={{
            borderColor: '#F87171',
            borderLeft: '4.5px solid #EF4444',
            backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : '#FEF2F2',
          }}
        >
          <div className="d-flex align-items-center gap-3">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: 44, height: 44, background: '#FEE2E2', color: '#DC2626', fontSize: '1.25rem' }}
            >
              <FaLock />
            </div>
            <div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <h6 className="fw-bold mb-0 text-dark">
                  Today's Logs Are Locked — Missed Past Day Logs
                </h6>
                <span className="badge rounded-pill extra-small fw-bold bg-danger text-white">
                  Sequential Lock Active
                </span>
              </div>
              <p className="extra-small text-muted mb-0 mt-1" style={{ maxWidth: 660, lineHeight: 1.5 }}>
                You missed logging feeding entries on <strong>{missedDaysInfo.firstMissedDate}</strong>
                {missedDaysInfo.missedDates.length > 1 ? ` (plus ${missedDaysInfo.missedDates.length - 1} other missed date(s))` : ''}.
                Farm protocol requires all daily logs to be recorded sequentially. Today's logs are locked until the missed days are logged.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-danger fw-bold px-3 py-2 rounded-3 text-nowrap shadow-xs hover-lift d-flex align-items-center gap-2"
            onClick={() => {
              setRecordDate(missedDaysInfo.firstMissedDate);
              setShowFeedingModal(true);
            }}
          >
            <FaCalendarAlt /> Catch Up: Log for {missedDaysInfo.firstMissedDate}
          </button>
        </div>
      )}

      {/* PAST DATE FEEDING BACKFILL MODE BANNER */}
      {isPastDate && (
        <div
          className="bg-white border rounded-4 p-3.5 mb-4 d-flex justify-content-between align-items-center flex-wrap gap-2 shadow-2xs"
          style={{
            borderColor: '#E2E8F0',
            borderLeft: '4px solid #FC563C',
          }}
        >
          <div className="d-flex align-items-center gap-3">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: 40, height: 40, background: '#FFF5F2', color: '#FC563C', fontSize: '1.1rem' }}
            >
              <FaCalendarAlt />
            </div>
            <div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <h6 className="fw-bold mb-0 text-dark">
                  Logging Past Feeding Entry: {new Date(todayDateStr + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })}
                </h6>
                <span className="badge rounded-pill extra-small fw-bold" style={{ backgroundColor: '#FFF5F2', color: '#FC563C', border: '1px solid #FECDD3' }}>
                  Past Entry Unlocked
                </span>
              </div>
              <p className="extra-small text-muted mb-0 mt-0.5">
                You are entering real farm notebook feeding data for <strong>{selectedPond?.pond_name}</strong> on this date. Feeding inputs are unlocked.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-understated-view shadow-2xs"
            onClick={() => setRecordDate(defaultDateStr)}
          >
            Return to Today ({defaultDateStr})
          </button>
        </div>
      )}

      {showFeedingModal && (
        <div
          className="modal fade show d-block"
          role="presentation"
          style={{ backgroundColor: 'rgba(7, 23, 51, 0.72)', backdropFilter: 'blur(5px)', zIndex: 1060 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !submitting) {
              pendingTaskSlotRef.current = null;
              setShowFeedingModal(false);
              navigate('/caretaker/my-tasks');
            }
          }}
        >
          <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-xl scan-report-modal-dialog" role="dialog" aria-modal="true">
            <div className="modal-content border-0 rounded-4">
              <div className="modal-header d-flex justify-content-between align-items-center">
                <div>
                  <h5 className="modal-title fw-bold">{t('myTasks.feedingModalTitle', 'Complete Feeding Task')}</h5>
                  <p className="small text-muted mb-0">{t('myTasks.feedingModalSubtitle', 'Enter and save the feeding record for the selected pond and time slot.')}</p>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    className="btn-pond-nav-action shadow-xs"
                    style={{
                      backgroundColor: isDark ? '#0284C7' : '#0B2C5F',
                      color: '#FFFFFF',
                      border: isDark ? '1.5px solid #38BDF8' : '1.5px solid #0B2C5F',
                    }}
                    onClick={() => {
                      setShowFeedingModal(false);
                      setShowCycleCalendar(true);
                    }}
                    title="View Pond Culture Cycle Calendar"
                  >
                    <FaCalendarAlt size={12} color="#FFFFFF" /> <span style={{ color: '#FFFFFF' }}>Pond Calendar</span>
                  </button>
                  <button
                    type="button"
                    className="btn-close"
                    aria-label={t('myTasks.closeFeedingModal', 'Close feeding task')}
                    disabled={submitting}
                    onClick={() => {
                      pendingTaskSlotRef.current = null;
                      setShowFeedingModal(false);
                      navigate('/caretaker/my-tasks');
                    }}
                  />
                </div>
              </div>
              <div className="modal-body p-2 p-md-3">
                {/* MISSED DAYS ALERT INSIDE MODAL */}
                {isLockedByMissedDays && (
                  <div
                    className="alert alert-danger border border-danger-subtle rounded-3 p-3 mb-3 d-flex align-items-center justify-content-between flex-wrap gap-2"
                    role="alert"
                  >
                    <div className="d-flex align-items-center gap-2">
                      <FaLock className="text-danger flex-shrink-0" size={18} />
                      <span className="extra-small">
                        <strong>Logs for {todayDateStr} are locked:</strong> You have uncompleted feeding cycles on <strong>{missedDaysInfo.firstMissedDate}</strong>. Daily feeding logs must be completed sequentially before recording this date.
                      </span>
                    </div>
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        className="btn btn-sm btn-danger fw-bold extra-small"
                        onClick={() => setRecordDate(missedDaysInfo.firstMissedDate)}
                      >
                        Switch to {missedDaysInfo.firstMissedDate}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger fw-bold extra-small d-inline-flex align-items-center gap-1"
                        onClick={() => {
                          setShowFeedingModal(false);
                          setShowCycleCalendar(true);
                        }}
                      >
                        <FaCalendarAlt size={11} /> See Missed Days in Calendar
                      </button>
                    </div>
                  </div>
                )}
                {/* Main Feeding Form Panel Card */}
                <div className="bg-white border rounded-4 p-4 p-md-4.5 mb-4 shadow-2xs" style={{ borderColor: '#E2E8F0' }}>
                  <div>
                    <div className="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-2">
                      <div>
                        <h5 className="fw-extrabold text-dark mb-1 tracking-tight d-flex align-items-center gap-2 flex-wrap">
                          <span>Log Feeding Entry</span>
                          {isPastDate && (
                            <span className="badge rounded-pill extra-small fw-bold px-2.5 py-1" style={{ backgroundColor: '#FEE2E2', color: '#DC2626', border: '1px solid #FCA5A5' }}>
                              Catching up missed date: {todayDateStr}
                            </span>
                          )}
                        </h5>
                        <p className="text-muted small mb-0">
                          Save a verified feeding record for <strong className="text-dark">{selectedPond?.pond_name || 'this pond'}</strong> on <strong className="text-primary">{todayDateStr}</strong>.
                        </p>
                      </div>
                      <div
                        className="d-flex align-items-center gap-2 px-3 py-1.5 rounded-pill extra-small fw-bold bg-light border text-secondary"
                      >
                        <FaClipboardList />
                        <span>{loggedTimesForPond.length} of 5 scheduled times completed today</span>
                      </div>
                    </div>

                    {/* FEEDING PROTOCOL PREREQUISITES & COMPUTATION BAR */}
                    <div className="row g-3 mb-4">
                      {/* Weekly shrimp sample */}
                      <div className="col-12 col-lg-4">
                        <div
                          className="p-3.5 rounded-4 h-100 caretaker-sample-box d-flex flex-column justify-content-between"
                          style={{
                            border: isDark ? '1px solid rgba(56, 189, 248, 0.25)' : '1.5px solid #CBD5E1',
                            backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                            boxShadow: '0 2px 10px rgba(11, 44, 95, 0.04)'
                          }}
                        >
                          <div>
                            <div className="d-flex align-items-center justify-content-between gap-2 mb-2.5 pb-2 border-bottom" style={{ borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9' }}>
                              <div className="d-flex align-items-center gap-2">
                                <div
                                  className="rounded-circle d-flex align-items-center justify-content-center"
                                  style={{ width: 28, height: 28, backgroundColor: 'rgba(252, 86, 60, 0.1)', color: '#FC563C' }}
                                >
                                  <FaBalanceScale size={13} />
                                </div>
                                <span className="small fw-bold text-dark">Weekly Shrimp Sample</span>
                              </div>
                              {!isDoc35Plus ? (
                                <span
                                  className="badge rounded-pill extra-small fw-bold px-2.5 py-1"
                                  style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9', color: '#64748B', border: '1px solid #CBD5E1' }}
                                >
                                  DOC {currentDoc} • Excluded
                                </span>
                              ) : isSamplingDue ? (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-tri-orange px-3 py-1 extra-small fw-bold shadow-xs"
                                  onClick={() => requestWeeklySampling(false)}
                                  disabled={!selectedPondId || allSlotsCompleted}
                                >
                                  Sample Now
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-tri-outline px-3 py-1 extra-small fw-bold"
                                  onClick={() => requestWeeklySampling(false)}
                                  disabled={!selectedPondId || allSlotsCompleted}
                                >
                                  Update
                                </button>
                              )}
                            </div>

                            <div className="p-3 rounded-3 mt-1" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E2E8F0' }}>
                              {!isDoc35Plus ? (
                                <>
                                  <h6 className="fw-bold text-secondary mb-1">Not Required (DOC &lt; 35)</h6>
                                  <p className="extra-small text-muted mb-0">
                                    Weekly sampling protocol begins at DOC 35.
                                  </p>
                                </>
                              ) : isSamplingDue ? (
                                <>
                                  <div className="d-flex align-items-center gap-2 mb-1">
                                    <span className="badge rounded-pill bg-danger text-white extra-small px-2 py-0.5 fw-bold">Required</span>
                                    <h6 className="fw-bold mb-0 text-danger">Sampling Due</h6>
                                  </div>
                                  <p className="extra-small text-muted mb-0">
                                    Record average shrimp weight in grams before logging today's feed.
                                  </p>
                                </>
                              ) : (
                                <>
                                  <div className="d-flex align-items-baseline gap-2 mb-1">
                                    <h4 className="fw-extrabold mb-0 font-mono" style={{ color: '#FC563C' }}>
                                      {weeklySampling?.shrimpWeightGrams ? `${weeklySampling.shrimpWeightGrams}g` : '-'}
                                    </h4>
                                    <span
                                      className="badge rounded-pill extra-small fw-bold"
                                      style={{ backgroundColor: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC' }}
                                    >
                                      Active • {Math.max(0, 7 - daysSinceSample)}d remaining
                                    </span>
                                  </div>
                                  <p className="extra-small text-muted mb-0">
                                    Verified average shrimp weight sample.
                                  </p>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Feeding tray computation */}
                      <div className="col-12 col-lg-8">
                        <div
                          className="p-3.5 rounded-4 h-100 caretaker-computation-box d-flex flex-column justify-content-between"
                          style={{
                            border: isDark ? '1px solid rgba(56, 189, 248, 0.25)' : '1.5px solid #CBD5E1',
                            backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                            boxShadow: '0 2px 10px rgba(11, 44, 95, 0.04)'
                          }}
                        >
                          <div>
                            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2.5 pb-2 border-bottom" style={{ borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9' }}>
                              <div className="d-flex align-items-center gap-2">
                                <div
                                  className="rounded-circle d-flex align-items-center justify-content-center"
                                  style={{ width: 28, height: 28, backgroundColor: 'rgba(252, 86, 60, 0.1)', color: '#FC563C' }}
                                >
                                  <FaUtensils size={13} />
                                </div>
                                <div>
                                  <span className="small fw-bold text-dark">
                                    {isNurseryStage ? 'Nursery Feed Broadcasting (100% Broadcast)' : 'Feeding Tray Computation'}
                                  </span>
                                  <p className="extra-small text-muted mb-0">
                                    {isNurseryStage
                                      ? 'In nursery ponds, all feed is spread evenly across the pond.'
                                      : 'Feed is placed in 4 feeding trays first; remainder is spread across the pond.'}
                                  </p>
                                </div>
                              </div>
                              <div className="d-flex align-items-center gap-2">
                                {!isNurseryStage && selectedSlotRequiresMonitoring && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary rounded-pill px-2.5 py-1 extra-small fw-bold d-inline-flex align-items-center gap-1 shadow-xs"
                                    onClick={() => requestTrayMonitoring(true)}
                                    title="Click to re-open tray inspection and recalculate feed"
                                  >
                                    <FaClipboardCheck size={11} />
                                    <span>Re-inspect Trays</span>
                                  </button>
                                )}
                                <span
                                  className="badge rounded-pill extra-small fw-bold px-2.5 py-1"
                                  style={{ backgroundColor: 'rgba(252, 86, 60, 0.08)', color: '#FC563C', border: '1px solid rgba(252, 86, 60, 0.2)' }}
                                >
                                  {isNurseryStage ? 'Trays: None (Nursery)' : `Tray Count: ${feedingTrayCount}`}
                                </span>
                              </div>
                            </div>

                            {isNurseryStage ? (
                              <div className="row g-2 mb-2">
                                <div className="col-6 col-md-4">
                                  <div className="p-2.5 rounded-3" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E2E8F0' }}>
                                    <small className="text-muted d-block extra-small fw-semibold">Scheduled Feed</small>
                                    <strong className="fs-6 font-mono" style={{ color: '#FC563C' }}>{feedingPlan ? `${feedingPlan.amountKg.toFixed(2)} kg` : '0.00 kg'}</strong>
                                  </div>
                                </div>
                                <div className="col-6 col-md-4">
                                  <div className="p-2.5 rounded-3" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E2E8F0' }}>
                                    <small className="text-muted d-block extra-small fw-semibold">Equivalent in Grams</small>
                                    <strong className="fs-6 font-mono">{feedingPlan ? `${Math.round(feedingPlan.amountKg * 1000).toLocaleString()} g` : '0 g'}</strong>
                                  </div>
                                </div>
                                <div className="col-12 col-md-4">
                                  <div className="p-2.5 rounded-3" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E2E8F0' }}>
                                    <small className="text-muted d-block extra-small fw-semibold">Broadcast Mode</small>
                                    <span className="badge rounded-pill extra-small fw-bold px-2 py-0.5" style={{ backgroundColor: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC' }}>
                                      100% Direct Broadcast
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="row g-2 align-items-center mb-2.5">
                                  <div className="col-4">
                                    <div className="p-2.5 rounded-3" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E2E8F0' }}>
                                      <small className="text-muted d-block extra-small fw-semibold">Scheduled Feed</small>
                                      <strong className="fs-6 font-mono text-dark">{feedingPlan ? `${feedingPlan.amountKg.toFixed(2)} kg` : '-'}</strong>
                                    </div>
                                  </div>
                                  <div className="col-4">
                                    <div className="p-2.5 rounded-3" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E2E8F0' }}>
                                      <small className="text-muted d-block extra-small fw-semibold">Tray Feed (4 Trays)</small>
                                      <strong className="fs-6 font-mono">{feedingPlan ? `${feedingPlan.totalTrayFeedGrams}g / ${feedingPlan.totalTrayFeedKg.toFixed(2)} kg` : '-'}</strong>
                                    </div>
                                  </div>
                                  <div className="col-4">
                                    <div className="p-2.5 rounded-3" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E2E8F0' }}>
                                      <small className="text-muted d-block extra-small fw-semibold">Broadcast Feed</small>
                                      <strong className="fs-6 font-mono" style={{ color: '#FC563C' }}>{feedingPlan ? `${feedingPlan.broadcastFeedKg.toFixed(2)} kg` : '-'}</strong>
                                    </div>
                                  </div>
                                </div>
                                <div
                                  className="px-3 py-2 rounded-3 d-flex align-items-center justify-content-between flex-wrap gap-2 caretaker-formula-box"
                                  style={{
                                    backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF',
                                    border: '1.5px solid rgba(252, 86, 60, 0.22)'
                                  }}
                                >
                                  <div className="d-flex align-items-center gap-2">
                                    <span className="badge rounded-pill px-2.5 py-1 extra-small fw-bold" style={{ backgroundColor: '#FC563C', color: '#FFFFFF' }}>
                                      Formula Text Display
                                    </span>
                                    <span className="extra-small text-muted fw-semibold">
                                      (Scheduled Feed − 4 Trays = Broadcast Feed):
                                    </span>
                                  </div>
                                  <strong
                                    className="fs-6 font-mono fw-extrabold"
                                    style={{ color: '#FC563C', letterSpacing: '0.2px' }}
                                  >
                                    {feedingPlan ? feedingPlan.formulaText : '-'}
                                  </strong>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Time Slot Buttons with Crisp Visible Borders and Clear Visual Indicators */}
                    <div className="caretaker-feeding-time-grid mb-4">
                      {feedingTimes.map((time) => {
                        const matchingLog = todayLogs.find((log) => normalizeTime(log.feeding_time) === normalizeTime(time));
                        const isLoggedToday = Boolean(matchingLog);
                        const isBeingEdited = editingRecord && normalizeTime(editingRecord.feeding_time) === normalizeTime(time);
                        const isCrossedOut = isLoggedToday && !isBeingEdited;
                        const isSlotDisabled = isCrossedOut || isSelectedPondHarvestReady;
                        const isSelected = currentForm.feedingTime === time && !isCrossedOut;

                        return (
                          <button
                            type="button"
                            key={time}
                            disabled={isSlotDisabled}
                            className={`btn-time-slot ${isSelected ? 'active' : ''} ${isSlotDisabled ? 'crossed-out disabled' : ''}`}
                            style={{
                              cursor: isSlotDisabled ? 'not-allowed' : 'pointer',
                              transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                              border: isSlotDisabled
                                ? (isDark ? '1.5px solid rgba(255, 255, 255, 0.12)' : '1.5px solid #CBD5E1')
                                : isBeingEdited
                                  ? '2px solid #FC563C'
                                  : (isSelected
                                    ? '2px solid #FC563C'
                                    : (isDark ? '1.5px solid rgba(255, 255, 255, 0.25)' : '1.5px solid #94A3B8')),
                              borderRadius: '1rem',
                              backgroundColor: isSlotDisabled
                                ? (isDark ? 'rgba(255, 255, 255, 0.04)' : '#F1F5F9')
                                : isSelected
                                  ? '#FC563C'
                                  : (isDark ? '#1E293B' : '#FFFFFF'),
                              color: isSlotDisabled
                                ? (isDark ? '#64748B' : '#94A3B8')
                                : isSelected
                                  ? '#FFFFFF'
                                  : (isDark ? '#F1F5F9' : '#1E293B'),
                              opacity: isSlotDisabled ? 0.6 : 1,
                              boxShadow: isSelected && !isSelectedPondHarvestReady ? '0 6px 16px rgba(252, 86, 60, 0.35)' : 'none',
                              position: 'relative',
                            }}
                            onClick={() => !isSlotDisabled && handleSelectSlot(time)}
                            title={isSelectedPondHarvestReady ? `${selectedPond?.pond_name || 'Pond'} is Ready to Harvest — feeding locked.` : isCrossedOut ? `${time} has already been logged (${matchingLog.amount_kg}kg). Completed slots cannot be selected.` : `Select ${time}`}
                          >
                            <div className="d-flex align-items-center gap-1.5">
                              {isBeingEdited ? (
                                <FaEdit style={{ color: isSelected ? '#FFFFFF' : '#FC563C' }} />
                              ) : isCrossedOut ? (
                                <FaCheckCircle className="text-secondary opacity-50" />
                              ) : (
                                <FaClock className="opacity-75" />
                              )}
                              <span
                                className="fw-bold"
                                style={{
                                  textDecoration: isCrossedOut ? 'line-through' : 'none',
                                  textDecorationThickness: '2px',
                                  textDecorationColor: isDark ? '#EF4444' : '#DC2626',
                                }}
                              >
                                {time}
                              </span>
                            </div>
                            {isCrossedOut && (
                              <span
                                className="badge rounded-pill extra-small px-2 py-0.5"
                                style={{
                                  fontSize: '0.65rem',
                                  backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEE2E2',
                                  color: isDark ? '#FCA5A5' : '#DC2626',
                                  fontWeight: 700,
                                  border: isDark ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid #FECACA',
                                  textDecoration: 'line-through',
                                }}
                              >
                                Completed
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Edit Mode Notification Banner */}
                    {editingRecord && (
                      <div
                        className="d-flex align-items-center justify-content-between p-3.5 mb-4 rounded-3 shadow-xs"
                        style={{
                          backgroundColor: isDark ? '#172A39' : '#FFF5F2',
                          border: isDark ? '1px solid rgba(252, 86, 60, 0.3)' : '1.5px solid #FECDD3',
                          borderLeft: '4px solid #FC563C',
                        }}
                      >
                        <div className="d-flex align-items-center gap-2.5">
                          <div
                            className="rounded-circle d-flex align-items-center justify-content-center"
                            style={{ width: 34, height: 34, backgroundColor: isDark ? 'rgba(252, 86, 60, 0.2)' : '#FFE4E6', color: '#FC563C' }}
                          >
                            <FaEdit size={14} />
                          </div>
                          <div>
                            <strong className="text-dark d-block">Editing Feeding Record #{editingRecord.id} ({editingRecord.feeding_time})</strong>
                            <span className="small text-muted">
                              Modifying existing feeding record on {todayDateStr} for {selectedPond?.pond_name}. Adjust values below and click Update.
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-tri-outline-orange rounded-pill px-3 py-1.5 extra-small fw-bold d-flex align-items-center gap-1"
                          onClick={handleCancelEdit}
                        >
                          <FaTimes size={11} /> Cancel Edit
                        </button>
                      </div>
                    )}

                    {isSelectedPondHarvestReady && (
                      <div
                        className="d-flex align-items-center justify-content-between gap-2 p-3.5 mb-4 rounded-3"
                        style={{
                          backgroundColor: isDark ? '#172A39' : '#ECFDF5',
                          border: isDark ? '1px solid rgba(22, 163, 74, 0.35)' : '1.5px solid #86EFAC',
                          borderLeft: '4px solid #16A34A',
                        }}
                      >
                        <div className="d-flex align-items-center gap-2.5">
                          <div
                            className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                            style={{ width: 32, height: 32, backgroundColor: isDark ? 'rgba(22, 163, 74, 0.2)' : '#DCFCE7', color: '#15803D' }}
                          >
                            <FaLock size={14} />
                          </div>
                          <div>
                            <strong className="d-block" style={{ color: '#15803D' }}>Feeding Locked — Pond Ready to Harvest</strong>
                            <span className="small text-muted">{selectedPond?.pond_name || 'This pond'} has reached harvest readiness. New feeding records are automatically stopped.</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {allSlotsCompleted && !editingRecord && !isSelectedPondHarvestReady && (
                      <div
                        className="d-flex align-items-center justify-content-between gap-2 p-3.5 mb-4 rounded-3"
                        style={{
                          backgroundColor: isDark ? '#172A39' : '#F0FDF4',
                          border: isDark ? '1px solid rgba(22, 163, 74, 0.3)' : '1.5px solid #BBF7D0',
                          borderLeft: '4px solid #16A34A',
                        }}
                      >
                        <div className="d-flex align-items-center gap-2.5">
                          <div
                            className="rounded-circle d-flex align-items-center justify-content-center"
                            style={{ width: 32, height: 32, backgroundColor: isDark ? 'rgba(22, 163, 74, 0.2)' : '#DCFCE7', color: '#16A34A' }}
                          >
                            <FaCheckCircle size={15} />
                          </div>
                          <div>
                            <strong className="d-block" style={{ color: '#15803D' }}>All 5 Daily Feeding Slots Logged!</strong>
                            <span className="small text-muted">All scheduled daily feeding times for {selectedPond?.pond_name} have been recorded for this date. Click any time slot above or the table below to edit a record.</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Clean 2-Row Form Grid: Amount + Product in Row 1, Vitamins + Notes in Row 2 */}
                    <div className="row g-3 mb-3">
                      <div className="col-12 col-md-6">
                        <label className="form-label fw-semibold text-dark mb-1">
                          Feed Amount (kg)
                        </label>
                        <div className="input-group">
                          <input
                            type="number"
                            min="0"
                            step="0.05"
                            className="form-control fw-bold"
                            value={currentForm.amountKg ?? ''}
                            onChange={(event) => handleChange('amountKg', event.target.value)}
                            placeholder="e.g. 4.0 (kg)"
                            disabled={submitting || isSelectedPondHarvestReady || (allSlotsCompleted && !editingRecord)}
                            style={{ fontSize: '1rem' }}
                          />
                          <span className="input-group-text bg-light text-muted fw-semibold px-3">
                            kg
                          </span>
                        </div>
                        <div className="d-flex justify-content-between align-items-center mt-1 extra-small">
                          <span className="text-muted">Equivalent in grams:</span>
                          <strong className="font-mono" style={{ color: '#FC563C' }}>
                            {currentForm.amountKg !== '' && !isNaN(parseFloat(currentForm.amountKg))
                              ? `${Math.round(parseFloat(currentForm.amountKg) * 1000).toLocaleString()} g`
                              : (currentForm.amountGrams ? `${parseFloat(currentForm.amountGrams)} g` : '0 g')}
                          </strong>
                        </div>
                        {normalizeTime(currentForm.feedingTime) === '6:00 AM' && previousDayLastFeed && !editingRecord && (
                          <div className="mt-1 extra-small fw-semibold d-flex align-items-center gap-1" style={{ color: '#FC563C' }}>
                            <span>Auto-carried from previous 6:00 PM feed ({parseFloat(previousDayLastFeed.amount_kg || 0).toFixed(2)} kg)</span>
                          </div>
                        )}
                      </div>

                      <div className="col-12 col-md-6">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <label className="form-label fw-semibold text-dark mb-0">Feed Product</label>
                          <span
                            className="badge rounded-pill extra-small px-2 py-0.5"
                            style={{
                              backgroundColor: currentDoc >= 20 ? 'rgba(252, 86, 60, 0.08)' : (isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9'),
                              color: currentDoc >= 20 ? '#FC563C' : (isDark ? '#CBD5E1' : '#1E293B'),
                              border: `1px solid ${currentDoc >= 20 ? 'rgba(252, 86, 60, 0.18)' : (isDark ? 'rgba(255,255,255,0.15)' : '#CBD5E1')}`,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                            }}
                          >
                            {currentDoc >= 20 ? 'Grow-out • Day 20+' : 'Nursery • Days 1–19'}
                          </span>
                        </div>
                        <select
                          className="form-select fw-semibold"
                          value={currentForm.productCode || autoProductCode}
                          onChange={(event) => handleChange('productCode', event.target.value)}
                          disabled={submitting || isSelectedPondHarvestReady || (allSlotsCompleted && !editingRecord)}
                          style={{ fontSize: '0.95rem' }}
                        >
                          {productCodes.map((code) => (
                            <option key={code} value={code}>
                              {code}
                            </option>
                          ))}
                        </select>
                        <small className="extra-small text-muted d-block mt-1">
                          Standard Tateh formulation for current pond culture stage.
                        </small>
                      </div>

                      <div className="col-12 col-md-6">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <label className="form-label fw-semibold text-dark mb-0">Vitamins &amp; Additives</label>
                          <span
                            className="badge rounded-pill extra-small px-2 py-0.5"
                            style={{
                              backgroundColor: '#E9E4E0',
                              color: '#FC563C',
                              border: '1px solid rgba(252, 86, 60, 0.18)',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                            }}
                          >
                            Protocol
                          </span>
                        </div>
                        <select
                          className="form-select fw-semibold"
                          value={currentForm.vitaminName || defaultVitamins}
                          onChange={(event) => handleChange('vitaminName', event.target.value)}
                          disabled={submitting || isSelectedPondHarvestReady || (allSlotsCompleted && !editingRecord)}
                          style={{ fontSize: '0.95rem' }}
                        >
                          {vitaminOptions.map((vit) => (
                            <option key={vit} value={vit}>
                              {vit === 'None' ? 'None (No Vitamin)' : vit}
                            </option>
                          ))}
                        </select>
                        <small className="text-muted extra-small d-block mt-1">
                          Administered with feed across daily schedules.
                        </small>
                      </div>

                      <div className="col-12 col-md-6">
                        <label className="form-label fw-semibold text-dark mb-1">Pond Observations &amp; Notes (optional)</label>
                        <input
                          type="text"
                          className="form-control"
                          value={currentForm.notes}
                          onChange={(event) => handleChange('notes', event.target.value)}
                          placeholder="Turbidity observations, shrimp appetite, weather notes..."
                          disabled={submitting || isSelectedPondHarvestReady || (allSlotsCompleted && !editingRecord)}
                          style={{ fontSize: '0.95rem' }}
                        />
                        <small className="text-muted extra-small d-block mt-1">
                          Optional note attached to this feeding slot.
                        </small>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="mt-4">
                      {editingRecord ? (
                        <div className="d-flex gap-2">
                          <button
                            type="button"
                            className="btn btn-tri-orange btn-lg flex-grow-1 py-2.5 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm"
                            disabled={submitting}
                            onClick={handleSubmit}
                          >
                            <FaEdit /> {submitting ? 'Updating...' : `Update Feeding Record #${editingRecord.id} (${currentForm.feedingTime})`}
                          </button>
                          <button
                            type="button"
                            className="btn btn-tri-outline btn-lg px-4 fw-semibold shadow-sm"
                            onClick={handleCancelEdit}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                          <button
                            type="button"
                            className={`btn btn-lg w-100 py-2.5 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm ${isSelectedPondHarvestReady ? 'btn-success' : isLockedByMissedDays ? 'btn-danger' : 'btn-tri-navy'}`}
                            disabled={submitting || isSelectedPondHarvestReady || (allSlotsCompleted && !editingRecord) || isLockedByMissedDays}
                            onClick={handleSubmit}
                          >
                            {submitting ? (
                              'Saving...'
                            ) : isSelectedPondHarvestReady ? (
                              <>
                                <FaCheckCircle /> Feeding Stopped — Pond Ready to Harvest
                              </>
                            ) : isLockedByMissedDays ? (
                              <>
                                <FaLock /> Logs Locked — Complete {missedDaysInfo.firstMissedDate} First
                              </>
                            ) : (
                              <>
                                <FaPlus /> {isPastDate ? `Save Past Feeding Entry (${todayDateStr} • ${currentForm.feedingTime})` : `Log Feeding for ${selectedPond?.pond_name || 'Selected Pond'} (${currentForm.feedingTime})`}
                              </>
                            )}
                          </button>
                        )}
                    </div>

                    {/* LOGGED FEEDS LIST FOR SELECTED DATE (With Edit & Delete) */}
                    {todayLogs.length > 0 && (
                      <div className="mt-4 pt-4 border-top">
                        <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                          <div>
                            <h6 className="fw-extrabold text-dark mb-0 d-flex align-items-center gap-2">
                              <FaClipboardList style={{ color: '#FC563C' }} />
                              Logged Feeds for {new Date(todayDateStr + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                              <span
                                className="badge rounded-pill extra-small ms-1"
                                style={{ backgroundColor: '#FC563C', color: '#FFFFFF' }}
                              >
                                Cumulative Feed ({todayLogs.length}/5)
                              </span>
                            </h6>
                            <small className="text-muted">
                              Total feed: <strong style={{ color: '#FC563C' }}>{todayLogs.reduce((acc, l) => acc + Number(l.amount_kg || 0), 0).toFixed(2)} kg</strong> on this date.
                            </small>
                          </div>
                        </div>

                        <div className="table-responsive admin-scrollable-table-4rows rounded-3 bg-white border" style={{ maxHeight: 290, overflowY: 'auto', borderColor: '#E2E8F0' }}>
                          <table className="table table-hover align-middle mb-0">
                            <thead className="table-light">
                              <tr>
                                <th className="py-2.5 px-3 text-uppercase extra-small fw-bold text-muted border-0">Time Slot</th>
                                <th className="py-2.5 text-uppercase extra-small fw-bold text-muted border-0">Feed Amount</th>
                                <th className="py-2.5 text-uppercase extra-small fw-bold text-muted border-0">Product Code</th>
                                <th className="py-2.5 text-uppercase extra-small fw-bold text-muted border-0">Vitamins</th>
                                <th className="py-2.5 text-uppercase extra-small fw-bold text-muted border-0">Logged By</th>
                                <th className="py-2.5 pe-3 text-end text-uppercase extra-small fw-bold text-muted border-0" style={{ width: 140 }}>Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {todayLogs.map((log) => {
                                const isCurrentEditing = editingRecord && editingRecord.id === log.id;
                                return (
                                  <tr key={log.id} style={isCurrentEditing ? { backgroundColor: 'rgba(252, 86, 60, 0.08)' } : {}}>
                                    <td className="ps-3 fw-bold text-dark font-mono">
                                      <FaClock className="me-1 extra-small text-muted" /> {log.feeding_time}
                                    </td>
                                    <td>
                                      <strong className="text-dark">{Number(log.amount_kg || 0).toFixed(2)} kg</strong>
                                    </td>
                                    <td>
                                      <span
                                        className="badge rounded-pill extra-small fw-bold bg-light border text-secondary"
                                      >
                                        {log.product_code || log.feed_type || 'Starter'}
                                      </span>
                                    </td>
                                    <td>
                                      {log.has_vitamin && log.vitamin_name && log.vitamin_name !== 'None' ? (
                                        <span
                                          className="badge rounded-pill extra-small fw-bold"
                                          style={{ backgroundColor: '#FFF5F2', color: '#FC563C', border: '1px solid #FECDD3' }}
                                        >
                                          +{log.vitamin_name}
                                        </span>
                                      ) : (
                                        <span className="text-muted extra-small">None</span>
                                      )}
                                    </td>
                                    <td className="extra-small text-muted">
                                      {log.recorded_by_name || 'Caretaker'}
                                    </td>
                                    <td className="pe-3 text-end">
                                      <div className="d-inline-flex align-items-center gap-1.5">
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-understated-view px-2.5 py-1 extra-small fw-bold d-inline-flex align-items-center gap-1 shadow-2xs"
                                          onClick={() => handleSelectSlot(log.feeding_time)}
                                          title="Edit this feeding log"
                                        >
                                          <FaEdit size={11} /> Edit
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-outline-danger px-2.5 py-1 extra-small fw-bold d-inline-flex align-items-center gap-1 shadow-2xs rounded-2"
                                          onClick={() => handleDeleteRecord(log)}
                                          title="Delete this feeding log"
                                        >
                                          <FaTrash size={11} /> Delete
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DUAL-MODE OCR WATER QUALITY MODAL */}
      <WaterQualityOcrModal
        isOpen={isOcrModalOpen}
        onClose={() => {
          setIsOcrModalOpen(false);
          setEditingWqRecord(null);
        }}
        assignedPonds={assignedPonds}
        initialPondId={selectedPondId}
        initialDate={ocrTargetDate || todayDateStr}
        initialRecord={editingWqRecord}
        caretakerName={user?.full_name || 'Caretaker'}
        caretakerId={user?.id}
        onSuccess={(record) => {
          if (selectedPondId) {
            fetchWaterQualityStatus(selectedPondId);
          }
        }}
      />

      {/* WATER QUALITY LOG HISTORY & BACKFILL MODAL */}
      <WaterQualityHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        pond={selectedPond}
        canEdit={true}
        onEditRecord={(record) => {
          setEditingWqRecord(record);
          setOcrTargetDate(record.record_date);
          setIsHistoryModalOpen(false);
          setIsOcrModalOpen(true);
        }}
        onAddRecord={(date) => {
          setEditingWqRecord(null);
          setOcrTargetDate(date || todayDateStr);
          setIsHistoryModalOpen(false);
          setIsOcrModalOpen(true);
        }}
      />

      {/* INSPECTION PHOTO PROOF MODAL */}
      {inspectProofModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(7, 23, 51, 0.85)', backdropFilter: 'blur(8px)', zIndex: 1070 }}
        >
          <div className="modal-dialog modal-dialog-centered scan-report-modal-dialog">
            <div className="modal-content border-0 rounded-4 overflow-hidden bg-white shadow-xl">
              <div
                className="p-3.5 px-4 text-white d-flex justify-content-between align-items-center"
                style={{ background: 'linear-gradient(135deg, #FC563C 0%, #E03E26 100%)' }}
              >
                <div className="d-flex align-items-center gap-2">
                  <FaEye style={{ color: '#FC563C' }} />
                  <h6 className="fw-bold mb-0 text-white">Water Quality Photo Proof</h6>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-light rounded-circle p-1.5 d-flex align-items-center justify-content-center"
                  style={{ width: 30, height: 30 }}
                  onClick={() => setInspectProofModal(null)}
                >
                  <FaTimes size={12} />
                </button>
              </div>

              <div className="modal-body p-3 text-center" style={{ background: '#0F172A' }}>
                <img
                  src={resolveImageUrl(inspectProofModal.image_path)}
                  alt="Inspection Proof"
                  className="img-fluid rounded-3"
                  style={{ maxHeight: 420, objectFit: 'contain', width: '100%' }}
                />
              </div>

              <div className="modal-footer p-3 bg-white border-top d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div className="extra-small text-muted">
                  <span><strong>Pond:</strong> {selectedPond?.pond_name}</span>
                  <span className="ms-3"><strong>Mode:</strong> {inspectProofModal.capture_mode === 'device_screen' ? 'LCD Meter Scan' : 'Logsheet Table'}</span>
                  <span className="ms-3"><strong>Date:</strong> {inspectProofModal.recorded_at || inspectProofModal.record_date}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-tri-navy px-3.5 py-1.5 extra-small shadow-xs"
                  onClick={() => setInspectProofModal(null)}
                >
                  Close Inspection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POND CULTURE CYCLE CALENDAR MODAL */}
      {showCycleCalendar && (
        <div
          className="modal fade show d-block"
          style={{ backgroundColor: 'rgba(7, 23, 51, 0.72)', zIndex: 1060 }}
          tabIndex="-1"
        >
          <div className="modal-dialog modal-dialog-centered modal-xl scan-report-modal-dialog">
            <div className="modal-content border-0 rounded-4 overflow-hidden shadow-2xl">
              <PondCycleCalendar
                pondId={selectedPond?.id}
                stockingDate={selectedPond?.stocking_date}
                selectedDate={recordDate || todayDateStr}
                pondName={selectedPond?.pond_name || 'My Pond'}
                records={todayLogs}
                onSelectDate={(dateStr) => {
                  setRecordDate(dateStr);
                  setShowCycleCalendar(false);
                  setShowFeedingModal(true);
                }}
                onBackToFeeding={() => {
                  setShowCycleCalendar(false);
                  setShowFeedingModal(true);
                }}
                onClose={() => setShowCycleCalendar(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
