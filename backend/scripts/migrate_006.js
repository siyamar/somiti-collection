import pool from '../src/db/pool.js';

// users টেবিলে updated_by (শেষবার কে বদলেছেন) কলাম যোগ করে।
// বারবার চালালেও সমস্যা নেই — কলাম আগে থেকে থাকলে বাদ দেওয়া হয়।
async function run() {
  console.log('🔄 Running migration: 006_users_updated_by...');

  const conn = await pool.getConnection();
  let failed = false;
  try {
    const [cols] = await conn.query("SHOW COLUMNS FROM users LIKE 'updated_by'");
    if (cols.length === 0) {
      console.log('Adding users.updated_by...');
      await conn.query('ALTER TABLE users ADD COLUMN updated_by INT UNSIGNED NULL AFTER created_by');
      await conn.query(
        'ALTER TABLE users ADD CONSTRAINT fk_users_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL'
      );
    }

    console.log('✅ Migration 006 completed successfully!');
  } catch (err) {
    console.error('❌ Migration 006 failed:', err);
    failed = true;
  } finally {
    conn.release();
    await pool.end();
    process.exit(failed ? 1 : 0);
  }
}

run();
