import pool from '../src/db/pool.js';

async function run() {
  console.log('🔄 Running migration: 004_collection_edit_audit...');

  const conn = await pool.getConnection();
  try {
    // 1. collections: ref_id (আগের সারি), reason (বদলানোর কারণ), created_by (মূল মাঠকর্মী)
    const [refCols] = await conn.query("SHOW COLUMNS FROM collections LIKE 'ref_id'");
    if (refCols.length === 0) {
      console.log('Adding ref_id, reason, created_by to collections...');
      await conn.query(`
        ALTER TABLE collections
        ADD COLUMN ref_id INT UNSIGNED NULL AFTER is_latest,
        ADD COLUMN reason VARCHAR(255) NULL AFTER ref_id,
        ADD COLUMN created_by INT UNSIGNED NULL AFTER collected_by,
        ADD CONSTRAINT fk_collections_ref FOREIGN KEY (ref_id) REFERENCES collections(id),
        ADD CONSTRAINT fk_collections_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      `);

      // 2. পুরোনো ডাটা: প্রতিটি (day, member) চেইনের প্রথম সারিই মূল মাঠকর্মীর জমা।
      //    পরের সারিগুলো আগের সারিকে ref_id দিয়ে দেখাবে এবং মূল মাঠকর্মী/সময় রাখবে।
      console.log('Backfilling ref_id / created_by / collected_by / created_at from existing edit chains...');
      const [rows] = await conn.query(
        'SELECT id, day_id, member_id, collected_by, created_at FROM collections ORDER BY day_id, member_id, id'
      );
      let prev = null;
      let first = null;
      for (const r of rows) {
        const sameChain = prev && prev.day_id === r.day_id && prev.member_id === r.member_id;
        if (!sameChain) first = r;
        // updated_at নিজের মানেই রাখা হলো, যাতে ON UPDATE-এ সময় বদলে না যায়
        await conn.query(
          `UPDATE collections
           SET ref_id = ?, created_by = ?, collected_by = ?, created_at = ?, updated_at = updated_at
           WHERE id = ?`,
          [sameChain ? prev.id : null, first.collected_by, first.collected_by, first.created_at, r.id]
        );
        prev = r;
      }
    }

    console.log('✅ Migration 004 completed successfully!');
  } catch (err) {
    console.error('❌ Migration 004 failed:', err);
    process.exit(1);
  } finally {
    conn.release();
    process.exit(0);
  }
}

run();
