import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

if (!process.env.DATABASE_URL) {
  console.error('❌ ERROR: DATABASE_URL belum diset di environment / .env');
  process.exit(1);
}

const prisma = new PrismaClient();

function formatMysqlDate(val: Date): string {
  const iso = val.toISOString();
  return `'${iso.slice(0, 19).replace('T', ' ')}.${iso.slice(20, 23)}'`;
}

function escapeSql(val: any): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (val instanceof Date) return formatMysqlDate(val);
  if (typeof val === 'object') {
    const jsonStr = JSON.stringify(val)
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'");
    return `'${jsonStr}'`;
  }
  const str = String(val)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return `'${str}'`;
}

async function exportBackup() {
  console.log('Fetching database records from MySQL...');
  const users = await prisma.user.findMany({ orderBy: { id: 'asc' } });
  const tasks = await prisma.task.findMany({ orderBy: { id: 'asc' } });
  const submissions = await prisma.submission.findMany({ orderBy: { id: 'asc' } });
  const notifications = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
  const proofMetadata = await prisma.proofFile.findMany({
    select: { id: true, fileName: true, mimeType: true, size: true, createdAt: true },
    orderBy: { id: 'asc' },
  });

  console.log(
    `Fetched: ${users.length} Users, ${tasks.length} Tasks, ${submissions.length} Submissions, ${notifications.length} Notifications, ${proofMetadata.length} Proof Metadata`
  );

  // 1. GENERATE MYSQL SQL DUMP
  const sqlLines: string[] = [];

  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(`-- BACKUP DATABASE MYSQL LENGKAP - SISTEM PRESENSI TUGAS GENBI`);
  sqlLines.push(`-- Tanggal Backup : ${new Date().toISOString()}`);
  sqlLines.push(`-- Sumber Database: MySQL`);
  sqlLines.push(
    `-- Total Record   : ${users.length} Users, ${tasks.length} Tasks, ${submissions.length} Submissions, ${notifications.length} Notifications, ${proofMetadata.length} Files`
  );
  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(``);
  sqlLines.push(`SET NAMES utf8mb4;`);
  sqlLines.push(`SET FOREIGN_KEY_CHECKS = 0;`);
  sqlLines.push(`START TRANSACTION;`);
  sqlLines.push(``);

  // DDL Schema Creation
  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(`-- 1. STRUKTUR TABEL (SCHEMA DDL MYSQL)`);
  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(`CREATE TABLE IF NOT EXISTS \`User\` (`);
  sqlLines.push(`    \`id\` INT NOT NULL AUTO_INCREMENT,`);
  sqlLines.push(`    \`npm\` VARCHAR(191) NOT NULL,`);
  sqlLines.push(`    \`campus\` VARCHAR(191) NOT NULL,`);
  sqlLines.push(`    \`name\` VARCHAR(191) NOT NULL,`);
  sqlLines.push(`    \`password\` VARCHAR(191) NOT NULL,`);
  sqlLines.push(`    \`role\` VARCHAR(191) NOT NULL DEFAULT 'STUDENT',`);
  sqlLines.push(`    \`facePhotoUrl\` TEXT NULL,`);
  sqlLines.push(`    \`faceEnrolled\` TINYINT(1) NOT NULL DEFAULT 0,`);
  sqlLines.push(`    \`faceEnrolledAt\` DATETIME(3) NULL,`);
  sqlLines.push(`    \`faceDescriptor\` JSON NULL,`);
  sqlLines.push(`    \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),`);
  sqlLines.push(`    UNIQUE INDEX \`User_npm_key\`(\`npm\`),`);
  sqlLines.push(`    PRIMARY KEY (\`id\`)`);
  sqlLines.push(`) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  sqlLines.push(``);

  sqlLines.push(`CREATE TABLE IF NOT EXISTS \`Task\` (`);
  sqlLines.push(`    \`id\` INT NOT NULL AUTO_INCREMENT,`);
  sqlLines.push(`    \`title\` VARCHAR(191) NOT NULL,`);
  sqlLines.push(`    \`description\` TEXT NOT NULL,`);
  sqlLines.push(`    \`platform\` VARCHAR(191) NOT NULL DEFAULT 'INSTAGRAM',`);
  sqlLines.push(`    \`igPostUrl\` TEXT NULL,`);
  sqlLines.push(`    \`igPostUrls\` JSON NULL,`);
  sqlLines.push(`    \`deadline\` DATETIME(3) NULL,`);
  sqlLines.push(`    \`isOpen\` TINYINT(1) NOT NULL DEFAULT 1,`);
  sqlLines.push(`    \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),`);
  sqlLines.push(`    PRIMARY KEY (\`id\`)`);
  sqlLines.push(`) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  sqlLines.push(``);

  sqlLines.push(`CREATE TABLE IF NOT EXISTS \`Submission\` (`);
  sqlLines.push(`    \`id\` INT NOT NULL AUTO_INCREMENT,`);
  sqlLines.push(`    \`taskId\` INT NOT NULL,`);
  sqlLines.push(`    \`studentId\` INT NOT NULL,`);
  sqlLines.push(`    \`proofUrls\` JSON NULL,`);
  sqlLines.push(`    \`facePhotoUrl\` TEXT NULL,`);
  sqlLines.push(`    \`latitude\` DOUBLE NULL,`);
  sqlLines.push(`    \`longitude\` DOUBLE NULL,`);
  sqlLines.push(`    \`locationName\` TEXT NULL,`);
  sqlLines.push(`    \`accuracy\` DOUBLE NULL,`);
  sqlLines.push(`    \`status\` VARCHAR(191) NOT NULL DEFAULT 'PENDING',`);
  sqlLines.push(`    \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),`);
  sqlLines.push(`    UNIQUE INDEX \`Submission_taskId_studentId_key\`(\`taskId\`, \`studentId\`),`);
  sqlLines.push(`    PRIMARY KEY (\`id\`),`);
  sqlLines.push(`    CONSTRAINT \`Submission_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,`);
  sqlLines.push(`    CONSTRAINT \`Submission_studentId_fkey\` FOREIGN KEY (\`studentId\`) REFERENCES \`User\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE`);
  sqlLines.push(`) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  sqlLines.push(``);

  sqlLines.push(`CREATE TABLE IF NOT EXISTS \`Notification\` (`);
  sqlLines.push(`    \`id\` INT NOT NULL AUTO_INCREMENT,`);
  sqlLines.push(`    \`userId\` INT NOT NULL,`);
  sqlLines.push(`    \`message\` TEXT NOT NULL,`);
  sqlLines.push(`    \`isRead\` TINYINT(1) NOT NULL DEFAULT 0,`);
  sqlLines.push(`    \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),`);
  sqlLines.push(`    PRIMARY KEY (\`id\`),`);
  sqlLines.push(`    CONSTRAINT \`Notification_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE`);
  sqlLines.push(`) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  sqlLines.push(``);

  sqlLines.push(`CREATE TABLE IF NOT EXISTS \`ProofFile\` (`);
  sqlLines.push(`    \`id\` INT NOT NULL AUTO_INCREMENT,`);
  sqlLines.push(`    \`fileName\` VARCHAR(191) NOT NULL,`);
  sqlLines.push(`    \`mimeType\` VARCHAR(191) NOT NULL,`);
  sqlLines.push(`    \`data\` LONGBLOB NOT NULL,`);
  sqlLines.push(`    \`size\` INT NOT NULL,`);
  sqlLines.push(`    \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),`);
  sqlLines.push(`    UNIQUE INDEX \`ProofFile_fileName_key\`(\`fileName\`),`);
  sqlLines.push(`    PRIMARY KEY (\`id\`)`);
  sqlLines.push(`) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  sqlLines.push(``);

  // 2. DATA INSERTIONS
  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(`-- 2. DATA TABLE: User (${users.length} baris)`);
  sqlLines.push(`-- ==========================================================`);
  for (const u of users) {
    sqlLines.push(
      `INSERT INTO \`User\` (\`id\`, \`npm\`, \`campus\`, \`name\`, \`password\`, \`role\`, \`facePhotoUrl\`, \`faceEnrolled\`, \`faceEnrolledAt\`, \`faceDescriptor\`, \`createdAt\`) ` +
        `VALUES (${u.id}, ${escapeSql(u.npm)}, ${escapeSql(u.campus)}, ${escapeSql(u.name)}, ${escapeSql(u.password)}, ${escapeSql(u.role)}, ${escapeSql(u.facePhotoUrl)}, ${escapeSql(u.faceEnrolled)}, ${escapeSql(u.faceEnrolledAt)}, ${escapeSql(u.faceDescriptor ?? [])}, ${escapeSql(u.createdAt)}) ` +
        `ON DUPLICATE KEY UPDATE \`npm\`=VALUES(\`npm\`), \`campus\`=VALUES(\`campus\`), \`name\`=VALUES(\`name\`), \`password\`=VALUES(\`password\`), \`role\`=VALUES(\`role\`), \`facePhotoUrl\`=VALUES(\`facePhotoUrl\`), \`faceEnrolled\`=VALUES(\`faceEnrolled\`), \`faceEnrolledAt\`=VALUES(\`faceEnrolledAt\`), \`faceDescriptor\`=VALUES(\`faceDescriptor\`);`
    );
  }
  sqlLines.push(``);

  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(`-- 3. DATA TABLE: Task (${tasks.length} baris)`);
  sqlLines.push(`-- ==========================================================`);
  for (const t of tasks) {
    sqlLines.push(
      `INSERT INTO \`Task\` (\`id\`, \`title\`, \`description\`, \`platform\`, \`igPostUrl\`, \`igPostUrls\`, \`deadline\`, \`isOpen\`, \`createdAt\`) ` +
        `VALUES (${t.id}, ${escapeSql(t.title)}, ${escapeSql(t.description)}, ${escapeSql(t.platform)}, ${escapeSql(t.igPostUrl)}, ${escapeSql(t.igPostUrls ?? [])}, ${escapeSql(t.deadline)}, ${escapeSql(t.isOpen)}, ${escapeSql(t.createdAt)}) ` +
        `ON DUPLICATE KEY UPDATE \`title\`=VALUES(\`title\`), \`description\`=VALUES(\`description\`), \`platform\`=VALUES(\`platform\`), \`igPostUrl\`=VALUES(\`igPostUrl\`), \`igPostUrls\`=VALUES(\`igPostUrls\`), \`deadline\`=VALUES(\`deadline\`), \`isOpen\`=VALUES(\`isOpen\`);`
    );
  }
  sqlLines.push(``);

  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(`-- 4. DATA TABLE: Submission (${submissions.length} baris)`);
  sqlLines.push(`-- ==========================================================`);
  for (const s of submissions) {
    sqlLines.push(
      `INSERT INTO \`Submission\` (\`id\`, \`taskId\`, \`studentId\`, \`proofUrls\`, \`facePhotoUrl\`, \`latitude\`, \`longitude\`, \`locationName\`, \`accuracy\`, \`status\`, \`createdAt\`) ` +
        `VALUES (${s.id}, ${s.taskId}, ${s.studentId}, ${escapeSql(s.proofUrls ?? [])}, ${escapeSql(s.facePhotoUrl)}, ${escapeSql(s.latitude)}, ${escapeSql(s.longitude)}, ${escapeSql(s.locationName)}, ${escapeSql(s.accuracy)}, ${escapeSql(s.status)}, ${escapeSql(s.createdAt)}) ` +
        `ON DUPLICATE KEY UPDATE \`proofUrls\`=VALUES(\`proofUrls\`), \`facePhotoUrl\`=VALUES(\`facePhotoUrl\`), \`latitude\`=VALUES(\`latitude\`), \`longitude\`=VALUES(\`longitude\`), \`locationName\`=VALUES(\`locationName\`), \`accuracy\`=VALUES(\`accuracy\`), \`status\`=VALUES(\`status\`);`
    );
  }
  sqlLines.push(``);

  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(`-- 5. DATA TABLE: Notification (${notifications.length} baris)`);
  sqlLines.push(`-- ==========================================================`);
  for (const n of notifications) {
    sqlLines.push(
      `INSERT IGNORE INTO \`Notification\` (\`id\`, \`userId\`, \`message\`, \`isRead\`, \`createdAt\`) ` +
        `VALUES (${n.id}, ${n.userId}, ${escapeSql(n.message)}, ${escapeSql(n.isRead)}, ${escapeSql(n.createdAt)});`
    );
  }
  sqlLines.push(``);

  sqlLines.push(`-- ==========================================================`);
  sqlLines.push(`-- 6. DATA TABLE: ProofFile Metadata (${proofMetadata.length} baris)`);
  sqlLines.push(`-- ==========================================================`);
  for (const p of proofMetadata) {
    sqlLines.push(
      `INSERT IGNORE INTO \`ProofFile\` (\`id\`, \`fileName\`, \`mimeType\`, \`data\`, \`size\`, \`createdAt\`) ` +
        `VALUES (${p.id}, ${escapeSql(p.fileName)}, ${escapeSql(p.mimeType)}, '', ${p.size}, ${escapeSql(p.createdAt)});`
    );
  }
  sqlLines.push(``);

  sqlLines.push(`COMMIT;`);
  sqlLines.push(`SET FOREIGN_KEY_CHECKS = 1;`);
  sqlLines.push(`-- BACKUP SELESAI`);

  const sqlPath = path.join(process.cwd(), 'backup_database.sql');
  fs.writeFileSync(sqlPath, sqlLines.join('\n'), 'utf8');
  console.log(`Backup SQL successfully written to ${sqlPath} (${(fs.statSync(sqlPath).size / 1024).toFixed(2)} KB)`);

  // 2. GENERATE JSON BACKUP
  const jsonBackup = {
    exportedAt: new Date().toISOString(),
    sourceDatabase: 'MySQL',
    metadata: {
      usersCount: users.length,
      tasksCount: tasks.length,
      submissionsCount: submissions.length,
      notificationsCount: notifications.length,
      proofFilesCount: proofMetadata.length,
    },
    tables: {
      users,
      tasks,
      submissions,
      notifications,
      proofFiles: proofMetadata,
    },
  };

  const jsonPath = path.join(process.cwd(), 'backup_database.json');
  fs.writeFileSync(jsonPath, JSON.stringify(jsonBackup, null, 2), 'utf8');
  console.log(`Backup JSON successfully written to ${jsonPath} (${(fs.statSync(jsonPath).size / 1024).toFixed(2)} KB)`);
}

exportBackup()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
