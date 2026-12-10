import pool from '../src/db/pool.js';

// ঋণ প্রদানের আলাদা রেকর্ডের জন্য loans টেবিল তৈরি করে (পরিশোধের পরিমাণ, মেয়াদ, দৈনিক কিস্তি সহ)।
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
        repay_amount DECIMAL(12,2) NOT NULL,
        duration_months TINYINT UNSIGNED NULL,
        daily_kisti DECIMAL(12,2) NOT NULL DEFAULT 0,
        given_at DATE NOT NULL,
        due_date DATE NULL,
        note VARCHAR(255) NULL,
        created_by INT UNSIGNED NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (member_id) REFERENCES members(id),
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
        INDEX idx_loans_member (member_id, given_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // আগের সংস্করণে তৈরি loans টেবিলে নতুন কলামগুলো যোগ করা
    const addCols = [
      ['repay_amount', 'DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER amount'],
      ['duration_months', 'TINYINT UNSIGNED NULL AFTER repay_amount'],
      ['daily_kisti', 'DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER duration_months'],
      ['due_date', 'DATE NULL AFTER given_at'],
    ];
    for (const [col, def] of addCols) {
      const [cols] = await conn.query('SHOW COLUMNS FROM loans LIKE ?', [col]);
      if (cols.length === 0) {
        console.log(`Adding loans.${col}...`);
        await conn.query(`ALTER TABLE loans ADD COLUMN ${col} ${def}`);
        if (col === 'repay_amount') {
          await conn.query('UPDATE loans SET repay_amount = amount');
        }
      }
    }

    const [res] = await conn.query(`
      INSERT INTO loans (member_id, amount, repay_amount, given_at, note)
      SELECT m.id, m.loan_amount, m.loan_amount, m.joined_at, 'পূর্বের ঋণ'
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
