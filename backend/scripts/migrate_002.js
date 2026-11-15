import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pool from '../src/db/pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function run() {
  console.log('🔄 Running migration: 002_collector_and_audit...');

  const conn = await pool.getConnection();
  try {
    // 1. Check if collector_id exists in members
    const [cols] = await conn.query("SHOW COLUMNS FROM members LIKE 'collector_id'");
    if (cols.length === 0) {
      console.log('Adding collector_id to members...');
      await conn.query(`
        ALTER TABLE members 
        ADD COLUMN collector_id INT UNSIGNED NULL AFTER created_by,
        ADD CONSTRAINT fk_members_collector FOREIGN KEY (collector_id) REFERENCES users(id) ON DELETE SET NULL,
        ADD INDEX idx_members_collector (collector_id)
      `);
      console.log('Assigning demo members to collectors...');
      await conn.query('UPDATE members SET collector_id = 3 WHERE id <= 8');
      await conn.query('UPDATE members SET collector_id = 2 WHERE id > 8');
    }

    // 2. Check if uq_day_member exists on collections
    const [keys] = await conn.query("SHOW KEYS FROM collections WHERE Key_name = 'uq_day_member'");
    if (keys.length > 0) {
      console.log('Adding index on day_id...');
      await conn.query('ALTER TABLE collections ADD INDEX idx_coll_day (day_id)');
      console.log('Dropping uq_day_member index from collections...');
      await conn.query('ALTER TABLE collections DROP INDEX uq_day_member');
    }

    // 3. Check if status, is_latest, collected_by exist on collections
    const [statusCols] = await conn.query("SHOW COLUMNS FROM collections LIKE 'status'");
    if (statusCols.length === 0) {
      console.log('Adding status, is_latest, collected_by, created_at to collections...');
      await conn.query(`
        ALTER TABLE collections
        ADD COLUMN status ENUM('draft', 'submitted') NOT NULL DEFAULT 'draft' AFTER note,
        ADD COLUMN is_latest TINYINT(1) NOT NULL DEFAULT 1 AFTER status,
        ADD COLUMN collected_by INT UNSIGNED NULL AFTER is_latest,
        ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER updated_at,
        ADD CONSTRAINT fk_collections_collector FOREIGN KEY (collected_by) REFERENCES users(id) ON DELETE SET NULL,
        ADD INDEX idx_coll_day_member_latest (day_id, member_id, is_latest),
        ADD INDEX idx_coll_collected_by (collected_by)
      `);

      await conn.query(`
        UPDATE collections c
        JOIN collection_days cd ON cd.id = c.day_id
        SET c.status = IF(cd.status = 'confirmed', 'submitted', 'draft'),
            c.is_latest = 1,
            c.collected_by = c.updated_by
      `);
    }

    console.log('✅ Migration 002 completed successfully!');
  } catch (err) {
    console.error('❌ Migration failed:', err);
    process.exit(1);
  } finally {
    conn.release();
    process.exit(0);
  }
}

run();
