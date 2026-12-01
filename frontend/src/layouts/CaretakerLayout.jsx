import { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import {
  FaSignOutAlt,
  FaClock,
  FaCheckDouble,
  FaSun,
  FaMoon,
  FaBell,
  FaBars,
  FaTimes,
  FaShieldAlt,
  FaCog,
  FaSlidersH,
  FaChevronLeft,
  FaChevronRight
} from 'react-icons/fa';
import { getEffectiveTheme, getThemePreference, setManualTheme, resetThemeToAuto } from '../utils/theme';
import { useLanguage } from '../context/LanguageContext';
import LanguageToggle from '../components/LanguageToggle';
import CaretakerAssistantChatHead from '../components/CaretakerAssistantChatHead';
import { playNotificationSound, playFeedingAlarmSound, unlockAudio, initAudioUnlock } from '../utils/audioChime';
import { CHIME_DATA_URI } from '../utils/chimeBase64';

// Minimalist vector icons for the Floating Top Dock Tabs
const dockIcons = {
  dashboard: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="9" rx="2" />
      <rect x="14" y="3" width="7" height="5" rx="2" />
      <rect x="14" y="12" width="7" height="9" rx="2" />
      <rect x="3" y="16" width="7" height="5" rx="2" />
    </svg>
  ),
  myPond: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12h20" />
      <path d="M2 17c3 0 4-1 6-1s3 1 6 1 3-1 6-1" />
      <path d="M12 4a3 3 0 0 0-3 3c0 2 3 5 3 5s3-3 3-5a3 3 0 0 0-3-3z" />
    </svg>
  ),
  diseaseScan: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <circle cx="12" cy="11" r="3" />
    </svg>
  ),
  feedingHistory: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </svg>
  ),
  reports: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
    </svg>
  ),
  notifications: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  ),
  settings: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
};

// Navigation Links for the Floating Top Dock
const dockLinks = [
  { to: '/caretaker/dashboard', key: 'nav.dashboard', label: 'Dashboard', icon: dockIcons.dashboard },
  { to: '/caretaker/my-pond', key: 'nav.myPond', label: 'My Pond', icon: dockIcons.myPond },
  { to: '/caretaker/disease-scan', key: 'nav.diseaseScan', label: 'Disease Scan', icon: dockIcons.diseaseScan },
  { to: '/caretaker/feeding-history', key: 'nav.feedingHistory', label: 'Feeding History', icon: dockIcons.feedingHistory },
  { to: '/caretaker/reports', key: 'nav.issueReports', label: 'Issue Reports', icon: dockIcons.reports },
  { to: '/caretaker/notifications', key: 'nav.notifications', label: 'Notifications', icon: dockIcons.notifications },
  { to: '/caretaker/settings', key: 'nav.settings', label: 'Settings', icon: dockIcons.settings },
];

export default function CaretakerLayout() {
  const { logout, user } = useAuth();
  const { t, isFilipino } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [theme, setTheme] = useState(() => getEffectiveTheme());
  const [themePreference, setThemePreference] = useState(() => getThemePreference());
  const isAuto = themePreference === 'auto';
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState([]);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);
  const [activeLiveAlert, setActiveLiveAlert] = useState(null);
  const [isAlertDismissing, setIsAlertDismissing] = useState(false);

  const bellRef = useRef(null);
  const userRef = useRef(null);
  const navRowRef = useRef(null);
  const dismissedAlertIdsRef = useRef(new Set());
  const chimedAlertIdsRef = useRef(new Set());
  const dismissTimerRef = useRef(null);

  // Category Dock Horizontal Swipe State
  const [navScroll, setNavScroll] = useState({
    scrollLeft: 0,
    maxScroll: 0,
    hasOverflow: false,
    percent: 0,
    canScrollLeft: false,
    canScrollRight: false
  });

  const updateNavScroll = () => {
    const el = navRowRef.current;
    if (!el) return;
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    const hasOverflow = max > 10;
    const current = el.scrollLeft;
    const percent = max > 0 ? Math.min(100, Math.max(0, Math.round((current / max) * 100))) : 0;
    setNavScroll({
      scrollLeft: current,
      maxScroll: max,
      hasOverflow,
      percent,
      canScrollLeft: current > 6,
      canScrollRight: current < max - 6
    });
  };

  useEffect(() => {
    updateNavScroll();
    const el = navRowRef.current;
    if (el) {
      el.addEventListener('scroll', updateNavScroll, { passive: true });
    }
    window.addEventListener('resize', updateNavScroll);
    return () => {
      if (el) el.removeEventListener('scroll', updateNavScroll);
      window.removeEventListener('resize', updateNavScroll);
    };
  }, []);

  useEffect(() => {
    // When location changes, scroll active dock pill into view if needed
    const el = navRowRef.current;
    if (!el) return;
    const activePill = el.querySelector('.dock-nav-pill.active');
    if (activePill) {
      activePill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
    setTimeout(updateNavScroll, 300);
  }, [location.pathname]);

  const handleNavScrollNudge = (direction) => {
    const el = navRowRef.current;
    if (!el) return;
    const offset = direction === 'left' ? -150 : 150;
    el.scrollBy({ left: offset, behavior: 'smooth' });
  };

  // Real-Time System Clock Timer State
  const [currentTime, setCurrentTime] = useState(new Date());

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setManualTheme(nextTheme);
  };

  const handleResetToAuto = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    resetThemeToAuto();
  };

  useEffect(() => {
    const handleThemeEvent = (e) => {
      if (e.detail?.theme) setTheme(e.detail.theme);
      if (e.detail?.preference !== undefined) setThemePreference(e.detail.preference);
    };
    window.addEventListener('shrim-theme-changed', handleThemeEvent);
    return () => window.removeEventListener('shrim-theme-changed', handleThemeEvent);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedDate = currentTime.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  const clockDigits = currentTime.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const handleDismissAlert = (alertId) => {
    if (alertId) dismissedAlertIdsRef.current.add(alertId);
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    setIsAlertDismissing(true);
    setTimeout(() => {
      setActiveLiveAlert(null);
      setIsAlertDismissing(false);
    }, 320);
  };

  const fetchUnreadNotifications = async () => {
    if (!user?.id) return;
    try {
      const res = await api.get(`/notifications.php?user_id=${user.id}&status=active`);
      if (res.data?.success) {
        const notifs = Array.isArray(res.data.notifications) ? res.data.notifications : [];
        setUnreadCount(res.data.counts?.unread || 0);
        setRecentNotifs(notifs.slice(0, 6));

        // Find unread notifications that haven't been dismissed by the caretaker in this session
        const unreadAlerts = notifs.filter((n) => !n.is_read && !dismissedAlertIdsRef.current.has(n.id));

        if (unreadAlerts.length > 0) {
          const newest = unreadAlerts[0];

          // Trigger live notification chime immediately on the first time this alert ID is detected
          if (!chimedAlertIdsRef.current.has(newest.id)) {
            chimedAlertIdsRef.current.add(newest.id);
            const soundPref = localStorage.getItem('caretaker_sound_alerts');
            if (soundPref !== 'OFF') {
              playNotificationSound();
            }
          }

          // Pop up the smooth live alert toast
          setActiveLiveAlert(newest);
          setIsAlertDismissing(false);

          if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
          dismissTimerRef.current = setTimeout(() => {
            handleDismissAlert(newest.id);
          }, 15000);
        }
      }
    } catch (e) {
      // Silently catch fetch errors
    }
  };

  useEffect(() => {
    initAudioUnlock();
  }, []);

  useEffect(() => {
    fetchUnreadNotifications();
    const interval = setInterval(fetchUnreadNotifications, 3000); // 3-second live polling
    const handleUpdate = () => fetchUnreadNotifications();

    window.addEventListener('shrim-feed-updated', handleUpdate);
    window.addEventListener('shrim-notification-updated', handleUpdate);
    window.addEventListener('shrim-water-quality-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    const handleCustomLiveAlert = (e) => {
      if (e?.detail) {
        setActiveLiveAlert({
          id: 'custom-' + Date.now(),
          title: e.detail.title || 'Report Submitted',
          tag: e.detail.tag || 'Dispatched to Admin',
          action_type: e.detail.action_type || 'report_submitted',
          pond_name: e.detail.pond_name || '',
          slot: e.detail.slot || '',
        });
        setIsAlertDismissing(false);
        playNotificationSound();
        if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = setTimeout(() => {
          handleDismissAlert();
        }, 10000);
      }
    };
    window.addEventListener('shrim-show-live-alert', handleCustomLiveAlert);

    return () => {
      clearInterval(interval);
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      window.removeEventListener('shrim-feed-updated', handleUpdate);
      window.removeEventListener('shrim-notification-updated', handleUpdate);
      window.removeEventListener('shrim-water-quality-updated', handleUpdate);
      window.removeEventListener('shrim-show-live-alert', handleCustomLiveAlert);
      window.removeEventListener('storage', handleUpdate);
    };
  }, [user?.id]);

  // Ring / chime for Caretaker when a scheduled feeding task slot becomes due and unlogged
  useEffect(() => {
    if (!user?.id) return;

    const FEEDING_SCHEDULE = [
      { slot: '6:00 AM', hour: 6 },
      { slot: '9:00 AM', hour: 9 },
      { slot: '12:00 PM', hour: 12 },
      { slot: '3:00 PM', hour: 15 },
      { slot: '6:00 PM', hour: 18 },
    ];

    const normSlot = (val) => String(val || '').trim().toUpperCase().replace(/\s+/g, ' ');

    const checkDueFeedingTaskChime = async () => {
      try {
        const now = new Date();
        const nowHour = now.getHours();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        // Find all scheduled slots whose due time has arrived today
        const dueSlots = FEEDING_SCHEDULE.filter((s) => nowHour >= s.hour);
        if (dueSlots.length === 0) return;

        const [pondsRes, feedRes] = await Promise.all([
          api.get('/caretaker_ponds.php', { params: { user_id: user.id } }).catch(() => api.get('/ponds.php')),
          api.get('/feeding_records.php', {
            params: { user_id: user.id, recorded_by_name: user.full_name || '' },
          }),
        ]);

        const pondsList = Array.isArray(pondsRes.data?.ponds) ? pondsRes.data.ponds : [];
        const recordsList = Array.isArray(feedRes.data)
          ? feedRes.data
          : (Array.isArray(feedRes.data?.records) ? feedRes.data.records : []);

        const caretakerName = String(user?.full_name || user?.username || '').trim().toLowerCase();
        const myActivePonds = pondsList.filter((p) => {
          const op = String(p.operational_status || '').toLowerCase();
          const st = String(p.harvest_readiness_status || '').toLowerCase();
          if (op.includes('harvest') || op === 'resting' || st === 'ready to harvest') return false;
          if (!caretakerName || pondsRes.data?.ponds?.length) return true;
          const assigned = String(p.assigned_caretaker_name || '').trim().toLowerCase();
          return !assigned || assigned === caretakerName;
        });

        if (myActivePonds.length === 0) return;

        // Check earliest currently due slot today that still has unlogged ponds
        let activeDueSlot = null;
        let pondsNeedingFeed = [];
        for (const candidate of dueSlots) {
          const pending = myActivePonds.filter((pond) => {
            const loggedToday = new Set(
              recordsList
                .filter((r) => String(r.pond_id) === String(pond.id) && String(r.record_date || r.created_at || '').slice(0, 10) === todayStr)
                .map((r) => normSlot(r.feeding_time))
            );
            return !loggedToday.has(normSlot(candidate.slot));
          });
          if (pending.length > 0) {
            activeDueSlot = candidate;
            pondsNeedingFeed = pending;
          }
        }

        if (!activeDueSlot || pondsNeedingFeed.length === 0) return;

        const chimeKey = `shrim_feeding_task_chimed_${user.id}_${todayStr}_${activeDueSlot.slot}`;
        if (localStorage.getItem(chimeKey)) return;
        localStorage.setItem(chimeKey, '1');

        const soundPref = localStorage.getItem('caretaker_sound_alerts');
        if (soundPref !== 'OFF') {
          playFeedingAlarmSound();
        }

        const pondNames = pondsNeedingFeed.map((p) => p.pond_name || `Pond #${p.id}`).slice(0, 3).join(', ');
        window.dispatchEvent(new CustomEvent('shrim-show-live-alert', {
          detail: {
            title: `Feeding Alarm: ${activeDueSlot.slot} Due`,
            tag: `Pending: ${pondNames}`,
            action_type: 'feeding_reminder',
            pond_name: pondNames,
            slot: activeDueSlot.slot,
          },
        }));
      } catch {
        // Silently ignore background check errors
      }
    };

    checkDueFeedingTaskChime();
    const timer = setInterval(checkDueFeedingTaskChime, 30000);
    window.addEventListener('shrim-feed-updated', checkDueFeedingTaskChime);
    return () => {
      clearInterval(timer);
      window.removeEventListener('shrim-feed-updated', checkDueFeedingTaskChime);
    };
  }, [user?.id, user?.full_name, user?.username]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setShowNotifMenu(false);
      }
      if (userRef.current && !userRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const savedTheme = localStorage.getItem('shrim_theme');
    const savedPref = localStorage.getItem('shrim_theme_preference');
    const savedLang = localStorage.getItem('shrim_language');

    try {
      logout();
    } catch (err) {
      console.error('Logout error:', err);
    }

    localStorage.removeItem('shrim_user');
    localStorage.removeItem('user');
    sessionStorage.clear();

    if (savedTheme) localStorage.setItem('shrim_theme', savedTheme);
    if (savedPref) localStorage.setItem('shrim_theme_preference', savedPref);
    if (savedLang) localStorage.setItem('shrim_language', savedLang);

    window.location.href = '/login';
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post('/notifications.php', { action: 'mark_all_read' });
      fetchUnreadNotifications();
    } catch (e) {
      console.error('Error marking all read:', e);
    }
  };

  const handleNotifClick = async (notif) => {
    setShowNotifMenu(false);
    try {
      if (!notif.is_read) {
        await api.post('/notifications.php', { action: 'mark_read', id: notif.id });
        fetchUnreadNotifications();
      }
    } catch (e) {
      console.error('Error marking read:', e);
    }

    const actionType = (notif.action_type || '').toLowerCase();
    const title = (notif.title || '').toLowerCase();

    if (actionType === 'report_update' || title.includes('report')) {
      navigate('/caretaker/reports');
    } else {
      navigate('/caretaker/notifications');
    }
  };

  return (
    <div className="saas-layout-canvas">
      {/* Hidden in-DOM audio element with Base64 audio for zero-latency mobile playback */}
      <audio
        id="live-notification-sound"
        src={CHIME_DATA_URI}
        preload="auto"
        playsInline
        style={{ display: 'none' }}
      />
      {/* TOP NAVIGATION HEADER (Floating Card Architecture with Zero Bleed-Through) */}
      <div className="top-dock-wrapper" style={{ position: 'sticky', top: 0, zIndex: 1050 }}>
        <header className="top-dock-bar">
        <div className="top-dock-inner" style={{ maxWidth: '100%', margin: '0 auto', width: '100%' }}>
          {/* Tier 1: Brand & Executive Utilities Bar */}
        <div className="top-dock-topbar d-flex align-items-center justify-content-between w-100">
          {/* 1. Brand Logo & Farm Identity */}
          <div className="d-flex align-items-center gap-2 gap-md-3 min-w-0">
            <NavLink to="/caretaker/dashboard" className="d-flex align-items-center gap-2 text-decoration-none min-w-0">
              <img
                src="/ob_aquafarm_logo.png"
                alt="O & B Aquafarm Logo"
                className="rounded-circle flex-shrink-0 shadow-sm top-dock-logo-img"
                style={{
                  width: '42px',
                  height: '42px',
                  objectFit: 'contain',
                  backgroundColor: '#FFFFFF',
                  padding: '1.5px',
                  border: '1.5px solid rgba(252, 86, 60, 0.5)'
                }}
              />
              <div className="top-dock-brand-text min-w-0">
                <span className="fw-extrabold text-white tracking-tight d-block" style={{ fontSize: '1.18rem', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
                  Shrimp<span style={{ color: '#FC563C' }}>Predict</span>
                </span>
                <span className="d-none d-sm-block text-white-50" style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.04em', lineHeight: 1, marginTop: 2 }}>
                  O & B AQUAFARM
                </span>
              </div>
            </NavLink>

            <span
              className="badge rounded-pill extra-small fw-semibold d-none d-sm-inline-block"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.15)',
                color: '#FFFFFF',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                fontSize: '0.68rem',
                letterSpacing: '0.04em'
              }}
            >
              CARETAKER OS
            </span>

            {/* Live Operational Pulse Indicator */}
            <span className="dock-live-indicator d-none d-md-inline-flex align-items-center gap-1.5">
              <span className="pulse-dot"></span>
              <span>{isFilipino ? 'Online ang Istasyon sa Palaisdaan' : 'Field Station Online'}</span>
            </span>
          </div>

          {/* 2. Utility Controls Cluster (Clock, Language, Theme, Notifications, User) */}
          <div className="d-flex align-items-center gap-1.5 gap-sm-2 flex-shrink-0 top-dock-utilities">
            {/* Language Switcher Pill */}
            <LanguageToggle isDark={true} />

            {/* Real-time Clock & Date Pill */}
            <div
              className="d-none d-sm-flex align-items-center gap-2 px-3 py-1.5 rounded-pill border text-white extra-small"
              style={{
                height: 38,
                fontSize: '0.78rem',
                backgroundColor: 'rgba(255, 255, 255, 0.12)',
                borderColor: 'rgba(255, 255, 255, 0.2)'
              }}
            >
              <FaClock size={11} style={{ color: '#FC563C' }} />
              <span className="fw-bold font-mono text-white">{clockDigits}</span>
              <span className="opacity-40 text-white">•</span>
              <span className="fw-semibold text-white-50">{formattedDate}</span>
            </div>

            {/* Theme Toggle Pill & Auto Reset */}
            {!isAuto && (
              <button
                type="button"
                onClick={handleResetToAuto}
                className="btn btn-sm rounded-pill d-none d-sm-inline-flex align-items-center gap-1.5 shadow-xs px-2.5 py-1"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.12)',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  color: '#FFFFFF',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  transition: 'all 0.2s ease',
                  height: 38,
                  cursor: 'pointer',
                }}
                title={t('common.autoSchedule', 'Reset to Auto Schedule: 6 AM–6 PM Light, 6 PM–6 AM Dark')}
                aria-label="Reset to Auto Theme Schedule"
              >
                <FaClock size={11} style={{ color: '#FC563C' }} />
                <span>{t('common.auto', 'Auto')}</span>
              </button>
            )}

            <button
              type="button"
              className="btn border rounded-pill position-relative d-flex align-items-center justify-content-center p-0"
              style={{
                width: 38,
                height: 38,
                backgroundColor: 'rgba(255, 255, 255, 0.12)',
                borderColor: 'rgba(255, 255, 255, 0.2)',
                transition: 'all 0.2s ease',
                cursor: 'pointer',
              }}
              onClick={handleToggleTheme}
              title={
                isAuto
                  ? `Theme: Auto (${theme === 'dark' ? 'Dark mode 6 PM–6 AM' : 'Light mode 6 AM–6 PM'}) • Click to set ${theme === 'dark' ? 'Light' : 'Dark'} mode`
                  : `Theme: ${theme === 'dark' ? 'Dark' : 'Light'} (Manual) • Click to switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`
              }
              aria-label={
                isAuto
                  ? `Theme is Auto. Click to switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode.`
                  : `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`
              }
            >
              {theme === 'dark' ? <FaSun size={13} style={{ color: '#FBBF24' }} /> : <FaMoon size={12} className="text-white" />}
              {isAuto && (
                <span
                  className="position-absolute d-flex align-items-center justify-content-center rounded-circle"
                  style={{
                    bottom: -2,
                    right: -2,
                    width: 14,
                    height: 14,
                    backgroundColor: '#FC563C',
                    color: '#FFFFFF',
                    fontSize: 8,
                    fontWeight: 700,
                    boxShadow: '0 0 4px rgba(0,0,0,0.3)',
                  }}
                  title="Auto Day/Night Mode (6am–6pm Light, 6pm–6am Dark)"
                >
                  <FaClock size={8} />
                </span>
              )}
            </button>

            {/* Notifications Dropdown Pill */}
            <div className="position-relative" ref={bellRef}>
              <button
                type="button"
                className="btn border rounded-pill position-relative d-flex align-items-center justify-content-center p-0"
                style={{
                  width: 38,
                  height: 38,
                  backgroundColor: 'rgba(255, 255, 255, 0.12)',
                  borderColor: 'rgba(255, 255, 255, 0.2)'
                }}
                onClick={() => setShowNotifMenu(!showNotifMenu)}
                title="Caretaker Notifications"
              >
                <FaBell size={13} style={{ color: '#FFFFFF' }} />
                {unreadCount > 0 && (
                  <span
                    className="position-absolute rounded-pill bg-danger text-white d-flex align-items-center justify-content-center"
                    style={{
                      top: -2,
                      right: -2,
                      minWidth: 15,
                      height: 15,
                      padding: '0 3.5px',
                      fontSize: '0.58rem',
                      fontWeight: 700,
                      lineHeight: 1,
                      border: '1.5px solid #172A39',
                      boxShadow: '0 1px 3px rgba(0, 0, 0, 0.4)',
                      pointerEvents: 'none'
                    }}
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {showNotifMenu && (
                <div
                  className="dropdown-menu show border-0 position-absolute end-0 mt-2 p-0 rounded-4 shadow-xl overflow-hidden notif-dropdown-menu"
                  style={{
                    width: 'min(340px, calc(100vw - 24px))',
                    maxWidth: 'calc(100vw - 24px)',
                    zIndex: 1050,
                    backgroundColor: theme === 'dark' ? '#1E293B' : '#FFFFFF',
                    border: theme === 'dark' ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #E2E8F0'
                  }}
                >
                  <div
                    className="p-3 px-3.5 d-flex align-items-center justify-content-between text-white"
                    style={{ background: 'linear-gradient(135deg, #172A39 0%, #203A4F 100%)' }}
                  >
                    <div className="d-flex align-items-center gap-2">
                      <FaBell size={13} />
                      <span className="fw-bold small">Caretaker Updates</span>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <span className="badge rounded-pill extra-small px-2 py-0.5" style={{ backgroundColor: '#E9E4E0', color: '#FC563C' }}>
                        {unreadCount} Active
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm btn-link text-white p-0 text-decoration-none extra-small opacity-80 hover-opacity-100"
                          onClick={handleMarkAllRead}
                          title="Mark all as read"
                        >
                          <FaCheckDouble size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="overflow-y-auto custom-scrollbar" style={{ maxHeight: '320px' }}>
                    {recentNotifs.length === 0 ? (
                      <div className="p-4 text-center text-muted">
                        <FaBell size={24} className="opacity-20 mb-2" />
                        <p className="mb-0 extra-small">No new caretaker alerts.</p>
                      </div>
                    ) : (
                      recentNotifs.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3 border-bottom transition-all cursor-pointer ${
                            !n.is_read ? (theme === 'dark' ? 'bg-primary-subtle bg-opacity-10' : 'bg-light') : ''
                          }`}
                          style={{
                            borderColor: theme === 'dark' ? 'rgba(255, 255, 255, 0.06)' : '#F1F5F9',
                            fontSize: '0.8rem'
                          }}
                          onClick={() => handleNotifClick(n)}
                        >
                          <div className="d-flex justify-content-between align-items-start mb-1 gap-2">
                            <span className="fw-bold extra-small text-truncate">
                              {n.title}
                            </span>
                            <span className="text-muted extra-small font-mono flex-shrink-0">
                              {new Date(n.created_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-muted mb-1 extra-small" style={{ fontSize: '0.75rem', lineHeight: 1.4 }}>
                            {n.message}
                          </p>
                          <span className="fw-bold extra-small" style={{ color: '#FC563C', fontSize: '0.72rem' }}>
                            View Details →
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="p-2.5 text-center border-top bg-light">
                    <button
                      type="button"
                      className="btn btn-link btn-sm text-decoration-none fw-semibold p-0 extra-small"
                      style={{ color: '#FC563C' }}
                      onClick={() => {
                        setShowNotifMenu(false);
                        navigate('/caretaker/notifications');
                      }}
                    >
                      All Incident Notifications →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Avatar with Dropdown */}
            <div className="position-relative" ref={userRef}>
              <button
                type="button"
                className="btn border rounded-pill d-flex align-items-center gap-2 p-1 ps-1.5 pe-2.5"
                style={{
                  height: 38,
                  backgroundColor: 'rgba(255, 255, 255, 0.12)',
                  borderColor: 'rgba(255, 255, 255, 0.2)'
                }}
                onClick={() => setShowUserMenu(!showUserMenu)}
              >
                <div
                  className="rounded-circle text-white d-flex align-items-center justify-content-center fw-bold"
                  style={{
                    width: 28,
                    height: 28,
                    fontSize: '0.72rem',
                    background: 'linear-gradient(135deg, #FC563C 0%, #6E7575 100%)'
                  }}
                >
                  {(user?.full_name || 'Caretaker').slice(0, 2).toUpperCase()}
                </div>
                <div className="d-none d-md-flex flex-column text-start" style={{ lineHeight: 1.15 }}>
                  <span className="fw-bold text-white text-truncate" style={{ fontSize: '0.79rem', maxWidth: 110 }}>
                    {user?.full_name || 'Caretaker'}
                  </span>
                  <span className="text-white-50" style={{ fontSize: '0.64rem', fontWeight: 600 }}>
                    Caretaker
                  </span>
                </div>
              </button>

              {showUserMenu && (
                <div
                  className="dropdown-menu show border-0 position-absolute end-0 mt-2 p-2 rounded-3 shadow-lg"
                  style={{
                    width: 200,
                    zIndex: 1060,
                    backgroundColor: theme === 'dark' ? '#1E293B' : '#FFFFFF',
                    border: theme === 'dark' ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #E2E8F0'
                  }}
                >
                  <div className="px-2 py-1.5 border-bottom mb-1">
                    <div className="fw-bold small text-truncate">{user?.full_name || 'Caretaker'}</div>
                    <div className="extra-small text-muted">{user?.email || 'caretaker@shrimpredict.io'}</div>
                  </div>
                  <button
                    type="button"
                    className="dropdown-item rounded-2 small py-1.5 fw-semibold d-flex align-items-center gap-2"
                    onClick={() => {
                      setShowUserMenu(false);
                      navigate('/caretaker/settings');
                    }}
                  >
                    <FaCog size={13} className="text-primary flex-shrink-0" style={{ color: '#0284C7' }} /> {t('common.settings', 'Settings & Preferences')}
                  </button>
                  <button
                    type="button"
                    className="dropdown-item rounded-2 small py-1.5 text-danger d-flex align-items-center gap-2"
                    onClick={handleLogout}
                  >
                    <FaSignOutAlt size={12} /> Log Out
                  </button>
                </div>
              )}
            </div>

            {/* Mobile Navigation Toggle */}
            <button
              type="button"
              className="btn border rounded-pill d-flex d-lg-none align-items-center justify-content-center p-0 text-white"
              style={{
                width: 38,
                height: 38,
                backgroundColor: 'rgba(255, 255, 255, 0.12)',
                borderColor: 'rgba(255, 255, 255, 0.2)'
              }}
              onClick={() => setShowMobileNav(!showMobileNav)}
            >
              {showMobileNav ? <FaTimes size={14} /> : <FaBars size={14} />}
            </button>
          </div>
        </div>

        {/* Subtle Hairline Divider between Tier 1 and Navigation */}
        <div className="top-dock-divider d-none d-lg-block" />

        {/* Tier 2: Floating Dock Navigation Tabs (Spacious, Dedicated Row) */}
        <nav
          ref={navRowRef}
          onScroll={updateNavScroll}
          className="top-dock-nav-row d-flex align-items-center justify-content-between flex-nowrap overflow-x-auto w-100 py-0.5"
        >
          {dockLinks.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => `dock-nav-pill ${isActive ? 'active' : ''}`}
            >
              <span className="opacity-80 flex-shrink-0">{link.icon}</span>
              <span className="text-nowrap">{t(link.key, link.label)}</span>
              {link.to === '/caretaker/notifications' && unreadCount > 0 && (
                <span
                  className="badge rounded-pill flex-shrink-0"
                  style={{
                    backgroundColor: '#FC563C',
                    color: '#FFFFFF',
                    fontSize: '0.65rem',
                    padding: '0.15rem 0.45rem',
                    marginLeft: '0.2rem'
                  }}
                >
                  {unreadCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Horizontal Swipe Progress Indicator for Header Categories (Visible on Mobile / Overflow) */}
        {navScroll.hasOverflow && (
          <div
            className="dock-swipe-tracker d-flex align-items-center justify-content-between px-2 pt-1 pb-0.5 w-100"
            style={{
              fontSize: '0.66rem',
              color: 'rgba(255, 255, 255, 0.88)',
              userSelect: 'none',
              borderTop: '1px solid rgba(255, 255, 255, 0.1)',
              marginTop: '2px'
            }}
          >
            <button
              type="button"
              className="btn btn-link p-0 text-decoration-none d-flex align-items-center gap-1 border-0"
              style={{
                color: navScroll.canScrollLeft ? '#FFFFFF' : 'rgba(255, 255, 255, 0.35)',
                fontSize: '0.66rem',
                cursor: navScroll.canScrollLeft ? 'pointer' : 'default',
                transition: 'all 0.2s ease',
                fontWeight: 600
              }}
              onClick={() => handleNavScrollNudge('left')}
              disabled={!navScroll.canScrollLeft}
              aria-label="Swipe categories left"
            >
              <FaChevronLeft size={8} />
              <span>{t('common.swipe', 'Swipe')}</span>
            </button>

            <div className="d-flex align-items-center justify-content-center flex-grow-1 mx-2">
              <div
                style={{
                  width: 90,
                  height: 4,
                  backgroundColor: 'rgba(255, 255, 255, 0.18)',
                  borderRadius: 9999,
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${(navScroll.percent / 100) * (100 - Math.max(18, Math.min(45, ((navRowRef.current?.clientWidth || 300) / (navRowRef.current?.scrollWidth || 600)) * 100)))}%`,
                    width: `${Math.max(18, Math.min(45, ((navRowRef.current?.clientWidth || 300) / (navRowRef.current?.scrollWidth || 600)) * 100))}%`,
                    backgroundColor: '#FC563C',
                    borderRadius: 9999,
                    boxShadow: '0 0 6px rgba(252, 86, 60, 0.8)',
                    transition: 'left 0.08s ease-out'
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-link p-0 text-decoration-none d-flex align-items-center gap-1 border-0"
              style={{
                color: navScroll.canScrollRight ? '#FC563C' : 'rgba(255, 255, 255, 0.35)',
                fontSize: '0.66rem',
                cursor: navScroll.canScrollRight ? 'pointer' : 'default',
                transition: 'all 0.2s ease',
                fontWeight: 600
              }}
              onClick={() => handleNavScrollNudge('right')}
              disabled={!navScroll.canScrollRight}
              aria-label="Swipe categories right"
            >
              <span>{t('common.more', 'More')}</span>
              <FaChevronRight size={8} />
            </button>
          </div>
        )}

        {/* Mobile Dropdown Navigation */}
        {showMobileNav && (
          <div className="w-100 d-lg-none pt-2.5 pb-2 border-top mt-2" style={{ borderColor: 'rgba(255, 255, 255, 0.15)' }}>
            {/* Repurposed Theme Control: 3-Option Segmented Switcher (Light, Dark, Auto) */}
            <div
              className="d-flex align-items-center p-1 rounded-pill mb-2.5 w-100 shadow-xs"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.18)',
                gap: '3px',
              }}
            >
              <button
                type="button"
                onClick={() => setManualTheme('light')}
                className="btn btn-sm rounded-pill flex-fill d-flex align-items-center justify-content-center gap-1.5 py-1.5 fw-bold border-0 transition-all"
                style={{
                  backgroundColor: (!isAuto && theme === 'light') ? '#FC563C' : 'transparent',
                  color: (!isAuto && theme === 'light') ? '#FFFFFF' : '#CBD5E1',
                  fontSize: '0.78rem',
                  boxShadow: (!isAuto && theme === 'light') ? '0 2px 6px rgba(252, 86, 60, 0.35)' : 'none',
                  cursor: 'pointer',
                }}
              >
                <FaSun size={12} style={{ color: (!isAuto && theme === 'light') ? '#FFFFFF' : '#F59E0B' }} />
                <span>{t('common.light', 'Light')}</span>
              </button>

              <button
                type="button"
                onClick={() => setManualTheme('dark')}
                className="btn btn-sm rounded-pill flex-fill d-flex align-items-center justify-content-center gap-1.5 py-1.5 fw-bold border-0 transition-all"
                style={{
                  backgroundColor: (!isAuto && theme === 'dark') ? '#FC563C' : 'transparent',
                  color: (!isAuto && theme === 'dark') ? '#FFFFFF' : '#CBD5E1',
                  fontSize: '0.78rem',
                  boxShadow: (!isAuto && theme === 'dark') ? '0 2px 6px rgba(252, 86, 60, 0.35)' : 'none',
                  cursor: 'pointer',
                }}
              >
                <FaMoon size={11} style={{ color: (!isAuto && theme === 'dark') ? '#FFFFFF' : '#93C5FD' }} />
                <span>{t('common.dark', 'Dark')}</span>
              </button>

              <button
                type="button"
                onClick={handleResetToAuto}
                className="btn btn-sm rounded-pill flex-fill d-flex align-items-center justify-content-center gap-1.5 py-1.5 fw-bold border-0 transition-all"
                style={{
                  backgroundColor: isAuto ? '#FC563C' : 'transparent',
                  color: isAuto ? '#FFFFFF' : '#CBD5E1',
                  fontSize: '0.78rem',
                  boxShadow: isAuto ? '0 2px 6px rgba(252, 86, 60, 0.35)' : 'none',
                  cursor: 'pointer',
                }}
                title={t('common.autoSchedule', 'Auto Day/Night Mode (6 AM–6 PM Light, 6 PM–6 AM Dark)')}
              >
                <FaClock size={11} style={{ color: isAuto ? '#FFFFFF' : '#FC563C' }} />
                <span>{t('common.auto', 'Auto')}</span>
              </button>
            </div>

            {/* Touch-optimized Mobile Navigation Grid */}
            <div className="mobile-nav-grid">
              {dockLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  className={({ isActive }) => `mobile-nav-pill-item ${isActive ? 'active' : ''}`}
                  onClick={() => setShowMobileNav(false)}
                >
                  <span className="flex-shrink-0">{link.icon}</span>
                  <span className="text-truncate">{t(link.key, link.label)}</span>
                  {link.to === '/caretaker/notifications' && unreadCount > 0 && (
                    <span
                      className="badge rounded-pill ms-auto"
                      style={{
                        backgroundColor: '#FC563C',
                        color: '#FFFFFF',
                        fontSize: '0.62rem',
                        padding: '0.12rem 0.35rem',
                      }}
                    >
                      {unreadCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        )}
        </div>
      </header>
      </div>

      {/* MAIN PAGE CONTENT (Full Width Responsive Canvas) */}
      <main className="container-fluid px-3 px-md-4 px-xl-5 pt-2 pt-md-3 pb-5" style={{ maxWidth: '100%', width: '100%' }}>
        <Outlet />
      </main>



      {/* Floating Caretaker AI Assistant */}
      <CaretakerAssistantChatHead />

      {/* Real-time Live Admin Notification Toast with Sound Chime */}
      {activeLiveAlert && (
        <div className={`live-alert-toast-container ${isAlertDismissing ? 'live-alert-exiting' : ''}`}>
          <div
            className="card live-alert-toast-card border-0"
            style={{
              backgroundColor: theme === 'dark' ? '#1E293B' : '#FFFFFF',
              boxShadow: '0 16px 36px -10px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(0, 0, 0, 0.08)',
              borderRadius: '16px',
            }}
          >
            <div className="p-3 px-sm-3.5 py-sm-3">
              <div className="d-flex align-items-center justify-content-between gap-3 flex-wrap">
                <div className="d-flex align-items-center gap-2.5 min-w-0">
                  <div
                    className={`rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 ${
                      activeLiveAlert.action_type === 'harvest_ready' ? 'live-alert-pulse-harvest' : 'live-alert-pulse-admin'
                    }`}
                    style={{
                      width: 40,
                      height: 40,
                      backgroundColor: activeLiveAlert.action_type === 'harvest_ready' ? '#FEF3C7' : '#FFF5F3',
                      color: activeLiveAlert.action_type === 'harvest_ready' ? '#D97706' : '#FC563C',
                    }}
                  >
                    <FaBell size={17} />
                  </div>

                  <div className="d-flex align-items-center gap-2 flex-wrap min-w-0">
                    <h6 className="fw-bold mb-0 text-dark" style={{ fontSize: '0.98rem', letterSpacing: '-0.01em' }}>
                      {activeLiveAlert.action_type === 'harvest_ready'
                        ? `${t('Ready for Harvest')} : ${activeLiveAlert.pond_name || 'Pond A1'}`
                        : activeLiveAlert.action_type === 'feeding_reminder' && activeLiveAlert.slot
                          ? `${t('Feeding Alarm')}: ${activeLiveAlert.slot} (${t('Due')})`
                          : (activeLiveAlert.title ? t(activeLiveAlert.title) : `${t('Ready for Harvest')} : Pond A1`)}
                    </h6>
                    <span
                      className="badge rounded-pill extra-small fw-semibold"
                      style={{
                        backgroundColor: '#F1F5F9',
                        color: '#475569',
                        border: '1px solid #E2E8F0',
                        fontSize: '0.70rem',
                        padding: '2.5px 8px',
                        letterSpacing: '0.01em',
                      }}
                    >
                      {activeLiveAlert.action_type === 'feeding_reminder' && activeLiveAlert.pond_name
                        ? `${t('Pending')}: ${activeLiveAlert.pond_name}`
                        : activeLiveAlert.tag
                          ? t(activeLiveAlert.tag)
                          : t('From Admin')}
                    </span>
                  </div>
                </div>

                <div className="d-flex align-items-center gap-2 ms-auto flex-shrink-0">
                  <button
                    type="button"
                    className="btn btn-sm btn-light extra-small px-3 py-1.5 rounded-pill fw-semibold text-secondary"
                    onClick={() => handleDismissAlert(activeLiveAlert?.id)}
                  >
                    {t('Dismiss')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm text-white extra-small px-3.5 py-1.5 rounded-pill fw-bold shadow-xs hover-lift"
                    style={{
                      backgroundColor: activeLiveAlert.action_type === 'harvest_ready' ? '#D97706' : '#FC563C',
                    }}
                    onClick={() => {
                      handleDismissAlert(activeLiveAlert?.id);
                      if (activeLiveAlert.action_type === 'report_submitted') {
                        navigate('/caretaker/reports');
                      } else if (activeLiveAlert.action_type === 'feeding_reminder') {
                        navigate('/caretaker/my-pond');
                      } else {
                        navigate('/caretaker/notifications');
                      }
                    }}
                  >
                    {activeLiveAlert.action_type === 'report_submitted'
                      ? t('View Reports')
                      : activeLiveAlert.action_type === 'feeding_reminder'
                      ? t('Go to Feeding')
                      : activeLiveAlert.action_type === 'harvest_ready'
                      ? t('View & Acknowledge')
                      : t('View Notification')} →
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-close p-1 opacity-60 hover-opacity-100 ms-1"
                    style={{ fontSize: '0.65rem' }}
                    onClick={() => handleDismissAlert(activeLiveAlert?.id)}
                    aria-label={t('Close')}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
