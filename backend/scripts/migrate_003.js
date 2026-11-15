import pool from '../src/db/pool.js';

async function run() {
  console.log('🔄 Running migration: 003_kisti_and_edited_status...');

  const conn = await pool.getConnection();
  try {
    // 1. Members table: daily_kisti & daily_savings
    const [memCols] = await conn.query("SHOW COLUMNS FROM members LIKE 'daily_kisti'");
    if (memCols.length === 0) {
      console.log('Adding daily_kisti and daily_savings to members...');
      await conn.query(`
        ALTER TABLE members
        ADD COLUMN daily_kisti DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER nominee_phone,
        ADD COLUMN daily_savings DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER daily_kisti
      `);

      console.log('Setting initial daily_kisti and daily_savings for existing members...');
      await conn.query(`
        UPDATE members
        SET daily_savings = ROUND(daily_amount * 0.4),
            daily_kisti = daily_amount - ROUND(daily_amount * 0.4)
      `);
    }

    // 2. Collections table: status VARCHAR(30), kisti_amount, savings_amount, expected_kisti, expected_savings
    console.log('Modifying collections status column to VARCHAR(30)...');
    await conn.query(`
      ALTER TABLE collections
      MODIFY COLUMN status VARCHAR(30) NOT NULL DEFAULT 'draft'
    `);

    const [colKistiCols] = await conn.query("SHOW COLUMNS FROM collections LIKE 'kisti_amount'");
    if (colKistiCols.length === 0) {
      console.log('Adding kisti_amount, savings_amount, expected_kisti, expected_savings to collections...');
      await conn.query(`
        ALTER TABLE collections
        ADD COLUMN kisti_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER expected_amount,
        ADD COLUMN savings_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER kisti_amount,
        ADD COLUMN expected_kisti DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER savings_amount,
        ADD COLUMN expected_savings DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER expected_kisti
      `);

      console.log('Populating kisti_amount and savings_amount for existing collections...');
      await conn.query(`
        UPDATE collections
        SET savings_amount = ROUND(amount * 0.4),
            kisti_amount = amount - ROUND(amount * 0.4),
            expected_savings = ROUND(expected_amount * 0.4),
            expected_kisti = expected_amount - ROUND(expected_amount * 0.4)
      `);
    }

    console.log('✅ Migration 003 completed successfully!');
  } catch (err) {
    console.error('❌ Migration 003 failed:', err);
    process.exit(1);
  } finally {
    conn.release();
    process.exit(0);
  }
}

run();
