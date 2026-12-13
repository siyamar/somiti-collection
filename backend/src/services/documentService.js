import fs from 'fs';
import path from 'path';
import pool from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { documentsDir } from '../middleware/upload.js';

function notFound(message) {
  const err = new Error(message);
  err.status = 404;
  return err;
}

async function getMemberCode(db, memberId) {
  const [rows] = await db.query('SELECT member_code FROM members WHERE id = ?', [memberId]);
  if (rows.length === 0) throw notFound('সদস্য খুঁজে পাওয়া যায়নি।');
  return rows[0].member_code;
}

// ফাইলের নাম সবসময় সদস্যের বর্তমান কোড দিয়ে: A10001-1.jpg, A10001-2.pdf
function displayName(memberCode, doc) {
  const ext = doc.mime_type === 'application/pdf' ? 'pdf' : 'jpg';
  return `${memberCode}-${doc.seq}.${ext}`;
}

function toApi(memberId, memberCode, doc) {
  return {
    id: doc.id,
    seq: doc.seq,
    name: displayName(memberCode, doc),
    mime_type: doc.mime_type,
    size_bytes: doc.size_bytes,
    original_name: doc.original_name,
    created_at: doc.created_at,
    url: `/api/members/${memberId}/documents/${doc.id}/file`,
  };
}

export async function listDocuments(memberId) {
  const memberCode = await getMemberCode(pool, memberId);
  const [rows] = await pool.query(
    'SELECT * FROM member_documents WHERE member_id = ? ORDER BY seq',
    [memberId]
  );
  return rows.map((d) => toApi(memberId, memberCode, d));
}

/**
 * সেভ হওয়া ফাইলগুলো সদস্যের নামে যোগ করে। নম্বর বর্তমান সবচেয়ে বড় নম্বরের পর থেকে চলে
 * (মাঝের কোনো কাগজ মুছলে সেই নম্বর ফাঁকা থাকে; শেষেরটা মুছলে পরের আপলোড সেই নম্বর পায়)।
 */
export async function addDocuments(memberId, savedFiles, userId) {
  try {
    await withTransaction(async (conn) => {
      const [members] = await conn.query('SELECT id FROM members WHERE id = ? FOR UPDATE', [memberId]);
      if (members.length === 0) throw notFound('সদস্য খুঁজে পাওয়া যায়নি।');

      const [[{ maxSeq }]] = await conn.query(
        'SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM member_documents WHERE member_id = ?',
        [memberId]
      );
      let seq = Number(maxSeq);
      for (const f of savedFiles) {
        seq += 1;
        await conn.query(
          `INSERT INTO member_documents (member_id, seq, file_name, mime_type, size_bytes, original_name, uploaded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [memberId, seq, f.file_name, f.mime_type, f.size_bytes, f.original_name, userId || null]
        );
      }
    });
  } catch (err) {
    // ডাটাবেসে না উঠলে ডিস্কের ফাইলগুলোও মুছে ফেলা
    for (const f of savedFiles) fs.promises.unlink(path.join(documentsDir, f.file_name)).catch(() => {});
    throw err;
  }
  return listDocuments(memberId);
}

async function getDocument(memberId, docId) {
  const [rows] = await pool.query(
    'SELECT * FROM member_documents WHERE id = ? AND member_id = ?',
    [docId, memberId]
  );
  if (rows.length === 0) throw notFound('কাগজটি খুঁজে পাওয়া যায়নি।');
  return rows[0];
}

export async function getDocumentFile(memberId, docId) {
  const doc = await getDocument(memberId, docId);
  const memberCode = await getMemberCode(pool, memberId);
  return {
    filePath: path.join(documentsDir, doc.file_name),
    downloadName: displayName(memberCode, doc),
    mimeType: doc.mime_type,
  };
}

export async function deleteDocument(memberId, docId) {
  const doc = await getDocument(memberId, docId);
  await pool.query('DELETE FROM member_documents WHERE id = ?', [doc.id]);
  await fs.promises.unlink(path.join(documentsDir, doc.file_name)).catch(() => {});
  return listDocuments(memberId);
}
