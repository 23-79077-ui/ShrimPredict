import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaBell, FaCheck, FaCheckCircle, FaClipboardList, FaClock, FaExclamationCircle, FaLock, FaPlay, FaRedo, FaSpinner, FaTools, FaVolumeUp, FaWater } from 'react-icons/fa';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import api, { safeArray } from '../../services/api';
import { playFeedingAlarmSound, initAudioUnlock } from '../../utils/audioChime';
import Swal from 'sweetalert2';

const feedingSlots = ['6:00 AM', '9:00 AM', '12:00 PM', '3:00 PM', '6:00 PM'];
const slotHourMap = {
  '6:00 AM': 6,
  '9:00 AM': 9,
  '12:00 PM': 12,
  '3:00 PM': 15,
  '6:00 PM': 18,
};

function isFeedingSlotDueNow(slot, dateObj = new Date()) {
  const normalized = normalizeFeedingTime(slot);
  const slotHour = slotHourMap[normalized];
  if (slotHour === undefined) return false;
  return dateObj.getHours() >= slotHour;
}

function getLocalDateString(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function normalizeFeedingTime(value = '') {
  const time = String(value).toUpperCase().replace(/\s+/g, ' ').trim();
  if (time.includes('6:00 PM') || time.includes('6:00PM') || time.includes('6 PM') || time.startsWith('18:')) return '6:00 PM';
  if (time.includes('6:00 AM') || time.includes('6:00AM') || time.includes('6 AM') || time.startsWith('06:') || (time.startsWith('6:') && !time.includes('PM'))) return '6:00 AM';
  if (time.includes('9:00 AM') || time.includes('9:00AM') || time.includes('9 AM') || time.startsWith('09:') || time.startsWith('9:')) return '9:00 AM';
  if (time.includes('12:00 PM') || time.includes('12:00PM') || time.includes('12 PM') || time.startsWith('12:')) return '12:00 PM';
  if (time.includes('3:00 PM') || time.includes('3:00PM') || time.includes('3 PM') || time.startsWith('15:') || (time.startsWith('3:') && !time.includes('AM'))) return '3:00 PM';
  return time;
}

export default function MyTasksPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [ponds, setPonds] = useState([]);
  const [feedingRecords, setFeedingRecords] = useState([]);
  const [waterChecklist, setWaterChecklist] = useState([]);
  const [scanActions, setScanActions] = useState([]);
  const [pondsMissedInfo, setPondsMissedInfo] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionLoadError, setActionLoadError] = useState('');
  const [updatingActionId, setUpdatingActionId] = useState(null);
  const [selectedTaskPondFilter, setSelectedTaskPondFilter] = useState('all');

  const today = useMemo(() => getLocalDateString(), []);

  const loadTasks = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      setLoadError(t('myTasks.loadError', 'Unable to identify the caretaker account.'));
      return;
    }

    setLoading(true);
    setLoadError('');
    const [pondsResult, feedsResult, waterResult, actionsResult, missedResult] = await Promise.allSettled([
      api.get('/caretaker_ponds.php', { params: { user_id: user.id } }),
      api.get('/feeding_records.php', {
        params: { user_id: user.id, recorded_by_name: user.full_name || '' },
      }),
      api.get('/water_quality_records.php', { params: { caretaker_id: user.id } }),
      api.get('/shrimp_scan_actions.php', { params: { user_id: user.id } }),
      api.get('/feeding_records.php', { params: { action: 'check_missed_days' } }),
    ]);

    const errors = [];
    let assignedPonds = user.assigned_ponds || [];

    if (pondsResult.status === 'fulfilled' && pondsResult.value.data?.success) {
      assignedPonds = safeArray(pondsResult.value.data.ponds);
    } else {
      errors.push(t('myTasks.pondError', 'Could not load assigned ponds.'));
    }

    if (feedsResult.status === 'fulfilled' && Array.isArray(feedsResult.value.data)) {
      setFeedingRecords(feedsResult.value.data);
    } else {
      setFeedingRecords([]);
      errors.push(t('myTasks.feedingError', 'Could not load today’s feeding records.'));
    }

    if (waterResult.status === 'fulfilled' && waterResult.value.data?.success) {
      setWaterChecklist(safeArray(waterResult.value.data.checklist));
    } else {
      setWaterChecklist([]);
      errors.push(t('myTasks.waterError', 'Could not load water-quality checklist.'));
    }

    if (actionsResult.status === 'fulfilled' && actionsResult.value.data?.success) {
      const actions = safeArray(actionsResult.value.data.actions);
      setScanActions(actions.filter((action) => (
        action.status !== 'Done' || String(action.scan_date || '') === today
      )));
      setActionLoadError('');
    } else {
      setScanActions([]);
      setActionLoadError(t('myTasks.actionError', 'Could not load admin-assigned actions.'));
    }

    if (missedResult.status === 'fulfilled' && missedResult.value.data?.ponds_missed_info) {
      setPondsMissedInfo(missedResult.value.data.ponds_missed_info);
    }

    if (assignedPonds.length === 0 && user.pond_id) {
      assignedPonds = [{ id: user.pond_id, pond_name: t('myTasks.assignedPond', 'Assigned Pond') }];
    }
    setPonds(assignedPonds);
    setLoadError(errors.join(' '));
    setLoading(false);
  }, [t, user]);

  useEffect(() => {
    loadTasks();
    const handleUpdate = () => loadTasks();
    const refreshAssignedActions = async () => {
      if (!user?.id) return;
      try {
        const response = await api.get('/shrimp_scan_actions.php', { params: { user_id: user.id } });
        if (!response.data?.success) {
          throw new Error(response.data?.message || t('myTasks.actionError', 'Could not load admin-assigned actions.'));
        }
        const actions = safeArray(response.data.actions);
        setScanActions(actions.filter((action) => (
          action.status !== 'Done' || String(action.scan_date || '') === today
        )));
        setActionLoadError('');
      } catch (error) {
        console.error('Unable to refresh caretaker scan actions:', error);
        setActionLoadError(t('myTasks.actionError', 'Could not load admin-assigned actions.'));
      }
    };
    const actionRefreshInterval = window.setInterval(refreshAssignedActions, 15000);
    window.addEventListener('shrim-feed-updated', handleUpdate);
    window.addEventListener('shrim-water-quality-updated', handleUpdate);
    window.addEventListener('shrim-notification-updated', handleUpdate);
    return () => {
      window.clearInterval(actionRefreshInterval);
      window.removeEventListener('shrim-feed-updated', handleUpdate);
      window.removeEventListener('shrim-water-quality-updated', handleUpdate);
      window.removeEventListener('shrim-notification-updated', handleUpdate);
    };
  }, [loadTasks, t, today, user?.id]);

  // ── Feeding Alarm: plays alarm + shows prompt whenever a scheduled feeding slot is due & unlogged ──
  const alarmFiredRef = useRef(new Set()); // tracks "date-slot" keys already alerted
  const [dueAlarmSlot, setDueAlarmSlot] = useState(null);

  useEffect(() => {
    initAudioUnlock();
  }, []);

  useEffect(() => {
    const checkAlarm = () => {
      if (!ponds || ponds.length === 0) return;
      const now = new Date();
      const dateKey = getLocalDateString(now);
      const soundPref = localStorage.getItem('caretaker_sound_alerts');

      const activeRunningPonds = ponds.filter((p) => {
        const op = String(p.operational_status || '').toLowerCase().trim();
        const st = String(p.harvest_readiness_status || '').toLowerCase().trim();
        return !op.includes('harvest') && op !== 'resting' && st !== 'ready to harvest';
      });
      if (activeRunningPonds.length === 0) {
        setDueAlarmSlot(null);
        return;
      }

      // Check all slots whose scheduled time has arrived today
      const duePendingSlots = feedingSlots.filter((slot) => {
        if (!isFeedingSlotDueNow(slot, now)) return false;
        return activeRunningPonds.some((pond) => {
          const pondLogged = feedingRecords.some((r) => {
            const rDate = String(r.record_date || r.created_at || '').slice(0, 10);
            return rDate === dateKey
              && String(r.pond_id) === String(pond.id)
              && normalizeFeedingTime(r.feeding_time) === normalizeFeedingTime(slot);
          });
          return !pondLogged;
        });
      });

      if (duePendingSlots.length === 0) {
        setDueAlarmSlot(null);
        return;
      }

      const activeSlot = duePendingSlots[duePendingSlots.length - 1];
      setDueAlarmSlot(activeSlot);

      const alarmKey = `${dateKey}-${activeSlot}`;
      if (alarmFiredRef.current.has(alarmKey)) return;

      alarmFiredRef.current.add(alarmKey);
      if (soundPref !== 'OFF') {
        playFeedingAlarmSound();
      }

      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'warning',
        title: `${t('Feeding Due')}: ${activeSlot}`,
        text: t('myTasks.alarmPrompt', 'Scheduled feeding time has arrived and still needs to be logged.'),
        showConfirmButton: true,
        confirmButtonText: t('Go to Feeding'),
        confirmButtonColor: '#FC563C',
        showCloseButton: true,
        timer: 30000,
        timerProgressBar: true,
        customClass: { popup: 'shadow-lg rounded-4' },
      }).then((result) => {
        if (result.isConfirmed) {
          navigate('/caretaker/my-pond', {
            state: {
              feedingTask: {
                pondId: activeRunningPonds[0]?.id,
                slot: activeSlot,
                targetDate: null,
              },
            },
          });
        }
      });
    };

    checkAlarm();
    const interval = window.setInterval(checkAlarm, 30000);
    return () => window.clearInterval(interval);
  }, [feedingRecords, ponds, navigate]);
  // ─────────────────────────────────────────────────────────────────────────────

  const isPondHarvesting = (pond) => {
    if (!pond) return false;
    const op = String(pond.operational_status || '').toLowerCase().trim();
    return op === 'harvesting in progress' || op === 'harvesting' || op === 'harvest underway' || op === 'harvested';
  };

  const runningPonds = useMemo(() => ponds.filter((p) => !isPondHarvesting(p)), [ponds]);
  const harvestingPonds = useMemo(() => ponds.filter((p) => isPondHarvesting(p)), [ponds]);
  const allPondsHarvesting = ponds.length > 0 && runningPonds.length === 0;

  const tasks = useMemo(() => {
    const runningPondIds = new Set(runningPonds.map((pond) => String(pond.id)));
    const todaysFeeds = feedingRecords.filter((record) => {
      const recordDate = String(record.record_date || record.created_at || '').slice(0, 10);
      return recordDate === today && runningPondIds.has(String(record.pond_id));
    });
    const checklistItems = waterChecklist || [];
    const waterByPond = new Map(checklistItems.map((item) => [String(item.pond_id), item]));

    const waterTasks = runningPonds.map((pond) => {
      const checklistItem = waterByPond.get(String(pond.id));
      const isComplete = Boolean(checklistItem?.is_verified || checklistItem?.is_verified_today || checklistItem?.record);
      return {
        id: `water-${pond.id}`,
        type: 'water',
        pond,
        isComplete,
        route: '/caretaker/dashboard',
        title: t('myTasks.waterTitle', 'Complete the water-quality check'),
        detail: t('myTasks.waterDetail', 'Verify dissolved oxygen, temperature, pH, and salinity.'),
      };
    });

    const feedTasks = runningPonds.flatMap((pond) => {
      const pondMissed = pondsMissedInfo[pond.id] || pondsMissedInfo[String(pond.id)];
      const hasMissed = Boolean(pondMissed?.has_missed_days && pondMissed?.first_missed_date);
      const activeDate = hasMissed ? pondMissed.first_missed_date : today;

      const activeFeeds = feedingRecords.filter(
        (record) => String(record.pond_id) === String(pond.id) &&
          String(record.record_date || record.created_at || '').slice(0, 10) === activeDate
      );
      const loggedSlots = new Set(activeFeeds.map((record) => normalizeFeedingTime(record.feeding_time)));

      // If hasMissed: caretaker must catch up on activeDate.
      // Farm protocol establishes that the caretaker completes all 5 cycles in a single session.
      // Only ONE task card is displayed for this pond for the earliest missed day.
      if (hasMissed) {
        const nextSlot = feedingSlots.find((t) => !loggedSlots.has(normalizeFeedingTime(t))) || '6:00 AM';
        return [{
          id: `feed-${pond.id}-${activeDate}`,
          type: 'feeding',
          pond,
          slot: nextSlot,
          isComplete: false,
          isLocked: false,
          isCatchUp: true,
          missedDate: activeDate,
          completedSlotsCount: loggedSlots.size,
          totalSlotsCount: feedingSlots.length,
          route: '/caretaker/my-pond',
          title: `Log scheduled feeding (Catch Up: ${activeDate})`,
          detail: `Missed feeding on ${activeDate} (${pondMissed.total_missed_count} missed days total). All 5 cycles must be logged sequentially (${loggedSlots.size} of 5 completed).`,
        }];
      }

      // Fresh routine logs for today (all past missed days caught up):
      // Only ONE active feeding task per pond is shown at a time.
      // Once 6:00 AM is logged, it is replaced by 9:00 AM, then 12:00 PM, 3:00 PM, 6:00 PM.
      const nextSlot = feedingSlots.find((t) => !loggedSlots.has(normalizeFeedingTime(t)));
      if (nextSlot) {
        const isDue = isFeedingSlotDueNow(nextSlot);
        return [{
          id: `feed-${pond.id}-${activeDate}-${nextSlot}`,
          type: 'feeding',
          pond,
          slot: nextSlot,
          isDue,
          isComplete: false,
          isLocked: false,
          isCatchUp: false,
          missedDate: null,
          completedSlotsCount: loggedSlots.size,
          totalSlotsCount: feedingSlots.length,
          route: '/caretaker/my-pond',
          title: isDue
            ? t('myTasks.feedDueTitle', `Feeding Due Now (${nextSlot})`)
            : t('myTasks.feedTitle', 'Log the scheduled feeding'),
          detail: `${t('myTasks.feedDesc', 'Verify ration and record feed tray consumption.')} (${loggedSlots.size} of 5 completed)`,
        }];
      }

      // All 5 feeding slots logged for today!
      return [{
        id: `feed-${pond.id}-${activeDate}-done`,
        type: 'feeding',
        pond,
        slot: 'All sessions recorded',
        isComplete: true,
        isLocked: false,
        isCatchUp: false,
        missedDate: null,
        completedSlotsCount: 5,
        totalSlotsCount: 5,
        route: '/caretaker/my-pond',
        title: t('myTasks.feedCompletedTitle', 'Daily feedings complete'),
        detail: `${pond.pond_name || `Pond #${pond.id}`}: All 5 scheduled feeding sessions for today are verified.`,
      }];
    });

    const adminActionTasks = scanActions.map((action) => ({
      id: `admin-action-${action.id}`,
      type: 'admin-action',
      action,
      pond: { id: action.pond_name, pond_name: action.pond_name },
      isComplete: action.status === 'Done',
      title: t('myTasks.adminActionTitle', 'Complete the admin-assigned action'),
      detail: action.decision,
    }));

    return [...adminActionTasks, ...waterTasks, ...feedTasks];
  }, [feedingRecords, runningPonds, scanActions, t, today, waterChecklist, pondsMissedInfo]);

  const filteredTasks = useMemo(() => {
    if (selectedTaskPondFilter === 'all') return tasks;
    const filterVal = String(selectedTaskPondFilter).trim().toLowerCase();
    const targetPond = ponds.find(
      (p) => String(p.id).trim().toLowerCase() === filterVal || String(p.pond_name || '').trim().toLowerCase() === filterVal
    );
    const targetId = targetPond ? String(targetPond.id).trim().toLowerCase() : filterVal;
    const targetName = targetPond ? String(targetPond.pond_name || '').trim().toLowerCase() : filterVal;

    return tasks.filter((task) => {
      const taskPondId = String(task.pond?.id ?? '').trim().toLowerCase();
      const taskPondName = String(task.pond?.pond_name ?? task.pond?.name ?? '').trim().toLowerCase();
      return (
        taskPondId === targetId ||
        taskPondName === targetName ||
        taskPondId === targetName ||
        taskPondName === targetId
      );
    });
  }, [tasks, selectedTaskPondFilter, ponds]);

  const selectedTaskPondObj = ponds.find(
    (p) => String(p.id) === String(selectedTaskPondFilter) || String(p.pond_name || '').toLowerCase() === String(selectedTaskPondFilter).toLowerCase()
  );
  const isSelectedPondHarvesting = Boolean(selectedTaskPondObj && isPondHarvesting(selectedTaskPondObj));

  const completedCount = filteredTasks.filter((task) => task.isComplete).length;
  const allComplete = filteredTasks.length > 0 && completedCount === filteredTasks.length;
  const firstIncompleteIndex = filteredTasks.findIndex((task) => !task.isComplete);

  const updateAdminAction = async (task, status) => {
    setUpdatingActionId(task.action.id);
    try {
      const response = await api.post('/shrimp_scan_actions.php', {
        action: 'update_status',
        id: task.action.id,
        user_id: user.id,
        status,
      });
      if (!response.data?.success) {
        throw new Error(response.data?.message || t('myTasks.actionUpdateError', 'Unable to update this action.'));
      }
      window.dispatchEvent(new Event('shrim-notification-updated'));
      Swal.fire({
        icon: 'success',
        title: status === 'Done'
          ? t('myTasks.actionDone', 'Action marked done')
          : t('myTasks.actionInProgress', 'Action marked in progress'),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire({
        icon: 'error',
        title: t('myTasks.actionUpdateError', 'Unable to update this action.'),
        text: error?.response?.data?.message || error.message,
      });
    } finally {
      setUpdatingActionId(null);
    }
  };

  return (
    <main className="container-fluid px-3 px-lg-4 py-3 caretaker-dashboard-hub">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <div className="d-flex align-items-center gap-2 mb-1">
            <FaClipboardList style={{ color: '#FC563C' }} />
            <h3 className="fw-extrabold text-dark mb-0">{t('myTasks.title', 'My Tasks')}</h3>
          </div>
          <p className="text-muted small mb-0">
            {t('myTasks.subtitle', 'Follow the checklist in order. Completion updates from your saved pond records.')}
          </p>
        </div>
        <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2" onClick={loadTasks} disabled={loading}>
          {loading ? <FaSpinner className="fa-spin" /> : <FaRedo />}
          {t('myTasks.refresh', 'Refresh tasks')}
        </button>
      </div>

      {loadError && (
        <div className="alert alert-warning d-flex align-items-start gap-2" role="alert">
          <FaExclamationCircle className="mt-1 flex-shrink-0" />
          <div>{loadError} {t('myTasks.refreshHint', 'Some task statuses may be incomplete until the data loads successfully.')}</div>
        </div>
      )}
      {actionLoadError && (
        <div className="alert alert-warning d-flex align-items-start gap-2" role="alert">
          <FaExclamationCircle className="mt-1 flex-shrink-0" />
          <div>{actionLoadError} {t('myTasks.refreshHint', 'Some task statuses may be incomplete until the data loads successfully.')}</div>
        </div>
      )}

      {dueAlarmSlot && (
        <div
          className="alert d-flex flex-wrap align-items-center justify-content-between gap-2 rounded-4 border-2 mb-4 shadow-sm"
          role="alert"
          style={{ backgroundColor: '#FFF5F2', borderColor: '#FC563C', color: '#9A3412' }}
        >
          <div className="d-flex align-items-center gap-2.5">
            <span
              className="rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: 34, height: 34, backgroundColor: '#FC563C', color: '#FFFFFF' }}
            >
              <FaBell size={14} />
            </span>
            <div>
              <strong className="d-block" style={{ fontSize: '0.92rem' }}>
                {t('Feeding Alarm')} — {dueAlarmSlot} ({t('Due')})
              </strong>
              <span className="extra-small text-secondary">
                {t('myTasks.alarmPrompt', 'Scheduled feeding time has arrived and still needs to be logged.')}
              </span>
            </div>
          </div>
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn btn-sm btn-outline-danger rounded-pill px-3 fw-bold d-inline-flex align-items-center gap-1"
              onClick={() => playFeedingAlarmSound()}
            >
              <FaVolumeUp size={12} /> {t('myTasks.soundAlarm', 'Sound Alarm')}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-tri-orange rounded-pill px-3 fw-bold"
              onClick={() => navigate('/caretaker/my-pond', { state: { feedingTask: { slot: dueAlarmSlot } } })}
            >
              {t('myTasks.logFeedingNow', 'Log Feeding Now')}
            </button>
          </div>
        </div>
      )}

      <section className="caretaker-tasks-card border rounded-4 p-3 p-md-4 mb-4 shadow-sm">
        {/* Pond Filter Pills (shown if multiple ponds assigned) */}
        {ponds.length > 1 && (
          <div className="chart-range-pill-container p-2 rounded-3 mb-3 d-flex align-items-center gap-1.5 flex-wrap border">
            <span className="extra-small fw-bold text-uppercase d-flex align-items-center gap-1 ps-2 text-secondary">
              <FaWater /> {t('common.pond', 'Pond')}:
            </span>
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3 py-1 extra-small fw-bold transition-all d-inline-flex align-items-center gap-1.5 ${selectedTaskPondFilter === 'all' ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'
                }`}
              onClick={() => setSelectedTaskPondFilter('all')}
            >
              {selectedTaskPondFilter === 'all' && <FaCheck size={9} />}
              {t('common.allPonds', 'All Ponds')}
            </button>
            {ponds.map((pond) => {
              const pId = String(pond.id);
              const pName = pond.pond_name || pond.name || `Pond ${pond.id}`;
              const isSelected = String(selectedTaskPondFilter) === pId;
              return (
                <button
                  key={pond.id || pName}
                  type="button"
                  className={`btn btn-sm rounded-pill px-3 py-1 extra-small fw-bold transition-all d-inline-flex align-items-center gap-1.5 ${isSelected ? 'btn-chart-range-active shadow-xs' : 'btn-chart-range-inactive'
                    }`}
                  onClick={() => setSelectedTaskPondFilter(pId)}
                >
                  {isSelected && <FaCheck size={9} />}
                  {pName}
                </button>
              );
            })}
          </div>
        )}

        <div className="d-flex justify-content-between align-items-center mb-2">
          <div>
            <h5 className="fw-bold text-dark mb-1">{t('myTasks.progress', 'Today’s progress')}</h5>
            <p className="small text-muted mb-0">
              {allPondsHarvesting || isSelectedPondHarvesting
                ? 'Harvesting in Progress (Tasks Suspended)'
                : allComplete
                  ? t('myTasks.allComplete', 'All listed tasks are complete. Great work!')
                  : filteredTasks.length === 0
                    ? 'No active tasks for this pond today.'
                    : t('myTasks.progressCount', '{done} of {total} tasks complete')
                      .replace('{done}', String(completedCount))
                      .replace('{total}', String(filteredTasks.length))}
            </p>
          </div>
          <span className={`badge rounded-pill px-3 py-2 ${(allPondsHarvesting || isSelectedPondHarvesting) ? 'bg-warning text-dark' : allComplete ? 'bg-success' : 'bg-light text-dark border'}`}>
            {(allPondsHarvesting || isSelectedPondHarvesting) ? 'Harvest' : filteredTasks.length ? `${Math.round((completedCount / filteredTasks.length) * 100)}%` : '0%'}
          </span>
        </div>
        <div className="progress" role="progressbar" aria-valuenow={completedCount} aria-valuemin="0" aria-valuemax={filteredTasks.length || 1} style={{ height: 9 }}>
          <div
            className="progress-bar"
            style={{
              width: `${(allPondsHarvesting || isSelectedPondHarvesting) ? 100 : filteredTasks.length ? (completedCount / filteredTasks.length) * 100 : 0}%`,
              backgroundColor: (allPondsHarvesting || isSelectedPondHarvesting) ? '#D97706' : '#FC563C'
            }}
          />
        </div>
      </section>

      {loading ? (
        <div className="text-center text-muted py-5">
          <FaSpinner className="fa-spin me-2" />{t('myTasks.loading', 'Loading your tasks…')}
        </div>
      ) : ponds.length === 0 && tasks.length === 0 ? (
        <div className="caretaker-tasks-card border rounded-4 text-center p-5">
          <FaWater className="fs-2 mb-3" style={{ color: '#94A3B8' }} />
          <h5 className="fw-bold">{t('myTasks.noPondsTitle', 'No ponds assigned')}</h5>
          <p className="text-muted mb-0">{t('myTasks.noPonds', 'Ask your farm administrator to assign a pond to your caretaker account.')}</p>
        </div>
      ) : allPondsHarvesting && tasks.length === 0 ? (
        <div
          className="caretaker-tasks-card border rounded-4 text-center p-4 p-md-5 mb-4 shadow-sm"
          style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}
        >
          <div
            className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-3 shadow-xs"
            style={{ width: 56, height: 56, backgroundColor: '#FEF3C7', color: '#D97706', fontSize: '1.6rem' }}
          >
            🌾
          </div>
          <h4 className="fw-extrabold text-dark mb-1">
            {harvestingPonds.map((p) => p.pond_name).join(', ')} — Harvest Underway
          </h4>
          <span className="badge rounded-pill fw-bold mb-3 px-3 py-1.5" style={{ backgroundColor: '#FDE68A', color: '#78350F', fontSize: '0.8rem' }}>
            Pre-Harvest Protocol Active • Daily Feeding Suspended
          </span>
          <p className="text-secondary mb-4 mx-auto" style={{ maxWidth: 440, lineHeight: 1.6 }}>
            Routine 5-slot feeding schedules and daily check tasks are suspended for this pond. Gut evacuation and harvest netting operations are underway. Please monitor pond drainage and await restocking or new pond assignment from Farm Administration.
          </p>
          <div className="d-flex justify-content-center gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-warning fw-bold px-4 py-2 text-dark shadow-xs"
              onClick={() => navigate('/caretaker/my-pond')}
            >
              View Harvest Status in My Pond →
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary px-3 py-2 fw-semibold"
              onClick={() => navigate('/caretaker/reports')}
            >
              Submit Report
            </button>
          </div>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3 mb-4 pb-3">
          {harvestingPonds.length > 0 && !allPondsHarvesting && selectedTaskPondFilter === 'all' && (
            <div className="alert alert-warning d-flex align-items-center justify-content-between p-3 rounded-3 mb-0">
              <div className="d-flex align-items-center gap-2">
                <span>🌾</span>
                <span>
                  <strong>{harvestingPonds.map((p) => p.pond_name).join(', ')}</strong> is in harvest (routine feeding paused). Showing active tasks for running ponds.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-link p-0 fw-bold text-decoration-none"
                style={{ color: '#B45309' }}
                onClick={() => navigate('/caretaker/my-pond')}
              >
                View Harvest →
              </button>
            </div>
          )}
          {isSelectedPondHarvesting ? (
            <div
              className="caretaker-tasks-card border rounded-4 text-center p-4 p-md-5 shadow-sm"
              style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}
            >
              <div
                className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-3 shadow-xs"
                style={{ width: 48, height: 48, backgroundColor: '#FEF3C7', color: '#D97706', fontSize: '1.4rem' }}
              >
                🌾
              </div>
              <h5 className="fw-extrabold text-dark mb-1">
                {selectedTaskPondObj?.pond_name || 'Selected Pond'} — Harvest Underway
              </h5>
              <span className="badge rounded-pill fw-bold mb-2.5 px-3 py-1" style={{ backgroundColor: '#FDE68A', color: '#78350F', fontSize: '0.75rem' }}>
                Pre-Harvest Protocol Active • Daily Feeding Suspended
              </span>
              <p className="text-secondary mb-3 mx-auto extra-small" style={{ maxWidth: 440, lineHeight: 1.6 }}>
                Routine 5-slot feeding schedules and daily check tasks are suspended for this pond. Gut evacuation and harvest netting operations are underway.
              </p>
              <button
                type="button"
                className="btn btn-warning btn-sm fw-bold px-3 py-2 text-dark shadow-xs"
                onClick={() => navigate('/caretaker/my-pond')}
              >
                View Harvest Status in My Pond →
              </button>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="caretaker-tasks-card border rounded-4 text-center p-5 text-muted shadow-sm">
              <FaCheckCircle className="fs-2 mb-2 text-success opacity-75" />
              <h5 className="fw-bold text-dark mb-1">No active tasks</h5>
              <p className="text-muted extra-small mb-0">
                No tasks found for {selectedTaskPondObj?.pond_name || 'the selected pond'} today.
              </p>
            </div>
          ) : (
            filteredTasks.map((task, index) => {
              const isNext = index === firstIncompleteIndex;
              return (
                <article
                  key={task.id}
                  className={`caretaker-task-article border rounded-4 p-3 p-md-4 shadow-sm ${isNext ? 'border-2' : ''}`}
                  style={isNext ? { borderColor: '#FC563C' } : undefined}
                >
                  <div className="d-flex align-items-start gap-3">
                    <div
                      className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                      style={{
                        width: 38,
                        height: 38,
                        backgroundColor: task.isComplete ? '#DCFCE7' : isNext ? '#FFF1ED' : '#F1F5F9',
                        color: task.isComplete ? '#15803D' : isNext ? '#FC563C' : '#64748B',
                      }}
                      aria-label={task.isComplete ? t('myTasks.completed', 'Completed') : t('myTasks.notCompleted', 'Not completed')}
                    >
                      {task.isComplete ? <FaCheck /> : task.type === 'admin-action' ? <FaTools /> : task.type === 'water' ? <FaWater /> : <FaClock />}
                    </div>
                    <div className="flex-grow-1 min-w-0">
                      <div className="d-flex align-items-start justify-content-between gap-2 mb-1">
                        <h6 className="fw-bold mb-0 text-break" style={{ fontSize: '0.92rem', lineHeight: 1.35 }}>{task.title}</h6>
                        <div className="d-flex align-items-center gap-1.5 flex-shrink-0">
                          {task.isDue && !task.isComplete && (
                            <span className="badge rounded-pill extra-small fw-bold px-2 py-0.5 bg-danger text-white d-inline-flex align-items-center gap-1">
                              <FaBell size={9} /> {t('myTasks.dueNow', 'DUE NOW')}
                            </span>
                          )}
                          {isNext && <span className="badge rounded-pill extra-small fw-bold px-2 py-0.5" style={{ backgroundColor: '#FFF1ED', color: '#C2410C' }}>{t('myTasks.next', 'NEXT')}</span>}
                          {task.type === 'admin-action' ? (
                            <span className={`badge rounded-pill extra-small fw-bold px-2 py-0.5 ${task.action.status === 'Done'
                              ? 'bg-success-subtle text-success'
                              : task.action.status === 'In Progress'
                                ? 'bg-primary-subtle text-primary'
                                : 'bg-warning-subtle text-warning-emphasis'
                              }`}>
                              {t(task.action.status)}
                            </span>
                          ) : task.isComplete && <span className="badge rounded-pill extra-small fw-bold px-2 py-0.5 bg-success-subtle text-success">{t('myTasks.done', 'Done')}</span>}
                        </div>
                      </div>
                      <div className="small fw-semibold mb-1" style={{ color: '#FC563C' }}>
                        {task.type === 'admin-action' && `${t('myTasks.adminDecision', 'Admin decision')} · `}
                        {task.pond.pond_name || task.pond.name || `${t('myTasks.pond', 'Pond')} #${task.pond.id}`}
                        {task.slot ? ` · ${task.slot}` : ''}
                        {task.isCatchUp && (
                          <span
                            className="badge rounded-pill extra-small ms-1.5 fw-bold"
                            style={{ backgroundColor: '#FEE2E2', color: '#DC2626', border: '1px solid #FCA5A5' }}
                          >
                            Catch-Up ({task.missedDate})
                          </span>
                        )}
                      </div>
                      <p className="small text-muted mb-0">{task.detail}</p>
                    </div>
                    {task.type === 'admin-action' ? (
                      <div className="d-flex flex-column flex-sm-row gap-2 flex-shrink-0">
                        {task.action.status !== 'In Progress' && !task.isComplete && (
                          <button
                            type="button"
                            className={isNext ? 'btn btn-tri-orange btn-sm fw-bold text-nowrap' : 'btn btn-outline-primary btn-sm fw-semibold text-nowrap'}
                            disabled={updatingActionId === task.action.id}
                            onClick={() => updateAdminAction(task, 'In Progress')}
                          >
                            {updatingActionId === task.action.id ? <FaSpinner className="fa-spin me-1" /> : <FaPlay className="me-1" />}
                            {t('myTasks.doingNow', 'Doing now')}
                          </button>
                        )}
                        {!task.isComplete && (
                          <button
                            type="button"
                            className="btn btn-success btn-sm fw-bold text-nowrap"
                            disabled={updatingActionId === task.action.id}
                            onClick={() => updateAdminAction(task, 'Done')}
                          >
                            {updatingActionId === task.action.id
                              ? <FaSpinner className="fa-spin me-1" />
                              : <FaCheckCircle className="me-1" />}
                            {t('myTasks.markDone', 'Mark done')}
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={
                          task.isComplete
                            ? 'btn btn-outline-secondary btn-sm fw-semibold text-nowrap'
                            : task.isLocked
                              ? 'btn btn-danger btn-sm fw-bold text-nowrap shadow-xs'
                              : isNext
                                ? 'btn btn-tri-orange btn-sm fw-bold text-nowrap'
                                : 'btn btn-outline-secondary btn-sm fw-semibold text-nowrap'
                        }
                        onClick={() => {
                          if (task.type === 'feeding' && !task.isComplete) {
                            navigate('/caretaker/my-pond', {
                              state: {
                                feedingTask: {
                                  pondId: task.pond.id,
                                  slot: task.slot,
                                  targetDate: task.missedDate,
                                },
                              },
                            });
                            return;
                          }
                          navigate(task.type === 'feeding' ? '/caretaker/feeding-history' : task.route);
                        }}
                      >
                        {task.isComplete
                          ? t('myTasks.view', 'View')
                          : task.isLocked
                            ? (
                              <>
                                <FaLock className="me-1" size={10} /> Catch Up
                              </>
                            )
                            : t('myTasks.proceed', 'Proceed')}
                      </button>
                    )}
                  </div>
                </article>
              );
            }))}
        </div>
      )}
    </main>
  );
}
