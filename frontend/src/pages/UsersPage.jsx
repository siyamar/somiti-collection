import React, { useState, useEffect, useRef } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDate, formatTime, toBanglaDigits } from '../lib/format';
import {
  UserPlus,
  X,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Eye,
  EyeOff,
} from 'lucide-react';

// ০১৭১১০০০১১১ → ০১৭১১-০০০১১১
const formatPhone = (phone) => {
  if (!phone) return '';
  const p = String(phone);
  return toBanglaDigits(p.length === 11 ? `${p.slice(0, 5)}-${p.slice(5)}` : p);
};

// "আজ দুপুর ১২:৪০", "গতকাল সকাল ৯:০৫", "৫ দিন আগে", "২ মাস আগে", "১ বছর আগে"
const formatRelativeTime = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;

  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(new Date()) - startOf(d)) / 86400000);

  if (days <= 0) return `আজ ${formatTime(d)}`;
  if (days === 1) return `গতকাল ${formatTime(d)}`;
  if (days < 30) return `${toBanglaDigits(days)} দিন আগে`;
  if (days < 365) return `${toBanglaDigits(Math.floor(days / 30))} মাস আগে`;
  return `${toBanglaDigits(Math.floor(days / 365))} বছর আগে`;
};

const inputClass =
  'w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest';

function PasswordInput({ value, onChange, placeholder, required = true }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        required={required}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete="new-password"
        className={`${inputClass} pr-10`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        title={show ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
        aria-label={show ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
        className="absolute inset-y-0 right-0 px-3 flex items-center text-ink-muted hover:text-ink"
      >
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const successTimer = useRef(null);

  // Modals state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  // Form states
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState('collector');
  const [formPassword, setFormPassword] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [formError, setFormError] = useState('');

  const showSuccess = (msg) => {
    setSuccess(msg);
    clearTimeout(successTimer.current);
    successTimer.current = setTimeout(() => setSuccess(''), 3000);
  };

  useEffect(() => () => clearTimeout(successTimer.current), []);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await api.get('/users');
      setUsers(res.data.users);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'ব্যবহারকারীদের তালিকা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const closeModals = () => {
    setIsAddOpen(false);
    setEditingUser(null);
  };

  // Esc চাপলে খোলা modal বন্ধ হবে (সংরক্ষণ চলাকালীন নয়)
  const anyModalOpen = isAddOpen || !!editingUser;
  useEffect(() => {
    if (!anyModalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !actionLoading) closeModals();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anyModalOpen, actionLoading]);

  const openAddModal = () => {
    setFormName('');
    setFormPhone('');
    setFormRole('collector');
    setFormPassword('');
    setFormActive(true);
    setFormError('');
    setIsAddOpen(true);
  };

  const openEditModal = (u) => {
    setEditingUser(u);
    setFormName(u.name);
    setFormPhone(u.phone);
    setFormRole(u.role);
    setFormActive(u.is_active);
    setFormError('');
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setActionLoading(true);

    try {
      await api.post('/users', {
        name: formName,
        phone: formPhone,
        password: formPassword,
        role: formRole,
      });
      setIsAddOpen(false);
      showSuccess('নতুন ব্যবহারকারী সফলভাবে তৈরি হয়েছে!');
      fetchUsers();
    } catch (err) {
      setFormError(err.response?.data?.error?.message || 'ব্যবহারকারী তৈরি করতে সমস্যা হয়েছে');
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (editingUser.is_active && !formActive && !confirmDeactivate(editingUser)) return;

    setActionLoading(true);
    try {
      await api.put(`/users/${editingUser.id}`, {
        name: formName,
        phone: formPhone,
        role: formRole,
        is_active: formActive,
      });
      setEditingUser(null);
      showSuccess('ব্যবহারকারীর তথ্য সফলভাবে হালনাগাদ হয়েছে!');
      fetchUsers();
    } catch (err) {
      setFormError(err.response?.data?.error?.message || 'হালনাগাদ করতে সমস্যা হয়েছে');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmDeactivate = (user) =>
    window.confirm(
      `${user.name}-কে নিষ্ক্রিয় করতে চান?\n\nনিষ্ক্রিয় করলে তিনি আর লগইন করতে পারবেন না এবং এখন যেসব ডিভাইসে লগইন আছেন সেখান থেকেও বের হয়ে যাবেন।`
    );

  const handleToggleStatus = async (user) => {
    if (user.id === currentUser?.id) return;
    if (user.is_active && !confirmDeactivate(user)) return;

    try {
      await api.put(`/users/${user.id}`, {
        name: user.name,
        phone: user.phone,
        role: user.role,
        is_active: !user.is_active,
      });
      showSuccess(
        user.is_active ? `${user.name}-কে নিষ্ক্রিয় করা হয়েছে।` : `${user.name}-কে সক্রিয় করা হয়েছে।`
      );
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'অবস্থা পরিবর্তন করা সম্ভব হয়নি');
    }
  };

  const handleUnlock = async (user) => {
    try {
      await api.post(`/users/${user.id}/unlock`);
      showSuccess(`${user.name}-এর অ্যাকাউন্টের লক খুলে দেওয়া হয়েছে।`);
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'লক খোলা সম্ভব হয়নি');
    }
  };

  const getInitial = (name) => (name ? name.trim().charAt(0) : 'ব');
  const isEditingSelf = editingUser?.id === currentUser?.id;

  // কোডে/সার্ভারে যা আসলে প্রয়োগ হয় তার সাথে মিল রেখে — রুট বা সার্ভিসের নিয়ম বদলালে এটাও বদলাতে হবে
  // [কাজ, অ্যাডমিন, মাঠকর্মী] — true = ✓, false = ✕, string = শর্তসহ ✓
  const PERMISSIONS = [
    ['সদস্য যোগ ও তথ্য সম্পাদনা', true, true],
    ['কালেকশন শিট খোলা ও কালেকশন জমা (খসড়া)', true, 'আজ ও গতকাল'],
    ['জমা দেওয়া খসড়া কালেকশন পরিবর্তন', true, false],
    ['দিনের কালেকশন শিট নিশ্চিতকরণ (Confirm)', true, false],
    ['নিশ্চিত শিট সংশোধন (Correction) ও পুনরায় খোলা', true, false],
    ['দৈনিক ও মাসিক রিপোর্ট দেখা এবং এক্সেল ডাউনলোড', true, true],
    ['ব্যবহারকারী পরিচালনা (যোগ, সম্পাদনা, সক্রিয়/নিষ্ক্রিয়)', true, false],
    ['নিজের পাসওয়ার্ড পরিবর্তন', true, true],
    ['অন্য ব্যবহারকারীর পাসওয়ার্ড দেখা বা পরিবর্তন', false, false],
    ['প্রতিষ্ঠানের সেটিংস ও SMS কনফিগারেশন', true, false],
  ];

  const renderPerm = (v) =>
    v === false ? (
      <span className="text-brick font-bold">✕</span>
    ) : (
      <span className="text-ok font-bold">✓{typeof v === 'string' ? ` (${v})` : ''}</span>
    );

  // ---------- টেবিল ও মোবাইল কার্ড — দুই জায়গায় একই অংশ ----------

  const renderAvatar = (u) => (
    <div className="w-8 h-8 rounded-full bg-saffron/15 text-saffron-dark font-serif-bn font-bold text-xs flex items-center justify-center border border-saffron/20 shrink-0">
      {getInitial(u.name)}
    </div>
  );

  const renderNameBlock = (u) => (
    <div className="min-w-0">
      <div className="font-semibold text-ink">
        {u.name}
        {u.id === currentUser?.id && (
          <span className="ml-1.5 text-[10px] font-medium text-ink-muted">(আপনি)</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1 mt-0.5">
        {u.must_change_password && (
          <span className="text-[10px] text-saffron bg-saffron-light px-1.5 rounded font-medium">
            প্রথম লগইন / পাসওয়ার্ড বদলানো বাকি
          </span>
        )}
        {u.locked_until && (
          <span
            className="text-[10px] text-red-700 bg-red-50 px-1.5 rounded font-medium"
            title={`লক থাকবে: ${formatDate(u.locked_until)} ${formatTime(u.locked_until)} পর্যন্ত`}
          >
            লক করা
          </span>
        )}
      </div>
      {u.created_by_name && (
        <div
          className="text-[10px] text-ink-muted mt-0.5"
          title={u.created_at ? `যোগ করার তারিখ: ${formatDate(u.created_at)}` : undefined}
        >
          যোগ করেছেন: {u.created_by_name}
        </div>
      )}
    </div>
  );

  const renderRoleChip = (u) => (
    <span
      className={`inline-block text-xs px-2.5 py-0.5 rounded-full font-medium ${
        u.role === 'admin' ? 'bg-ink text-white' : 'bg-line/70 text-ink-light'
      }`}
    >
      {u.role === 'admin' ? 'অ্যাডমিন' : 'মাঠকর্মী'}
    </span>
  );

  const renderToggle = (u) => {
    const isSelf = u.id === currentUser?.id;
    return (
      <button
        type="button"
        role="switch"
        aria-checked={u.is_active}
        onClick={() => handleToggleStatus(u)}
        disabled={isSelf}
        title={
          isSelf
            ? 'নিজের অ্যাকাউন্ট নিষ্ক্রিয় করা যায় না'
            : u.is_active
            ? 'সক্রিয় (নিষ্ক্রিয় করতে ক্লিক করুন)'
            : 'নিষ্ক্রিয় (সক্রিয় করতে ক্লিক করুন)'
        }
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
          u.is_active ? 'bg-ok' : 'bg-line'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
            u.is_active ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
    );
  };

  const renderLastUpdate = (u) => {
    if (!u.updated_at) return '—';
    return (
      <>
        <span title={`${formatDate(u.updated_at)}, ${formatTime(u.updated_at)}`}>
          {formatRelativeTime(u.updated_at)}
        </span>
        {u.updated_by_name && (
          <div className="text-[10px] text-ink-light">
            {u.updated_by === u.id ? 'নিজে' : u.updated_by_name}
          </div>
        )}
      </>
    );
  };

  const renderLastLogin = (u) => {
    const rel = formatRelativeTime(u.last_login_at);
    return (
      <>
        <span title={u.last_login_at ? `${formatDate(u.last_login_at)}, ${formatTime(u.last_login_at)}` : undefined}>
          {rel || 'এখনো লগইন করেননি'}
        </span>
        {u.last_login_ip && (
          <div className="font-mono-num text-[10px] text-ink-light">IP: {u.last_login_ip}</div>
        )}
      </>
    );
  };

  const renderActions = (u, justify = 'justify-end') => (
    <div className={`flex flex-wrap items-center ${justify} gap-x-2 gap-y-1 text-xs font-medium`}>
      <button onClick={() => openEditModal(u)} className="text-forest hover:underline">
        সম্পাদনা
      </button>
      {u.locked_until && (
        <>
          <span className="text-line">•</span>
          <button onClick={() => handleUnlock(u)} className="text-red-700 hover:underline">
            লক খুলুন
          </button>
        </>
      )}
    </div>
  );

  const renderModalShell = (onClose, children) => (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !actionLoading) onClose();
      }}
    >
      <div className="bg-white rounded-card border border-line w-full max-w-md p-6 relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          aria-label="বন্ধ করুন"
          className="absolute top-4 right-4 text-ink-muted hover:text-ink p-1 rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>
        {children}
      </div>
    </div>
  );

  const renderFormError = () =>
    formError && (
      <div className="mb-4 p-3 bg-brick-light text-brick text-xs rounded-lg flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{formError}</span>
      </div>
    );

  const renderFormButtons = (onCancel, idleLabel, busyLabel) => (
    <div className="pt-2 flex items-center justify-end gap-3">
      <button
        type="button"
        onClick={onCancel}
        className="h-btn px-4 border border-line text-ink-light hover:bg-paper rounded-btn text-sm"
      >
        বাতিল
      </button>
      <button
        type="submit"
        disabled={actionLoading}
        className="h-btn px-5 bg-forest text-white rounded-btn hover:bg-forest-light text-sm font-medium disabled:opacity-50"
      >
        {actionLoading ? busyLabel : idleLabel}
      </button>
    </div>
  );

  const labelClass = 'block text-xs font-semibold text-ink-light mb-1';

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header and Title (Matches design/23-users.png) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif-bn text-2xl md:text-3xl font-bold text-ink tracking-tight">
            ব্যবহারকারী
          </h1>
          <p className="text-xs md:text-sm text-ink-light mt-1">
            যারা সিস্টেমে লগইন করেন: অ্যাডমিন ও মাঠকর্মী
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="h-btn px-4 bg-forest hover:bg-forest-light text-white text-sm font-medium rounded-btn flex items-center gap-2 shadow-sm transition-colors self-start sm:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          <span>নতুন ব্যবহারকারী</span>
        </button>
      </div>

      {/* Notifications */}
      {success && (
        <div className="p-3 bg-ok-light text-ok border border-ok/20 rounded-btn text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-brick-light text-brick border border-brick/20 rounded-btn text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Users list */}
      <div className="bg-white border border-line rounded-card overflow-hidden">
        {loading ? (
          <div className="py-8 text-center text-sm text-ink-muted">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-forest" />
            ব্যবহারকারীদের তথ্য লোড হচ্ছে...
          </div>
        ) : users.length === 0 ? (
          <div className="py-8 text-center text-sm text-ink-muted">কোনো ব্যবহারকারী পাওয়া যায়নি।</div>
        ) : (
          <>
            {/* Desktop / tablet: table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-paper border-b border-line text-xs font-semibold text-ink-light">
                  <tr>
                    <th className="py-3 px-4">নাম</th>
                    <th className="py-3 px-4">মোবাইল (লগইন)</th>
                    <th className="py-3 px-4 text-center">ভূমিকা</th>
                    <th className="py-3 px-4 text-center">সক্রিয়</th>
                    <th className="py-3 px-4">শেষ লগইন</th>
                    <th className="py-3 px-4">শেষ পরিবর্তন</th>
                    <th className="py-3 px-4 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-paper/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          {renderAvatar(u)}
                          {renderNameBlock(u)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-ink whitespace-nowrap">
                        {formatPhone(u.phone)}
                      </td>
                      <td className="py-3.5 px-4 text-center">{renderRoleChip(u)}</td>
                      <td className="py-3.5 px-4 text-center">{renderToggle(u)}</td>
                      <td className="py-3.5 px-4 text-xs text-ink-muted">{renderLastLogin(u)}</td>
                      <td className="py-3.5 px-4 text-xs text-ink-muted">{renderLastUpdate(u)}</td>
                      <td className="py-3.5 px-4 text-right">{renderActions(u)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile: cards */}
            <ul className="md:hidden divide-y divide-line">
              {users.map((u) => (
                <li key={u.id} className="p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    {renderAvatar(u)}
                    <div className="flex-1 min-w-0">{renderNameBlock(u)}</div>
                    {renderToggle(u)}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-mono-num text-ink">{formatPhone(u.phone)}</span>
                    {renderRoleChip(u)}
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs text-ink-muted">
                    <div>
                      <div className="text-ink-light">শেষ লগইন</div>
                      {renderLastLogin(u)}
                    </div>
                    <div>
                      <div className="text-ink-light">শেষ পরিবর্তন</div>
                      {renderLastUpdate(u)}
                    </div>
                  </div>
                  {renderActions(u, 'justify-start')}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Role Permissions Matrix Card (Matches design/23-users.png) */}
      <div className="bg-white border border-line rounded-card p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-line mb-4 gap-2">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-forest" />
            <h3 className="font-serif-bn font-bold text-base text-ink">
              ভূমিকা অনুযায়ী অনুমতি (Role Permissions)
            </h3>
          </div>
          <span className="text-[11px] font-mono-num text-ink-muted">
            কোডে নির্ধারিত · সার্ভার মিডলওয়্যারে যাচাইকৃত
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <th className="pb-2 font-semibold">কার্যক্রমের বিবরণ</th>
                <th className="pb-2 text-center w-24 sm:w-32 font-semibold">অ্যাডমিন</th>
                <th className="pb-2 text-center w-24 sm:w-32 font-semibold">মাঠকর্মী</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {PERMISSIONS.map(([label, admin, collector]) => (
                <tr key={label}>
                  <td className="py-2.5 pr-2 text-ink">{label}</td>
                  <td className="py-2.5 text-center">{renderPerm(admin)}</td>
                  <td className="py-2.5 text-center">{renderPerm(collector)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add User Modal */}
      {isAddOpen &&
        renderModalShell(() => setIsAddOpen(false), (
          <>
            <h3 className="text-lg font-bold font-serif-bn text-ink mb-1">নতুন ব্যবহারকারী যোগ করুন</h3>
            <p className="text-xs text-ink-light mb-4">
              নতুন এডমিন বা মাঠকর্মীর তথ্য ও প্রাথমিক পাসওয়ার্ড সেট করুন।
            </p>
            {renderFormError()}

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div>
                <label className={labelClass}>
                  পূর্ণ নাম <span className="text-brick">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="যেমন: ফারহানা ইয়াসমিন"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  মোবাইল নম্বর (লগইন আইডি) <span className="text-brick">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="017xxxxxxxx"
                  className={`${inputClass} font-mono-num`}
                />
              </div>

              <div>
                <label className={labelClass}>
                  ভূমিকা (Role) <span className="text-brick">*</span>
                </label>
                <select value={formRole} onChange={(e) => setFormRole(e.target.value)} className={inputClass}>
                  <option value="collector">মাঠকর্মী (Collector)</option>
                  <option value="admin">অ্যাডমিন (Admin)</option>
                </select>
              </div>

              <div>
                <label className={labelClass}>
                  সাময়িক পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) <span className="text-brick">*</span>
                </label>
                <PasswordInput
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড"
                />
                <p className="text-[11px] text-ink-muted mt-1">
                  এই পাসওয়ার্ডটি ব্যবহারকারীকে জানিয়ে দিন। প্রথম লগইনে তাকে নিজের নতুন পাসওয়ার্ড সেট করতে হবে।
                  এরপর অ্যাডমিন এই পাসওয়ার্ড দেখতে বা বদলাতে পারবেন না।
                </p>
              </div>

              {renderFormButtons(() => setIsAddOpen(false), 'সংরক্ষণ করুন', 'সংরক্ষণ হচ্ছে...')}
            </form>
          </>
        ))}

      {/* Edit User Modal */}
      {editingUser &&
        renderModalShell(() => setEditingUser(null), (
          <>
            <h3 className="text-lg font-bold font-serif-bn text-ink mb-1">ব্যবহারকারীর তথ্য সম্পাদনা</h3>
            <p className="text-xs text-ink-light mb-4">
              নাম, মোবাইল, ভূমিকা ও সক্রিয় অবস্থা পরিবর্তন করুন। পাসওয়ার্ড শুধু ব্যবহারকারী নিজে বদলাতে পারেন।
              {editingUser.created_by_name && (
                <span className="block mt-1 text-ink-muted">
                  যোগ করেছেন: {editingUser.created_by_name}
                  {editingUser.created_at && `, ${formatDate(editingUser.created_at)}`}
                </span>
              )}
              {editingUser.updated_at && (
                <span className="block text-ink-muted">
                  শেষ পরিবর্তন: {formatDate(editingUser.updated_at)}, {formatTime(editingUser.updated_at)}
                  {editingUser.updated_by_name && ` — ${editingUser.updated_by_name}`}
                </span>
              )}
            </p>
            {renderFormError()}

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label className={labelClass}>
                  পূর্ণ নাম <span className="text-brick">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  মোবাইল নম্বর <span className="text-brick">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>

              <div>
                <label className={labelClass}>
                  ভূমিকা (Role) <span className="text-brick">*</span>
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value)}
                  disabled={isEditingSelf}
                  className={`${inputClass} disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  <option value="collector">মাঠকর্মী (Collector)</option>
                  <option value="admin">অ্যাডমিন (Admin)</option>
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="activeCheck"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  disabled={isEditingSelf}
                  className="w-4 h-4 text-forest border-line rounded focus:ring-forest accent-forest disabled:opacity-60"
                />
                <label htmlFor="activeCheck" className="text-xs text-ink cursor-pointer font-medium">
                  ব্যবহারকারী সক্রিয় (Active) হিসেবে থাকবে
                </label>
              </div>

              {isEditingSelf && (
                <p className="text-[11px] text-ink-muted">
                  নিজের ভূমিকা ও সক্রিয় অবস্থা নিজে পরিবর্তন করা যায় না। নিজের পাসওয়ার্ড বদলাতে মেনুর "পাসওয়ার্ড পরিবর্তন" ব্যবহার করুন।
                </p>
              )}

              {renderFormButtons(() => setEditingUser(null), 'আপডেট করুন', 'আপডেট হচ্ছে...')}
            </form>
          </>
        ))}

    </div>
  );
}
