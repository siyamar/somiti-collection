import pool from '../src/db/pool.js';

// members টেবিলে জামিনদারের তথ্যের 5টি কলাম যোগ করে:
// নাম, সম্পর্ক, মোবাইল, NID, আর জামিনদার নিজে সদস্য হলে তার সদস্য কোড (অ্যাকাউন্ট নম্বর)।
// বারবার চালালেও সমস্যা নেই — কলাম আগে থেকে থাকলে বাদ দেওয়া হয়।
async function run() {
  console.log('🔄 Running migration: 009_members_guarantor...');

  const conn = await pool.getConnection();
  let failed = false;
  try {
    const addCols = [
      ['guarantor_name', 'VARCHAR(100) NULL AFTER nominee_phone'],
      ['guarantor_relation', 'VARCHAR(50) NULL AFTER guarantor_name'],
      ['guarantor_phone', 'VARCHAR(11) NULL AFTER guarantor_relation'],
      ['guarantor_nid', 'VARCHAR(20) NULL AFTER guarantor_phone'],
      ['guarantor_member_code', 'VARCHAR(20) NULL AFTER guarantor_nid'],
    ];
    for (const [col, def] of addCols) {
      const [cols] = await conn.query('SHOW COLUMNS FROM members LIKE ?', [col]);
      if (cols.length === 0) {
        console.log(`Adding members.${col}...`);
        await conn.query(`ALTER TABLE members ADD COLUMN ${col} ${def}`);
      }
    }

    console.log('✅ Migration 009 completed successfully!');
  } catch (err) {
    console.error('❌ Migration 009 failed:', err);
    failed = true;
  } finally {
    conn.release();
    await pool.end();
    process.exit(failed ? 1 : 0);
  }
}

run();
