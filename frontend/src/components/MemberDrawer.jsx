import React, { useState, useEffect } from 'react';
import api from '../api/client';
import MemberDocuments, { DocumentViewer } from './MemberDocuments';
import { X, Upload, AlertCircle, CheckCircle2, User, Phone, MapPin, Calendar, DollarSign, Image } from 'lucide-react';

// ডিফল্ট হিসেবে একই array; প্রতি রেন্ডারে নতুন [] দিলে নিচের effect ফর্ম বারবার রিসেট করে
const NO_AREAS = [];

export default function MemberDrawer({ isOpen, onClose, member = null, onSaved, areas = NO_AREAS }) {
  const isEdit = Boolean(member?.id);

  // Form states
  const [memberCode, setMemberCode] = useState('');
  const [name, setName] = useState('');
  const [fatherOrSpouse, setFatherOrSpouse] = useState('');
  const [dob, setDob] = useState('');
  const [phone, setPhone] = useState('');
  const [nid, setNid] = useState('');
  const [profession, setProfession] = useState('');

  const [village, setVillage] = useState('');
  const [union, setUnion] = useState('');
  const [upazilaDistrict, setUpazilaDistrict] = useState('');

  const [nomineeName, setNomineeName] = useState('');
  const [nomineeRelation, setNomineeRelation] = useState('ছেলে');
  const [nomineePhone, setNomineePhone] = useState('');

  const [guarantorName, setGuarantorName] = useState('');
  const [guarantorRelation, setGuarantorRelation] = useState('');
  const [guarantorPhone, setGuarantorPhone] = useState('');
  const [guarantorNid, setGuarantorNid] = useState('');
  const [guarantorMemberCode, setGuarantorMemberCode] = useState('');
  const [guarantorPhotoFile, setGuarantorPhotoFile] = useState(null);
  const [guarantorPhotoPreview, setGuarantorPhotoPreview] = useState(null);
  const [guarantorPhotoOpen, setGuarantorPhotoOpen] = useState(false);

  // নতুন সদস্যের কাগজপত্র: সদস্য সেভ হওয়ার পর আপলোড হয়
  const [pendingDocuments, setPendingDocuments] = useState([]);

  const [area, setArea] = useState('');
  const [newAreaInput, setNewAreaInput] = useState('');
  const [isCustomArea, setIsCustomArea] = useState(false);
  const [joinedAt, setJoinedAt] = useState('');
  const [dailyAmount, setDailyAmount] = useState('0');
  const [loanAmount, setLoanAmount] = useState('0');
  const [collectorId, setCollectorId] = useState('');
  const [collectors, setCollectors] = useState([]);

  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Load collectors list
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

  // Populate data when editing
  useEffect(() => {
    if (member) {
      setMemberCode(member.member_code || '');
      setName(member.name || '');
      setPhone(member.phone || '');
      setNid(member.nid || '');
      setArea(member.area || '');
      setDailyAmount(String(Number(member.daily_amount) || 0));
      setLoanAmount(String(Number(member.loan_amount) || 0));
      setCollectorId(member.collector_id ? String(member.collector_id) : '');
      setJoinedAt(member.joined_at ? member.joined_at.split('T')[0] : '');
      setNomineeName(member.nominee_name || '');
      setNomineePhone(member.nominee_phone || '');
      setGuarantorName(member.guarantor_name || '');
      setGuarantorRelation(member.guarantor_relation || '');
      setGuarantorPhone(member.guarantor_phone || '');
      setGuarantorNid(member.guarantor_nid || '');
      setGuarantorMemberCode(member.guarantor_member_code || '');
      setGuarantorPhotoFile(null);
      setGuarantorPhotoPreview(member.guarantor_photo_path || null);

      // Parse address parts if stored as comma separated
      if (member.address) {
        const parts = member.address.split(',').map((s) => s.trim());
        setVillage(parts[0] || '');
        setUnion(parts[1] || '');
        setUpazilaDistrict(parts.slice(2).join(', ') || '');
      } else {
        setVillage('');
        setUnion('');
        setUpazilaDistrict('');
      }

      setPhotoPreview(member.photo_path || null);
    } else {
      // Defaults for new member
      resetForm();
      const today = new Date().toISOString().split('T')[0];
      setJoinedAt(today);
    }
  }, [member, isOpen, areas]);

  const resetForm = () => {
    setMemberCode('');
    setName('');
    setFatherOrSpouse('');
    setDob('');
    setPhone('');
    setNid('');
    setProfession('');
    setVillage('');
    setUnion('');
    setUpazilaDistrict('');
    setNomineeName('');
    setNomineeRelation('ছেলে');
    setNomineePhone('');
    setGuarantorName('');
    setGuarantorRelation('');
    setGuarantorPhone('');
    setGuarantorNid('');
    setGuarantorMemberCode('');
    setGuarantorPhotoFile(null);
    setGuarantorPhotoPreview(null);
    setPendingDocuments([]);
    setArea('');
    setIsCustomArea(false);
    setNewAreaInput('');
    setDailyAmount('0');
    setLoanAmount('0');
    setCollectorId('');
    setPhotoFile(null);
    setPhotoPreview(null);
    setError('');
    setSuccess('');
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setError('ছবির আকার সর্বোচ্চ 2 মেগাবাইট (2MB) হতে পারবে।');
      return;
    }

    setPhotoFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setPhotoPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleGuarantorPhotoChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('জামিনদারের ছবির আকার সর্বোচ্চ 2 মেগাবাইট (2MB) হতে পারবে।');
      return;
    }
    setGuarantorPhotoFile(file);
    const reader = new FileReader();
    reader.onloadend = () => setGuarantorPhotoPreview(reader.result);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e, addAnother = false) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    // Normalize phone
    let cleanPhone = phone.trim().replace(/[\s-]/g, '');
    if (cleanPhone.startsWith('+88')) cleanPhone = cleanPhone.slice(3);
    if (cleanPhone.startsWith('88')) cleanPhone = cleanPhone.slice(2);

    if (!/^01[3-9]\d{8}$/.test(cleanPhone)) {
      setError('মোবাইল নম্বরটি সঠিক 11 ডিজিটের বাংলাদেশি নম্বর হতে হবে (যেমন: 017xxxxxxxx)');
      return;
    }

    const cleanCode = memberCode.trim();
    if (!cleanCode) {
      setError('সদস্য আইডি দিন');
      return;
    }

    const selectedArea = isCustomArea ? newAreaInput.trim() : area;

    // Build combined address
    const fullAddress = [village, union, upazilaDistrict].filter(Boolean).join(', ');

    const formData = new FormData();
    formData.append('member_code', cleanCode);
    formData.append('name', name.trim());
    formData.append('phone', cleanPhone);
    if (nid.trim()) formData.append('nid', nid.trim());
    if (selectedArea) formData.append('area', selectedArea);
    if (fullAddress) formData.append('address', fullAddress);
    if (nomineeName.trim()) formData.append('nominee_name', nomineeName.trim());
    if (nomineePhone.trim()) formData.append('nominee_phone', nomineePhone.trim());
    if (guarantorName.trim()) formData.append('guarantor_name', guarantorName.trim());
    if (guarantorRelation.trim()) formData.append('guarantor_relation', guarantorRelation.trim());
    if (guarantorPhone.trim()) formData.append('guarantor_phone', guarantorPhone.trim());
    if (guarantorNid.trim()) formData.append('guarantor_nid', guarantorNid.trim());
    if (guarantorMemberCode.trim()) formData.append('guarantor_member_code', guarantorMemberCode.trim().toUpperCase());
    formData.append('daily_amount', dailyAmount || '0');
    if (!isEdit) formData.append('loan_amount', loanAmount || '0');
    if (joinedAt) formData.append('joined_at', joinedAt);
    if (collectorId) formData.append('collector_id', collectorId);

    if (photoFile) {
      formData.append('photo', photoFile);
    }
    if (guarantorPhotoFile) {
      formData.append('guarantor_photo', guarantorPhotoFile);
    }

    setLoading(true);
    try {
      if (isEdit) {
        await api.put(`/members/${member.id}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setSuccess('সদস্যের তথ্য সফলভাবে হালনাগাদ হয়েছে!');
      } else {
        const res = await api.post('/members', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const newId = res.data?.member?.id;
        if (newId && pendingDocuments.length > 0) {
          const docsForm = new FormData();
          pendingDocuments.forEach((f) => docsForm.append('documents', f));
          try {
            await api.post(`/members/${newId}/documents`, docsForm, {
              headers: { 'Content-Type': 'multipart/form-data' },
            });
          } catch (docErr) {
            // সদস্য ভর্তি হয়ে গেছে; কাগজ পরে সদস্যের "সম্পাদনা" থেকে যোগ করা যাবে
            onSaved();
            setError(`সদস্য ভর্তি হয়েছে, কিন্তু কাগজপত্র আপলোড হয়নি: ${docErr.response?.data?.error?.message || 'আবার চেষ্টা করুন'}`);
            return;
          }
        }
        setSuccess('নতুন সদস্য সফলভাবে ভর্তি করা হয়েছে!');
      }

      onSaved();

      if (addAnother && !isEdit) {
        resetForm();
        setJoinedAt(new Date().toISOString().split('T')[0]);
      } else {
        setTimeout(() => {
          onClose();
        }, 800);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'সদস্য সংরক্ষণ করতে সমস্যা হয়েছে');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 !m-0 z-50 overflow-clip bg-black/40 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-4xl bg-paper h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="bg-white border-b border-line px-6 py-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-serif-bn text-xl font-bold text-ink">
              {isEdit ? 'সদস্য তথ্য সম্পাদনা' : 'নতুন সদস্য ভর্তি'}
            </h2>
            <p className="text-xs text-ink-light mt-0.5">
              তারকা (*) চিহ্নিত ঘরগুলো পূরণ করা বাধ্যতামূলক
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-btn px-4 border border-line text-ink-light hover:bg-paper rounded-btn text-xs font-medium"
            >
              বাতিল
            </button>
            {!isEdit && (
              <button
                type="button"
                onClick={(e) => handleSubmit(e, true)}
                disabled={loading}
                className="h-btn px-4 bg-white border border-forest text-forest hover:bg-mint rounded-btn text-xs font-medium"
              >
                সংরক্ষণ করে আরেকটি
              </button>
            )}
            <button
              type="button"
              onClick={(e) => handleSubmit(e, false)}
              disabled={loading}
              className="h-btn px-5 bg-forest text-white hover:bg-forest-light rounded-btn text-xs font-medium flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <span>{loading ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}</span>
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-6 p-3.5 bg-brick-light text-brick border border-brick/20 rounded-btn text-xs flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mb-6 p-3.5 bg-ok-light text-ok border border-ok/20 rounded-btn text-xs flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Cols: Form Sections */}
            <div className="lg:col-span-2 space-y-6">
              {/* Section 1: ব্যক্তিগত তথ্য */}
              <div className="bg-white border border-line rounded-card p-5 space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-line text-forest font-bold text-sm">
                  <span className="w-5 h-5 rounded-full bg-forest text-white text-xs flex items-center justify-center font-mono-num">
                    1
                  </span>
                  <span>ব্যক্তিগত তথ্য</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      সদস্য আইডি <span className="text-brick">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={memberCode}
                      onChange={(e) => setMemberCode(e.target.value)}
                      placeholder="যেমন: 101"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm font-mono-num text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      সদস্যের নাম <span className="text-brick">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="যেমন: শিউলি রানী"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      পিতা / স্বামীর নাম
                    </label>
                    <input
                      type="text"
                      value={fatherOrSpouse}
                      onChange={(e) => setFatherOrSpouse(e.target.value)}
                      placeholder="যেমন: বিমল চন্দ্র দাস"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      মোবাইল নম্বর <span className="text-brick">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="017xxxxxxxx"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm font-mono-num text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      NID নম্বর
                    </label>
                    <input
                      type="text"
                      value={nid}
                      onChange={(e) => setNid(e.target.value)}
                      placeholder="জাতীয় পরিচয়পত্র নম্বর"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm font-mono-num text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      পেশা
                    </label>
                    <input
                      type="text"
                      value={profession}
                      onChange={(e) => setProfession(e.target.value)}
                      placeholder="যেমন: দর্জি / গৃহিণী"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: ঠিকানা */}
              <div className="bg-white border border-line rounded-card p-5 space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-line text-forest font-bold text-sm">
                  <span className="w-5 h-5 rounded-full bg-forest text-white text-xs flex items-center justify-center font-mono-num">
                    2
                  </span>
                  <span>ঠিকানা</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      গ্রাম / মহল্লা
                    </label>
                    <input
                      type="text"
                      value={village}
                      onChange={(e) => setVillage(e.target.value)}
                      placeholder="যেমন: গোবিন্দপুর"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      ইউনিয়ন / ডাকঘর
                    </label>
                    <input
                      type="text"
                      value={union}
                      onChange={(e) => setUnion(e.target.value)}
                      placeholder="যেমন: ধামরাই"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      উপজেলা ও জেলা
                    </label>
                    <input
                      type="text"
                      value={upazilaDistrict}
                      onChange={(e) => setUpazilaDistrict(e.target.value)}
                      placeholder="যেমন: ধামরাই, ঢাকা"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: নমিনি */}
              <div className="bg-white border border-line rounded-card p-5 space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-line text-forest font-bold text-sm">
                  <span className="w-5 h-5 rounded-full bg-forest text-white text-xs flex items-center justify-center font-mono-num">
                    3
                  </span>
                  <span>নমিনি (সদস্যের অবর্তমানে যিনি টাকা পাবেন)</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      নমিনির নাম
                    </label>
                    <input
                      type="text"
                      value={nomineeName}
                      onChange={(e) => setNomineeName(e.target.value)}
                      placeholder="যেমন: সুমন দাস"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      সম্পর্ক
                    </label>
                    <select
                      value={nomineeRelation}
                      onChange={(e) => setNomineeRelation(e.target.value)}
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    >
                      <option value="ছেলে">ছেলে</option>
                      <option value="মেয়ে">মেয়ে</option>
                      <option value="স্বামী">স্বামী</option>
                      <option value="স্ত্রী">স্ত্রী</option>
                      <option value="মা">মা</option>
                      <option value="বাবা">বাবা</option>
                      <option value="ভাই">ভাই</option>
                      <option value="বোন">বোন</option>
                      <option value="অন্যান্য">অন্যান্য</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      নমিনির মোবাইল
                    </label>
                    <input
                      type="tel"
                      value={nomineePhone}
                      onChange={(e) => setNomineePhone(e.target.value)}
                      placeholder="017xxxxxxxx"
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm font-mono-num text-ink focus:outline-none focus:border-forest"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: জামিনদার */}
              <div className="bg-white border border-line rounded-card p-5 space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-line text-forest font-bold text-sm">
                  <span className="w-5 h-5 rounded-full bg-forest text-white text-xs flex items-center justify-center font-mono-num">
                    4
                  </span>
                  <span>জামিনদার (ঋণের জন্য যিনি দায়িত্ব নেবেন)</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      জামিনদারের নাম
                    </label>
                    <input
                      type="text"
                      value={guarantorName}
                      onChange={(e) => setGuarantorName(e.target.value)}
                      placeholder="যেমন: আব্দুল করিম"
                      maxLength={100}
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      সম্পর্ক
                    </label>
                    <input
                      type="text"
                      list="guarantor-relations"
                      value={guarantorRelation}
                      onChange={(e) => setGuarantorRelation(e.target.value)}
                      placeholder="যেমন: ভাই / প্রতিবেশী"
                      maxLength={50}
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                    />
                    <datalist id="guarantor-relations">
                      {['বাবা', 'মা', 'স্বামী', 'স্ত্রী', 'ছেলে', 'মেয়ে', 'ভাই', 'বোন', 'আত্মীয়', 'প্রতিবেশী', 'বন্ধু'].map((r) => (
                        <option key={r} value={r} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      জামিনদারের মোবাইল
                    </label>
                    <input
                      type="tel"
                      value={guarantorPhone}
                      onChange={(e) => setGuarantorPhone(e.target.value)}
                      placeholder="017xxxxxxxx"
                      maxLength={11}
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm font-mono-num text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      জামিনদারের NID নম্বর
                    </label>
                    <input
                      type="text"
                      value={guarantorNid}
                      onChange={(e) => setGuarantorNid(e.target.value)}
                      placeholder="জাতীয় পরিচয়পত্র নম্বর"
                      maxLength={20}
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm font-mono-num text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      সদস্য অ্যাকাউন্ট নম্বর (সদস্য হলে)
                    </label>
                    <input
                      type="text"
                      value={guarantorMemberCode}
                      onChange={(e) => setGuarantorMemberCode(e.target.value)}
                      placeholder="যেমন: M00002"
                      maxLength={20}
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm font-mono-num text-ink focus:outline-none focus:border-forest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      জামিনদারের ছবি
                    </label>
                    <div className="h-input flex items-center gap-2.5 px-1.5 bg-paper border border-dashed border-line rounded-input hover:border-forest transition-colors">
                      {guarantorPhotoPreview && (
                        // ছবিতে ক্লিক করলে বড় করে দেখায়
                        <button
                          type="button"
                          onClick={() => setGuarantorPhotoOpen(true)}
                          title="বড় করে দেখুন"
                          className="h-[calc(100%-8px)] aspect-square shrink-0 rounded-md border border-line overflow-hidden hover:ring-2 hover:ring-forest/40 transition"
                        >
                          <img src={guarantorPhotoPreview} alt="জামিনদারের ছবি" className="w-full h-full object-cover" />
                        </button>
                      )}
                      {/* relative: লুকানো ইনপুট এই বক্সের ভেতরেই থাকে, নইলে ফাইল বাছাইয়ের পর ড্রয়ার সরে যায় */}
                      <label className="relative flex-1 min-w-0 h-full flex items-center gap-2.5 cursor-pointer group">
                        <input
                          type="file"
                          accept="image/png, image/jpeg, image/jpg, image/webp"
                          onChange={handleGuarantorPhotoChange}
                          className="sr-only"
                        />
                        {!guarantorPhotoPreview && (
                          <span className="h-[calc(100%-8px)] aspect-square shrink-0 rounded-md bg-mint text-forest flex items-center justify-center group-hover:scale-105 transition-transform">
                            <Upload className="w-4 h-4" />
                          </span>
                        )}
                        <span className="text-xs text-ink-light leading-tight min-w-0">
                          <span className="block font-medium text-forest truncate group-hover:underline">
                            {guarantorPhotoPreview ? 'ছবি বদলান' : 'ছবি আপলোড'}
                          </span>
                          <span className="block text-[10px] text-ink-muted font-mono-num">JPG / PNG, 2 MB</span>
                        </span>
                      </label>
                    </div>
                    {guarantorPhotoOpen && guarantorPhotoPreview && (
                      <DocumentViewer
                        items={[{
                          key: 'guarantor',
                          name: `জামিনদারের ছবি${guarantorName.trim() ? ` · ${guarantorName.trim()}` : ''}`,
                          src: guarantorPhotoPreview,
                          pdf: false,
                          downloadName: `${memberCode.trim() || 'member'}-guarantor.jpg`,
                        }]}
                        index={0}
                        onIndexChange={() => {}}
                        onClose={() => setGuarantorPhotoOpen(false)}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Section 5: সমিতি ও সদস্যপদ */}
              <div className="bg-white border border-line rounded-card p-5 space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-line text-forest font-bold text-sm">
                  <span className="w-5 h-5 rounded-full bg-forest text-white text-xs flex items-center justify-center font-mono-num">
                    5
                  </span>
                  <span>সমিতি ও সদস্যপদ</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      সমিতি / এলাকা
                    </label>
                    {!isCustomArea ? (
                      <div className="space-y-1.5">
                        <select
                          value={area}
                          onChange={(e) => {
                            if (e.target.value === '__custom__') {
                              setIsCustomArea(true);
                            } else {
                              setArea(e.target.value);
                            }
                          }}
                          className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                        >
                          <option value="">— নেই —</option>
                          {(area && !areas.includes(area) ? [area, ...areas] : areas).map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                          <option value="__custom__">+ নতুন সমিতি যোগ করুন...</option>
                        </select>
                      </div>
                    ) : (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newAreaInput}
                          onChange={(e) => setNewAreaInput(e.target.value)}
                          placeholder="নতুন সমিতির নাম লিখুন"
                          className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                        />
                        <button
                          type="button"
                          onClick={() => setIsCustomArea(false)}
                          className="px-2 border border-line rounded-btn text-xs text-ink-muted hover:bg-paper"
                        >
                          তালিকা
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      ভর্তির তারিখ
                    </label>
                    <input
                      type="date"
                      value={joinedAt}
                      onChange={(e) => setJoinedAt(e.target.value)}
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      দৈনিক সঞ্চয় (নির্ধারিত)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                        ৳
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="10"
                        value={dailyAmount}
                        onChange={(e) => setDailyAmount(e.target.value)}
                        className="w-full h-input pl-8 pr-3 bg-paper border border-line rounded-input text-sm font-mono-num font-semibold text-forest focus:outline-none focus:border-forest"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      {isEdit ? 'মোট ঋণ' : 'ভর্তির সময় ঋণ (না থাকলে 0)'}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                        ৳
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={loanAmount}
                        readOnly={isEdit}
                        onChange={(e) => setLoanAmount(e.target.value)}
                        className={`w-full h-input pl-8 pr-3 bg-paper border border-line rounded-input text-sm font-mono-num font-semibold text-forest focus:outline-none focus:border-forest ${isEdit ? 'opacity-70 cursor-not-allowed' : ''}`}
                      />
                    </div>
                    {isEdit && (
                      <p className="text-[11px] text-ink-muted mt-1">
                        নতুন ঋণ দিতে সদস্যের পাতার "ঋণ" অংশে "ঋণ দিন" ব্যবহার করুন।
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-light mb-1">
                      দায়িত্বপ্রাপ্ত মাঠকর্মী
                    </label>
                    <select
                      value={collectorId}
                      onChange={(e) => setCollectorId(e.target.value)}
                      className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest cursor-pointer"
                    >
                      <option value="">মাঠকর্মী নির্ধারণ করুন (ঐচ্ছিক)...</option>
                      {collectors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (ID: #{c.id})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Col: Photo & Info Sidebar (Matches design/11-member_form.png) */}
            <div className="space-y-6">
              {/* Photo Upload Box */}
              <div className="bg-white border border-line rounded-card p-5 text-center">
                <label className="block text-xs font-bold text-ink-light uppercase mb-3">
                  সদস্যের ছবি
                </label>

                <label className="border-2 border-dashed border-line rounded-xl p-4 flex flex-col items-center justify-center relative hover:border-forest transition-colors group cursor-pointer bg-paper/40">
                  <input
                    type="file"
                    accept="image/png, image/jpeg, image/jpg, image/webp"
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />

                  {photoPreview ? (
                    <div className="relative">
                      <img
                        src={photoPreview}
                        alt="সদস্যের ছবি"
                        className="w-36 h-36 object-cover rounded-xl border border-line shadow-sm"
                      />
                      <span className="mt-2 block text-xs text-forest font-medium">
                        ছবি পরিবর্তন করতে ক্লিক করুন
                      </span>
                    </div>
                  ) : (
                    <div className="py-6 flex flex-col items-center">
                      <div className="w-12 h-12 rounded-full bg-mint text-forest flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                        <Upload className="w-6 h-6" />
                      </div>
                      <span className="text-xs font-bold text-ink">ছবি আপলোড</span>
                      <span className="text-[11px] text-ink-muted mt-1 font-mono-num">
                        JPG / PNG, 2 MB পর্যন্ত
                      </span>
                    </div>
                  )}
                </label>

                <p className="text-[11px] text-ink-muted mt-3">
                  মোবাইলে সরাসরি ক্যামেরা দিয়েও ছবি তোলা যাবে
                </p>
              </div>

              {/* Member Code Preview Card */}
              <div className="bg-white border border-line rounded-card p-5">
                <span className="text-xs font-semibold text-ink-muted uppercase block">
                  সদস্য কোড
                </span>
                <div className="text-2xl font-bold font-mono-num text-forest mt-1">
                  {memberCode.trim() || '—'}
                </div>
                <p className="text-xs text-ink-light mt-1">
                  প্রতিটি সদস্যের আইডি আলাদা হতে হবে।
                </p>
              </div>

              {/* Duplicate check info card */}
              <div className="bg-mint/40 border border-forest/20 rounded-card p-4 text-xs text-ink-light leading-relaxed">
                <strong className="text-forest block mb-1">ডুপ্লিকেট যাচাই:</strong>
                একই মোবাইল বা NID দিয়ে অন্য কোনো সদস্য ভর্তি থাকলে সিস্টেম স্বয়ংক্রিয়ভাবে সতর্ক করবে।
              </div>

              {/* সদস্যের কাগজপত্র */}
              <MemberDocuments
                memberId={member?.id}
                memberCode={memberCode}
                pendingFiles={pendingDocuments}
                onPendingChange={setPendingDocuments}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
