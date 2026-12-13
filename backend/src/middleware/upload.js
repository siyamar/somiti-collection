import multer from 'multer';
import sharp from 'sharp';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = env.UPLOADS_DIR;

// Ensure uploads directory exists
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer memory storage
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    const err = new Error('শুধুমাত্র JPG, JPEG অথবা PNG ফরম্যাটের ছবি আপলোড করা যাবে।');
    err.status = 400;
    cb(err, false);
  }
};

export const upload = multer({
  storage,
  limits: {
    fileSize: 2 * 1024 * 1024, // 2MB max
  },
  fileFilter,
});

// সদস্যের ছবি ও জামিনদারের ছবি একসাথে
export const uploadMemberPhotos = upload.fields([
  { name: 'photo', maxCount: 1 },
  { name: 'guarantor_photo', maxCount: 1 },
]);

async function savePortrait(buffer, prefix) {
  const randomSuffix = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const filename = `${prefix}_${randomSuffix}.jpg`;
  await sharp(buffer)
    .rotate() // মোবাইলের ছবি উল্টো না দেখায়
    .resize(400, 400, { fit: 'cover', position: 'center' })
    .jpeg({ quality: 85 })
    .toFile(path.join(uploadsDir, filename));
  return `/uploads/${filename}`;
}

/**
 * uploadMemberPhotos-এর পরে: ছবিগুলো ছোট করে সেভ করে,
 * req.savedPhotos = { photo?: '/uploads/..', guarantor_photo?: '/uploads/..' }
 */
export async function processMemberPhotos(req, res, next) {
  req.savedPhotos = {};
  try {
    const photo = req.files?.photo?.[0];
    const guarantorPhoto = req.files?.guarantor_photo?.[0];
    if (photo) req.savedPhotos.photo = await savePortrait(photo.buffer, 'member');
    if (guarantorPhoto) req.savedPhotos.guarantor_photo = await savePortrait(guarantorPhoto.buffer, 'guarantor');
    next();
  } catch (err) {
    console.error('Sharp photo processing error:', err);
    return res.status(400).json({
      error: {
        message: 'ছবি প্রসেসিং করতে সমস্যা হয়েছে। অনুগ্রহ করে অন্য ছবি নির্বাচন করুন।',
      },
    });
  }
}

// ---- সদস্যের কাগজপত্র ----
// /uploads স্ট্যাটিক ফোল্ডারের বাইরে রাখা, যাতে লগইন ছাড়া কেউ খুলতে না পারে
export const documentsDir = path.join(uploadsDir, '..', `${path.basename(uploadsDir)}_documents`);
if (!fs.existsSync(documentsDir)) {
  fs.mkdirSync(documentsDir, { recursive: true });
}

export const DOCUMENT_MAX_FILES = 10;
const DOCUMENT_MAX_BYTES = 8 * 1024 * 1024;
const DOCUMENT_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];

export const uploadDocuments = multer({
  storage,
  limits: { fileSize: DOCUMENT_MAX_BYTES, files: DOCUMENT_MAX_FILES },
  fileFilter: (req, file, cb) => {
    if (DOCUMENT_TYPES.includes(file.mimetype)) return cb(null, true);
    const err = new Error('শুধু ছবি (JPG, PNG) অথবা PDF ফাইল আপলোড করা যাবে।');
    err.status = 400;
    cb(err, false);
  },
}).array('documents', DOCUMENT_MAX_FILES);

/**
 * uploadDocuments-এর পরে: ছবি হলে পড়ার মতো মাপে (সর্বোচ্চ 2000px) JPG করে, PDF হলে যেমন আছে তেমন সেভ করে।
 * req.savedDocuments = [{ file_name, mime_type, size_bytes, original_name }]
 */
export async function processDocuments(req, res, next) {
  const files = req.files || [];
  if (files.length === 0) {
    return res.status(400).json({ error: { message: 'অন্তত একটি ফাইল নির্বাচন করুন।' } });
  }
  const saved = [];
  try {
    for (const file of files) {
      const randomSuffix = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const isPdf = file.mimetype === 'application/pdf';
      const filename = `doc_${randomSuffix}.${isPdf ? 'pdf' : 'jpg'}`;
      const outputPath = path.join(documentsDir, filename);
      if (isPdf) {
        await fs.promises.writeFile(outputPath, file.buffer);
      } else {
        await sharp(file.buffer)
          .rotate()
          .resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 85 })
          .toFile(outputPath);
      }
      const { size } = await fs.promises.stat(outputPath);
      saved.push({
        file_name: filename,
        mime_type: isPdf ? 'application/pdf' : 'image/jpeg',
        size_bytes: size,
        original_name: Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 255),
      });
    }
    req.savedDocuments = saved;
    next();
  } catch (err) {
    // অর্ধেক সেভ হওয়া ফাইল মুছে ফেলা
    for (const f of saved) fs.promises.unlink(path.join(documentsDir, f.file_name)).catch(() => {});
    console.error('Document processing error:', err);
    return res.status(400).json({
      error: { message: 'ফাইল প্রসেসিং করতে সমস্যা হয়েছে। অন্য ফাইল দিয়ে চেষ্টা করুন।' },
    });
  }
}

/**
 * Middleware that optimizes uploaded image with Sharp and saves it to disk
 */
export async function processPhoto(req, res, next) {
  if (!req.file) {
    return next();
  }

  try {
    const randomSuffix = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const filename = `member_${randomSuffix}.jpg`;
    const outputPath = path.join(uploadsDir, filename);

    await sharp(req.file.buffer)
      .resize(400, 400, {
        fit: 'cover',
        position: 'center',
      })
      .jpeg({ quality: 85 })
      .toFile(outputPath);

    // Attach web-accessible relative path to req.file
    req.file.savedPath = `/uploads/${filename}`;
    req.file.savedFilename = filename;
    next();
  } catch (err) {
    console.error('Sharp photo processing error:', err);
    return res.status(400).json({
      error: {
        message: 'ছবি প্রসেসিং করতে সমস্যা হয়েছে। অনুগ্রহ করে অন্য ছবি নির্বাচন করুন।',
      },
    });
  }
}

/**
 * Middleware that processes and optimizes organization logo upload
 */
export async function processLogo(req, res, next) {
  if (!req.file) {
    return res.status(400).json({
      error: {
        message: 'লোগো ফাইল নির্বাচন করা আবশ্যক।',
      },
    });
  }

  try {
    const randomSuffix = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const filename = `logo_${randomSuffix}.png`;
    const outputPath = path.join(uploadsDir, filename);

    await sharp(req.file.buffer)
      .resize(400, 400, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png({ quality: 90 })
      .toFile(outputPath);

    // Also update frontend/public/logo.png if accessible so site-wide static logo updates
    const frontendPublicLogo = path.resolve(__dirname, '../../../frontend/public/logo.png');
    try {
      if (fs.existsSync(path.dirname(frontendPublicLogo))) {
        fs.copyFileSync(outputPath, frontendPublicLogo);
      }
    } catch (copyErr) {
      // Non-fatal if public directory is not writable
    }

    req.file.savedPath = `/uploads/${filename}`;
    req.file.savedFilename = filename;
    next();
  } catch (err) {
    console.error('Sharp logo processing error:', err);
    return res.status(400).json({
      error: {
        message: 'লোগো প্রসেসিং করতে সমস্যা হয়েছে। অনুগ্রহ করে পিএনজি বা জেপিজি ফাইল নির্বাচন করুন।',
      },
    });
  }
}

