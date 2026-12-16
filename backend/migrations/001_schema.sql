CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(11) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','collector') NOT NULL DEFAULT 'collector',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  must_change_password TINYINT(1) NOT NULL DEFAULT 1,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,
  -- পরপর ভুল পাসওয়ার্ডের সংখ্যা; 5 বার হলে locked_until পর্যন্ত লক থাকে
  failed_login_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  last_login_ip VARCHAR(45) NULL,
  password_changed_at DATETIME NULL,
  -- কোন এডমিন এই ইউজার তৈরি করেছেন (seed/প্রথম এডমিনের ক্ষেত্রে NULL)
  created_by INT UNSIGNED NULL,
  -- শেষবার কে এই ইউজারের তথ্য/পাসওয়ার্ড/অবস্থা বদলেছেন (লগইনের কারণে বদলায় না)
  updated_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS members (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(11) NOT NULL,
  nid VARCHAR(17) NULL,
  area VARCHAR(100) NOT NULL,
  address VARCHAR(255) NULL,
  nominee_name VARCHAR(100) NULL,
  nominee_phone VARCHAR(11) NULL,
  -- জামিনদার; সদস্য হলে guarantor_member_code-এ তার সদস্য কোড
  guarantor_name VARCHAR(100) NULL,
  guarantor_relation VARCHAR(50) NULL,
  guarantor_phone VARCHAR(11) NULL,
  guarantor_nid VARCHAR(20) NULL,
  guarantor_member_code VARCHAR(20) NULL,
  guarantor_photo_path VARCHAR(255) NULL,
  daily_kisti DECIMAL(12,2) NOT NULL DEFAULT 0,
  daily_savings DECIMAL(12,2) NOT NULL DEFAULT 0,
  daily_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  -- মোট ঋণ; বাকি ঋণ = loan_amount - নিশ্চিত দিনের মোট কিস্তি (আলাদা করে জমা রাখা হয় না)
  loan_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  photo_path VARCHAR(255) NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  joined_at DATE NOT NULL,
  collector_id INT UNSIGNED NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (collector_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_members_area (area, status),
  INDEX idx_members_collector (collector_id),
  INDEX idx_members_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ঋণ প্রদানের রেকর্ড; members.loan_amount = repay_amount-এর যোগফল,
-- members.daily_kisti = daily_kisti-এর যোগফল
CREATE TABLE IF NOT EXISTS loans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,              -- যত টাকা ঋণ দেওয়া হলো
  repay_amount DECIMAL(12,2) NOT NULL,        -- মোট যত টাকা ফেরত দিতে হবে
  duration_months TINYINT UNSIGNED NULL,      -- মেয়াদ (মাস); পূর্বের ঋণে NULL
  daily_kisti DECIMAL(12,2) NOT NULL DEFAULT 0,
  given_at DATE NOT NULL,
  due_date DATE NULL,
  note VARCHAR(255) NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (member_id) REFERENCES members(id),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_loans_member (member_id, given_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- সদস্যের কাগজপত্রের স্ক্যান; ডাউনলোডের নাম <সদস্য কোড>-<seq>
CREATE TABLE IF NOT EXISTS member_documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  seq INT UNSIGNED NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL DEFAULT 0,
  original_name VARCHAR(255) NULL,
  uploaded_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (member_id) REFERENCES members(id),
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_member_documents_seq (member_id, seq)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS collection_days (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  collect_date DATE NOT NULL UNIQUE,
  status ENUM('draft','confirmed') NOT NULL DEFAULT 'draft',
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_by INT UNSIGNED NOT NULL,
  confirmed_by INT UNSIGNED NULL,
  confirmed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (confirmed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS collections (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  day_id INT UNSIGNED NOT NULL,
  member_id INT UNSIGNED NOT NULL,
  expected_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  kisti_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  savings_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  expected_kisti DECIMAL(12,2) NOT NULL DEFAULT 0,
  expected_savings DECIMAL(12,2) NOT NULL DEFAULT 0,
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  note VARCHAR(255) NULL,
  -- draft → submitted (ফাইনাল সাবমিট); বদলানো হলে পুরোনো সারি 'edited' + is_latest = 0
  status VARCHAR(30) NOT NULL DEFAULT 'draft',
  is_latest TINYINT(1) NOT NULL DEFAULT 1,
  -- ref_id: এই সারি কোন আগের সারিকে বদলে এসেছে; reason: কেন বদলানো হয়েছে
  ref_id INT UNSIGNED NULL,
  reason VARCHAR(255) NULL,
  collected_by INT UNSIGNED NULL,
  -- created_by/created_at: মূল মাঠকর্মী ও প্রথম জমার সময় (এডিটেও বদলায় না)
  created_by INT UNSIGNED NULL,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (day_id) REFERENCES collection_days(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id),
  FOREIGN KEY (ref_id) REFERENCES collections(id),
  FOREIGN KEY (collected_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (updated_by) REFERENCES users(id),
  INDEX idx_coll_day (day_id),
  INDEX idx_coll_member (member_id),
  INDEX idx_coll_day_member_latest (day_id, member_id, is_latest),
  INDEX idx_coll_collected_by (collected_by),
  CHECK (amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS collection_corrections (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  collection_id INT UNSIGNED NOT NULL,
  old_amount DECIMAL(12,2) NOT NULL,
  new_amount DECIMAL(12,2) NOT NULL,
  reason VARCHAR(255) NOT NULL,
  corrected_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (collection_id) REFERENCES collections(id),
  FOREIGN KEY (corrected_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sms_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NULL,
  phone VARCHAR(11) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('pending','sending','sent','failed') NOT NULL DEFAULT 'pending',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_try_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  gateway_response TEXT NULL,
  day_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at DATETIME NULL,
  FOREIGN KEY (member_id) REFERENCES members(id),
  FOREIGN KEY (day_id) REFERENCES collection_days(id),
  INDEX idx_sms_queue (status, next_try_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  `key` VARCHAR(60) PRIMARY KEY,
  `value` TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO settings (`key`,`value`) VALUES
 ('org_name','সবুজ বাংলা সমবায় সমিতি লিঃ'),
 ('org_short','সবুজ বাংলা'),
 ('org_address',''),
 ('org_phone',''),
 ('logo_path','/logo.png'),
 ('member_code_next','1'),
 ('sms_enabled','1'),
 ('sms_api_url',''),
 ('sms_api_key',''),
 ('sms_sender_id',''),
 ('sms_template','সবুজ বাংলা সমিতি\n{date}\nকিস্তি {kisti} বাকি {loan_due}\nসঞ্চয় {savings} মোট {total_savings}')
ON DUPLICATE KEY UPDATE `key`=`key`;
