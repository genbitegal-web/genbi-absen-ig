import React, { useState, useEffect } from 'react';
import { 
  Database, 
  Download, 
  FileText, 
  RefreshCw, 
  Check, 
  Copy, 
  ExternalLink, 
  X, 
  ShieldCheck, 
  AlertCircle, 
  Users, 
  ClipboardList, 
  CheckCircle2, 
  ArrowRight,
  Terminal,
  FolderArchive
} from 'lucide-react';

interface DatabaseBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string | null;
}

interface BackupStatus {
  counts: {
    users: number;
    tasks: number;
    submissions: number;
    notifications: number;
    proofFiles: number;
  };
  files: {
    hasSql: boolean;
    sqlSize: number;
    hasJson: boolean;
    jsonSize: number;
    lastBackupAt: string | null;
  };
}

export function DatabaseBackupModal({ isOpen, onClose, token }: DatabaseBackupModalProps) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'downloads' | 'migrationGuide'>('downloads');

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/database/status', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
      }
    } catch (err) {
      console.error('Failed to fetch backup status:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchStatus();
    }
  }, [isOpen]);

  const handleDownload = async (endpoint: string, filename: string) => {
    setDownloadError(null);
    try {
      const res = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('File cadangan belum tersedia atau gagal diunduh');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      setDownloadError(err?.message || 'Gagal mengunduh file cadangan.');
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  if (!isOpen) return null;

  const formatSize = (bytes: number) => {
    if (!bytes) return '0 KB';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const migrationCommand = `TARGET_DATABASE_URL="mysql://user:password@localhost:3306/genbi_presensi" npx tsx scripts/migrate_to_new_db.ts`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in">
      <div 
        className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex justify-between items-center bg-zinc-950 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                Pencadangan & Migrasi Database
                <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-medium">
                  Siap Dipindahkan
                </span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Unduh salinan penuh seluruh data atau pindahkan langsung ke database baru
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-zinc-800 bg-zinc-900/50 px-6 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('downloads')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'downloads'
                ? 'border-blue-500 text-blue-400 bg-blue-500/5'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Download className="w-4 h-4" />
            Unduh File Cadangan (SQL & JSON)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('migrationGuide')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'migrationGuide'
                ? 'border-blue-500 text-blue-400 bg-blue-500/5'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Terminal className="w-4 h-4" />
            Panduan Pindah Database (MySQL / MariaDB)
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Summary Stats of Database */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-center">
              <span className="text-[11px] text-zinc-400 block">Akun Mahasiswa</span>
              <span className="text-lg font-bold text-zinc-100">
                {status?.counts.users ?? '...'}
              </span>
            </div>
            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-center">
              <span className="text-[11px] text-zinc-400 block">Tugas Presensi</span>
              <span className="text-lg font-bold text-blue-400">
                {status?.counts.tasks ?? '...'}
              </span>
            </div>
            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-center">
              <span className="text-[11px] text-zinc-400 block">Presensi Submit</span>
              <span className="text-lg font-bold text-emerald-400">
                {status?.counts.submissions ?? '...'}
              </span>
            </div>
            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-center">
              <span className="text-[11px] text-zinc-400 block">Notifikasi</span>
              <span className="text-lg font-bold text-purple-400">
                {status?.counts.notifications ?? '...'}
              </span>
            </div>
            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-center col-span-2 sm:col-span-1">
              <span className="text-[11px] text-zinc-400 block">File Bukti & Foto</span>
              <span className="text-lg font-bold text-amber-400">
                {status?.counts.proofFiles ?? '...'}
              </span>
            </div>
          </div>

          {activeTab === 'downloads' ? (
            <div className="space-y-4">
              <div className="bg-zinc-950/60 p-4 rounded-xl border border-zinc-800 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs text-zinc-300 space-y-1">
                  <p className="font-semibold text-zinc-200">Semua Data Terverifikasi & Siap Diunduh</p>
                  <p className="text-zinc-400">
                    File SQL menyertakan struktur tabel (DDL) serta seluruh baris data (DML) lengkap dengan relasi dan status auto-increment.
                  </p>
                </div>
              </div>

              {downloadError && (
                <div className="p-3 bg-red-950/40 border border-red-900/50 rounded-xl text-xs text-red-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{downloadError}</span>
                </div>
              )}

              {/* Download Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* 1. SQL File */}
                <div className="bg-zinc-950 border border-zinc-800 hover:border-blue-500/50 rounded-xl p-4 flex flex-col justify-between transition-all group">
                  <div className="space-y-2">
                    <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                      <Database className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-zinc-100">backup_database.sql</h4>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Ukuran: {formatSize(status?.files.sqlSize || 0)}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Format SQL standar MySQL / MariaDB (kompatibel phpMyAdmin, MySQL CLI, DBeaver).
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDownload('/api/admin/database/backup-sql', 'backup_database.sql')}
                    className="mt-4 w-full py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-md shadow-blue-600/20 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Unduh SQL Dump
                  </button>
                </div>

                {/* 2. JSON File */}
                <div className="bg-zinc-950 border border-zinc-800 hover:border-purple-500/50 rounded-xl p-4 flex flex-col justify-between transition-all group">
                  <div className="space-y-2">
                    <div className="w-10 h-10 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-zinc-100">backup_database.json</h4>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Ukuran: {formatSize(status?.files.jsonSize || 0)}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Data objek terstruktur JSON rapi untuk migrasi lintas bahasa / database noSQL/REST.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDownload('/api/admin/database/backup-json', 'backup_database.json')}
                    className="mt-4 w-full py-2 px-3 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-md shadow-purple-600/20 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Unduh Format JSON
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Migration Guide Tab */
            <div className="space-y-5 text-xs text-zinc-300">
              <div className="bg-blue-950/30 border border-blue-900/50 p-4 rounded-xl flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-semibold text-sm text-blue-200">Cara Memindahkan Database ke MySQL / MariaDB Baru</h4>
                  <p className="text-zinc-400 mt-1">
                    Anda dapat menggunakan 2 metode mudah di bawah ini untuk memindahkan database secara menyeluruh tanpa ada data yang hilang:
                  </p>
                </div>
              </div>

              {/* Opsi 1: Otomatis dengan Skrip Migrasi */}
              <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-sm text-zinc-100">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center">1</span>
                    Metode A: Migrasi Otomatis Sekali Jalan (Direkomendasikan)
                  </div>
                  <span className="text-[10px] bg-blue-500/10 text-blue-300 border border-blue-500/20 px-2 py-0.5 rounded-full">
                    Sangat Mudah
                  </span>
                </div>
                <p className="text-zinc-400">
                  Telah disediakan skrip khusus <code className="text-zinc-200 bg-zinc-900 px-1.5 py-0.5 rounded">scripts/migrate_to_new_db.ts</code>. Anda cukup memasukkan URL database baru Anda dan menjalankannya di terminal:
                </p>

                <div className="relative bg-black/80 rounded-lg p-3 font-mono text-[11px] text-emerald-400 border border-zinc-800 overflow-x-auto">
                  <code>{migrationCommand}</code>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(migrationCommand, 'cmd')}
                    className="absolute right-2 top-2 p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded text-xs transition-colors cursor-pointer"
                    title="Salin Perintah"
                  >
                    {copiedKey === 'cmd' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500">
                  *Skrip akan otomatis membuat tabel di target, menyalin seluruh pengguna, tugas, presensi, notifikasi, dan menyinkronkan sequence auto-increment ID.
                </p>
              </div>

              {/* Opsi 2: Restore melalui SQL Editor */}
              <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-sm text-zinc-100">
                    <span className="w-5 h-5 rounded-full bg-purple-600 text-white text-[11px] flex items-center justify-center">2</span>
                    Metode B: Melalui SQL Client (phpMyAdmin / MySQL CLI / DBeaver)
                  </div>
                  <span className="text-[10px] bg-purple-500/10 text-purple-300 border border-purple-500/20 px-2 py-0.5 rounded-full">
                    Manual SQL
                  </span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-zinc-400 pl-1">
                  <li>Unduh file <strong className="text-zinc-200">backup_database.sql</strong> dari tab Unduh File Cadangan.</li>
                  <li>Buka phpMyAdmin, DBeaver, atau terminal MySQL pada server VPS Anda.</li>
                  <li>Import atau jalankan isi file <code className="text-zinc-200 bg-zinc-900 px-1 py-0.5 rounded">backup_database.sql</code> ke database MySQL tujuan.</li>
                  <li>Semua tabel beserta seluruh akun, tugas, dan bukti presensi akan langsung terisi.</li>
                </ol>
              </div>

              {/* Langkah Terakhir: Update .env */}
              <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-sm text-emerald-400">
                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] flex items-center justify-center">3</span>
                  Langkah Terakhir: Ganti DATABASE_URL di File .env
                </div>
                <p className="text-zinc-400">
                  Setelah data dipindahkan, buka file <code className="text-zinc-200 bg-zinc-900 px-1 py-0.5 rounded">.env</code> dan ganti nilai koneksinya:
                </p>
                <div className="bg-black/80 rounded-lg p-2.5 font-mono text-[11px] text-zinc-300 border border-zinc-800">
                  DATABASE_URL="mysql://user:password@localhost:3306/genbi_presensi"
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-zinc-800 bg-zinc-950 flex justify-between items-center shrink-0">
          <span className="text-[11px] text-zinc-500">
            Terakhir dicadangkan: {status?.files.lastBackupAt ? new Date(status.files.lastBackupAt).toLocaleString('id-ID') : 'Baru saja'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-lg transition-colors border border-zinc-700 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
