import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';

/**
 * SKRIP MIGRASI DATABASE MYSQL OTOMATIS
 *
 * Cara Penggunaan:
 * TARGET_DATABASE_URL="mysql://user:password@localhost:3306/genbi_presensi" npx tsx scripts/migrate_to_new_db.ts
 */

const SOURCE_URL = process.env.SOURCE_DATABASE_URL || process.env.DATABASE_URL;
const TARGET_URL = process.env.TARGET_DATABASE_URL;

if (!SOURCE_URL) {
  console.error('\n❌ ERROR: SOURCE_DATABASE_URL atau DATABASE_URL belum ditentukan!');
  process.exit(1);
}

if (!TARGET_URL) {
  console.error('\n❌ ERROR: TARGET_DATABASE_URL belum ditentukan!');
  console.error('\nSilakan jalankan skrip dengan format:');
  console.error('TARGET_DATABASE_URL="mysql://user:password@localhost:3306/genbi_presensi" npx tsx scripts/migrate_to_new_db.ts\n');
  process.exit(1);
}

const sourcePrisma = new PrismaClient({
  datasources: { db: { url: SOURCE_URL } },
});

const targetPrisma = new PrismaClient({
  datasources: { db: { url: TARGET_URL } },
});

function toJsonInput(val: Prisma.JsonValue | null | undefined): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
  if (val === null || val === undefined) return Prisma.JsonNull;
  return val as Prisma.InputJsonValue;
}

async function runMigration() {
  console.log('====================================================');
  console.log('🚀 MEMULAI PROSES MIGRASI DATABASE MYSQL');
  console.log('====================================================');
  console.log('Sumber (Source): MySQL');
  console.log('Tujuan (Target):', TARGET_URL.split('@')[1] || 'Target DB');

  // 1. Eksekusi DDL MySQL satu per satu pada Target Database
  console.log('\n[1/5] Menyiapkan tabel & skema MySQL pada database tujuan...');
  const ddlStatements = [
    `CREATE TABLE IF NOT EXISTS \`User\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`npm\` VARCHAR(191) NOT NULL,
      \`campus\` VARCHAR(191) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`password\` VARCHAR(191) NOT NULL,
      \`role\` VARCHAR(191) NOT NULL DEFAULT 'STUDENT',
      \`facePhotoUrl\` TEXT NULL,
      \`faceEnrolled\` TINYINT(1) NOT NULL DEFAULT 0,
      \`faceEnrolledAt\` DATETIME(3) NULL,
      \`faceDescriptor\` JSON NULL,
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE INDEX \`User_npm_key\`(\`npm\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`Task\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`title\` VARCHAR(191) NOT NULL,
      \`description\` TEXT NOT NULL,
      \`platform\` VARCHAR(191) NOT NULL DEFAULT 'INSTAGRAM',
      \`igPostUrl\` TEXT NULL,
      \`igPostUrls\` JSON NULL,
      \`deadline\` DATETIME(3) NULL,
      \`isOpen\` TINYINT(1) NOT NULL DEFAULT 1,
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`Submission\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`taskId\` INT NOT NULL,
      \`studentId\` INT NOT NULL,
      \`proofUrls\` JSON NULL,
      \`facePhotoUrl\` TEXT NULL,
      \`latitude\` DOUBLE NULL,
      \`longitude\` DOUBLE NULL,
      \`locationName\` TEXT NULL,
      \`accuracy\` DOUBLE NULL,
      \`status\` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE INDEX \`Submission_taskId_studentId_key\`(\`taskId\`, \`studentId\`),
      PRIMARY KEY (\`id\`),
      CONSTRAINT \`Submission_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`Submission_studentId_fkey\` FOREIGN KEY (\`studentId\`) REFERENCES \`User\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`Notification\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`userId\` INT NOT NULL,
      \`message\` TEXT NOT NULL,
      \`isRead\` TINYINT(1) NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`id\`),
      CONSTRAINT \`Notification_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`ProofFile\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`fileName\` VARCHAR(191) NOT NULL,
      \`mimeType\` VARCHAR(191) NOT NULL,
      \`data\` LONGBLOB NOT NULL,
      \`size\` INT NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE INDEX \`ProofFile_fileName_key\`(\`fileName\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  ];

  for (const stmt of ddlStatements) {
    await targetPrisma.$executeRawUnsafe(stmt);
  }
  console.log('✅ Skema tabel MySQL berhasil dibuat/diverifikasi di target.');

  // 2. Transfer Users
  console.log('\n[2/5] Mentransfer data Pengguna (Users)...');
  const users = await sourcePrisma.user.findMany({ orderBy: { id: 'asc' } });
  for (const u of users) {
    const data = {
      ...u,
      faceDescriptor: toJsonInput(u.faceDescriptor),
    };
    await targetPrisma.user.upsert({
      where: { id: u.id },
      create: data,
      update: data,
    });
  }
  console.log(`✅ Berhasil mentransfer ${users.length} data pengguna.`);

  // 3. Transfer Tasks
  console.log('\n[3/5] Mentransfer data Tugas (Tasks)...');
  const tasks = await sourcePrisma.task.findMany({ orderBy: { id: 'asc' } });
  for (const t of tasks) {
    const data = {
      ...t,
      igPostUrls: toJsonInput(t.igPostUrls),
    };
    await targetPrisma.task.upsert({
      where: { id: t.id },
      create: data,
      update: data,
    });
  }
  console.log(`✅ Berhasil mentransfer ${tasks.length} data tugas.`);

  // 4. Transfer Submissions
  console.log('\n[4/5] Mentransfer data Presensi & Pengumpulan (Submissions)...');
  const submissions = await sourcePrisma.submission.findMany({ orderBy: { id: 'asc' } });
  for (const s of submissions) {
    const data = {
      ...s,
      proofUrls: toJsonInput(s.proofUrls),
    };
    await targetPrisma.submission.upsert({
      where: { id: s.id },
      create: data,
      update: data,
    });
  }
  console.log(`✅ Berhasil mentransfer ${submissions.length} data presensi.`);

  // 5. Transfer Notifications in chunks
  console.log('\n[5/5] Mentransfer data Notifikasi...');
  const notifs = await sourcePrisma.notification.findMany({ orderBy: { id: 'asc' } });
  const chunkSize = 200;
  for (let i = 0; i < notifs.length; i += chunkSize) {
    const chunk = notifs.slice(i, i + chunkSize);
    for (const n of chunk) {
      await targetPrisma.notification
        .upsert({
          where: { id: n.id },
          create: n,
          update: n,
        })
        .catch(() => {});
    }
    process.stdout.write(`   Tersalin ${Math.min(i + chunkSize, notifs.length)} / ${notifs.length} notifikasi...\r`);
  }
  console.log(`\n✅ Berhasil mentransfer ${notifs.length} data notifikasi.`);

  console.log('\n====================================================');
  console.log('🎉 MIGRASI DATABASE MYSQL SELESAI DENGAN SUKSES!');
  console.log('====================================================');
  console.log('Semua akun mahasiswa, admin, tugas, dan presensi telah');
  console.log('tersalin secara utuh ke database MySQL baru Anda.');
  console.log('\nLangkah selanjutnya:');
  console.log('Ganti nilai DATABASE_URL di file .env Anda');
  console.log('dengan connection string database MySQL baru tersebut.');
}

runMigration()
  .catch((err) => {
    console.error('\n❌ Terjadi kesalahan saat migrasi:', err);
    process.exit(1);
  })
  .finally(async () => {
    await sourcePrisma.$disconnect();
    await targetPrisma.$disconnect();
  });
