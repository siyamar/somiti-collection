import React, { useState, useEffect, useMemo, useRef } from 'react';
import dayjs from 'dayjs';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  formatCurrency,
  formatDate,
  toBanglaDigits,
  formatTime,
  formatRelativeDate,
} from '../lib/format';
import ConfirmDayModal from '../components/ConfirmDayModal';
import CorrectionModal from '../components/CorrectionModal';
import CollectionHistoryModal from '../components/CollectionHistoryModal';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Save,
  CheckCircle2,
  Printer,
  RotateCcw,
  Search,
  AlertCircle,
  Check,
  Edit2,
  Clock,
  History,
  User,
  Filter,
  CheckCircle,
  Unlock,
} from 'lucide-react';

export default function CollectionsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const todayStr = useMemo(() => dayjs().format('YYYY-MM-DD'), []);
  const yesterdayStr = useMemo(() => dayjs().subtract(1, 'day').format('YYYY-MM-DD'), []);

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [loading, setLoading] = useState(true);
  const [dayData, setDayData] = useState(null);
  const [items, setItems] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('pending'); // 'pending', 'draft', 'submitted', 'all'
  const [alert, setAlert] = useState(null);

  // Collectors dropdown state for admin
  const [collectors, setCollectors] = useState([]);
  const [selectedCollectorFilter, setSelectedCollectorFilter] = useState('');

  // Modals
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [selectedCorrectionCol, setSelectedCorrectionCol] = useState(null);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedHistoryMember, setSelectedHistoryMember] = useState(null);

  // Action loaders
  const [savingSingleId, setSavingSingleId] = useState(null);
  const [syncingMembers, setSyncingMembers] = useState(false);
  const [retryingSms, setRetryingSms] = useState(false);
  const [reopeningDay, setReopeningDay] = useState(false);

  // Mobile card entry state
  const [selectedMobileMemberId, setSelectedMobileMemberId] = useState(null);
  const [mobileNoteOpenId, setMobileNoteOpenId] = useState(null);

  // Input references for keyboard navigation
  const inputRefs = useRef([]);

  // Fetch list of collectors for admin filter
  useEffect(() => {
    const fetchCollectors = async () => {
      try {
        const res = await api.get('/users/collectors');
        setCollectors(res.data.collectors || []);
      } catch (err) {
        console.error('Failed to load collectors', err);
      }
    };
    fetchCollectors();
  }, []);

  // Fetch Day Data
  const fetchDayData = async (date, collectorId = selectedCollectorFilter) => {
    setLoading(true);
    setAlert(null);
    try {
      const url = collectorId
        ? `/days/${date}?collector_id=${collectorId}`
        : `/days/${date}`;
      const res = await api.get(url);
      setDayData(res.data);

      const fetchedItems = res.data.collections.map((c) => {
        const expKisti = Number(c.expected_kisti) || 0;
        const expSavings = Number(c.expected_savings) || 0;
        const expTotal = Number(c.expected_amount) || (expKisti + expSavings);
        const kisti = c.kisti_amount !== undefined && c.kisti_amount !== null ? Number(c.kisti_amount) : expKisti;
        const savings = c.savings_amount !== undefined && c.savings_amount !== null ? Number(c.savings_amount) : expSavings;
        const total = c.amount !== undefined && c.amount !== null ? Number(c.amount) : (kisti + savings);

        return {
          ...c,
          expected_kisti: expKisti,
          expected_savings: expSavings,
          expected_amount: expTotal,
          kisti_amount: kisti,
          savings_amount: savings,
          amount: total,
          originalAmount: c.amount,
          total_kisti_paid: Number(c.total_kisti_paid) || 0,
          total_savings_paid: Number(c.total_savings_paid) || 0,
          total_savings: Number(c.total_savings) || 0,
        };
      });
      setItems(fetchedItems);

      // Auto-set sensible active tab based on members state
      const hasPending = fetchedItems.some((i) => !i.is_collected || i.status === 'pending');
      const isDayConfirmed = res.data.day?.status === 'confirmed';

      if (isDayConfirmed) {
        setActiveTab('submitted');
      } else if (hasPending) {
        setActiveTab('pending');
      } else {
        setActiveTab('draft');
      }

      if (fetchedItems.length > 0) {
        setSelectedMobileMemberId((prev) => {
          if (prev && fetchedItems.some((m) => m.member_id === prev)) return prev;
          return fetchedItems[0].member_id;
        });
      }
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.error?.message || 'কালেকশন শিট লোড করতে ব্যর্থ হয়েছে।',
      });
      setDayData(null);
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDayData(selectedDate, selectedCollectorFilter);
  }, [selectedDate, selectedCollectorFilter]);

  // Handle kisti amount change
  const handleKistiChange = (memberId, val) => {
    const numericVal = val === '' ? '' : Math.max(0, parseInt(val, 10) || 0);
    setItems((prev) =>
      prev.map((item) => {
        if (item.member_id === memberId) {
          const sav = Number(item.savings_amount) || 0;
          const total = (numericVal === '' ? 0 : numericVal) + sav;
          return { ...item, kisti_amount: numericVal, amount: total };
        }
        return item;
      })
    );
  };

  // Handle savings amount change
  const handleSavingsChange = (memberId, val) => {
    const numericVal = val === '' ? '' : Math.max(0, parseInt(val, 10) || 0);
    setItems((prev) =>
      prev.map((item) => {
        if (item.member_id === memberId) {
          const kis = Number(item.kisti_amount) || 0;
          const total = kis + (numericVal === '' ? 0 : numericVal);
          return { ...item, savings_amount: numericVal, amount: total };
        }
        return item;
      })
    );
  };

  // Handle total amount change directly
  const handleTotalChange = (memberId, val) => {
    const numericVal = val === '' ? '' : Math.max(0, parseInt(val, 10) || 0);
    setItems((prev) =>
      prev.map((item) => {
        if (item.member_id === memberId) {
          if (numericVal === '') {
            return { ...item, kisti_amount: '', savings_amount: '', amount: '' };
          }
          const expK = Number(item.expected_kisti) || 0;
          const expS = Number(item.expected_savings) || 0;
          const expTot = (expK + expS) || Number(item.expected_amount) || 1;
          const newK = Math.round(Number(numericVal) * (expK / expTot));
          const newS = Number(numericVal) - newK;
          return { ...item, kisti_amount: newK, savings_amount: newS, amount: numericVal };
        }
        return item;
      })
    );
  };

  // Preset: Full expected kisti & savings
  const handlePresetFull = (memberId) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.member_id === memberId) {
          return {
            ...item,
            kisti_amount: item.expected_kisti,
            savings_amount: item.expected_savings,
            amount: item.expected_amount,
          };
        }
        return item;
      })
    );
  };

  // Preset: Zero
  const handlePresetZero = (memberId) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.member_id === memberId) {
          return {
            ...item,
            kisti_amount: 0,
            savings_amount: 0,
            amount: 0,
          };
        }
        return item;
      })
    );
  };

  // Handle note change
  const handleNoteChange = (memberId, val) => {
    setItems((prev) =>
      prev.map((item) => (item.member_id === memberId ? { ...item, note: val } : item))
    );
  };

  // Keyboard navigation
  const handleKeyDown = (e, idx) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nextInput = inputRefs.current[idx + 1];
      if (nextInput) {
        nextInput.focus();
        nextInput.select();
      }
    }
  };

  // Rule 3 & 5: Save single member collection immediately
  const handleCollectSingle = async (memberId) => {
    if (!dayData?.day?.id) return;
    const targetItem = items.find((i) => i.member_id === memberId);
    if (!targetItem) return;

    setSavingSingleId(memberId);
    setAlert(null);
    try {
      const payload = {
        member_id: memberId,
        kisti_amount: Number(targetItem.kisti_amount) || 0,
        savings_amount: Number(targetItem.savings_amount) || 0,
        amount: Number(targetItem.amount) || 0,
        note: targetItem.note || null,
      };

      const res = await api.post(`/days/${dayData.day.id}/collect-single`, payload);

      // Update state locally: member transitions to collected/draft
      setItems((prev) =>
        prev.map((item) => {
          if (item.member_id === memberId) {
            return {
              ...item,
              id: res.data.collection.id,
              is_collected: true,
              status: 'draft',
              kisti_amount: Number(res.data.collection.kisti_amount),
              savings_amount: Number(res.data.collection.savings_amount),
              amount: Number(res.data.collection.amount),
              originalAmount: Number(res.data.collection.amount),
              collected_by: user.id,
              collector_name: user.name,
              collector_id: user.id,
              collected_at: res.data.collection.created_at || new Date().toISOString(),
            };
          }
          return item;
        })
      );

      setAlert({
        type: 'success',
        message: res.data.message || `${targetItem.member_name} এর কালেকশন ড্রাফট হিসেবে সংরক্ষিত হয়েছে।`,
      });
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.error?.message || 'কালেকশন সংরক্ষণ করতে ব্যর্থ হয়েছে।',
      });
    } finally {
      setSavingSingleId(null);
    }
  };

  // Sync new members
  const handleSyncMembers = async () => {
    if (!dayData?.day?.id) return;
    setSyncingMembers(true);
    setAlert(null);
    try {
      const res = await api.post(`/days/${dayData.day.id}/add-new-members`);
      setAlert({ type: 'success', message: res.data.message });
      await fetchDayData(selectedDate, selectedCollectorFilter);
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.error?.message || 'সদস্য লোড করতে সমস্যা হয়েছে।',
      });
    } finally {
      setSyncingMembers(false);
    }
  };

  // Confirm day
  const handleConfirmDay = async () => {
    if (!dayData?.day?.id) return;
    const res = await api.post(`/days/${dayData.day.id}/confirm`);
    setAlert({
      type: 'success',
      message: `${res.data.message} মোট আদায় ${formatCurrency(res.data.total)}।`,
    });
    await fetchDayData(selectedDate, selectedCollectorFilter);
  };

  // Re-open confirmed day (Admin only)
  const handleReopenDay = async () => {
    if (!dayData?.day?.id || !isAdmin) return;
    if (!window.confirm('আপনি কি নিশ্চিত যে এই কালেকশন শিটটি পুনরায় খসড়া (ড্রাফট) করতে চান?')) {
      return;
    }
    setReopeningDay(true);
    try {
      const res = await api.post(`/days/${dayData.day.id}/reopen`);
      setAlert({ type: 'success', message: res.data.message });
      await fetchDayData(selectedDate, selectedCollectorFilter);
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.error?.message || 'শিট খসড়া করতে ব্যর্থ হয়েছে।',
      });
    } finally {
      setReopeningDay(false);
    }
  };

  // Retry failed SMS
  const handleRetrySms = async () => {
    if (!dayData?.day?.id || !isAdmin) return;
    setRetryingSms(true);
    try {
      const res = await api.post(`/days/${dayData.day.id}/retry-sms`);
      setAlert({ type: 'success', message: res.data.message });
      await fetchDayData(selectedDate, selectedCollectorFilter);
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.error?.message || 'SMS পুনরায় পাঠাতে সমস্যা হয়েছে।',
      });
    } finally {
      setRetryingSms(false);
    }
  };

  const handleOpenCorrection = (item) => {
    setSelectedCorrectionCol(item);
    setCorrectionModalOpen(true);
  };

  const handleOpenHistory = (item) => {
    setSelectedHistoryMember(item);
    setHistoryModalOpen(true);
  };

  // Real-time calculated summary
  const liveTotals = useMemo(() => {
    let expected = 0;
    let collected = 0;
    let paidCount = 0;
    let unpaidCount = 0;
    let pendingCount = 0;
    let draftCount = 0;
    let submittedCount = 0;

    items.forEach((c) => {
      const exp = Number(c.expected_amount) || 0;
      const amt = Number(c.amount) || 0;
      expected += exp;

      if (!c.is_collected || c.status === 'pending') {
        pendingCount++;
      } else {
        collected += amt;
        if (amt > 0) {
          paidCount++;
        } else {
          unpaidCount++;
        }

        if (c.status === 'draft') draftCount++;
        if (c.status === 'submitted') submittedCount++;
      }
    });

    const isDayConfirmed = dayData?.day?.status === 'confirmed';

    return {
      expected_total: expected,
      collected_total: isDayConfirmed ? Number(dayData.day.total_amount) : collected,
      total_members: items.length,
      paid_count: paidCount,
      unpaid_count: unpaidCount,
      pending_count: pendingCount,
      draft_count: draftCount,
      submitted_count: isDayConfirmed ? items.length : submittedCount,
    };
  }, [items, dayData]);

  // Tabbed Filtering: Pending vs Draft vs Submitted vs All
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesSearch =
        searchQuery.trim() === '' ||
        item.member_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.member_code?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.member_phone?.includes(searchQuery) ||
        item.area?.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      const isPending = !item.is_collected || item.status === 'pending';
      const isDraft = item.is_collected && item.status === 'draft';
      const isSubmitted = item.status === 'submitted';

      if (activeTab === 'pending') return isPending;
      if (activeTab === 'draft') return isDraft;
      if (activeTab === 'submitted') return isSubmitted;
      return true; // 'all'
    });
  }, [items, searchQuery, activeTab]);

  const isConfirmed = dayData?.day?.status === 'confirmed';

  // Date access validation
  const canGoPrevious = isAdmin || selectedDate === todayStr;
  const canGoNext = selectedDate < todayStr && (isAdmin || selectedDate === yesterdayStr);

  const handlePrevDay = () => {
    if (canGoPrevious) {
      setSelectedDate(dayjs(selectedDate).subtract(1, 'day').format('YYYY-MM-DD'));
    }
  };

  const handleNextDay = () => {
    if (canGoNext) {
      setSelectedDate(dayjs(selectedDate).add(1, 'day').format('YYYY-MM-DD'));
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-28 md:pb-12 print:p-0 print:m-0 print:max-w-full">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span>কালেকশন শিট</span>
            <span>/</span>
            <span className="font-semibold text-ink">{formatDate(selectedDate)}</span>
            {user?.role === 'collector' && (
              <>
                <span>·</span>
                <span className="bg-paper px-2 py-0.5 rounded text-ink font-medium">
                  দায়িত্বপ্রাপ্ত মাঠকর্মী: <strong>{user.name}</strong> (ID: #{user.id})
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 mt-1.5">
            <h1 className="font-serif-bn text-2xl md:text-3xl font-bold text-ink flex items-center gap-2.5">
              <span>দৈনিক কালেকশন শিট</span>
              {dayData?.day && (
                <span
                  className={`text-xs font-sans px-2.5 py-0.5 rounded-full font-semibold flex items-center gap-1.5 ${
                    isConfirmed ? 'bg-mint text-ok' : 'bg-saffron-light text-saffron'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                  <span>{isConfirmed ? 'নিশ্চিত' : 'খসড়া'}</span>
                </span>
              )}
            </h1>
          </div>

          {dayData?.day && (
            <p className="text-xs text-ink-light mt-1">
              {formatDate(dayData.day.collect_date)} ·{' '}
              {isConfirmed ? (
                <>
                  নিশ্চিত করেছেন:{' '}
                  <strong>{dayData.day.confirmed_by_name || 'অ্যাডমিন'}</strong>
                  {dayData.day.confirmed_at && `, ${formatTime(dayData.day.confirmed_at)}`}
                </>
              ) : (
                <>
                  মাঠকর্মী: <strong>{dayData.day.creator_name || user?.name}</strong>
                  {dayData.day.updated_at && ` · তৈরি: ${formatTime(dayData.day.created_at)}`}
                </>
              )}
            </p>
          )}
        </div>

        {/* Date Selector, Admin Collector Filter & Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Admin: Collector Filter Dropdown */}
          {isAdmin && (
            <div className="flex items-center gap-1.5 bg-white border border-line rounded-btn px-2.5 py-1.5 shadow-2xs">
              <Filter className="w-3.5 h-3.5 text-forest" />
              <select
                value={selectedCollectorFilter}
                onChange={(e) => setSelectedCollectorFilter(e.target.value)}
                className="text-xs font-medium text-ink bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="">সকল মাঠকর্মী (সকল সদস্য)</option>
                {collectors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (ID: #{c.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Quick Date Switcher */}
          <div className="flex items-center bg-white border border-line rounded-btn p-1 shadow-2xs">
            <button
              onClick={handlePrevDay}
              disabled={!canGoPrevious}
              className="p-1.5 text-ink-muted hover:text-ink hover:bg-paper rounded disabled:opacity-30 disabled:pointer-events-none"
              title="পূর্ববর্তী দিন"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1 px-2 border-x border-line">
              <Calendar className="w-3.5 h-3.5 text-forest" />
              <input
                type="date"
                max={todayStr}
                min={isAdmin ? undefined : yesterdayStr}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-xs font-mono-num font-semibold text-ink bg-transparent focus:outline-none cursor-pointer"
              />
            </div>

            <button
              onClick={handleNextDay}
              disabled={!canGoNext}
              className="p-1.5 text-ink-muted hover:text-ink hover:bg-paper rounded disabled:opacity-30 disabled:pointer-events-none"
              title="পরবর্তী দিন"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Quick date buttons */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSelectedDate(todayStr)}
              className={`px-3 py-1.5 rounded-btn text-xs font-medium border transition-colors ${
                selectedDate === todayStr
                  ? 'bg-forest text-white border-forest'
                  : 'bg-white text-ink-light border-line hover:bg-paper'
              }`}
            >
              আজ
            </button>
            <button
              onClick={() => setSelectedDate(yesterdayStr)}
              className={`px-3 py-1.5 rounded-btn text-xs font-medium border transition-colors ${
                selectedDate === yesterdayStr
                  ? 'bg-forest text-white border-forest'
                  : 'bg-white text-ink-light border-line hover:bg-paper'
              }`}
            >
              গতকাল
            </button>
          </div>

          {/* Action Buttons for Draft Sheet */}
          {!isConfirmed && dayData?.day && (
            <>
              <button
                onClick={handleSyncMembers}
                disabled={syncingMembers}
                className="h-btn px-3 bg-white border border-line hover:bg-paper text-ink rounded-btn text-xs font-medium flex items-center gap-1.5 shadow-2xs"
                title="আজকের মধ্যে যোগ দেওয়া নতুন সক্রিয় সদস্য শিটে অন্তর্ভুক্ত করুন"
              >
                <RotateCw className={`w-3.5 h-3.5 ${syncingMembers ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">সদস্য লোড করুন</span>
              </button>

              <button
                onClick={() => setConfirmModalOpen(true)}
                className="h-btn px-4 bg-forest hover:bg-forest-light text-white rounded-btn text-xs font-medium flex items-center gap-1.5 shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>দিন শেষে ফাইনাল সাবমিট</span>
              </button>
            </>
          )}

          {/* Action Buttons for Confirmed Sheet */}
          {isConfirmed && dayData?.day && (
            <>
              <button
                onClick={() => window.print()}
                className="h-btn px-3.5 bg-white border border-line hover:bg-paper text-ink rounded-btn text-xs font-medium flex items-center gap-1.5 shadow-2xs"
              >
                <Printer className="w-3.5 h-3.5 text-ink-light" />
                <span>প্রিন্ট</span>
              </button>

              {isAdmin && (
                <button
                  onClick={handleReopenDay}
                  disabled={reopeningDay}
                  className="h-btn px-3.5 bg-saffron-light border border-saffron/30 hover:bg-saffron/20 text-saffron-dark rounded-btn text-xs font-semibold flex items-center gap-1.5 shadow-2xs"
                  title="শিট আনলক করে পুনরায় খসড়া করুন"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>পুনরায় খসড়া করুন</span>
                </button>
              )}

              {isAdmin && (dayData?.smsSummary?.failed > 0 || dayData?.smsSummary?.sending > 0) && (
                <button
                  onClick={handleRetrySms}
                  disabled={retryingSms}
                  className="h-btn px-3.5 bg-white border border-line hover:bg-paper text-ink rounded-btn text-xs font-medium flex items-center gap-1.5 shadow-2xs"
                >
                  <RotateCcw className={`w-3.5 h-3.5 text-forest ${retryingSms ? 'animate-spin' : ''}`} />
                  <span>ব্যর্থ SMS আবার পাঠান</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Alert banner */}
      {alert && (
        <div
          className={`p-3.5 rounded-lg text-xs flex items-center justify-between shadow-2xs print:hidden animate-fade-in ${
            alert.type === 'success'
              ? 'bg-mint text-ok border border-ok/30'
              : 'bg-brick-light text-brick border border-brick/30'
          }`}
        >
          <div className="flex items-center gap-2">
            {alert.type === 'success' ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{alert.message}</span>
          </div>
          <button
            onClick={() => setAlert(null)}
            className="text-current hover:opacity-75 font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* 4 Financial Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:hidden">
        {/* Card 1: নির্ধারিত সঞ্চয় */}
        <div className="bg-white border border-line rounded-card p-4 shadow-2xs">
          <span className="text-xs font-medium text-ink-muted block">নির্ধারিত সঞ্চয় ও কিস্তি</span>
          <div className="text-xl md:text-2xl font-bold font-mono-num text-ink mt-1">
            {formatCurrency(liveTotals.expected_total)}
          </div>
          <span className="text-[11px] text-ink-light block mt-1">
            মোট সদস্য: {toBanglaDigits(liveTotals.total_members)} জন
          </span>
        </div>

        {/* Card 2: আজকের সংগৃহীত জমা */}
        <div className="bg-white border border-line rounded-card p-4 shadow-2xs">
          <span className="text-xs font-medium text-ink-muted block">
            {isConfirmed ? 'মোট নিশ্চিত কালেকশন' : 'আজকের সংগৃহীত কালেকশন'}
          </span>
          <div className="text-xl md:text-2xl font-bold font-mono-num text-ok mt-1">
            {formatCurrency(liveTotals.collected_total)}
          </div>
          <span className="text-[11px] text-ink-light block mt-1">
            {toBanglaDigits(liveTotals.paid_count)} জন থেকে সংগৃহীত
          </span>
        </div>

        {/* Card 3: পেন্ডিং ও বাকি */}
        <div className="bg-white border border-line rounded-card p-4 shadow-2xs">
          <span className="text-xs font-medium text-ink-muted block">সংগ্রহের অগ্রগতি</span>
          <div className="text-xl md:text-2xl font-bold font-mono-num text-forest mt-1">
            {toBanglaDigits(liveTotals.paid_count + liveTotals.unpaid_count)} /{' '}
            {toBanglaDigits(liveTotals.total_members)} জন
          </div>
          <span className="text-[11px] text-saffron block mt-1 font-medium">
            বাকি আছেন: {toBanglaDigits(liveTotals.pending_count)} জন
          </span>
        </div>

        {/* Card 4: স্ট্যাটাস বা SMS কার্ড */}
        {!isConfirmed ? (
          <div className="bg-[#FCF8EE] border border-[#EEDBBA] rounded-card p-4 shadow-2xs">
            <span className="text-xs font-medium text-ink-muted block">দিন শেষের স্থিতি</span>
            <div className="text-xl md:text-2xl font-bold font-mono-num text-ink mt-1">
              {formatCurrency(liveTotals.collected_total)}
            </div>
            <span className="text-[11px] text-saffron block mt-1 font-medium">
              ফাইনাল সাবমিট করলে {toBanglaDigits(liveTotals.paid_count)} জনকে SMS যাবে
            </span>
          </div>
        ) : (
          <div className="bg-white border border-line rounded-card p-4 shadow-2xs">
            <span className="text-xs font-medium text-ink-muted block">SMS স্ট্যাটাস</span>
            <div className="text-xl md:text-2xl font-bold font-mono-num text-forest mt-1">
              {toBanglaDigits(dayData?.smsSummary?.total || 0)} টি SMS
            </div>
            <span className="text-[11px] text-ink-light block mt-1">
              {toBanglaDigits(dayData?.smsSummary?.sent || 0)} পাঠানো ·{' '}
              {toBanglaDigits(dayData?.smsSummary?.pending || 0)} অপেক্ষমাণ
              {dayData?.smsSummary?.failed > 0 && ` · ${toBanglaDigits(dayData.smsSummary.failed)} ব্যর্থ`}
            </span>
          </div>
        )}
      </div>

      {/* Tabs & Search Filter Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-card border border-line shadow-2xs print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search box */}
          <div className="relative min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              placeholder="সদস্য, কোড বা এলাকা খুঁজুন..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-paper/60 border border-line rounded-btn text-ink placeholder:text-ink-muted focus:outline-none focus:border-forest focus:bg-white"
            />
          </div>

          {/* Workflow Tabs: Pending vs Draft vs Submitted vs All */}
          <div className="flex items-center gap-1.5">
            {!isConfirmed && (
              <button
                onClick={() => setActiveTab('pending')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeTab === 'pending'
                    ? 'bg-saffron text-white shadow-xs'
                    : 'bg-paper text-ink-muted hover:text-ink hover:bg-paper-dark'
                }`}
              >
                <span>বাকি সদস্য</span>
                <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-black/15 font-mono">
                  {toBanglaDigits(liveTotals.pending_count)}
                </span>
              </button>
            )}

            {!isConfirmed && (
              <button
                onClick={() => setActiveTab('draft')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeTab === 'draft'
                    ? 'bg-forest text-white shadow-xs'
                    : 'bg-paper text-ink-muted hover:text-ink hover:bg-paper-dark'
                }`}
              >
                <span>আজকের খসড়া জমা</span>
                <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-black/15 font-mono">
                  {toBanglaDigits(liveTotals.draft_count)}
                </span>
              </button>
            )}

            {isConfirmed && (
              <button
                onClick={() => setActiveTab('submitted')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeTab === 'submitted'
                    ? 'bg-ok text-white shadow-xs'
                    : 'bg-paper text-ink-muted hover:text-ink hover:bg-paper-dark'
                }`}
              >
                <span>জমা নিশ্চিত</span>
                <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-black/15 font-mono">
                  {toBanglaDigits(liveTotals.submitted_count)}
                </span>
              </button>
            )}

            <button
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeTab === 'all'
                  ? 'bg-ink text-white shadow-xs'
                  : 'bg-paper text-ink-muted hover:text-ink hover:bg-paper-dark'
              }`}
            >
              <span>সব সদস্য</span>
              <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-black/15 font-mono">
                {toBanglaDigits(items.length)}
              </span>
            </button>
          </div>
        </div>

        {/* Tip text */}
        <div className="text-[11px] text-ink-muted font-sans hidden lg:block">
          {!isConfirmed
            ? '💡 কালেকশন নিয়ে "সেভ করুন" চাপলে সদস্য স্বয়ংক্রিয়ভাবে "খসড়া" ট্যাবে জমা হবে'
            : '🔒 শিট নিশ্চিত করা হয়েছে · শুধুমাত্র অ্যাডমিন সংশোধন করতে পারেন'}
        </div>
      </div>

      {/* Main Ledger Sheet Table */}
      <div className="bg-white border border-line rounded-card shadow-sm overflow-hidden relative">
        {/* Printable Header */}
        <div className="hidden print:block p-6 border-b border-line text-center">
          <h2 className="font-serif-bn text-xl font-bold text-ink">সবুজ বাংলা সমবায় সমিতি লিঃ</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            দৈনিক কালেকশন বিবরণী · {formatDate(selectedDate)}
          </p>
          <div className="flex justify-between items-center text-xs mt-3 pt-3 border-t border-line">
            <span>মাঠকর্মী: {dayData?.day?.creator_name || 'মাঠকর্মী'}</span>
            <span>মোট সদস্য: {toBanglaDigits(items.length)} জন</span>
            <span>মোট আদায়: {formatCurrency(liveTotals.collected_total)}</span>
          </div>
        </div>

        {/* Stamped Seal Overlay for Confirmed Sheets */}
        {isConfirmed && (
          <div className="absolute top-16 right-12 z-20 pointer-events-none opacity-90 hidden sm:block">
            <div className="stamp-seal">
              <span className="text-base tracking-widest font-serif-bn">নিশ্চিত</span>
              <span className="text-[10px] font-mono-num font-normal mt-0.5 opacity-90">
                {selectedDate} · {dayData?.day?.confirmed_at ? formatTime(dayData.day.confirmed_at) : ''}
              </span>
            </div>
          </div>
        )}

        {/* Desktop Table Container */}
        <div className="hidden md:block overflow-x-auto ledger-margin-line">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-paper/80 border-b border-line text-ink-muted font-semibold">
                <th className="py-3 px-3 w-10 text-center">ক্রম</th>
                <th className="py-3 px-4 min-w-[170px]">সদস্যের বিবরণ</th>
                <th className="py-3 px-3 w-28 text-right bg-paper/40">নির্ধারিত কিস্তি</th>
                <th className="py-3 px-3 w-32 text-center">কিস্তি জমা</th>
                <th className="py-3 px-3 w-36 text-center bg-paper/40">আজকের সঞ্চয়</th>
                <th className="py-3 px-3 w-28 text-right">মোট সঞ্চয়</th>
                <th className="py-3 px-3 w-28 text-right bg-paper/40 font-bold text-forest">আজকের মোট</th>
                <th className="py-3 px-3 w-28 text-center">সংগ্রাহক</th>
                <th className="py-3 px-3 w-24 text-center">স্ট্যাটাস</th>
                <th className="py-3 px-4 w-36 text-center print:hidden">কার্যক্রম</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-line/60">
              {loading ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-ink-muted">
                    <RotateCw className="w-6 h-6 animate-spin mx-auto mb-2 text-forest" />
                    <span>কালেকশন শিট প্রস্তুত হচ্ছে...</span>
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-ink-muted">
                    <AlertCircle className="w-6 h-6 mx-auto mb-2 text-ink-muted opacity-60" />
                    <span>এই ট্যাবে কোনো সদস্যের তথ্য পাওয়া যায়নি।</span>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item, idx) => {
                  const amt = Number(item.amount) || 0;
                  const curKisti = Number(item.kisti_amount) || 0;
                  const curSavings = Number(item.savings_amount) || 0;
                  const expKisti = Number(item.expected_kisti) || 0;
                  const expSavings = Number(item.expected_savings) || 0;
                  const totalSavingsCumulative = (Number(item.total_savings_paid) || 0) + curSavings;

                  const isPending = !item.is_collected || item.status === 'pending';
                  const isDraft = item.is_collected && item.status === 'draft';
                  const isSavingThis = savingSingleId === item.member_id;

                  return (
                    <tr
                      key={item.member_id}
                      className={`hover:bg-paper/40 transition-colors ${
                        isPending ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      {/* Serial Number */}
                      <td className="py-3 px-3 text-center text-ink-muted font-mono-num">
                        {toBanglaDigits(idx + 1)}
                      </td>

                      {/* Member Info */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-forest-light text-white font-bold flex items-center justify-center shrink-0 text-xs">
                            {item.member_name?.charAt(0) || 'স'}
                          </div>
                          <div className="min-w-0">
                            <span className="font-semibold text-ink text-sm block leading-tight truncate">
                              {item.member_name}
                            </span>
                            <span className="text-[11px] text-ink-muted flex items-center gap-1.5 mt-0.5 font-mono">
                              <span>{item.member_code}</span>
                              {item.area && (
                                <>
                                  <span>·</span>
                                  <span>{item.area}</span>
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* 1. নির্ধারিত কিস্তি */}
                      <td className="py-3 px-3 text-right font-mono-num bg-paper/20">
                        <span className="font-semibold text-xs text-ink">
                          {formatCurrency(expKisti)}
                        </span>
                      </td>

                      {/* 2. কিস্তি জমা */}
                      <td className="py-3 px-3 text-center">
                        {!isConfirmed ? (
                          <div className="inline-flex flex-col items-center">
                            <input
                              ref={(el) => (inputRefs.current[idx] = el)}
                              type="number"
                              min="0"
                              step="1"
                              value={item.kisti_amount === '' ? '' : item.kisti_amount}
                              onChange={(e) => handleKistiChange(item.member_id, e.target.value)}
                              onKeyDown={(e) => handleKeyDown(e, idx)}
                              placeholder="০"
                              className={`w-24 px-2 py-1 text-right font-mono-num text-xs font-bold rounded border transition focus:outline-none focus:ring-1 ${
                                curKisti === 0
                                  ? 'border-brick/40 bg-brick-light/10 text-brick focus:border-brick'
                                  : 'border-forest/50 bg-white text-ink focus:border-forest'
                              }`}
                            />
                            <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
                              <button
                                type="button"
                                onClick={() => handleKistiChange(item.member_id, expKisti)}
                                className="text-forest hover:underline font-medium"
                                title="নির্ধারিত কিস্তি বসান"
                              >
                                নির্ধারিত
                              </button>
                              <span className="text-ink-muted">·</span>
                              <button
                                type="button"
                                onClick={() => handleKistiChange(item.member_id, 0)}
                                className="text-brick hover:underline font-medium"
                                title="০ টাকা বসান"
                              >
                                ০
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono-num font-bold text-xs text-ink">
                            {formatCurrency(curKisti)}
                          </span>
                        )}
                      </td>

                      {/* 3. আজকের সঞ্চয় (কত দিবে ও কত দিল) */}
                      <td className="py-3 px-3 text-center bg-paper/20">
                        {!isConfirmed ? (
                          <div className="inline-flex flex-col items-center">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={item.savings_amount === '' ? '' : item.savings_amount}
                              onChange={(e) => handleSavingsChange(item.member_id, e.target.value)}
                              placeholder="০"
                              className="w-24 px-2 py-1 text-right font-mono-num text-xs font-bold rounded border border-line bg-white text-ink focus:outline-none focus:border-forest"
                            />
                            <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
                              <span className="text-ink-muted font-mono-num">
                                নির্ধারিত: {formatCurrency(expSavings)}
                              </span>
                              <span className="text-ink-muted">·</span>
                              <button
                                type="button"
                                onClick={() => handleSavingsChange(item.member_id, expSavings)}
                                className="text-forest hover:underline font-medium"
                                title="নির্ধারিত সঞ্চয় বসান"
                              >
                                নির্ধারিত
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono-num font-bold text-xs text-ink">
                            {formatCurrency(curSavings)}
                          </span>
                        )}
                      </td>

                      {/* 4. মোট সঞ্চয় (কত হয়েছে সঞ্চয়) */}
                      <td className="py-3 px-3 text-right font-mono-num">
                        <span className="font-bold text-xs text-teal-800 block">
                          {formatCurrency(totalSavingsCumulative)}
                        </span>
                        <span className="text-[10px] text-ink-muted block mt-0.5">
                          (আজ সহ)
                        </span>
                      </td>

                      {/* 5. আজকের মোট (কিস্তি + সঞ্চয় স্বয়ংক্রিয় যোগফল) */}
                      <td className="py-3 px-3 text-right font-mono-num bg-paper/20">
                        <span className={`font-bold text-sm block ${amt === 0 ? 'text-brick' : 'text-forest'}`}>
                          {formatCurrency(amt)}
                        </span>
                      </td>

                      {/* 6. সংগ্রাহক (মাঠকর্মী) */}
                      <td className="py-3 px-3 text-center">
                        {item.collector_name ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="font-semibold text-ink flex items-center gap-1 text-[11px]">
                              <User className="w-3 h-3 text-forest inline shrink-0" />
                              {item.collector_name}
                            </span>
                            {item.collector_id && (
                              <span className="text-[10px] font-mono text-ink-muted">
                                ID: #{item.collector_id}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-ink-muted italic">অপেক্ষমাণ</span>
                        )}
                      </td>

                      {/* 7. স্ট্যাটাস */}
                      <td className="py-3 px-3 text-center">
                        {isPending ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-saffron-light text-saffron">
                            ● বাকি
                          </span>
                        ) : isDraft ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-mint/50 text-ok">
                            ✓ খসড়া
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-forest text-white">
                            ✓ জমা নিশ্চিত
                          </span>
                        )}
                      </td>

                      {/* 8. কার্যক্রম */}
                      <td className="py-3 px-4 text-center print:hidden">
                        <div className="flex items-center justify-center gap-1.5">
                          {!isConfirmed && (
                            <button
                              type="button"
                              onClick={() => handleCollectSingle(item.member_id)}
                              disabled={isSavingThis}
                              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 transition shadow-2xs ${
                                isPending
                                  ? 'bg-forest hover:bg-forest-light text-white'
                                  : 'bg-paper hover:bg-paper-dark text-ink border border-line'
                              }`}
                              title={isPending ? 'কালেকশন সেভ করুন' : 'আপডেট করুন'}
                            >
                              {isSavingThis ? (
                                <RotateCw className="w-3.5 h-3.5 animate-spin" />
                              ) : isPending ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Save className="w-3.5 h-3.5 text-forest" />
                              )}
                              <span>{isPending ? 'সেভ করুন' : 'আপডেট'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenHistory(item)}
                            className="p-1.5 text-ink-muted hover:text-forest hover:bg-paper rounded border border-transparent hover:border-line transition"
                            title="কালেকশন অডিট হিস্ট্রি দেখুন"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>

                          {isConfirmed && isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleOpenCorrection(item)}
                              className="px-2 py-1 text-xs font-medium text-saffron-dark bg-saffron-light/60 border border-saffron/30 rounded hover:bg-saffron-light transition"
                              title="ভুল পরিমাণ সংশোধন করুন"
                            >
                              <Edit2 className="w-3 h-3 inline mr-1" />
                              <span>সংশোধন</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* Table Footer */}
            {filteredItems.length > 0 && (
              <tfoot>
                <tr className="bg-paper border-t border-line font-bold text-ink">
                  <td colSpan="2" className="py-3 px-4">
                    মোট তালিকা ({toBanglaDigits(filteredItems.length)} জন)
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num bg-paper/40 text-xs">
                    {formatCurrency(filteredItems.reduce((acc, c) => acc + (Number(c.expected_kisti) || 0), 0))}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-xs text-emerald-800">
                    {formatCurrency(filteredItems.reduce((acc, c) => acc + (Number(c.kisti_amount) || 0), 0))}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-xs text-teal-700 bg-paper/40">
                    {formatCurrency(filteredItems.reduce((acc, c) => acc + (Number(c.savings_amount) || 0), 0))}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-xs text-teal-800">
                    {formatCurrency(
                      filteredItems.reduce(
                        (acc, c) =>
                          acc + ((Number(c.total_savings_paid) || 0) + (Number(c.savings_amount) || 0)),
                        0
                      )
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-sm text-forest font-bold bg-paper/40">
                    {formatCurrency(filteredItems.reduce((acc, c) => acc + (Number(c.amount) || 0), 0))}
                  </td>
                  <td colSpan="3" className="py-3 px-4 text-center text-xs text-ink-light font-normal print:hidden">
                    {toBanglaDigits(liveTotals.draft_count + liveTotals.submitted_count)} জন জমা সম্পন্ন · {toBanglaDigits(liveTotals.pending_count)} জন বাকি
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Mobile View with Cards */}
        <div className="md:hidden p-3 space-y-3 bg-[#FBF9F5] rounded-b-card">
          {/* Progress Tracker */}
          <div className="bg-white p-3.5 rounded-card border border-line shadow-2xs">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-ink">
                আদায় সম্পন্ন: {toBanglaDigits(liveTotals.paid_count + liveTotals.unpaid_count)} /{' '}
                {toBanglaDigits(liveTotals.total_members)} জন
              </span>
              <span className="font-mono-num font-bold text-forest text-xs">
                {toBanglaDigits(
                  Math.round(
                    ((liveTotals.paid_count + liveTotals.unpaid_count) /
                      (liveTotals.total_members || 1)) *
                      100
                  )
                )}%
              </span>
            </div>
            <div className="w-full bg-paper-dark h-2 rounded-full overflow-hidden">
              <div
                className="bg-forest h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      ((liveTotals.paid_count + liveTotals.unpaid_count) /
                        (liveTotals.total_members || 1)) *
                        100
                    )
                  )}%`,
                }}
              />
            </div>
          </div>

          {/* Cards List */}
          {loading ? (
            <div className="py-12 text-center text-ink-muted text-sm">
              <RotateCw className="w-6 h-6 animate-spin mx-auto mb-2 text-forest" />
              <span>সদস্য কার্ড লোড হচ্ছে...</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white border border-line rounded-card p-8 text-center text-ink-muted">
              <AlertCircle className="w-8 h-8 mx-auto mb-2 text-ink-muted/60" />
              <p className="text-sm font-medium text-ink">কোনো সদস্য পাওয়া যায়নি</p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const amt = Number(item.amount) || 0;
              const curKisti = Number(item.kisti_amount) || 0;
              const curSavings = Number(item.savings_amount) || 0;
              const expKisti = Number(item.expected_kisti) || 0;
              const expSavings = Number(item.expected_savings) || 0;
              const exp = Number(item.expected_amount) || (expKisti + expSavings);
              const prevSavings = Number(item.total_savings) || 0;
              const dynamicTotal = prevSavings + amt;
              const totalKistiCumulative = (Number(item.total_kisti_paid) || 0) + curKisti;
              const totalSavingsCumulative = (Number(item.total_savings_paid) || 0) + curSavings;

              const isPending = !item.is_collected || item.status === 'pending';
              const isSavingThis = savingSingleId === item.member_id;

              return (
                <div
                  key={item.member_id}
                  className={`bg-white border rounded-card p-4 shadow-2xs space-y-3 transition-all ${
                    isPending ? 'border-amber-300' : 'border-line'
                  }`}
                >
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-forest-light text-white font-bold flex items-center justify-center text-xs shrink-0">
                        {item.member_name?.charAt(0) || 'স'}
                      </div>
                      <div>
                        <h4 className="font-bold text-ink text-sm leading-tight">
                          {item.member_name}
                        </h4>
                        <span className="text-[11px] text-ink-muted font-mono">
                          {item.member_code} · {item.area}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isPending ? (
                        <span className="text-[11px] font-semibold text-saffron bg-saffron-light px-2.5 py-0.5 rounded-full">
                          বাকি
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-ok bg-mint px-2.5 py-0.5 rounded-full">
                          খসড়া জমা
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenHistory(item)}
                        className="p-1 text-ink-muted hover:text-forest"
                        title="হিস্ট্রি"
                      >
                        <History className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Clean 2-Column Info */}
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-paper/60 rounded-xl border border-line text-xs">
                    <div>
                      <span className="text-[10px] text-ink-muted block font-medium">নির্ধারিত (প্রতিদিন)</span>
                      <div className="font-mono text-[11px] text-ink mt-0.5">
                        কিস্তি: {formatCurrency(expKisti)}
                      </div>
                      <div className="font-mono text-[11px] text-ink-muted">
                        সঞ্চয়: {formatCurrency(expSavings)}
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] text-ink-muted block font-medium">মোট সঞ্চয় স্থিতি</span>
                      <div className="font-mono text-xs font-bold text-teal-800 mt-0.5">
                        {formatCurrency(totalSavingsCumulative)}
                      </div>
                      <span className="text-[10px] text-ink-muted block">
                        (আজ সহ)
                      </span>
                    </div>
                  </div>

                  {/* Inputs (if not confirmed) */}
                  {!isConfirmed ? (
                    <div className="space-y-2.5">
                      {/* 2 Inputs: কিস্তি & সঞ্চয় */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-ink-muted font-medium mb-1">
                            আজকের কিস্তি (৳)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={item.kisti_amount === '' ? '' : item.kisti_amount}
                            onChange={(e) => handleKistiChange(item.member_id, e.target.value)}
                            placeholder="০"
                            className="w-full h-10 px-3 text-right font-mono text-sm font-bold bg-white border border-line focus:border-forest rounded-btn text-ink focus:outline-none"
                          />
                          <div className="flex items-center gap-2 mt-1 text-[10px]">
                            <button
                              type="button"
                              onClick={() => handleKistiChange(item.member_id, expKisti)}
                              className="text-forest hover:underline font-medium"
                            >
                              নির্ধারিত
                            </button>
                            <span className="text-ink-muted">·</span>
                            <button
                              type="button"
                              onClick={() => handleKistiChange(item.member_id, 0)}
                              className="text-brick hover:underline font-medium"
                            >
                              ০
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] text-ink-muted font-medium mb-1">
                            আজকের সঞ্চয় (৳)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={item.savings_amount === '' ? '' : item.savings_amount}
                            onChange={(e) => handleSavingsChange(item.member_id, e.target.value)}
                            placeholder="০"
                            className="w-full h-10 px-3 text-right font-mono text-sm font-bold bg-white border border-line focus:border-forest rounded-btn text-ink focus:outline-none"
                          />
                          <div className="flex items-center gap-2 mt-1 text-[10px]">
                            <span className="text-ink-muted font-mono">নির্ধারিত: {formatCurrency(expSavings)}</span>
                            <span className="text-ink-muted">·</span>
                            <button
                              type="button"
                              onClick={() => handleSavingsChange(item.member_id, expSavings)}
                              className="text-forest hover:underline font-medium"
                            >
                              নির্ধারিত
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Live Auto Total */}
                      <div className="flex items-center justify-between p-2.5 rounded-lg bg-forest/5 border border-forest/30">
                        <span className="text-xs font-semibold text-ink">
                          আজকের মোট আদায়:
                        </span>
                        <span className="text-sm font-bold font-mono text-forest">
                          {formatCurrency(amt)}
                        </span>
                      </div>

                      {/* Single Collect Button */}
                      <button
                        type="button"
                        onClick={() => handleCollectSingle(item.member_id)}
                        disabled={isSavingThis}
                        className={`w-full py-2.5 rounded-btn text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition ${
                          isPending
                            ? 'bg-forest hover:bg-forest-light text-white'
                            : 'bg-paper-dark hover:bg-paper text-ink border border-line'
                        }`}
                      >
                        {isSavingThis ? (
                          <RotateCw className="w-4 h-4 animate-spin" />
                        ) : isPending ? (
                          <CheckCircle className="w-4 h-4" />
                        ) : (
                          <Save className="w-4 h-4 text-forest" />
                        )}
                        <span>{isPending ? 'কালেকশন সেভ করুন' : 'ড্রাফট আপডেট করুন'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="p-2.5 bg-paper rounded-lg text-center text-xs font-mono">
                      <span className="text-ink-muted">আদায়কৃত: </span>
                      <span className="font-bold text-ink">
                        কিস্তি: {formatCurrency(curKisti)} · সঞ্চয়: {formatCurrency(curSavings)}
                      </span>
                      <div className="font-bold text-forest text-sm mt-0.5">
                        মোট: {formatCurrency(amt)}
                      </div>
                    </div>
                  )}

                  {/* Collector attribution */}
                  {item.collector_name && (
                    <div className="text-[11px] text-ink-muted flex items-center justify-between border-t border-line/50 pt-2">
                      <span>
                        সংগ্রাহক: <strong>{item.collector_name}</strong> (ID: #{item.collector_id})
                      </span>
                      {item.collected_at && (
                        <span>{formatTime(item.collected_at)}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      <ConfirmDayModal
        isOpen={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={handleConfirmDay}
        day={dayData?.day}
        totals={liveTotals}
        collections={items}
      />

      {/* Correction Modal (Admin) */}
      <CorrectionModal
        isOpen={correctionModalOpen}
        onClose={() => {
          setCorrectionModalOpen(false);
          setSelectedCorrectionCol(null);
        }}
        collection={selectedCorrectionCol}
        date={selectedDate}
        onSuccess={() => {
          setAlert({
            type: 'success',
            message: 'কালেকশন রেকর্ড সংশোধন করা হয়েছে এবং সংশোধন SMS কিউ করা হয়েছে।',
          });
          fetchDayData(selectedDate, selectedCollectorFilter);
        }}
      />

      {/* History Modal */}
      <CollectionHistoryModal
        isOpen={historyModalOpen}
        onClose={() => {
          setHistoryModalOpen(false);
          setSelectedHistoryMember(null);
        }}
        dayId={dayData?.day?.id}
        member={selectedHistoryMember}
      />

      {/* Mobile Sticky Final Submit Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-line p-3 shadow-lg md:hidden print:hidden">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="text-ink-muted font-medium">আজকের সংগৃহীত মোট:</span>
          <span className="text-base font-bold font-mono-num text-forest">
            {formatCurrency(liveTotals.collected_total)}
          </span>
        </div>
        {!isConfirmed ? (
          <button
            type="button"
            onClick={() => setConfirmModalOpen(true)}
            className="w-full py-2.5 bg-forest hover:bg-forest-light text-white rounded-btn text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>দিন শেষে ফাইনাল সাবমিট ও SMS</span>
          </button>
        ) : (
          <div className="w-full text-center py-2 text-xs font-semibold text-forest flex items-center justify-center gap-1.5 bg-mint/20 rounded-btn border border-mint/40">
            <CheckCircle2 className="w-4 h-4" />
            <span>আজকের কালেকশন শিট নিশ্চিত ও লক করা</span>
          </div>
        )}
      </div>
    </div>
  );
}
