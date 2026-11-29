import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';

if (!process.env.DATABASE_URL) {
  console.warn('⚠️ DATABASE_URL belum diset di environment / .env. Pastikan DATABASE_URL dikonfigurasi sebelum menjalankan aplikasi.');
}

// Setup Optional Cloudinary Configuration
if (process.env.CLOUDINARY_URL) {
  cloudinary.config({
    cloudinary_url: process.env.CLOUDINARY_URL,
  });
} else if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_URL ||
      (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)
  );
}

function getCloudinaryPublicId(url: string): string | null {
  if (!url || !url.includes('cloudinary.com')) return null;
  const match = url.match(/\/upload\/(?:v\d+\/)?([^\.]+)/);
  return match ? match[1] : null;
}

async function uploadToCloudinary(buffer: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: 'genbi_proofs',
        resource_type: 'auto',
      },
      (error, result) => {
        if (error) return reject(error);
        if (!result?.secure_url) {
          return reject(new Error('Upload Cloudinary tidak menghasilkan secure_url'));
        }
        resolve(result.secure_url);
      }
    );
    uploadStream.end(buffer);
  });
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SECRET_KEY = process.env.JWT_SECRET || (() => {
  console.warn('⚠️ JWT_SECRET belum diset di .env, menggunakan secret sementara di memori.');
  return crypto.randomBytes(32).toString('hex');
})();

const prisma = new PrismaClient();

// Ensure uploads directory exists (uses /tmp on Vercel serverless, local disk on VPS)
const UPLOAD_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'uploads', 'proofs')
  : path.join(process.cwd(), 'uploads', 'proofs');

try {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
} catch (e) {
  console.warn('Upload directory initialization notice:', e);
}

// Helper to remove stored file from Cloudinary, MySQL Database, and local VPS disk
async function deleteStoredFile(urlOrFileName: string | null) {
  if (!urlOrFileName) return;

  if (urlOrFileName.includes('cloudinary.com')) {
    const publicId = getCloudinaryPublicId(urlOrFileName);
    if (publicId) {
      try {
        await cloudinary.uploader.destroy(publicId);
      } catch (e) {
        console.warn('Gagal menghapus file dari Cloudinary:', publicId, e);
      }
    }
  }

  const fileName = urlOrFileName.includes('/') ? urlOrFileName.split('/').pop() : urlOrFileName;
  if (!fileName) return;

  try {
    await prisma.proofFile.deleteMany({
      where: { fileName },
    });
  } catch (e) {
    console.warn('Gagal menghapus file dari database MySQL:', fileName, e);
  }

  const baseUploadDir = path.resolve(UPLOAD_DIR);
  const safeFileName = path.basename(fileName);
  const localPath = path.resolve(baseUploadDir, safeFileName);
  if (localPath.startsWith(baseUploadDir + path.sep) && fs.existsSync(localPath)) {
    try {
      fs.unlinkSync(localPath);
    } catch (e) {
      console.warn('Gagal menghapus file lokal:', localPath, e);
    }
  }
}

function parseBase64Image(dataUrl: string): { buffer: Buffer; mimeType: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.includes('base64,')) return null;
  const parts = dataUrl.split('base64,');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mimeType.toLowerCase())) {
    return null;
  }
  const buffer = Buffer.from(parts[1], 'base64');
  if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) return null;
  return { buffer, mimeType };
}

async function saveImageFile(buffer: Buffer, originalName = 'image.jpg', mimeType = 'image/jpeg'): Promise<string> {
  const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
  const originalExt = path.extname(originalName || '').toLowerCase();
  const ext = originalExt && originalExt !== '.heic' && originalExt !== '.heif' ? originalExt : '.jpg';
  const baseClean = originalName ? path.basename(originalName, originalExt).replace(/[^a-zA-Z0-9]/g, '') : 'img';
  const fileName = `${uniqueSuffix}-${baseClean || 'img'}${ext}`;
  const contentType = mimeType && mimeType !== 'application/octet-stream' ? mimeType : 'image/jpeg';

  let filePublicUrl = '';
  if (isCloudinaryConfigured()) {
    try {
      filePublicUrl = await uploadToCloudinary(buffer);
    } catch (cloudErr: any) {
      console.warn('Cloudinary upload failed, falling back to local VPS/MySQL storage:', cloudErr?.message);
    }
  }

  if (!filePublicUrl) {
    try {
      const filePath = path.join(UPLOAD_DIR, fileName);
      fs.writeFileSync(filePath, buffer);
    } catch (diskErr) {
      console.warn('Failed to write local disk file:', diskErr);
    }

    try {
      await prisma.proofFile.upsert({
        where: { fileName },
        create: {
          fileName,
          mimeType: contentType,
          data: buffer,
          size: buffer.length,
        },
        update: {
          mimeType: contentType,
          data: buffer,
          size: buffer.length,
        },
      });
    } catch (dbErr) {
      console.warn('Failed to write proofFile backup to MySQL:', dbErr);
    }

    filePublicUrl = `/uploads/proofs/${fileName}`;
  }

  return filePublicUrl;
}

function normalizeStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((v) => String(v ?? ''));
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v ?? ''));
    } catch {}
  }
  return [];
}

function normalizeNumberArray(val: unknown): number[] {
  if (Array.isArray(val)) return val.map(Number).filter(Number.isFinite);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map(Number).filter(Number.isFinite);
    } catch {}
  }
  return [];
}

// Self-Hosted Biometric 128-D Descriptor Verification (No External API / No Rate Limits)
const FACE_DESCRIPTOR_LENGTH = 128;
const STRICT_FACE_DISTANCE_THRESHOLD = 0.50;

function parseAndValidateDescriptor(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length !== FACE_DESCRIPTOR_LENGTH) return null;
  const parsed: number[] = [];
  let normSq = 0;
  for (const val of raw) {
    const num = Number(val);
    if (!Number.isFinite(num) || Math.abs(num) > 5) return null;
    parsed.push(num);
    normSq += num * num;
  }
  if (normSq < 0.05) return null;
  return parsed;
}

function computeEuclideanDistance(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < FACE_DESCRIPTOR_LENGTH; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

interface BiometricVerificationResult {
  isMatch: boolean;
  similarityScore: number;
  distance: number;
  reason: string;
  faceDetectedInSelfie: boolean;
  isReplay?: boolean;
}

function verifyFaceDescriptorMatch(
  masterDescriptor: number[],
  liveDescriptor: number[]
): BiometricVerificationResult {
  const distance = computeEuclideanDistance(masterDescriptor, liveDescriptor);

  if (distance < 0.0005) {
    return {
      isMatch: false,
      similarityScore: 0,
      distance,
      faceDetectedInSelfie: true,
      isReplay: true,
      reason: 'Terdeteksi duplikasi vektor biometrik identik. Harap ambil foto selfie langsung melalui kamera.',
    };
  }

  const similarityScore =
    distance <= STRICT_FACE_DISTANCE_THRESHOLD
      ? Math.round(100 - (distance / STRICT_FACE_DISTANCE_THRESHOLD) * 25)
      : Math.max(0, Math.round(74 - ((distance - STRICT_FACE_DISTANCE_THRESHOLD) / STRICT_FACE_DISTANCE_THRESHOLD) * 74));

  const isMatch = distance <= STRICT_FACE_DISTANCE_THRESHOLD;

  return {
    isMatch,
    similarityScore,
    distance,
    faceDetectedInSelfie: true,
    reason: isMatch
      ? 'Wajah terverifikasi cocok dengan foto profil terdaftar.'
      : 'Fitur biometrik wajah pada selfie tidak cocok dengan profil Face ID terdaftar.',
  };
}

function detectTaskPlatform(urls: unknown = [], explicitPlatform?: string): 'INSTAGRAM' | 'YOUTUBE' | 'MIXED' {
  if (explicitPlatform === 'YOUTUBE' || explicitPlatform === 'INSTAGRAM' || explicitPlatform === 'MIXED') {
    return explicitPlatform;
  }
  const arr = normalizeStringArray(urls);
  const validUrls = arr.filter((u) => u && u.trim().length > 0);
  if (validUrls.length === 0) return 'INSTAGRAM';
  const ytCount = validUrls.filter((u) => u.toLowerCase().includes('youtube.com') || u.toLowerCase().includes('youtu.be')).length;
  const igCount = validUrls.filter((u) => u.toLowerCase().includes('instagram.com')).length;
  if (ytCount > 0 && igCount === 0) return 'YOUTUBE';
  if (igCount > 0 && ytCount === 0) return 'INSTAGRAM';
  if (ytCount > 0 && igCount > 0) return 'MIXED';
  return 'INSTAGRAM';
}

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024,
  },
});

const configuredCorsOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    if (!origin) {
      return callback(null, { origin: false });
    }
    if (configuredCorsOrigins.length > 0) {
      return callback(null, {
        origin: configuredCorsOrigins.includes(origin),
      });
    }
    try {
      const originHost = new URL(origin).host;
      const reqHost = req.headers.host;
      if (originHost && reqHost && originHost === reqHost) {
        return callback(null, { origin: true });
      }
    } catch {
      // Ignore malformed origin
    }
    return callback(null, { origin: false });
  })
);
app.use(express.json({ limit: '10mb' }));

if (process.env.VERCEL) {
  app.use((req, res, next) => {
    if (!req.url.startsWith('/api') && !req.url.startsWith('/uploads')) {
      req.url = '/api' + (req.url.startsWith('/') ? req.url : '/' + req.url);
    }
    next();
  });
}

// Serve face-api AI models from public/models or dist/models
const MODELS_DIR = fs.existsSync(path.join(process.cwd(), 'public', 'models'))
  ? path.join(process.cwd(), 'public', 'models')
  : path.join(process.cwd(), 'dist', 'models');
app.use('/models', express.static(MODELS_DIR));

// Serve uploaded proofs safely from VPS local disk with MySQL fallback
app.get('/uploads/proofs/:fileName', async (req: any, res: any) => {
  try {
    const safeFileName = path.basename(req.params.fileName || '');
    const baseUploadDir = path.resolve(UPLOAD_DIR);
    const localPath = path.resolve(baseUploadDir, safeFileName);

    if (!safeFileName || !localPath.startsWith(baseUploadDir + path.sep)) {
      return res.status(400).send('Nama file tidak valid');
    }

    if (fs.existsSync(localPath)) {
      return res.sendFile(localPath);
    }

    const file = await prisma.proofFile.findUnique({
      where: { fileName: safeFileName },
    });

    if (!file) {
      return res.status(404).send('File bukti tidak ditemukan di Penyimpanan Server');
    }

    try {
      fs.writeFileSync(localPath, file.data);
    } catch (cacheErr) {
      console.warn('Failed to cache file to disk:', cacheErr);
    }

    res.setHeader('Content-Type', file.mimeType || 'image/jpeg');
    res.setHeader('Content-Length', file.size || file.data.length);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.end(Buffer.from(file.data));
  } catch (err: any) {
    console.error('Error fetching file from storage:', err);
    return res.status(500).send('Gagal memuat file dari Penyimpanan Server');
  }
});

// Middlewares
const authMiddleware = (req: any, res: any, next: any) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const decoded = jwt.verify(token, SECRET_KEY);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
};

const adminMiddleware = (req: any, res: any, next: any) => {
  if (req.user?.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' });
  next();
};

const studentMiddleware = (req: any, res: any, next: any) => {
  if (req.user?.role !== 'STUDENT') {
    return res.status(403).json({ error: 'Fitur ini hanya untuk akun mahasiswa' });
  }
  next();
};

// --- AUTH ROUTES ---
app.post('/api/auth/login', async (req, res) => {
  const { npm, password } = req.body;
  try {
    const user = await prisma.user.findUnique({ where: { npm } });
    if (!user) return res.status(401).json({ error: 'Kredensial tidak valid' });

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.status(401).json({ error: 'Kredensial tidak valid' });

    const descriptor = normalizeNumberArray(user.faceDescriptor);
    const isFaceReady = Boolean(
      user.faceEnrolled &&
        user.facePhotoUrl &&
        descriptor.length === FACE_DESCRIPTOR_LENGTH
    );

    const token = jwt.sign(
      { id: user.id, npm: user.npm, role: user.role, name: user.name, campus: user.campus },
      SECRET_KEY,
      { expiresIn: '1d' }
    );
    res.json({
      token,
      user: {
        id: user.id,
        npm: user.npm,
        name: user.name,
        role: user.role,
        campus: user.campus,
        facePhotoUrl: user.facePhotoUrl,
        faceEnrolled: isFaceReady,
        faceEnrolledAt: user.faceEnrolledAt,
      },
    });
  } catch (error: any) {
    console.error('Login error:', error);
    if (error.message?.includes('tenant/user') || error.message?.includes('P1001') || error.message?.includes('database')) {
      return res.status(500).json({
        error: 'Koneksi database terputus. Pastikan DATABASE_URL MySQL pada file .env sudah benar.',
      });
    }
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.get('/api/auth/me', authMiddleware, async (req: any, res: any) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(404).json({ error: 'Not found' });
    const descriptor = normalizeNumberArray(user.faceDescriptor);
    const isFaceReady = Boolean(
      user.faceEnrolled &&
        user.facePhotoUrl &&
        descriptor.length === FACE_DESCRIPTOR_LENGTH
    );
    res.json({
      user: {
        id: user.id,
        npm: user.npm,
        name: user.name,
        role: user.role,
        campus: user.campus,
        facePhotoUrl: user.facePhotoUrl,
        faceEnrolled: isFaceReady,
        faceEnrolledAt: user.faceEnrolledAt,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.post('/api/auth/change-password', authMiddleware, async (req: any, res: any) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length < 6) {
    return res.status(400).json({ error: 'Password baru minimal harus 6 karakter' });
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan' });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Password lama tidak sesuai' });
    }

    const hashedPassword = await bcrypt.hash(newPassword.trim(), 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    });

    res.json({ message: 'Password berhasil diperbarui!' });
  } catch (error: any) {
    console.error('Change password error:', error);
    res.status(500).json({ error: error.message || 'Gagal mengubah password' });
  }
});

// --- ADMIN ROUTES ---
app.delete('/api/admin/tasks/:taskId', authMiddleware, adminMiddleware, async (req, res) => {
  const taskId = parseInt(req.params.taskId);
  try {
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) return res.status(404).json({ error: 'Tugas tidak ditemukan' });

    const submissions = await prisma.submission.findMany({ where: { taskId } });
    for (const sub of submissions) {
      for (const url of normalizeStringArray(sub.proofUrls)) {
        await deleteStoredFile(url);
      }
      if (sub.facePhotoUrl) {
        await deleteStoredFile(sub.facePhotoUrl);
      }
    }

    await prisma.submission.deleteMany({ where: { taskId } });
    await prisma.task.delete({ where: { id: taskId } });
    res.json({ message: 'Tugas berhasil dihapus' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.delete('/api/admin/students/:studentId', authMiddleware, adminMiddleware, async (req, res) => {
  const studentId = parseInt(req.params.studentId);
  try {
    const student = await prisma.user.findUnique({ where: { id: studentId } });
    if (!student || student.role !== 'STUDENT') {
      return res.status(404).json({ error: 'Mahasiswa tidak ditemukan' });
    }

    if (student.facePhotoUrl) {
      await deleteStoredFile(student.facePhotoUrl);
    }

    const submissions = await prisma.submission.findMany({ where: { studentId } });
    for (const sub of submissions) {
      for (const url of normalizeStringArray(sub.proofUrls)) {
        await deleteStoredFile(url);
      }
      if (sub.facePhotoUrl) {
        await deleteStoredFile(sub.facePhotoUrl);
      }
    }

    await prisma.submission.deleteMany({ where: { studentId } });
    await prisma.notification.deleteMany({ where: { userId: studentId } });
    await prisma.user.delete({ where: { id: studentId } });
    res.json({ message: 'Mahasiswa berhasil dihapus' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.post('/api/admin/students/bulk-delete', authMiddleware, adminMiddleware, async (req, res) => {
  const { studentIds } = req.body;
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    return res.status(400).json({ error: 'Tidak ada mahasiswa yang dipilih' });
  }

  try {
    const students = await prisma.user.findMany({
      where: { id: { in: studentIds }, role: 'STUDENT' },
    });

    const validStudentIds = students.map((s) => s.id);
    if (validStudentIds.length === 0) {
      return res.status(404).json({ error: 'Mahasiswa tidak valid' });
    }

    for (const s of students) {
      if (s.facePhotoUrl) {
        await deleteStoredFile(s.facePhotoUrl);
      }
    }

    const submissions = await prisma.submission.findMany({ where: { studentId: { in: validStudentIds } } });
    for (const sub of submissions) {
      for (const url of normalizeStringArray(sub.proofUrls)) {
        await deleteStoredFile(url);
      }
      if (sub.facePhotoUrl) {
        await deleteStoredFile(sub.facePhotoUrl);
      }
    }

    await prisma.submission.deleteMany({ where: { studentId: { in: validStudentIds } } });
    await prisma.notification.deleteMany({ where: { userId: { in: validStudentIds } } });
    await prisma.user.deleteMany({ where: { id: { in: validStudentIds } } });

    res.json({ message: `${validStudentIds.length} Mahasiswa berhasil dihapus` });
  } catch (error: any) {
    console.error('Bulk Delete Error:', error);
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.post('/api/admin/import-students', authMiddleware, adminMiddleware, async (req, res) => {
  const { students } = req.body;
  try {
    const defaultPassword = await bcrypt.hash('12345', 10);
    const validStudents = students
      .filter((s: any) => s.npm && s.name && s.campus)
      .map((s: any) => ({
        npm: String(s.npm),
        name: s.name,
        campus: s.campus,
        password: defaultPassword,
        role: 'STUDENT',
      }));

    if (validStudents.length === 0) {
      return res.status(400).json({ error: 'Tidak ada data valid untuk diimport' });
    }

    const totalInput = validStudents.length;
    const result = await prisma.user.createMany({
      data: validStudents,
      skipDuplicates: true,
    });

    const skipped = totalInput - result.count;
    res.json({
      message: `${result.count} mahasiswa baru berhasil diimport. ${skipped > 0 ? `${skipped} data dilewati (NPM sudah ada).` : ''}`.trim(),
    });
  } catch (error: any) {
    console.error('Import Error:', error);
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.post('/api/admin/students', authMiddleware, adminMiddleware, async (req, res) => {
  const { npm, name, campus } = req.body;
  try {
    if (!npm || !name || !campus) return res.status(400).json({ error: 'Data tidak lengkap' });

    const exists = await prisma.user.findUnique({ where: { npm: String(npm) } });
    if (exists) return res.status(400).json({ error: 'NPM sudah terdaftar' });

    const defaultPassword = await bcrypt.hash('12345', 10);
    const student = await prisma.user.create({
      data: {
        npm: String(npm),
        name,
        campus,
        password: defaultPassword,
        role: 'STUDENT',
      },
      select: {
        id: true,
        npm: true,
        name: true,
        campus: true,
        role: true,
        facePhotoUrl: true,
        faceEnrolled: true,
        faceEnrolledAt: true,
        createdAt: true,
      },
    });
    res.json(student);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.put('/api/admin/students/:id', authMiddleware, adminMiddleware, async (req, res) => {
  const { id } = req.params;
  const { npm, name, campus, password } = req.body;
  try {
    const dataToUpdate: any = { npm: String(npm), name, campus };
    if (password) {
      dataToUpdate.password = await bcrypt.hash(password, 10);
    }
    const updatedStudent = await prisma.user.update({
      where: { id: parseInt(id) },
      data: dataToUpdate,
      select: {
        id: true,
        npm: true,
        name: true,
        campus: true,
        role: true,
        facePhotoUrl: true,
        faceEnrolled: true,
        faceEnrolledAt: true,
        createdAt: true,
      },
    });
    res.json(updatedStudent);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'NPM sudah terdaftar' });
    }
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.get('/api/admin/students', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const students = await prisma.user.findMany({
      where: { role: 'STUDENT' },
      select: {
        id: true,
        npm: true,
        name: true,
        campus: true,
        facePhotoUrl: true,
        faceEnrolled: true,
        faceEnrolledAt: true,
        createdAt: true,
      },
      orderBy: { name: 'asc' },
    });
    res.json(students);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.post('/api/admin/students/:id/reset-face', authMiddleware, adminMiddleware, async (req, res) => {
  const studentId = parseInt(req.params.id);
  try {
    const student = await prisma.user.findUnique({ where: { id: studentId } });
    if (!student) return res.status(404).json({ error: 'Mahasiswa tidak ditemukan' });

    if (student.facePhotoUrl) {
      await deleteStoredFile(student.facePhotoUrl);
    }

    const updated = await prisma.user.update({
      where: { id: studentId },
      data: {
        facePhotoUrl: null,
        faceEnrolled: false,
        faceEnrolledAt: null,
        faceDescriptor: [],
      },
      select: {
        id: true,
        npm: true,
        name: true,
        campus: true,
        facePhotoUrl: true,
        faceEnrolled: true,
        faceEnrolledAt: true,
      },
    });

    await prisma.notification.create({
      data: {
        userId: studentId,
        message: 'Admin telah mereset Face ID Anda. Harap daftarkan kembali foto wajah Anda saat membuka dashboard.',
      },
    });

    res.json({ message: 'Face ID mahasiswa berhasil direset', student: updated });
  } catch (error: any) {
    console.error('Reset Face ID error:', error);
    res.status(500).json({ error: error.message || 'Gagal mereset Face ID' });
  }
});

// Admin Backup Download Endpoints
app.get('/api/admin/database/backup-sql', authMiddleware, adminMiddleware, (req, res) => {
  const filePath = path.join(process.cwd(), 'backup_database.sql');
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File backup_database.sql belum dibuat' });
  }
  res.setHeader('Content-Type', 'application/sql');
  res.setHeader('Content-Disposition', 'attachment; filename="backup_database.sql"');
  return res.sendFile(filePath);
});

app.get('/api/admin/database/backup-json', authMiddleware, adminMiddleware, (req, res) => {
  const filePath = path.join(process.cwd(), 'backup_database.json');
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File backup_database.json belum dibuat' });
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="backup_database.json"');
  return res.sendFile(filePath);
});

app.get('/api/admin/database/status', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const [users, tasks, subs, notifs, proofs] = await Promise.all([
      prisma.user.count(),
      prisma.task.count(),
      prisma.submission.count(),
      prisma.notification.count(),
      prisma.proofFile.count(),
    ]);

    const sqlPath = path.join(process.cwd(), 'backup_database.sql');
    const jsonPath = path.join(process.cwd(), 'backup_database.json');

    res.json({
      counts: {
        users,
        tasks,
        submissions: subs,
        notifications: notifs,
        proofFiles: proofs,
      },
      files: {
        hasSql: fs.existsSync(sqlPath),
        sqlSize: fs.existsSync(sqlPath) ? fs.statSync(sqlPath).size : 0,
        hasJson: fs.existsSync(jsonPath),
        jsonSize: fs.existsSync(jsonPath) ? fs.statSync(jsonPath).size : 0,
        lastBackupAt: fs.existsSync(sqlPath) ? fs.statSync(sqlPath).mtime : null,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Gagal memeriksa status database' });
  }
});

app.post('/api/admin/tasks', authMiddleware, adminMiddleware, async (req, res) => {
  const { title, description, igPostUrls, igPostUrl, deadline, isOpen, platform } = req.body;
  try {
    if (!title || !description) {
      return res.status(400).json({ error: 'Judul dan deskripsi tugas wajib diisi' });
    }
    const allUrls: string[] = igPostUrls || (igPostUrl ? [igPostUrl] : []);
    const resolvedPlatform = detectTaskPlatform(allUrls, platform);

    const task = await prisma.task.create({
      data: {
        title,
        description,
        platform: resolvedPlatform,
        igPostUrl: igPostUrl || null,
        igPostUrls: allUrls as any,
        deadline: deadline ? new Date(deadline) : null,
        isOpen: isOpen !== undefined ? Boolean(isOpen) : true,
      },
    });

    try {
      const students = await prisma.user.findMany({ where: { role: 'STUDENT' } });
      if (students.length > 0) {
        const deadlineText = task.deadline
          ? ` (Batas waktu: ${new Date(task.deadline).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })})`
          : '';
        const actionText =
          resolvedPlatform === 'YOUTUBE'
            ? 'Tonton video, berikan like & komentar!'
            : resolvedPlatform === 'MIXED'
            ? 'Selesaikan tugas dan unggah bukti!'
            : 'Segera berikan like, komen, dan repost!';
        const tagText = resolvedPlatform === 'YOUTUBE' ? ' (YouTube)' : resolvedPlatform === 'MIXED' ? ' (YouTube & IG)' : '';
        const notifications = students.map((s) => ({
          userId: s.id,
          message: `Tugas Baru${tagText}: ${title}${deadlineText}. ${actionText}`,
        }));
        await prisma.notification.createMany({ data: notifications });
      }
    } catch (notifErr) {
      console.warn('Warning: Gagal mengirim notifikasi massal:', notifErr);
    }

    res.json({ ...task, igPostUrls: normalizeStringArray(task.igPostUrls) });
  } catch (error: any) {
    console.error('Admin Task Create Error:', error);
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.patch('/api/admin/tasks/:taskId', authMiddleware, adminMiddleware, async (req, res) => {
  const taskId = parseInt(req.params.taskId);
  const { title, description, igPostUrls, deadline, isOpen, platform } = req.body;
  try {
    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (igPostUrls !== undefined) {
      updateData.igPostUrls = igPostUrls;
      if (platform === undefined) {
        updateData.platform = detectTaskPlatform(igPostUrls);
      }
    }
    if (platform !== undefined) updateData.platform = platform;
    if (deadline !== undefined) updateData.deadline = deadline ? new Date(deadline) : null;
    if (isOpen !== undefined) updateData.isOpen = Boolean(isOpen);

    const task = await prisma.task.update({
      where: { id: taskId },
      data: updateData,
    });
    res.json({ ...task, igPostUrls: normalizeStringArray(task.igPostUrls) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.patch('/api/admin/tasks/:taskId/toggle', authMiddleware, adminMiddleware, async (req, res) => {
  const taskId = parseInt(req.params.taskId);
  try {
    const current = await prisma.task.findUnique({ where: { id: taskId } });
    if (!current) return res.status(404).json({ error: 'Tugas tidak ditemukan' });

    const updated = await prisma.task.update({
      where: { id: taskId },
      data: { isOpen: !current.isOpen },
    });
    res.json({ ...updated, igPostUrls: normalizeStringArray(updated.igPostUrls) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.get('/api/admin/tasks', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const tasks = await prisma.task.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { submissions: { where: { status: 'SUBMITTED' } } },
        },
      },
    });

    const now = new Date();
    const tasksWithClosedStatus = tasks.map((t) => {
      const urls = normalizeStringArray(t.igPostUrls);
      return {
        ...t,
        igPostUrls: urls,
        platform: t.platform || detectTaskPlatform(urls.length > 0 ? urls : t.igPostUrl ? [t.igPostUrl] : []),
        isClosed: !t.isOpen || (t.deadline ? now > new Date(t.deadline) : false),
      };
    });

    res.json(tasksWithClosedStatus);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.get('/api/admin/report/all', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const tasks = await prisma.task.findMany({ orderBy: { createdAt: 'asc' } });
    const students = await prisma.user.findMany({
      where: { role: 'STUDENT' },
      select: {
        id: true,
        npm: true,
        name: true,
        campus: true,
        facePhotoUrl: true,
        faceEnrolled: true,
        faceEnrolledAt: true,
      },
      orderBy: { name: 'asc' },
    });
    const submissions = await prisma.submission.findMany();
    const formattedTasks = tasks.map((t) => {
      const urls = normalizeStringArray(t.igPostUrls);
      return {
        ...t,
        igPostUrls: urls,
        platform: t.platform || detectTaskPlatform(urls.length > 0 ? urls : t.igPostUrl ? [t.igPostUrl] : []),
      };
    });
    const formattedSubmissions = submissions.map((s) => ({
      ...s,
      proofUrls: normalizeStringArray(s.proofUrls),
    }));
    res.json({ tasks: formattedTasks, students, submissions: formattedSubmissions });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.get('/api/admin/tasks/:taskId/report', authMiddleware, adminMiddleware, async (req, res) => {
  const taskId = parseInt(req.params.taskId);
  try {
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) return res.status(404).json({ error: 'Not found' });

    const taskUrls = normalizeStringArray(task.igPostUrls);
    const students = await prisma.user.findMany({ where: { role: 'STUDENT' } });
    const submissions = await prisma.submission.findMany({ where: { taskId } });

    const report = students.map((student) => {
      const submission = submissions.find((s) => s.studentId === student.id);
      const subProofUrls = submission ? normalizeStringArray(submission.proofUrls) : [];
      const totalLinks = taskUrls.length > 0 ? taskUrls.length : task.igPostUrl ? 1 : 1;
      const uploadedCount = subProofUrls.filter((url) => !!url).length;
      const isExplicitlySubmitted = submission ? submission.status === 'SUBMITTED' : false;

      return {
        id: student.id,
        npm: student.npm,
        name: student.name,
        campus: student.campus,
        facePhotoUrl: student.facePhotoUrl,
        faceEnrolled: Boolean(student.faceEnrolled),
        hasUploaded: isExplicitlySubmitted,
        status: submission ? submission.status : 'UNSUBMITTED',
        uploadedCount,
        totalLinks,
        proofUrls: subProofUrls,
        submissionFacePhotoUrl: submission ? submission.facePhotoUrl : null,
        latitude: submission ? submission.latitude : null,
        longitude: submission ? submission.longitude : null,
        locationName: submission ? submission.locationName : null,
        accuracy: submission ? submission.accuracy : null,
        submittedAt: submission ? submission.createdAt : null,
      };
    });

    const taskWithPlatform = {
      ...task,
      igPostUrls: taskUrls,
      platform: task.platform || detectTaskPlatform(taskUrls.length > 0 ? taskUrls : task.igPostUrl ? [task.igPostUrl] : []),
    };

    res.json({ task: taskWithPlatform, report });
  } catch (error: any) {
    console.error(error);
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

// --- STUDENT ROUTES ---
app.get('/api/student/tasks', authMiddleware, studentMiddleware, async (req: any, res: any) => {
  try {
    const tasks = await prisma.task.findMany({ orderBy: { createdAt: 'desc' } });
    const submissions = await prisma.submission.findMany({ where: { studentId: req.user.id } });

    const now = new Date();
    const tasksWithStatus = tasks.map((t) => {
      const taskUrls = normalizeStringArray(t.igPostUrls);
      const submission = submissions.find((s) => s.taskId === t.id);
      const isSubmitted = submission ? submission.status === 'SUBMITTED' : false;
      const isClosed = !t.isOpen || (t.deadline ? now > new Date(t.deadline) : false);
      return {
        ...t,
        igPostUrls: taskUrls,
        platform: t.platform || detectTaskPlatform(taskUrls.length > 0 ? taskUrls : t.igPostUrl ? [t.igPostUrl] : []),
        hasUploaded: isSubmitted,
        isClosed,
        submission: submission
          ? {
              ...submission,
              proofUrls: normalizeStringArray(submission.proofUrls),
            }
          : null,
      };
    });
    res.json(tasksWithStatus);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.post('/api/student/tasks/:taskId/submit', authMiddleware, studentMiddleware, upload.single('proof'), async (req: any, res: any) => {
  const taskId = parseInt(req.params.taskId);
  const studentId = req.user.id;
  const linkIndex = parseInt(req.body.linkIndex || '0');
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) return res.status(404).json({ error: 'Tugas tidak ditemukan' });

    const isClosed = !task.isOpen || (task.deadline ? new Date() > new Date(task.deadline) : false);
    if (isClosed) {
      return res.status(403).json({ error: 'Tugas ini telah ditutup atau telah melewati batas waktu pengumpulan.' });
    }

    const taskUrls = normalizeStringArray(task.igPostUrls);
    const totalLinks = taskUrls.length > 0 ? taskUrls.length : task.igPostUrl ? 1 : 1;
    const filePublicUrl = await saveImageFile(
      req.file.buffer,
      req.file.originalname || 'proof.jpg',
      req.file.mimetype || 'image/jpeg'
    );

    let submission = await prisma.submission.findUnique({ where: { taskId_studentId: { taskId, studentId } } });

    if (submission) {
      const existingUrls = normalizeStringArray(submission.proofUrls);
      const oldUrl = existingUrls[linkIndex];
      if (oldUrl && oldUrl !== filePublicUrl) {
        await deleteStoredFile(oldUrl);
      }

      const newProofUrls = [...existingUrls];
      while (newProofUrls.length < totalLinks) newProofUrls.push('');
      newProofUrls[linkIndex] = filePublicUrl;
      submission = await prisma.submission.update({
        where: { id: submission.id },
        data: {
          proofUrls: newProofUrls as any,
          status: 'PENDING',
        },
      });
    } else {
      const initialProofUrls = new Array(totalLinks).fill('');
      initialProofUrls[linkIndex] = filePublicUrl;
      submission = await prisma.submission.upsert({
        where: { taskId_studentId: { taskId, studentId } },
        update: {
          proofUrls: initialProofUrls as any,
          status: 'PENDING',
        },
        create: {
          taskId,
          studentId,
          proofUrls: initialProofUrls as any,
          status: 'PENDING',
        },
      });
    }

    res.json({
      ...submission,
      proofUrls: normalizeStringArray(submission.proofUrls),
    });
  } catch (error: any) {
    console.error('Submission Error:', error);
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

// Student Face ID Registration / Enrollment Route (Self-Hosted 128-D Descriptor)
app.post('/api/student/face/enroll', authMiddleware, studentMiddleware, upload.single('facePhoto'), async (req: any, res: any) => {
  try {
    const studentId = req.user.id;
    const existingUser = await prisma.user.findUnique({ where: { id: studentId } });
    if (!existingUser) {
      return res.status(404).json({ error: 'Pengguna tidak ditemukan' });
    }

    const existingDescriptor = normalizeNumberArray(existingUser.faceDescriptor);
    const alreadyEnrolledWithDescriptor =
      existingUser.faceEnrolled &&
      Boolean(existingUser.facePhotoUrl) &&
      existingDescriptor.length === FACE_DESCRIPTOR_LENGTH;

    if (alreadyEnrolledWithDescriptor) {
      return res.status(403).json({
        error: 'Face ID Anda sudah terdaftar dan terkunci. Hubungi Admin jika perlu reset foto wajah.',
      });
    }

    let imageBuffer: Buffer | null = null;
    let mimeType = 'image/jpeg';

    if (req.file) {
      imageBuffer = req.file.buffer;
      mimeType = req.file.mimetype || 'image/jpeg';
    } else if (req.body?.faceImageBase64) {
      const parsed = parseBase64Image(req.body.faceImageBase64);
      if (parsed) {
        imageBuffer = parsed.buffer;
        mimeType = parsed.mimeType;
      }
    }

    if (!imageBuffer) {
      return res.status(400).json({ error: 'Foto wajah tidak ditemukan atau format tidak valid' });
    }

    let rawDescriptor = req.body?.faceDescriptor;
    if (typeof rawDescriptor === 'string') {
      try {
        rawDescriptor = JSON.parse(rawDescriptor);
      } catch {
        rawDescriptor = null;
      }
    }

    const validDescriptor = parseAndValidateDescriptor(rawDescriptor);
    if (!validDescriptor) {
      return res.status(400).json({
        error: 'Registrasi Wajah Ditolak: Data biometrik wajah tidak terdeteksi jelas. Pastikan satu wajah menghadap lurus ke kamera dengan pencahayaan cukup.',
      });
    }

    if (existingUser.facePhotoUrl) {
      await deleteStoredFile(existingUser.facePhotoUrl);
    }

    const facePhotoUrl = await saveImageFile(imageBuffer, `face_${studentId}.jpg`, mimeType);

    const updatedUser = await prisma.user.update({
      where: { id: studentId },
      data: {
        facePhotoUrl,
        faceEnrolled: true,
        faceEnrolledAt: new Date(),
        faceDescriptor: validDescriptor,
      },
    });

    res.json({
      message: 'Wajah berhasil diverifikasi dan didaftarkan!',
      user: {
        id: updatedUser.id,
        npm: updatedUser.npm,
        name: updatedUser.name,
        campus: updatedUser.campus,
        role: updatedUser.role,
        facePhotoUrl: updatedUser.facePhotoUrl,
        faceEnrolled: Boolean(updatedUser.faceEnrolled),
        faceEnrolledAt: updatedUser.faceEnrolledAt,
      },
    });
  } catch (error: any) {
    console.error('Face enroll error:', error);
    res.status(500).json({ error: error.message || 'Gagal mendaftarkan wajah' });
  }
});

app.post('/api/student/tasks/:taskId/finalize', authMiddleware, studentMiddleware, upload.single('facePhoto'), async (req: any, res: any) => {
  const taskId = parseInt(req.params.taskId);
  const studentId = req.user.id;
  const { latitude, longitude, locationName, accuracy, faceImageBase64 } = req.body;

  try {
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) return res.status(404).json({ error: 'Tugas tidak ditemukan' });

    const isClosed = !task.isOpen || (task.deadline ? new Date() > new Date(task.deadline) : false);
    if (isClosed) {
      return res.status(403).json({ error: 'Tugas ini telah ditutup atau telah melewati batas waktu pengumpulan.' });
    }

    const taskUrls = normalizeStringArray(task.igPostUrls);
    const totalLinks = taskUrls.length > 0 ? taskUrls.length : task.igPostUrl ? 1 : 1;
    const submission = await prisma.submission.findUnique({ where: { taskId_studentId: { taskId, studentId } } });

    if (!submission) {
      return res.status(400).json({ error: 'Belum ada bukti foto yang diunggah' });
    }

    const subProofUrls = normalizeStringArray(submission.proofUrls);
    const uploadedCount = subProofUrls.filter((url) => !!url).length;
    if (uploadedCount < totalLinks) {
      return res.status(400).json({ error: `Harap lengkapi semua foto bukti (${uploadedCount}/${totalLinks} terunggah)` });
    }

    const user = await prisma.user.findUnique({ where: { id: studentId } });
    const masterDescriptor = user ? normalizeNumberArray(user.faceDescriptor) : [];
    if (
      !user ||
      !user.faceEnrolled ||
      !user.facePhotoUrl ||
      masterDescriptor.length !== FACE_DESCRIPTOR_LENGTH
    ) {
      return res.status(400).json({
        error: 'Face ID Anda belum terdaftar atau perlu pembaruan data biometrik. Silakan daftarkan wajah Anda terlebih dahulu.',
        needFaceEnroll: true,
      });
    }

    let faceBuffer: Buffer | null = null;
    let faceMime = 'image/jpeg';

    if (req.file) {
      faceBuffer = req.file.buffer;
      faceMime = req.file.mimetype || 'image/jpeg';
    } else if (faceImageBase64) {
      const parsed = parseBase64Image(faceImageBase64);
      if (parsed) {
        faceBuffer = parsed.buffer;
        faceMime = parsed.mimeType;
      }
    }

    if (!faceBuffer) {
      return res.status(400).json({
        error: 'Foto selfie Face ID diperlukan untuk verifikasi presensi. Silakan izinkan kamera dan ambil foto wajah Anda.',
        needFaceCapture: true,
      });
    }

    let rawLiveDescriptor = req.body?.faceDescriptor;
    if (typeof rawLiveDescriptor === 'string') {
      try {
        rawLiveDescriptor = JSON.parse(rawLiveDescriptor);
      } catch {
        rawLiveDescriptor = null;
      }
    }

    const liveDescriptor = parseAndValidateDescriptor(rawLiveDescriptor);
    if (!liveDescriptor) {
      return res.status(400).json({
        error: 'Wajah tidak terdeteksi dengan jelas pada kamera. Pastikan satu wajah terlihat frontal dan pencahayaan cukup.',
        needFaceCapture: true,
      });
    }

    const verification = verifyFaceDescriptorMatch(masterDescriptor, liveDescriptor);

    if (!verification.isMatch || verification.similarityScore < 75) {
      return res.status(400).json({
        error: verification.isReplay
          ? verification.reason
          : `Verifikasi Wajah Gagal: Wajah tidak sesuai dengan profil terdaftar (Kemiripan: ${verification.similarityScore}%). ${verification.reason}`,
        verificationFailed: true,
        similarityScore: verification.similarityScore,
        reason: verification.reason,
        faceDetectedInSelfie: verification.faceDetectedInSelfie,
      });
    }

    if (submission.facePhotoUrl) {
      await deleteStoredFile(submission.facePhotoUrl);
    }
    const submissionFaceUrl = await saveImageFile(faceBuffer, `verify_${taskId}_${studentId}.jpg`, faceMime);

    const latNum = latitude !== undefined && latitude !== '' ? parseFloat(latitude) : null;
    const lngNum = longitude !== undefined && longitude !== '' ? parseFloat(longitude) : null;
    const accNum = accuracy !== undefined && accuracy !== '' ? parseFloat(accuracy) : null;

    const updated = await prisma.submission.update({
      where: { id: submission.id },
      data: {
        status: 'SUBMITTED',
        facePhotoUrl: submissionFaceUrl,
        latitude: latNum !== null && !isNaN(latNum) ? latNum : submission.latitude,
        longitude: lngNum !== null && !isNaN(lngNum) ? lngNum : submission.longitude,
        locationName: locationName || submission.locationName,
        accuracy: accNum !== null && !isNaN(accNum) ? accNum : submission.accuracy,
      },
    });

    res.json({
      message: `Tugas & presensi berhasil disubmit! Wajah terverifikasi cocok (Tingkat Kemiripan: ${verification.similarityScore}%).`,
      similarityScore: verification.similarityScore,
      submission: { ...updated, proofUrls: normalizeStringArray(updated.proofUrls) },
    });
  } catch (error: any) {
    console.error('Finalize Error:', error);
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.post('/api/student/tasks/:taskId/unsubmit', authMiddleware, studentMiddleware, async (req: any, res: any) => {
  const taskId = parseInt(req.params.taskId);
  const studentId = req.user.id;
  try {
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) return res.status(404).json({ error: 'Tugas tidak ditemukan' });

    const isClosed = !task.isOpen || (task.deadline ? new Date() > new Date(task.deadline) : false);
    if (isClosed) {
      return res.status(403).json({ error: 'Tidak dapat membatalkan submit karena batas waktu pengumpulan telah berakhir atau tugas ditutup.' });
    }

    const submission = await prisma.submission.findUnique({ where: { taskId_studentId: { taskId, studentId } } });
    if (!submission) {
      return res.status(404).json({ error: 'Data pengumpulan tidak ditemukan' });
    }

    if (submission.facePhotoUrl) {
      await deleteStoredFile(submission.facePhotoUrl);
    }

    const updated = await prisma.submission.update({
      where: { id: submission.id },
      data: {
        status: 'PENDING',
        facePhotoUrl: null,
        latitude: null,
        longitude: null,
        locationName: null,
        accuracy: null,
      },
    });

    res.json({
      message: 'Pengumpulan tugas berhasil dibatalkan. Anda dapat mengganti foto bukti dan mengirimkan kembali.',
      submission: { ...updated, proofUrls: normalizeStringArray(updated.proofUrls) },
    });
  } catch (error: any) {
    console.error('Unsubmit Error:', error);
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.post('/api/student/tasks/:taskId/remove-proof', authMiddleware, studentMiddleware, async (req: any, res: any) => {
  const taskId = parseInt(req.params.taskId);
  const studentId = req.user.id;
  const linkIndex = parseInt(req.body.linkIndex || '0');
  try {
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) return res.status(404).json({ error: 'Tugas tidak ditemukan' });

    const isClosed = !task.isOpen || (task.deadline ? new Date() > new Date(task.deadline) : false);
    if (isClosed) {
      return res.status(403).json({ error: 'Tugas ini telah ditutup atau telah melewati batas waktu pengumpulan.' });
    }

    const submission = await prisma.submission.findUnique({ where: { taskId_studentId: { taskId, studentId } } });
    if (!submission) {
      return res.status(404).json({ error: 'Data pengumpulan tidak ditemukan' });
    }

    const newProofUrls = [...normalizeStringArray(submission.proofUrls)];
    if (newProofUrls[linkIndex]) {
      const oldUrl = newProofUrls[linkIndex];
      newProofUrls[linkIndex] = '';
      await deleteStoredFile(oldUrl);
    }

    const updated = await prisma.submission.update({
      where: { id: submission.id },
      data: {
        proofUrls: newProofUrls as any,
        status: 'PENDING',
      },
    });

    res.json({
      message: 'Bukti berhasil dihapus',
      submission: { ...updated, proofUrls: normalizeStringArray(updated.proofUrls) },
    });
  } catch (error: any) {
    console.error('Remove Proof Error:', error);
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

app.get('/api/student/notifications', authMiddleware, studentMiddleware, async (req: any, res: any) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
    });
    res.json(notifications);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unknown error' });
  }
});

// Create initial admin user if none exists
async function seedAdmin() {
  try {
    if (!process.env.DATABASE_URL) {
      console.warn('⚠️ DATABASE_URL is not set. Skipping admin seed.');
      return;
    }
    const adminExists = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
    if (!adminExists) {
      const hashedPassword = await bcrypt.hash('admin123', 10);
      await prisma.user.create({
        data: {
          npm: 'admin',
          name: 'Administrator',
          campus: 'Pusat',
          password: hashedPassword,
          role: 'ADMIN',
        },
      });
      console.log('Default admin created: npm=admin, password=admin123');
    }
  } catch (error: any) {
    console.error('⚠️ Failed to seed admin user. Database might not be connected yet.', error);
  }
}

async function startServer() {
  await seedAdmin();

  const isDev = process.env.NODE_ENV === 'development';
  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  if (!process.env.VERCEL) {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  }
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
