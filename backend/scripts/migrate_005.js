import pool from '../src/db/pool.js';

// users টেবিলে লগইন সিকিউরিটি ও অডিট ফিল্ড যোগ করে।
// বারবার চালালেও সমস্যা নেই — যে কলাম আগে থেকে আছে তা বাদ দেওয়া হয়।
const COLUMNS = [
  ['failed_login_count', 'TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER token_version'],
  ['locked_until', 'DATETIME NULL AFTER failed_login_count'],
  ['last_login_ip', 'VARCHAR(45) NULL AFTER last_login_at'],
  ['password_changed_at', 'DATETIME NULL AFTER last_login_ip'],
  ['created_by', 'INT UNSIGNED NULL AFTER password_changed_at'],
  [
    'updated_at',
    'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at',
  ],
];

async function run() {
  console.log('🔄 Running migration: 005_user_security_fields...');

  const conn = await pool.getConnection();
  let failed = false;
  try {
    for (const [name, definition] of COLUMNS) {
      const [cols] = await conn.query('SHOW COLUMNS FROM users LIKE ?', [name]);
      if (cols.length === 0) {
        console.log(`Adding users.${name}...`);
        await conn.query(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
        if (name === 'created_by') {
          await conn.query(
            'ALTER TABLE users ADD CONSTRAINT fk_users_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL'
          );
        }
      }
    }

    // পুরোনো ইউজার: পাসওয়ার্ড কবে বদলেছে জানা নেই, তাই তৈরির সময়টাই ধরা হলো
    await conn.query(
      'UPDATE users SET password_changed_at = created_at, updated_at = updated_at WHERE password_changed_at IS NULL'
    );

    console.log('✅ Migration 005 completed successfully!');
  } catch (err) {
    console.error('❌ Migration 005 failed:', err);
    failed = true;
  } finally {
    conn.release();
    await pool.end();
    process.exit(failed ? 1 : 0);
  }
}

run();
