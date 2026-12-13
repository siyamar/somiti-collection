import pool from './pool.js';

// সার্ভার চালু হওয়ার সময় নতুন কলামগুলো না থাকলে যোগ করে দেয়।
// Hostinger shared hosting-এ টার্মিনাল নেই, তাই মাইগ্রেশন আলাদা করে চালানো যায় না।
// বারবার চালালেও সমস্যা নেই — কলাম আগে থেকে থাকলে কিছু করে না।
const MEMBER_COLUMNS = [
  // migration 009: জামিনদার
  ['guarantor_name', 'VARCHAR(100) NULL AFTER nominee_phone'],
  ['guarantor_relation', 'VARCHAR(50) NULL AFTER guarantor_name'],
  ['guarantor_phone', 'VARCHAR(11) NULL AFTER guarantor_relation'],
  ['guarantor_nid', 'VARCHAR(20) NULL AFTER guarantor_phone'],
  ['guarantor_member_code', 'VARCHAR(20) NULL AFTER guarantor_nid'],
];

export async function ensureSchema() {
  try {
    for (const [col, def] of MEMBER_COLUMNS) {
      const [cols] = await pool.query('SHOW COLUMNS FROM members LIKE ?', [col]);
      if (cols.length === 0) {
        await pool.query(`ALTER TABLE members ADD COLUMN ${col} ${def}`);
        console.log(`🛠️  members.${col} কলাম যোগ করা হয়েছে`);
      }
    }
  } catch (err) {
    // ডাটাবেস সমস্যায় সার্ভার বন্ধ না করে শুধু লগ রাখা
    console.error('❌ ensureSchema failed:', err);
  }
}
