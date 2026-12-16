import pool from './pool.js';
import { DEFAULT_SMS_TEMPLATE, OLD_DEFAULT_SMS_TEMPLATES } from '../services/sms/template.js';

// সার্ভার চালু হওয়ার সময় নতুন কলাম/টেবিল না থাকলে যোগ করে দেয়।
// Hostinger shared hosting-এ টার্মিনাল নেই, তাই মাইগ্রেশন আলাদা করে চালানো যায় না।
// বারবার চালালেও সমস্যা নেই — আগে থেকে থাকলে কিছু করে না।
const MEMBER_COLUMNS = [
  // migration 009: জামিনদার
  ['guarantor_name', 'VARCHAR(100) NULL AFTER nominee_phone'],
  ['guarantor_relation', 'VARCHAR(50) NULL AFTER guarantor_name'],
  ['guarantor_phone', 'VARCHAR(11) NULL AFTER guarantor_relation'],
  ['guarantor_nid', 'VARCHAR(20) NULL AFTER guarantor_phone'],
  ['guarantor_member_code', 'VARCHAR(20) NULL AFTER guarantor_nid'],
  // migration 010: জামিনদারের ছবি
  ['guarantor_photo_path', 'VARCHAR(255) NULL AFTER guarantor_member_code'],
];

// migration 010: সদস্যের কাগজপত্র (NID, দলিল ইত্যাদির স্ক্যান)।
// seq = সদস্যের কততম কাগজ; ডাউনলোডের নাম হয় <সদস্য কোড>-<seq>, যেমন A10001-2
export const MEMBER_DOCUMENTS_TABLE = `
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
`;

export async function ensureSchema() {
  try {
    for (const [col, def] of MEMBER_COLUMNS) {
      const [cols] = await pool.query('SHOW COLUMNS FROM members LIKE ?', [col]);
      if (cols.length === 0) {
        await pool.query(`ALTER TABLE members ADD COLUMN ${col} ${def}`);
        console.log(`🛠️  members.${col} কলাম যোগ করা হয়েছে`);
      }
    }
    await pool.query(MEMBER_DOCUMENTS_TABLE);

    const [tpl] = await pool.query(
      `INSERT INTO settings (\`key\`, \`value\`) VALUES ('sms_template', ?)
       ON DUPLICATE KEY UPDATE \`value\` = IF(\`value\` IS NULL OR \`value\` = '' OR \`value\` IN (?), VALUES(\`value\`), \`value\`)`,
      [DEFAULT_SMS_TEMPLATE, OLD_DEFAULT_SMS_TEMPLATES]
    );
    if (tpl.affectedRows > 0 && tpl.changedRows !== 0) {
      console.log('🛠️  SMS টেমপ্লেট নতুন ছোট (1 SMS) ফরম্যাটে বদলানো হয়েছে');
    }
  } catch (err) {
    // ডাটাবেস সমস্যায় সার্ভার বন্ধ না করে শুধু লগ রাখা
    console.error('❌ ensureSchema failed:', err);
  }
}
