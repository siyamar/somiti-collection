import fs from 'fs';
import * as documentService from '../services/documentService.js';

const ids = (req) => ({
  memberId: parseInt(req.params.id, 10),
  docId: parseInt(req.params.docId, 10),
});

/** GET /api/members/:id/documents */
export async function listDocuments(req, res, next) {
  try {
    const documents = await documentService.listDocuments(ids(req).memberId);
    return res.json({ documents });
  } catch (err) {
    next(err);
  }
}

/** POST /api/members/:id/documents (multipart, field: documents) */
export async function addDocuments(req, res, next) {
  try {
    const documents = await documentService.addDocuments(ids(req).memberId, req.savedDocuments, req.user.id);
    return res.status(201).json({ documents, message: 'কাগজপত্র আপলোড হয়েছে।' });
  } catch (err) {
    next(err);
  }
}

/** GET /api/members/:id/documents/:docId/file  (?download=1 দিলে ডাউনলোড হয়) */
export async function sendDocumentFile(req, res, next) {
  try {
    const { memberId, docId } = ids(req);
    const file = await documentService.getDocumentFile(memberId, docId);
    if (!fs.existsSync(file.filePath)) {
      return res.status(404).json({ error: { message: 'ফাইলটি সার্ভারে পাওয়া যায়নি।' } });
    }
    const disposition = req.query.download ? 'attachment' : 'inline';
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${file.downloadName}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.sendFile(file.filePath);
  } catch (err) {
    next(err);
  }
}

/** DELETE /api/members/:id/documents/:docId (admin) */
export async function deleteDocument(req, res, next) {
  try {
    const { memberId, docId } = ids(req);
    const documents = await documentService.deleteDocument(memberId, docId);
    return res.json({ documents, message: 'কাগজটি মুছে ফেলা হয়েছে।' });
  } catch (err) {
    next(err);
  }
}
