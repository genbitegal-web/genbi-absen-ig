import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Task, User, ReportItem, TaskPlatform } from '../../types';
import { 
  Users, 
  FileSpreadsheet, 
  Plus, 
  Download, 
  UploadCloud, 
  CheckCircle, 
  XCircle, 
  Trash2, 
  Loader2, 
  Search, 
  Edit, 
  Clock, 
  Lock, 
  Unlock, 
  Calendar, 
  AlertCircle,
  X,
  ExternalLink,
  ImageIcon,
  Youtube,
  Instagram,
  Play,
  Video,
  KeyRound,
  MapPin,
  ShieldCheck,
  Camera,
  RotateCcw,
  Database
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { 
  isYouTubeUrl, 
  isInstagramUrl, 
  getYouTubeThumbnail, 
  detectPlatform, 
  getLinkActionLabel 
} from '../../utils/platformHelper';
import { ChangePasswordModal } from '../../components/ChangePasswordModal';
import { DatabaseBackupModal } from '../../components/DatabaseBackupModal';

export function AdminDashboard() {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState<'TASKS' | 'STUDENTS'>('TASKS');
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-zinc-800 gap-2">
        <div className="flex space-x-4">
          <button
            onClick={() => setActiveTab('TASKS')}
            className={`pb-4 px-2 font-medium text-sm transition-colors border-b-2 ${
              activeTab === 'TASKS' ? 'border-blue-500 text-blue-400' : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Manajemen Tugas
          </button>
          <button
            onClick={() => setActiveTab('STUDENTS')}
            className={`pb-4 px-2 font-medium text-sm transition-colors border-b-2 ${
              activeTab === 'STUDENTS' ? 'border-blue-500 text-blue-400' : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Data Mahasiswa
          </button>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center mb-3 sm:mb-2 flex-wrap">
          <button
            onClick={() => setShowBackupModal(true)}
            className="inline-flex items-center px-3 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 hover:text-blue-200 rounded-lg text-xs font-semibold border border-blue-500/30 transition-all shadow-sm cursor-pointer"
          >
            <Database className="w-3.5 h-3.5 mr-1.5 text-blue-400" />
            Cadangkan & Pindah Database
          </button>
          <button
            onClick={() => setShowPasswordModal(true)}
            className="inline-flex items-center px-3 py-1.5 bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white rounded-lg text-xs font-medium border border-zinc-700 transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
            Ganti Password Admin
          </button>
        </div>
      </div>

      {activeTab === 'TASKS' ? <TasksTab token={token!} /> : <StudentsTab token={token!} />}

      <ChangePasswordModal 
        isOpen={showPasswordModal} 
        onClose={() => setShowPasswordModal(false)} 
      />

      <DatabaseBackupModal
        isOpen={showBackupModal}
        onClose={() => setShowBackupModal(false)}
        token={token}
      />
    </div>
  );
}

function TasksTab({ token }: { token: string }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [reportTask, setReportTask] = useState<number | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null);
  const [togglingTaskId, setTogglingTaskId] = useState<number | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  
  // Platform filter
  const [platformFilter, setPlatformFilter] = useState<'ALL' | 'YOUTUBE' | 'INSTAGRAM'>('ALL');

  // Form creation state
  const [createPlatform, setCreatePlatform] = useState<TaskPlatform>('INSTAGRAM');
  const [titleInput, setTitleInput] = useState('');
  const [descInput, setDescInput] = useState('');

  // Modal for editing deadline
  const [editingTaskDeadline, setEditingTaskDeadline] = useState<Task | null>(null);
  const [isSavingDeadline, setIsSavingDeadline] = useState(false);

  // New state for dynamic URLs
  const [taskUrls, setTaskUrls] = useState<string[]>(['']);

  useEffect(() => {
    fetchTasks();
  }, []);

  const showNotification = (msg: string, isError = false) => {
    if (isError) {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(''), 4000);
    } else {
      setSuccessMsg(msg);
      setTimeout(() => setSuccessMsg(''), 4000);
    }
  };

  const fetchTasks = async () => {
    try {
      const res = await fetch('/api/admin/tasks', { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      setTasks(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error(e);
      setTasks([]);
    }
  };

  const applyPreset = (type: 'YOUTUBE' | 'INSTAGRAM') => {
    setCreatePlatform(type);
    if (type === 'YOUTUBE') {
      setTitleInput('Presensi Video YouTube: ');
      setDescInput('1. Buka tautan video YouTube di bawah ini.\n2. Tonton video secara penuh atau minimal 3 menit.\n3. Berikan Like & Subscribe ke channel YouTube.\n4. Tinggalkan komentar positif & relevan dengan format: [Nama - NPM - Kampus].\n5. Unggah screenshot bukti Like dan Komentar Anda.');
      if (taskUrls.length === 1 && (!taskUrls[0] || isInstagramUrl(taskUrls[0]))) {
        setTaskUrls(['https://www.youtube.com/watch?v=']);
      }
    } else {
      setTitleInput('Presensi Postingan Instagram: ');
      setDescInput('1. Buka postingan Instagram melalui tautan di bawah.\n2. Berikan Like dan tinggalkan komentar relevan.\n3. Repost postingan ke Story Instagram pribadi Anda.\n4. Unggah screenshot bukti Like, Komen, dan Repost.');
      if (taskUrls.length === 1 && (!taskUrls[0] || isYouTubeUrl(taskUrls[0]))) {
        setTaskUrls(['https://www.instagram.com/p/']);
      }
    }
  };

  const handleCloseCreate = () => {
    setShowCreate(false);
    setTitleInput('');
    setDescInput('');
    setTaskUrls(['']);
    setCreatePlatform('INSTAGRAM');
  };

  const handleToggleTask = async (taskId: number) => {
    setTogglingTaskId(taskId);
    try {
      const res = await fetch(`/api/admin/tasks/${taskId}/toggle`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Gagal mengubah status tugas');
      const updated = await res.json();
      showNotification(updated.isOpen ? 'Tugas berhasil dibuka kembali!' : 'Tugas berhasil ditutup!');
      fetchTasks();
    } catch (err: any) {
      showNotification(err.message || 'Gagal mengubah status tugas', true);
    } finally {
      setTogglingTaskId(null);
    }
  };

  const handleUpdateDeadline = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingTaskDeadline) return;
    setIsSavingDeadline(true);
    const formData = new FormData(e.currentTarget);
    const deadlineVal = formData.get('deadline') as string;

    try {
      const res = await fetch(`/api/admin/tasks/${editingTaskDeadline.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          deadline: deadlineVal ? new Date(deadlineVal).toISOString() : null
        })
      });
      if (!res.ok) throw new Error('Gagal menyimpan batas waktu');
      showNotification('Batas waktu tugas berhasil diperbarui!');
      setEditingTaskDeadline(null);
      fetchTasks();
    } catch (err: any) {
      showNotification(err.message || 'Gagal memperbarui batas waktu', true);
    } finally {
      setIsSavingDeadline(false);
    }
  };

  const handleExportAll = async () => {
    setIsExporting(true);
    try {
      const res = await fetch('/api/admin/report/all', { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      
      const { tasks, students, submissions } = data;
      
      const wsData: any[][] = [];
      const headers = ['NPM', 'Nama', 'Kampus', 'Status Face ID'];
      tasks.forEach((t: any) => {
        const p = t.platform || detectPlatform(t.igPostUrls);
        const prefix = p === 'YOUTUBE' ? '[YouTube] ' : p === 'INSTAGRAM' ? '[Instagram] ' : '[Campuran] ';
        headers.push(`${prefix}${t.title}`);
      });
      wsData.push(headers);
      
      students.forEach((student: any) => {
        const faceStatus = student.faceEnrolled ? 'Terdaftar' : 'Belum';
        const row: any[] = [student.npm, student.name, student.campus, faceStatus];
        tasks.forEach((t: any) => {
          const sub = submissions.find((s: any) => s.taskId === t.id && s.studentId === student.id);
          let status = 'Belum';
          if (sub) {
            const totalLinks = t.igPostUrls && t.igPostUrls.length > 0 ? t.igPostUrls.length : (t.igPostUrl ? 1 : 1);
            const uploadedCount = sub.proofUrls ? sub.proofUrls.filter((u: string) => !!u).length : 0;
            const locText = sub.locationName ? ` [Lokasi: ${sub.locationName}]` : '';
            status =
              sub.status === 'SUBMITTED'
                ? `Sudah (Selfie & GPS)${locText}`
                : `Draft (${uploadedCount}/${totalLinks})`;
          }
          row.push(status);
        });
        wsData.push(row);
      });
      
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Rekap Semua Tugas");
      XLSX.writeFile(wb, `Rekap_Tugas_Presensi.xlsx`);
      showNotification('Rekap semua tugas berhasil diunduh!');
    } catch (err) {
      showNotification('Gagal mengekspor rekap', true);
    } finally {
      setIsExporting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsCreating(true);
    const formData = new FormData(e.currentTarget);
    const validUrls = taskUrls.filter(url => url.trim() !== '');
    const deadlineVal = formData.get('deadline') as string;

    const payload = {
      title: titleInput || formData.get('title'),
      description: descInput || formData.get('description'),
      platform: createPlatform,
      igPostUrls: validUrls,
      deadline: deadlineVal ? new Date(deadlineVal).toISOString() : null,
      isOpen: true
    };
    try {
      const res = await fetch('/api/admin/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Gagal membuat tugas');
      handleCloseCreate();
      showNotification('Tugas baru berhasil dibuat & diumumkan!');
      fetchTasks();
    } catch (err) {
      showNotification('Gagal membuat tugas', true);
    } finally {
      setIsCreating(false);
    }
  };

  const handleUrlChange = (index: number, value: string) => {
    const newUrls = [...taskUrls];
    newUrls[index] = value;
    setTaskUrls(newUrls);

    // Auto switch platform if user pastes YouTube or Instagram link
    if (index === 0 && newUrls.length === 1) {
      if (isYouTubeUrl(value) && createPlatform !== 'YOUTUBE') {
        setCreatePlatform('YOUTUBE');
      } else if (isInstagramUrl(value) && createPlatform !== 'INSTAGRAM') {
        setCreatePlatform('INSTAGRAM');
      }
    }
  };

  const addUrlField = () => {
    setTaskUrls([...taskUrls, '']);
  };

  const removeUrlField = (index: number) => {
    if (taskUrls.length > 1) {
      const newUrls = [...taskUrls];
      newUrls.splice(index, 1);
      setTaskUrls(newUrls);
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    setDeletingTaskId(taskId);
    try {
      const res = await fetch(`/api/admin/tasks/${taskId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Gagal');
      setConfirmDeleteTask(null);
      showNotification('Tugas berhasil dihapus');
      fetchTasks();
    } catch (err) {
      showNotification('Gagal menghapus tugas', true);
    } finally {
      setDeletingTaskId(null);
    }
  };

  if (reportTask) return <TaskReport taskId={reportTask} token={token} onBack={() => setReportTask(null)} />;

  const filteredTasks = tasks.filter(task => {
    const p = task.platform || detectPlatform(task.igPostUrls);
    if (platformFilter === 'ALL') return true;
    return p === platformFilter;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-xl font-semibold text-zinc-100">Daftar Tugas Presensi</h2>
          <p className="text-xs text-zinc-400 mt-0.5">Kelola batas waktu, buka/tutup pengumpulan, dan rekap hasil tugas mahasiswa</p>
        </div>
        <div className="flex gap-3">
          <button 
            onClick={handleExportAll}
            disabled={isExporting || tasks.length === 0}
            className="inline-flex items-center px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 text-sm font-medium transition-colors disabled:opacity-50 shadow-sm"
          >
            {isExporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileSpreadsheet className="w-4 h-4 mr-2" />}
            Export Rekap Semua
          </button>
          <button 
            onClick={() => setShowCreate(!showCreate)}
            className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-500 text-sm font-medium shadow-sm"
          >
            <Plus className="w-4 h-4 mr-2" />
            Tambah Tugas
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 bg-red-900/30 border border-red-900 text-red-300 rounded-lg text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-900/30 border border-emerald-900 text-emerald-300 rounded-lg text-sm flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
          {successMsg}
        </div>
      )}

      {showCreate && (
        <div className="bg-zinc-900 p-6 rounded-xl border border-zinc-800 shadow-xl animate-fade-in">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-semibold text-zinc-100 flex items-center gap-2">
              <Plus className="w-5 h-5 text-blue-400" />
              Buat Tugas Presensi Baru
            </h3>
            <button
              type="button"
              onClick={handleCloseCreate}
              className="p-1 text-zinc-400 hover:text-white rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Quick Platform Template Selector */}
          <div className="mb-5 p-4 bg-zinc-950/70 rounded-xl border border-zinc-800">
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
              Pilih Kategori Platform / Gunakan Format Cepat:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => applyPreset('INSTAGRAM')}
                className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                  createPlatform === 'INSTAGRAM'
                    ? 'bg-pink-950/40 text-pink-200 border-pink-500/50 shadow-md shadow-pink-950/50'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div className="p-2 bg-pink-500/10 rounded-lg text-pink-400 shrink-0">
                  <Instagram className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-semibold text-sm text-zinc-200">Instagram</div>
                  <div className="text-xs text-zinc-400">Postingan / Reels</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => applyPreset('YOUTUBE')}
                className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                  createPlatform === 'YOUTUBE'
                    ? 'bg-red-950/40 text-red-200 border-red-500/50 shadow-md shadow-red-950/50'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div className="p-2 bg-red-500/10 rounded-lg text-red-500 shrink-0">
                  <Youtube className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-semibold text-sm text-zinc-200">YouTube Video</div>
                  <div className="text-xs text-zinc-400">Video / Shorts</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreatePlatform('MIXED');
                  if (!titleInput) setTitleInput('Presensi Konten Media Sosial');
                }}
                className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                  createPlatform === 'MIXED'
                    ? 'bg-purple-950/40 text-purple-200 border-purple-500/50 shadow-md shadow-purple-950/50'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div className="p-2 bg-purple-500/10 rounded-lg text-purple-400 shrink-0">
                  <Video className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-semibold text-sm text-zinc-200">Campuran</div>
                  <div className="text-xs text-zinc-400">YouTube & IG</div>
                </div>
              </button>
            </div>
          </div>

          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-zinc-300 mb-1">Judul Tugas</label>
              <input 
                name="title" 
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                required 
                className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                placeholder={
                  createPlatform === 'YOUTUBE' 
                    ? "Misal: Tonton, Like & Komen Video YouTube Sosialisasi BI" 
                    : "Misal: Like, Komen & Repost Postingan Instagram"
                } 
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-300 mb-1">Deskripsi & Instruksi Mahasiswa</label>
              <textarea 
                name="description" 
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                required 
                className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono text-xs leading-relaxed" 
                rows={4} 
                placeholder="Instruksi detail mengenai tugas..."
              ></textarea>
            </div>

            {/* Set Deadline (Optional) */}
            <div className="bg-zinc-950/70 p-4 rounded-xl border border-zinc-800">
              <label className="block text-sm font-medium text-zinc-200 mb-1 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-400" />
                Batas Waktu Pengumpulan (Deadline) <span className="text-xs font-normal text-zinc-400">(Opsional)</span>
              </label>
              <p className="text-xs text-zinc-400 mb-2">
                Jika diisi, tugas akan otomatis ditutup saat melewati waktu ini. Anda tetap bisa membuka/memperpanjangnya kapan saja.
              </p>
              <input 
                type="datetime-local" 
                name="deadline" 
                className="px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-zinc-300 mb-1">
                Tautan / URL Video atau Postingan (Bisa Lebih Dari Satu)
              </label>
              <div className="space-y-3">
                {taskUrls.map((url, index) => {
                  const isYT = isYouTubeUrl(url);
                  const isIG = isInstagramUrl(url);
                  const ytThumb = getYouTubeThumbnail(url);

                  return (
                    <div key={index} className="p-3 bg-zinc-950/60 rounded-xl border border-zinc-800 space-y-2">
                      <div className="flex gap-2">
                        <input 
                          type="url" 
                          value={url}
                          onChange={(e) => handleUrlChange(index, e.target.value)}
                          required={index === 0}
                          className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm" 
                          placeholder={
                            createPlatform === 'YOUTUBE' 
                              ? "https://www.youtube.com/watch?v=... atau https://youtu.be/..." 
                              : "https://instagram.com/p/..."
                          } 
                        />
                        {taskUrls.length > 1 && (
                          <button 
                            type="button" 
                            onClick={() => removeUrlField(index)}
                            className="px-3 py-2 bg-red-900/30 text-red-400 hover:bg-red-900/50 rounded-lg transition-colors border border-red-900/50 shrink-0"
                            title="Hapus URL"
                          >
                            <XCircle className="w-5 h-5" />
                          </button>
                        )}
                      </div>

                      {/* Realtime Detection Banner & Thumbnail Preview */}
                      {isYT && (
                        <div className="flex items-center justify-between gap-3 p-2 bg-red-950/30 border border-red-900/40 rounded-lg text-xs text-red-300">
                          <div className="flex items-center gap-2">
                            <Youtube className="w-4 h-4 text-red-500 shrink-0" />
                            <span className="font-semibold">Video YouTube Terdeteksi</span>
                          </div>
                          {ytThumb && (
                            <div className="flex items-center gap-2">
                              <img 
                                src={ytThumb} 
                                alt="Thumbnail Preview" 
                                className="w-12 h-7 object-cover rounded border border-zinc-700" 
                              />
                              <a
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center px-2 py-0.5 bg-red-500/20 text-red-300 hover:bg-red-500/30 rounded text-xs transition-colors"
                              >
                                <ExternalLink className="w-3 h-3 mr-1" />
                                Cek Video
                              </a>
                            </div>
                          )}
                        </div>
                      )}

                      {isIG && (
                        <div className="flex items-center gap-2 p-2 bg-pink-950/30 border border-pink-900/40 rounded-lg text-xs text-pink-300">
                          <Instagram className="w-4 h-4 text-pink-400 shrink-0" />
                          <span className="font-semibold">Postingan Instagram Terdeteksi</span>
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center ml-auto px-2 py-0.5 bg-pink-500/20 text-pink-300 hover:bg-pink-500/30 rounded text-xs transition-colors"
                          >
                            <ExternalLink className="w-3 h-3 mr-1" />
                            Cek Link
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
                <button 
                  type="button" 
                  onClick={addUrlField}
                  className="inline-flex items-center text-xs text-blue-400 hover:text-blue-300 mt-2 font-medium"
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Tambah Tautan / Video Lainnya
                </button>
              </div>
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-zinc-800">
              <button 
                type="button" 
                onClick={handleCloseCreate} 
                className="px-4 py-2 text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-sm font-medium"
              >
                Batal
              </button>
              <button 
                type="submit" 
                disabled={isCreating} 
                className="inline-flex items-center px-4 py-2 text-white bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium disabled:opacity-50 shadow-md"
              >
                {isCreating && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {isCreating ? 'Menyimpan...' : 'Simpan & Umumkan Tugas'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Platform Filter Bar */}
      <div className="flex items-center justify-between gap-4 border-b border-zinc-800/80 pb-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-zinc-400 font-medium mr-1">Filter Kategori:</span>
          <button
            type="button"
            onClick={() => setPlatformFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              platformFilter === 'ALL'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 border border-zinc-800'
            }`}
          >
            Semua ({tasks.length})
          </button>
          <button
            type="button"
            onClick={() => setPlatformFilter('YOUTUBE')}
            className={`inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              platformFilter === 'YOUTUBE'
                ? 'bg-red-600 text-white shadow-sm'
                : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 border border-zinc-800'
            }`}
          >
            <Youtube className="w-3.5 h-3.5 mr-1.5 text-red-500" />
            YouTube ({tasks.filter(t => (t.platform || detectPlatform(t.igPostUrls)) === 'YOUTUBE').length})
          </button>
          <button
            type="button"
            onClick={() => setPlatformFilter('INSTAGRAM')}
            className={`inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              platformFilter === 'INSTAGRAM'
                ? 'bg-pink-600 text-white shadow-sm'
                : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 border border-zinc-800'
            }`}
          >
            <Instagram className="w-3.5 h-3.5 mr-1.5 text-pink-400" />
            Instagram ({tasks.filter(t => (t.platform || detectPlatform(t.igPostUrls)) === 'INSTAGRAM').length})
          </button>
        </div>

        <div className="text-xs text-zinc-500">
          Menampilkan {filteredTasks.length} dari {tasks.length} tugas
        </div>
      </div>

      {/* Task Grid */}
      {filteredTasks.length === 0 ? (
        <div className="bg-zinc-900 rounded-xl p-8 text-center text-zinc-500 border border-zinc-800">
          Tidak ada tugas dalam kategori ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTasks.map(task => {
            const now = new Date();
            const isPassedDeadline = task.deadline ? now > new Date(task.deadline) : false;
            const isClosed = !task.isOpen || isPassedDeadline;
            const taskPlatform = task.platform || detectPlatform(task.igPostUrls);
            const urls = task.igPostUrls && task.igPostUrls.length > 0 ? task.igPostUrls : (task.igPostUrl ? [task.igPostUrl] : []);
            const firstYtUrl = urls.find(isYouTubeUrl);
            const ytThumb = firstYtUrl ? getYouTubeThumbnail(firstYtUrl) : null;

            return (
              <div key={task.id} className="bg-zinc-900 p-6 rounded-xl border border-zinc-800 shadow-sm flex flex-col justify-between transition-all hover:border-zinc-700">
                <div>
                  {/* Category & Status Badges */}
                  <div className="flex justify-between items-start gap-2 mb-3">
                    {taskPlatform === 'YOUTUBE' ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-500/10 text-red-400 border border-red-500/20">
                        <Youtube className="w-3.5 h-3.5 mr-1 text-red-500" />
                        YouTube
                      </span>
                    ) : taskPlatform === 'INSTAGRAM' ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-pink-500/10 text-pink-400 border border-pink-500/20">
                        <Instagram className="w-3.5 h-3.5 mr-1 text-pink-400" />
                        Instagram
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20">
                        <Video className="w-3.5 h-3.5 mr-1 text-purple-400" />
                        Campuran
                      </span>
                    )}

                    {isClosed ? (
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold shrink-0 ${
                        !task.isOpen 
                          ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' 
                          : 'bg-red-500/10 text-red-400 border border-red-500/20'
                      }`}>
                        <Lock className="w-3 h-3 mr-1" />
                        {!task.isOpen ? 'Ditutup Manual' : 'Waktu Habis'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                        <Unlock className="w-3 h-3 mr-1" />
                        Terbuka
                      </span>
                    )}
                  </div>

                  {/* YouTube Thumbnail Preview Card */}
                  {ytThumb && (
                    <a
                      href={firstYtUrl!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block relative mb-3 rounded-lg overflow-hidden border border-zinc-800 bg-black aspect-video max-h-36 group cursor-pointer"
                      title="Klik untuk membuka video YouTube"
                    >
                      <img 
                        src={ytThumb} 
                        alt="Thumbnail Video YouTube" 
                        className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity" 
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/10 transition-colors">
                        <div className="w-9 h-9 rounded-full bg-red-600 flex items-center justify-center text-white shadow-lg group-hover:scale-110 transition-transform">
                          <Play className="w-4 h-4 fill-white ml-0.5" />
                        </div>
                      </div>
                      <div className="absolute bottom-1 right-1 px-1.5 py-0.5 bg-black/80 rounded text-[10px] text-zinc-300 flex items-center gap-1">
                        <Youtube className="w-3 h-3 text-red-500" />
                        YouTube
                      </div>
                    </a>
                  )}

                  <h3 className="font-semibold text-lg text-zinc-100 line-clamp-1 mb-1">{task.title}</h3>
                  <p className="text-zinc-400 text-sm mb-4 line-clamp-2">{task.description}</p>

                  {/* Links Quick List */}
                  {urls.length > 0 && (
                    <div className="mb-4 space-y-1.5">
                      {urls.map((url, idx) => {
                        const isYT = isYouTubeUrl(url);
                        return (
                          <a
                            key={idx}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg border transition-colors ${
                              isYT 
                                ? 'bg-red-950/20 border-red-900/30 text-red-300 hover:bg-red-950/40' 
                                : 'bg-zinc-950/60 border-zinc-800 text-zinc-300 hover:text-blue-400'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              {isYT ? <Youtube className="w-3.5 h-3.5 text-red-500 shrink-0" /> : <Instagram className="w-3.5 h-3.5 text-pink-400 shrink-0" />}
                              <span className="truncate">{isYT ? `Video YouTube #${idx + 1}` : `Postingan Instagram #${idx + 1}`}</span>
                            </span>
                            <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0 ml-1" />
                          </a>
                        );
                      })}
                    </div>
                  )}

                  {/* Deadline & Submissions Info */}
                  <div className="bg-zinc-950/60 p-3 rounded-lg border border-zinc-800/80 mb-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-zinc-400">
                      <span className="flex items-center gap-1.5 text-zinc-300">
                        <Clock className="w-3.5 h-3.5 text-blue-400" />
                        Batas Waktu:
                      </span>
                      <span className={task.deadline && isPassedDeadline ? 'text-red-400 font-medium' : 'text-zinc-300'}>
                        {task.deadline 
                          ? new Date(task.deadline).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }) + ' WIB'
                          : 'Tanpa Batas'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-zinc-400 pt-1 border-t border-zinc-800/50">
                      <span>Pengumpulan:</span>
                      <span className="font-medium text-blue-400">{task._count?.submissions || 0} Mahasiswa</span>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div>
                  {confirmDeleteTask === task.id ? (
                    <div className="flex flex-col space-y-2">
                      <p className="text-xs text-red-400 font-medium text-center">Yakin ingin menghapus tugas ini?</p>
                      <div className="flex space-x-2">
                        <button onClick={() => handleDeleteTask(task.id)} disabled={deletingTaskId === task.id} className="flex-1 flex justify-center items-center py-2 bg-red-600 text-white hover:bg-red-500 rounded-lg font-medium text-xs transition-colors disabled:opacity-50">
                          {deletingTaskId === task.id ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                          Hapus
                        </button>
                        <button onClick={() => setConfirmDeleteTask(null)} disabled={deletingTaskId === task.id} className="flex-1 py-2 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 border border-zinc-700 rounded-lg font-medium text-xs transition-colors disabled:opacity-50">Batal</button>
                      </div>
                    </div>
                  ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      {/* Toggle Open/Close Button */}
                      <button
                        onClick={() => handleToggleTask(task.id)}
                        disabled={togglingTaskId === task.id}
                        className={`flex-1 inline-flex items-center justify-center py-2 px-3 rounded-lg text-xs font-semibold transition-colors border ${
                          isClosed 
                            ? 'bg-emerald-600/10 text-emerald-400 border-emerald-600/30 hover:bg-emerald-600/20' 
                            : 'bg-amber-600/10 text-amber-400 border-amber-600/30 hover:bg-amber-600/20'
                        }`}
                        title={isClosed ? 'Buka kembali pengumpulan tugas ini' : 'Tutup pengumpulan tugas ini'}
                      >
                        {togglingTaskId === task.id ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                        ) : isClosed ? (
                          <Unlock className="w-3.5 h-3.5 mr-1" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 mr-1" />
                        )}
                        {isClosed ? 'Buka Tugas' : 'Tutup Tugas'}
                      </button>

                      {/* Edit Deadline Button */}
                      <button
                        onClick={() => setEditingTaskDeadline(task)}
                        className="py-2 px-3 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 rounded-lg text-xs font-medium transition-colors inline-flex items-center"
                        title="Atur / Ubah Batas Waktu"
                      >
                        <Clock className="w-3.5 h-3.5 mr-1 text-blue-400" />
                        Deadline
                      </button>
                    </div>

                    <div className="flex space-x-2">
                      <button 
                        onClick={() => setReportTask(task.id)}
                        className="flex-1 py-2 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-500/20 rounded-lg font-medium text-xs transition-colors"
                      >
                        Lihat Laporan
                      </button>
                      <button
                        onClick={() => setConfirmDeleteTask(task.id)}
                        className="p-2 bg-red-900/20 text-red-400 hover:bg-red-900/40 border border-red-900/50 rounded-lg transition-colors"
                        title="Hapus Tugas"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    )}

      {/* MODAL: Edit Task Deadline */}
      {editingTaskDeadline && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setEditingTaskDeadline(null)}
        >
          <div 
            className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-4 border-b border-zinc-800 pb-3">
              <h4 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                <Clock className="w-5 h-5 text-blue-400" />
                Atur Batas Waktu (Deadline)
              </h4>
              <button 
                type="button"
                onClick={() => setEditingTaskDeadline(null)}
                className="p-1 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 mb-4">
              Ubah atau perpanjang batas waktu untuk tugas <strong>"{editingTaskDeadline.title}"</strong>. Kosongkan input jika ingin menghapus batas waktu (tanpa batas).
            </p>

            <form onSubmit={handleUpdateDeadline} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Batas Waktu Baru
                </label>
                <input 
                  type="datetime-local" 
                  name="deadline" 
                  defaultValue={
                    editingTaskDeadline.deadline 
                      ? new Date(new Date(editingTaskDeadline.deadline).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) 
                      : ''
                  }
                  className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button 
                  type="button" 
                  onClick={() => setEditingTaskDeadline(null)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs font-medium border border-zinc-700"
                >
                  Batal
                </button>
                <button 
                  type="submit" 
                  disabled={isSavingDeadline}
                  className="inline-flex items-center px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                >
                  {isSavingDeadline && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  {isSavingDeadline ? 'Menyimpan...' : 'Simpan Batas Waktu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function TaskReport({ taskId, token, onBack }: { taskId: number, token: string, onBack: () => void }) {
  const [report, setReport] = useState<ReportItem[]>([]);
  const [taskDetail, setTaskDetail] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; studentName: string; npm: string; linkNumber: number } | null>(null);
  const [previewFaceModal, setPreviewFaceModal] = useState<ReportItem | null>(null);

  useEffect(() => {
    fetch(`/api/admin/tasks/${taskId}/report`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        setTaskDetail(data.task || null);
        setReport(Array.isArray(data.report) ? data.report : []);
        setLoading(false);
      })
      .catch(() => {
        setReport([]);
        setLoading(false);
      });
  }, [taskId, token]);

  const campusStats = useMemo(() => {
    const stats: Record<string, { total: number, uploaded: number }> = {};
    let totalAll = 0;
    let uploadedAll = 0;

    report.forEach(item => {
      if (!stats[item.campus]) {
        stats[item.campus] = { total: 0, uploaded: 0 };
      }
      stats[item.campus].total++;
      totalAll++;
      if (item.hasUploaded) {
        stats[item.campus].uploaded++;
        uploadedAll++;
      }
    });
    return { 
      byCampus: Object.entries(stats).sort((a, b) => a[0].localeCompare(b[0])), 
      totalAll, 
      uploadedAll 
    };
  }, [report]);

  const sortedReport = useMemo(() => {
    return [...report].sort((a, b) => {
      if (a.campus !== b.campus) {
        return a.campus.localeCompare(b.campus);
      }
      if (a.hasUploaded !== b.hasUploaded) {
        return a.hasUploaded ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [report]);

  const handleExport = () => {
    const p = taskDetail ? (taskDetail.platform || detectPlatform(taskDetail.igPostUrls)) : 'TUGAS';
    const wsData = [
      ["NPM", "Nama", "Kampus", "Status", "Waktu Pengumpulan", "Status Face ID", "Lokasi Presensi", "Koordinat GPS", "Link Google Maps"],
      ...sortedReport.map(r => {
        const coords = r.latitude && r.longitude ? `${r.latitude}, ${r.longitude}` : '-';
        const mapsUrl = r.latitude && r.longitude ? `https://www.google.com/maps?q=${r.latitude},${r.longitude}` : '-';
        const faceStatus = r.submissionFacePhotoUrl 
          ? 'Selfie Terverifikasi' 
          : r.faceEnrolled 
          ? 'Terdaftar' 
          : 'Belum Terdaftar';

        return [
          r.npm,
          r.name,
          r.campus,
          r.hasUploaded ? 'Sudah' : 'Belum',
          r.submittedAt ? new Date(r.submittedAt).toLocaleString('id-ID') : '-',
          faceStatus,
          r.locationName || '-',
          coords,
          mapsUrl
        ];
      })
    ];
    
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Laporan");
    const cleanTitle = (taskDetail?.title || `tugas_${taskId}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(wb, `Laporan_${p}_${cleanTitle}.xlsx`);
  };

  if (loading) return <div className="p-8 text-center text-zinc-400">Memuat laporan presensi...</div>;

  const currentPlatform = taskDetail ? (taskDetail.platform || detectPlatform(taskDetail.igPostUrls)) : 'INSTAGRAM';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 bg-zinc-900 p-5 rounded-xl border border-zinc-800">
        <div className="flex items-start sm:items-center space-x-3">
          <button 
            onClick={onBack} 
            className="text-zinc-400 hover:text-zinc-200 font-medium text-xs bg-zinc-800 hover:bg-zinc-700 px-3 py-2 rounded-lg border border-zinc-700 transition-colors shrink-0"
          >
            ← Kembali
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-bold text-zinc-100">{taskDetail?.title || 'Laporan Presensi'}</h2>
              {currentPlatform === 'YOUTUBE' ? (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-500/10 text-red-400 border border-red-500/20">
                  <Youtube className="w-3.5 h-3.5 mr-1 text-red-500" />
                  YouTube
                </span>
              ) : currentPlatform === 'INSTAGRAM' ? (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-pink-500/10 text-pink-400 border border-pink-500/20">
                  <Instagram className="w-3.5 h-3.5 mr-1 text-pink-400" />
                  Instagram
                </span>
              ) : (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20">
                  <Video className="w-3.5 h-3.5 mr-1 text-purple-400" />
                  Campuran
                </span>
              )}
            </div>
            {taskDetail?.igPostUrls && taskDetail.igPostUrls.length > 0 && (
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                {taskDetail.igPostUrls.map((url, uidx) => {
                  const isYT = isYouTubeUrl(url);
                  return (
                    <a
                      key={uidx}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center text-xs px-2.5 py-1 rounded-md border font-medium transition-colors ${
                        isYT 
                          ? 'bg-red-950/40 text-red-300 border-red-900/60 hover:bg-red-900/40' 
                          : 'bg-zinc-800 text-blue-400 border-zinc-700 hover:bg-zinc-700'
                      }`}
                    >
                      {isYT ? <Youtube className="w-3.5 h-3.5 mr-1.5 text-red-400" /> : <Instagram className="w-3.5 h-3.5 mr-1.5 text-pink-400" />}
                      {isYT ? `Buka Video YouTube #${uidx + 1}` : `Buka Postingan IG #${uidx + 1}`}
                      <ExternalLink className="w-3 h-3 ml-1 text-zinc-400" />
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <button 
          onClick={handleExport}
          className="inline-flex items-center px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 text-sm font-medium self-start md:self-auto shrink-0 shadow-sm"
        >
          <Download className="w-4 h-4 mr-2" />
          Export Excel
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
          <p className="text-zinc-500 text-xs font-medium uppercase tracking-wider mb-1">Total Keseluruhan</p>
          <h3 className="text-2xl font-bold text-zinc-100">{campusStats.uploadedAll} / {campusStats.totalAll}</h3>
          <div className="mt-2 flex items-center gap-2">
            <div className="flex-1 bg-zinc-800 h-1.5 rounded-full overflow-hidden">
              <div 
                className="bg-blue-500 h-full" 
                style={{ width: `${campusStats.totalAll ? Math.round((campusStats.uploadedAll / campusStats.totalAll) * 100) : 0}%` }}
              ></div>
            </div>
            <span className="text-xs font-medium text-blue-400">
              {campusStats.totalAll ? Math.round((campusStats.uploadedAll / campusStats.totalAll) * 100) : 0}%
            </span>
          </div>
        </div>
        {campusStats.byCampus.map(([campus, stats]) => (
          <div key={campus} className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
            <p className="text-zinc-500 text-xs font-medium uppercase tracking-wider mb-1 line-clamp-1" title={campus}>{campus}</p>
            <h3 className="text-xl font-bold text-zinc-100">{stats.uploaded} / {stats.total}</h3>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex-1 bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                <div 
                  className="bg-emerald-500 h-full" 
                  style={{ width: `${stats.total ? Math.round((stats.uploaded / stats.total) * 100) : 0}%` }}
                ></div>
              </div>
              <span className="text-xs font-medium text-emerald-400">
                {stats.total ? Math.round((stats.uploaded / stats.total) * 100) : 0}%
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-800/40 border-b border-zinc-800">
              <tr>
                <th className="px-6 py-4 font-medium text-zinc-400">NPM</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Nama</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Kampus</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Status</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Bukti</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Verifikasi Face ID</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Lokasi Presensi (GPS)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50">
              {sortedReport.map(item => (
                <tr key={item.id} className="hover:bg-white/5">
                  <td className="px-6 py-4 text-zinc-100">{item.npm}</td>
                  <td className="px-6 py-4 text-zinc-400 font-medium">{item.name}</td>
                  <td className="px-6 py-4 text-zinc-400">{item.campus}</td>
                  <td className="px-6 py-4">
                    {item.hasUploaded ? (
                      <span className="inline-flex items-center text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded-full text-xs font-medium">
                        <CheckCircle className="w-3 h-3 mr-1" /> Selesai
                      </span>
                    ) : item.proofUrls && item.proofUrls.filter(Boolean).length > 0 ? (
                      <span className="inline-flex items-center text-blue-400 bg-blue-500/10 border border-blue-500/20 px-2 py-1 rounded-full text-xs font-medium">
                        <Clock className="w-3 h-3 mr-1" /> Draft / Belum Submit
                      </span>
                    ) : (
                      <span className="inline-flex items-center text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-1 rounded-full text-xs font-medium">
                        <XCircle className="w-3 h-3 mr-1" /> Belum
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    {item.proofUrls && item.proofUrls.length > 0 && item.proofUrls.some(u => !!u) ? (
                      <div className="flex flex-wrap gap-1.5">
                        {item.proofUrls.map((url, idx) => {
                          if (!url) return null;
                          const taskUrls = taskDetail?.igPostUrls || [];
                          const isYT = isYouTubeUrl(taskUrls[idx]);
                          return (
                            <button 
                              key={idx} 
                              type="button"
                              onClick={() => setPreviewPhoto({
                                url,
                                studentName: item.name,
                                npm: item.npm,
                                linkNumber: idx + 1
                              })}
                              className={`inline-flex items-center px-2 py-0.5 border rounded text-xs font-medium transition-colors ${
                                isYT 
                                  ? 'bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20' 
                                  : 'bg-blue-500/10 text-blue-400 border-blue-500/20 hover:bg-blue-500/20'
                              }`}
                            >
                              {isYT ? <Youtube className="w-3 h-3 mr-1 text-red-500" /> : <ImageIcon className="w-3 h-3 mr-1" />}
                              {isYT ? `YouTube #${idx + 1}` : `Bukti #${idx + 1}`}
                            </button>
                          );
                        })}
                      </div>
                    ) : '-'}
                  </td>
                  <td className="px-6 py-4">
                    {item.submissionFacePhotoUrl ? (
                      <button 
                        type="button"
                        onClick={() => setPreviewFaceModal(item)}
                        className="inline-flex items-center gap-2 p-1.5 bg-zinc-800/90 hover:bg-zinc-700 rounded-lg border border-zinc-700 transition-all cursor-pointer group text-left"
                        title="Klik untuk periksa detail Face ID & Lokasi"
                      >
                        <img 
                          src={item.submissionFacePhotoUrl} 
                          alt="Selfie Presensi" 
                          className="w-8 h-8 rounded-md object-cover border border-emerald-500/50 group-hover:border-emerald-400"
                        />
                        <div>
                          <span className="block text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                            Selfie Presensi ✓
                          </span>
                          <span className="block text-[10px] text-zinc-400 group-hover:text-zinc-200">
                            Lihat Detail
                          </span>
                        </div>
                      </button>
                    ) : item.faceEnrolled ? (
                      <span className="inline-flex items-center text-xs text-zinc-400 bg-zinc-800/60 px-2.5 py-1 rounded-lg border border-zinc-700/40">
                        <ShieldCheck className="w-3.5 h-3.5 mr-1 text-blue-400" />
                        Face ID Terdaftar
                      </span>
                    ) : (
                      <span className="text-xs text-zinc-500">Belum Terdaftar</span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    {item.latitude && item.longitude ? (
                      <div className="space-y-1">
                        <div className="flex items-center text-xs text-zinc-200 gap-1.5 font-medium">
                          <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          <span className="truncate max-w-[200px]" title={item.locationName || `${item.latitude}, ${item.longitude}`}>
                            {item.locationName || `Lat: ${item.latitude.toFixed(5)}, Long: ${item.longitude.toFixed(5)}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          {item.accuracy && (
                            <span className="text-zinc-400">±{Math.round(item.accuracy)}m</span>
                          )}
                          <a
                            href={`https://www.google.com/maps?q=${item.latitude},${item.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-400 hover:text-blue-300 font-semibold inline-flex items-center gap-0.5"
                          >
                            Buka di Maps
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-zinc-500">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Photo Preview Lightbox Modal for Admin */}
      {previewPhoto && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setPreviewPhoto(null)}
        >
          <div 
            className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-zinc-800 flex justify-between items-center bg-zinc-950/80">
              <div>
                <h4 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-blue-400" />
                  Foto Bukti #{previewPhoto.linkNumber}
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {previewPhoto.studentName} ({previewPhoto.npm})
                </p>
              </div>
              <button 
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Viewer */}
            <div className="p-4 bg-black/90 flex-1 overflow-auto flex items-center justify-center min-h-[300px]">
              <img 
                src={previewPhoto.url} 
                alt="Foto Bukti Mahasiswa" 
                className="max-h-[60vh] max-w-full object-contain rounded-lg border border-zinc-800"
              />
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950/80 flex justify-between items-center">
              <a 
                href={previewPhoto.url} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="inline-flex items-center text-xs text-blue-400 hover:underline font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5 mr-1" />
                Buka Resolusi Penuh
              </a>
              <button 
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium rounded-lg transition-colors border border-zinc-700"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Face & Location Verification Modal for Admin */}
      {previewFaceModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in"
          onClick={() => setPreviewFaceModal(null)}
        >
          <div 
            className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-zinc-800 flex justify-between items-center bg-zinc-950">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-semibold text-zinc-100 flex items-center gap-1.5">
                    Verifikasi Face ID & Lokasi Presensi
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {previewFaceModal.name} ({previewFaceModal.npm}) • {previewFaceModal.campus}
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setPreviewFaceModal(null)}
                className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content: Comparison */}
            <div className="p-6 overflow-y-auto space-y-5">
              <div>
                <p className="text-xs text-zinc-400 font-medium mb-3">
                  Pencocokan Foto Registrasi Wajah vs Foto Selfie Saat Submit Presensi:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Registered Face Photo */}
                  <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3.5 flex flex-col items-center gap-2.5">
                    <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
                      Foto Registrasi Wajah
                    </span>
                    <div className="w-full aspect-square max-w-[200px] rounded-xl overflow-hidden bg-black/60 border border-zinc-800 flex items-center justify-center">
                      {previewFaceModal.facePhotoUrl ? (
                        <img 
                          src={previewFaceModal.facePhotoUrl} 
                          alt="Face ID Terdaftar" 
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs text-zinc-500">Tidak ada foto</span>
                      )}
                    </div>
                    <span className="text-[11px] text-zinc-400">Master Data Akun Mahasiswa</span>
                  </div>

                  {/* Submission Selfie Photo */}
                  <div className="bg-zinc-950/80 border border-emerald-900/40 rounded-xl p-3.5 flex flex-col items-center gap-2.5">
                    <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5 text-emerald-400" />
                      Selfie Saat Presensi
                    </span>
                    <div className="w-full aspect-square max-w-[200px] rounded-xl overflow-hidden bg-black/60 border border-emerald-500/40 flex items-center justify-center">
                      {previewFaceModal.submissionFacePhotoUrl ? (
                        <img 
                          src={previewFaceModal.submissionFacePhotoUrl} 
                          alt="Selfie Presensi" 
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs text-zinc-500">Tidak ada selfie</span>
                      )}
                    </div>
                    <span className="text-[11px] text-emerald-400 font-medium">Diambil Saat Submit Tugas</span>
                  </div>
                </div>
              </div>

              {/* Geolocation Section */}
              <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-4 space-y-2.5">
                <h5 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-blue-400" />
                  Koordinat Lokasi GPS Saat Presensi
                </h5>
                {previewFaceModal.latitude && previewFaceModal.longitude ? (
                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 bg-zinc-900 p-3 rounded-lg border border-zinc-800">
                      <div>
                        <p className="text-xs font-medium text-zinc-100">
                          {previewFaceModal.locationName || 'Lokasi terdeteksi'}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Latitude: {previewFaceModal.latitude.toFixed(6)}, Longitude: {previewFaceModal.longitude.toFixed(6)}
                          {previewFaceModal.accuracy && ` (Akurasi: ±${Math.round(previewFaceModal.accuracy)}m)`}
                        </p>
                      </div>
                      <a
                        href={`https://www.google.com/maps?q=${previewFaceModal.latitude},${previewFaceModal.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium transition-colors shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                        Buka di Google Maps
                      </a>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">
                    Tidak ada data koordinat lokasi untuk pengumpulan tugas ini.
                  </p>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-zinc-800 bg-zinc-950 flex justify-end">
              <button 
                type="button"
                onClick={() => setPreviewFaceModal(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-lg transition-colors border border-zinc-700 cursor-pointer"
              >
                Tutup Pratinjau
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StudentsTab({ token }: { token: string }) {
  const [students, setStudents] = useState<User[]>([]);
  const [importing, setImporting] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<number | null>(null);
  const [msg, setMsg] = useState({ text: '', type: '' });
  const [isAdding, setIsAdding] = useState(false);
  const [editingStudent, setEditingStudent] = useState<User | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [deletingStudentId, setDeletingStudentId] = useState<number | null>(null);
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCampus, setFilterCampus] = useState('');
  const [sortOrder, setSortOrder] = useState('newest'); // 'newest', 'az', 'za'

  // Face ID Admin states
  const [previewRegisteredFace, setPreviewRegisteredFace] = useState<{ name: string; npm: string; url: string } | null>(null);
  const [confirmResetFaceStudent, setConfirmResetFaceStudent] = useState<User | null>(null);
  const [isResettingFace, setIsResettingFace] = useState(false);

  const showMsg = (text: string, type: 'error'|'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 5000);
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  const handleResetFace = async () => {
    if (!confirmResetFaceStudent) return;
    setIsResettingFace(true);
    try {
      const res = await fetch(`/api/admin/students/${confirmResetFaceStudent.id}/reset-face`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mereset Face ID');
      showMsg(`Face ID mahasiswa ${confirmResetFaceStudent.name} berhasil direset. Mahasiswa diminta foto ulang saat login.`, 'success');
      setConfirmResetFaceStudent(null);
      fetchStudents();
    } catch (err: any) {
      showMsg(err.message || 'Gagal mereset Face ID', 'error');
    } finally {
      setIsResettingFace(false);
    }
  };

  const fetchStudents = async () => {
    const res = await fetch('/api/admin/students', { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    setStudents(Array.isArray(data) ? data : []);
  };

  useEffect(() => {
    setSelectedStudents([]);
  }, [searchQuery, filterCampus, sortOrder]);

  const uniqueCampuses = useMemo(() => {
    const campuses = students.map(s => s.campus).filter(Boolean);
    return Array.from(new Set(campuses)).sort();
  }, [students]);

  const filteredStudents = useMemo(() => {
    let result = [...students];

    if (searchQuery.trim()) {
      const lowerQuery = searchQuery.toLowerCase();
      result = result.filter(s => 
        s.name.toLowerCase().includes(lowerQuery) || 
        s.npm.toLowerCase().includes(lowerQuery)
      );
    }

    if (filterCampus) {
      result = result.filter(s => s.campus === filterCampus);
    }

    if (sortOrder === 'az') {
      result.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortOrder === 'za') {
      result.sort((a, b) => b.name.localeCompare(a.name));
    } else {
      // newest (assuming newest has higher ID or relies on original order which is from DB)
      result.sort((a, b) => b.id - a.id);
    }

    return result;
  }, [students, searchQuery, filterCampus, sortOrder]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const buffer = event.target?.result as ArrayBuffer;
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];
        
        // skip header (assuming first row is header like NPM, Nama, Kampus)
        const parsedStudents = rows.slice(1).map(row => {
          const npm = row[0]?.toString()?.trim();
          const name = row[1]?.toString()?.trim();
          const campus = row[2]?.toString()?.trim();
          if (npm && name && campus) return { npm, name, campus };
          return null;
        }).filter(Boolean);

        if (parsedStudents.length === 0) {
          showMsg('Format Excel tidak valid. Pastikan kolom berurutan: NPM, Nama, Kampus', 'error');
          setImporting(false);
          return;
        }

        const res = await fetch('/api/admin/import-students', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ students: parsedStudents })
        });
        const data = await res.json();
        
        if (!res.ok) {
          throw new Error(data.error || 'Terjadi kesalahan pada server');
        }
        
        showMsg(data.message || 'Import sukses', 'success');
        fetchStudents();
      } catch (err: any) {
        showMsg(err.message || 'Gagal mengimport data. Pastikan file berformat Excel.', 'error');
      } finally {
        setImporting(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDownloadTemplate = () => {
    const wsData = [
      ["NPM", "Nama", "Kampus"],
      ["1234567", "Budi Santoso", "Universitas A"],
      ["8901234", "Siti Aminah", "Politeknik B"]
    ];
    
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template");
    XLSX.writeFile(wb, `template_mahasiswa.xlsx`);
  };

  const handleManualAdd = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsAdding(true);
    const formData = new FormData(e.currentTarget);
    const payload = {
      npm: formData.get('npm'),
      name: formData.get('name'),
      campus: formData.get('campus'),
    };
    
    try {
      const res = await fetch('/api/admin/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setShowAddForm(false);
      showMsg('Berhasil menambah mahasiswa', 'success');
      fetchStudents();
    } catch (err: any) {
      showMsg(err.message || 'Gagal menambahkan mahasiswa', 'error');
    } finally {
      setIsAdding(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingStudent) return;
    setIsEditing(true);
    const formData = new FormData(e.currentTarget);
    const payload = {
      npm: formData.get('npm'),
      name: formData.get('name'),
      campus: formData.get('campus'),
      password: formData.get('password') || undefined,
    };
    
    try {
      const res = await fetch(`/api/admin/students/${editingStudent.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setEditingStudent(null);
      showMsg('Berhasil memperbarui data mahasiswa', 'success');
      fetchStudents();
    } catch (err: any) {
      showMsg(err.message || 'Gagal memperbarui mahasiswa', 'error');
    } finally {
      setIsEditing(false);
    }
  };

  const handleDeleteStudent = async (studentId: number) => {
    setDeletingStudentId(studentId);
    try {
      const res = await fetch(`/api/admin/students/${studentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Gagal');
      setConfirmDeleteStudent(null);
      setSelectedStudents(prev => prev.filter(id => id !== studentId));
      showMsg('Mahasiswa berhasil dihapus', 'success');
      fetchStudents();
    } catch (err) {
      showMsg('Gagal menghapus mahasiswa', 'error');
    } finally {
      setDeletingStudentId(null);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedStudents.length === 0) return;
    setIsBulkDeleting(true);
    try {
      const res = await fetch('/api/admin/students/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ studentIds: selectedStudents })
      });
      if (!res.ok) throw new Error('Gagal');
      setConfirmBulkDelete(false);
      setSelectedStudents([]);
      showMsg(`${selectedStudents.length} Mahasiswa berhasil dihapus`, 'success');
      fetchStudents();
    } catch (err) {
      showMsg('Gagal menghapus mahasiswa terpilih', 'error');
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const toggleSelectAll = () => {
    if (selectedStudents.length === filteredStudents.length && filteredStudents.length > 0) {
      setSelectedStudents([]);
    } else {
      setSelectedStudents(filteredStudents.map(s => s.id));
    }
  };

  const toggleSelectStudent = (id: number) => {
    setSelectedStudents(prev => 
      prev.includes(id) ? prev.filter(sid => sid !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <h2 className="text-xl font-semibold text-zinc-100 flex items-center gap-2">
          Data Mahasiswa Penerima Beasiswa
          <span className="text-sm font-medium px-2.5 py-0.5 bg-blue-500/10 text-blue-400 rounded-full border border-blue-500/20">
            {students.length} Total
          </span>
        </h2>
        <div className="flex flex-col sm:flex-row flex-wrap justify-end gap-3 w-full md:w-auto">
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
            <input 
              type="text" 
              placeholder="Cari NPM atau Nama..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm transition-all"
            />
          </div>
          <select 
            value={filterCampus}
            onChange={(e) => setFilterCampus(e.target.value)}
            className="px-3 py-2 bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm cursor-pointer"
          >
            <option value="">Semua Kampus</option>
            {uniqueCampuses.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select 
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="px-3 py-2 bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm cursor-pointer"
          >
            <option value="newest">Terbaru</option>
            <option value="az">Abjad (A-Z)</option>
            <option value="za">Abjad (Z-A)</option>
          </select>
          <button 
            onClick={() => setShowAddForm(!showAddForm)}
            className="inline-flex justify-center items-center px-4 py-2 bg-zinc-800 text-zinc-300 border border-zinc-700 rounded-lg hover:bg-zinc-700 text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 mr-2" />
            Tambah Manual
          </button>
          <input 
            type="file" 
            accept=".xlsx,.xls" 
            ref={fileInputRef} 
            onChange={handleFileChange} 
            className="hidden" 
          />
          <button 
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="inline-flex justify-center items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-500 text-sm font-medium disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {importing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UploadCloud className="w-4 h-4 mr-2" />}
            {importing ? 'Mengimport...' : 'Import Excel'}
          </button>
        </div>
      </div>

      {msg.text && (
        <div className={`p-4 rounded-lg text-sm border ${msg.type === 'error' ? 'bg-red-900/30 border-red-900 text-red-300' : 'bg-green-900/30 border-green-900 text-green-300'}`}>
          {msg.text}
        </div>
      )}
      
      {showAddForm && (
        <div className="bg-zinc-900 p-6 rounded-xl border border-zinc-800 shadow-sm">
          <form onSubmit={handleManualAdd} className="space-y-4">
            <h3 className="font-medium text-zinc-100 mb-2">Tambah Mahasiswa Baru</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1">NPM</label>
                <input name="npm" required className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Masukkan NPM" />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1">Nama Lengkap</label>
                <input name="name" required className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Masukkan Nama" />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1">Kampus</label>
                <input name="campus" required className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Misal: UPS Tegal" />
              </div>
            </div>
            <div className="flex justify-end space-x-3 pt-2">
              <button type="button" onClick={() => setShowAddForm(false)} className="px-4 py-2 text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-sm font-medium transition-colors">Batal</button>
              <button type="submit" disabled={isAdding} className="inline-flex items-center px-4 py-2 text-white bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium transition-colors disabled:opacity-50">
                {isAdding && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {isAdding ? 'Menyimpan...' : 'Simpan Mahasiswa'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingStudent && (
        <div className="bg-zinc-900 p-6 rounded-xl border border-zinc-800 shadow-sm">
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <h3 className="font-medium text-zinc-100 mb-2">Edit Mahasiswa</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1">NPM</label>
                <input name="npm" defaultValue={editingStudent.npm} required className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1">Nama Lengkap</label>
                <input name="name" defaultValue={editingStudent.name} required className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1">Kampus</label>
                <input name="campus" defaultValue={editingStudent.campus} required className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1">Password Baru (Opsional)</label>
                <input name="password" type="password" className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Kosongkan jika tidak diubah" />
              </div>
            </div>
            <div className="flex justify-end space-x-3 pt-2">
              <button type="button" onClick={() => setEditingStudent(null)} className="px-4 py-2 text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-sm font-medium transition-colors">Batal</button>
              <button type="submit" disabled={isEditing} className="inline-flex items-center px-4 py-2 text-white bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium transition-colors disabled:opacity-50">
                {isEditing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {isEditing ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-blue-900/20 p-4 rounded-lg text-sm text-blue-400 flex items-start border border-blue-900/30">
        <FileSpreadsheet className="w-5 h-5 mr-3 shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="font-medium mb-1">Panduan Import Data</p>
          <p>Unggah file berformat Excel (.xlsx) dengan kolom pertama untuk NPM, kolom kedua untuk Nama, dan kolom ketiga untuk Kampus (Beri header pada baris pertama).</p>
          <p className="mt-1">Akun akan dibuat otomatis dengan password bawaan <code className="bg-blue-900/40 px-1 py-0.5 rounded text-blue-300">12345</code>.</p>
        </div>
        <button
          onClick={handleDownloadTemplate}
          className="ml-4 inline-flex items-center px-3 py-1.5 bg-blue-900/40 text-blue-300 hover:text-blue-200 hover:bg-blue-900/60 rounded border border-blue-900/50 text-xs font-medium transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 mr-1.5" />
          Template Excel
        </button>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        {selectedStudents.length > 0 && (
          <div className="bg-zinc-800/50 p-4 flex items-center justify-between border-b border-zinc-800">
            <span className="text-sm font-medium text-zinc-300">
              {selectedStudents.length} Mahasiswa Terpilih
            </span>
            <div className="flex items-center space-x-3">
              <button 
                onClick={() => setSelectedStudents([])}
                className="text-sm text-zinc-400 hover:text-zinc-200 transition-colors"
                disabled={isBulkDeleting}
              >
                Batal
              </button>
              {confirmBulkDelete ? (
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-red-400">Yakin hapus terpilih?</span>
                  <button 
                    onClick={handleBulkDelete}
                    disabled={isBulkDeleting}
                    className="inline-flex items-center px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    {isBulkDeleting ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
                    Ya, Hapus
                  </button>
                  <button 
                    onClick={() => setConfirmBulkDelete(false)}
                    disabled={isBulkDeleting}
                    className="px-3 py-1.5 bg-zinc-700 hover:bg-zinc-600 text-white rounded text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button 
                  onClick={() => setConfirmBulkDelete(true)}
                  className="inline-flex items-center px-3 py-1.5 bg-red-900/40 text-red-400 border border-red-900/50 hover:bg-red-900/60 rounded text-sm font-medium transition-colors"
                >
                  <Trash2 className="w-4 h-4 mr-1.5" />
                  Hapus Terpilih
                </button>
              )}
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-800/40 border-b border-zinc-800">
              <tr>
                <th className="px-6 py-4 w-12">
                  <input 
                    type="checkbox"
                    className="rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-500 focus:ring-offset-zinc-900"
                    checked={filteredStudents.length > 0 && selectedStudents.length === filteredStudents.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="px-6 py-4 font-medium text-zinc-400">NPM</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Nama</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Kampus</th>
                <th className="px-6 py-4 font-medium text-zinc-400">Status Face ID</th>
                <th className="px-6 py-4 font-medium text-zinc-400 w-16">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50">
              {filteredStudents.map(student => (
                <tr key={student.id} className={`hover:bg-white/5 transition-colors ${selectedStudents.includes(student.id) ? 'bg-blue-900/10' : ''}`}>
                  <td className="px-6 py-4">
                    <input 
                      type="checkbox"
                      className="rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-500 focus:ring-offset-zinc-900"
                      checked={selectedStudents.includes(student.id)}
                      onChange={() => toggleSelectStudent(student.id)}
                    />
                  </td>
                  <td className="px-6 py-4 text-zinc-100 font-medium">{student.npm}</td>
                  <td className="px-6 py-4 text-zinc-400">{student.name}</td>
                  <td className="px-6 py-4 text-zinc-400">{student.campus}</td>
                  <td className="px-6 py-4">
                    {student.faceEnrolled ? (
                      <div className="flex items-center gap-2">
                        {student.facePhotoUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewRegisteredFace({ name: student.name, npm: student.npm, url: student.facePhotoUrl! })}
                            className="relative group cursor-pointer"
                            title="Klik untuk melihat foto Face ID"
                          >
                            <img
                              src={student.facePhotoUrl}
                              alt={student.name}
                              className="w-8 h-8 rounded-full object-cover border border-emerald-500/50 group-hover:border-emerald-400 transition-all"
                            />
                            <div className="absolute inset-0 bg-black/50 rounded-full opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[8px] font-semibold">
                              Lihat
                            </div>
                          </button>
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                            <ShieldCheck className="w-4 h-4" />
                          </div>
                        )}
                        <div className="flex flex-col">
                          <span className="text-xs font-semibold text-emerald-400">
                            Terdaftar ✓
                          </span>
                          <button
                            type="button"
                            onClick={() => setConfirmResetFaceStudent(student)}
                            className="text-[10px] text-amber-400 hover:text-amber-300 hover:underline text-left cursor-pointer"
                            title="Reset Face ID agar mahasiswa foto ulang saat login"
                          >
                            Reset Wajah
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span className="inline-flex items-center text-zinc-500 bg-zinc-800/80 border border-zinc-700/50 px-2.5 py-0.5 rounded-full text-xs font-medium">
                        Belum
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    {confirmDeleteStudent === student.id ? (
                      <div className="flex items-center space-x-2">
                        <button onClick={() => handleDeleteStudent(student.id)} disabled={deletingStudentId === student.id} className="inline-flex items-center px-2 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-medium rounded transition-colors disabled:opacity-50">
                          {deletingStudentId === student.id ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : null}
                          Hapus
                        </button>
                        <button onClick={() => setConfirmDeleteStudent(null)} disabled={deletingStudentId === student.id} className="px-2 py-1 bg-zinc-700 hover:bg-zinc-600 text-white text-xs font-medium rounded transition-colors disabled:opacity-50">Batal</button>
                      </div>
                    ) : (
                      <div className="flex space-x-1">
                        <button
                          onClick={() => { setEditingStudent(student); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                          className="text-blue-400 hover:text-blue-300 p-1 rounded hover:bg-blue-900/20 transition-colors"
                          title="Edit Mahasiswa"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setConfirmDeleteStudent(student.id)}
                          className="text-red-400 hover:text-red-300 p-1 rounded hover:bg-red-900/20 transition-colors"
                          title="Hapus Mahasiswa"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-zinc-500">
                    {students.length === 0 
                      ? 'Belum ada data mahasiswa. Silakan import dari Excel.'
                      : 'Data tidak ditemukan.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Preview Registered Face Photo */}
      {previewRegisteredFace && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setPreviewRegisteredFace(null)}
        >
          <div 
            className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-sm w-full overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-800 flex justify-between items-center bg-zinc-950">
              <div>
                <h4 className="text-sm font-semibold text-zinc-100 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Foto Face ID Mahasiswa
                </h4>
                <p className="text-xs text-zinc-400">{previewRegisteredFace.name} ({previewRegisteredFace.npm})</p>
              </div>
              <button 
                type="button"
                onClick={() => setPreviewRegisteredFace(null)}
                className="p-1 text-zinc-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-black/90 flex items-center justify-center">
              <img 
                src={previewRegisteredFace.url} 
                alt="Face ID" 
                className="w-64 h-64 object-cover rounded-xl border border-zinc-800"
              />
            </div>
            <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950 flex justify-end">
              <button 
                type="button"
                onClick={() => setPreviewRegisteredFace(null)}
                className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Reset Face ID */}
      {confirmResetFaceStudent && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => !isResettingFace && setConfirmResetFaceStudent(null)}
        >
          <div 
            className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="p-3 bg-amber-500/20 border border-amber-500/30 rounded-xl text-amber-400">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-zinc-100">Reset Face ID Mahasiswa?</h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {confirmResetFaceStudent.name} ({confirmResetFaceStudent.npm})
                </p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-950/60 p-3.5 rounded-xl border border-zinc-800">
              Foto Face ID mahasiswa ini akan dihapus dari sistem. Saat mahasiswa tersebut membuka dashboard berikutnya, sistem akan secara otomatis mewajibkannya melakukan foto wajah ulang.
            </p>

            <div className="flex justify-end gap-2.5 pt-2">
              <button 
                type="button"
                onClick={() => setConfirmResetFaceStudent(null)}
                disabled={isResettingFace}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button 
                type="button"
                onClick={handleResetFace}
                disabled={isResettingFace}
                className="inline-flex items-center px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shadow-md shadow-amber-600/20"
              >
                {isResettingFace ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5 mr-1.5" />}
                {isResettingFace ? 'Mereset...' : 'Ya, Reset Face ID'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
