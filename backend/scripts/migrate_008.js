import pool from '../src/db/pool.js';

// ঋণ প্রদানের আলাদা রেকর্ডের জন্য loans টেবিল তৈরি করে।
// আগে থেকে যাদের loan_amount > 0 কিন্তু কোনো ঋণ রেকর্ড নেই, তাদের জন্য একটি "পূর্বের ঋণ" রেকর্ড বসায়,
// যাতে members.loan_amount = loans.amount-এর যোগফল থাকে।
// বারবার চালালেও সমস্যা নেই।
async function run() {
  console.log('🔄 Running migration: 008_loans...');

  const conn = await pool.getConnection();
  let failed = false;
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS loans (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        member_id INT UNSIGNED NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        given_at DATE NOT NULL,
        note VARCHAR(255) NULL,
        created_by INT UNSIGNED NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (member_id) REFERENCES members(id),
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
        INDEX idx_loans_member (member_id, given_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [res] = await conn.query(`
      INSERT INTO loans (member_id, amount, given_at, note)
      SELECT m.id, m.loan_amount, m.joined_at, 'পূর্বের ঋণ'
      FROM members m
      WHERE m.loan_amount > 0
        AND NOT EXISTS (SELECT 1 FROM loans l WHERE l.member_id = m.id)
    `);
    console.log(`Opening loan rows added: ${res.affectedRows}`);

    console.log('✅ Migration 008 completed successfully!');
  } catch (err) {
    console.error('❌ Migration 008 failed:', err);
    failed = true;
  } finally {
    conn.release();
    await pool.end();
    process.exit(failed ? 1 : 0);
  }
}

run();
