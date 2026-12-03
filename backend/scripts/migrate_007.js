import pool from '../src/db/pool.js';

// members টেবিলে loan_amount (মোট ঋণ) কলাম যোগ করে।
// বারবার চালালেও সমস্যা নেই — কলাম আগে থেকে থাকলে বাদ দেওয়া হয়।
async function run() {
  console.log('🔄 Running migration: 007_members_loan_amount...');

  const conn = await pool.getConnection();
  let failed = false;
  try {
    const [cols] = await conn.query("SHOW COLUMNS FROM members LIKE 'loan_amount'");
    if (cols.length === 0) {
      console.log('Adding members.loan_amount...');
      await conn.query('ALTER TABLE members ADD COLUMN loan_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER daily_amount');
    }

    console.log('✅ Migration 007 completed successfully!');
  } catch (err) {
    console.error('❌ Migration 007 failed:', err);
    failed = true;
  } finally {
    conn.release();
    await pool.end();
    process.exit(failed ? 1 : 0);
  }
}

run();
