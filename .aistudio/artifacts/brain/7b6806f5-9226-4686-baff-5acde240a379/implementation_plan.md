# Sistem Verifikasi Biometrik Wajah (Face ID) Terintegrasi

Penerapan verifikasi pencocokan biometrik wajah secara ketat berbasis AI pada saat pengumpulan presensi tugas, sehingga sistem menolak submit jika wajah yang terdeteksi tidak sesuai dengan foto profil pendaftaran awal mahasiswa.

## User Review & Critical Decisions

> [!IMPORTANT]
> Berdasarkan jawaban klarifikasi yang telah Anda tentukan:
> 1. **Tingkat Akurasi Verifikasi**: Sangat ketat dengan syarat kemiripan wajah tinggi (*strict biometric match*), meneliti keselarasan struktur wajah, mata, hidung, dan rahang.
> 2. **Respons Kegagalan**: Menampilkan skor kemiripan (persentase kecocokan), penjelasan kegagalan, dan instruksi jelas untuk mengambil ulang foto selfie.
> 3. **Prasyarat Registrasi**: Mahasiswa wajib mendaftarkan foto wajah awal sebelum diperbolehkan melakukan submit presensi tugas.

---

## 1. Overview & Core Concept

- **Problem Statement**: Sebelumnya, sistem hanya menyimpan foto selfie tanpa melakukan pencocokan wajah riil terhadap foto profil terdaftar (*face registration*), sehingga mahasiswa masih bisa mengirimkan tugas menggunakan wajah orang lain.
- **Solusi**: Mengintegrasikan algoritma verifikasi visual biometrik dua arah (*dual-photo identity match*) di sisi backend server menggunakan AI Vision. Foto selfie saat presensi dibandingkan secara langsung dengan foto registrasi awal mahasiswa.
- **Alur Kerja**:
  - Jika wajah cocok ($\ge 75\%$ kemiripan dan identitas orang yang sama terkonfirmasi), presensi diterima dan status tugas diubah menjadi `SUBMITTED`.
  - Jika wajah tidak cocok atau orang berbeda, presensi ditolak dengan pesan error jelas, skor kemiripan, dan mahasiswa diminta mengambil ulang foto dirinya sendiri.

---

## 2. User Experience & Visual Design

### Key User Flows

```
[ Mahasiswa Buka Modal Presensi ]
             │
             ▼
[ Kamera Nyala & Deteksi Lokasi GPS ]
             │
             ▼
[ Mahasiswa Ambil Selfie Langsung ]
             │
             ▼
[ Ketuk 'Kirim Presensi & Tugas' ]
             │
             ▼
[ Dialog Status: "Memverifikasi Wajah dengan AI..." ]
             │
       ┌─────┴─────────────────────────┐
       ▼                               ▼
[ GAGAL: Wajah Tidak Cocok ]     [ BERHASIL: Wajah Cocok ]
- Banner peringatan merah        - Toast sukses & centang hijau
- Tampilkan skor kemiripan       - Data presensi + geotag tersimpan
- Detail alasan tidak cocok      - Tugas berubah menjadi 'Terkumpul'
- Tombol "Ambil Ulang Selfie"
```

### Visual Identity & Theme
- **Theme Palette**: Dark Slate (`#09090b` canvas, `#18181b` card surfaces) selaras dengan tema UI GenBI yang elegan.
- **Feedback States**:
  - **Verifying**: Spinner aksen biru / cyan dengan status teks interaktif.
  - **Failed Match**: Card peringatan kontras amber/crimson (`border-rose-500/30`, `bg-rose-950/20`) dengan badge persentase tabular (`font-mono tabular-nums text-rose-400`).
  - **Success Match**: Aksen emerald cerah (`text-emerald-400`).

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Server-Side Biometric Comparison**
  - *Chosen Approach*: Pemrosesan komparasi visual biometrik dilakukan di endpoint server `/api/student/tasks/:taskId/finalize` menggunakan `@google/genai` (model `gemini-3.8-flash`) dengan input dua gambar: Foto Registrasi Profil vs Foto Selfie Pengumpulan.
  - *Why*: Aman dari manipulasi client-side, memiliki akurasi pengenalan fitur wajah yang tinggi, tahan terhadap perubahan pencahayaan minor tanpa meloloskan orang yang berbeda, serta tidak membebani browser HP mahasiswa.
  - *Alternative Considered*: Client-side TensorFlow/Face-api di browser ditolak karena ukuran model yang berat (~20MB download di HP) dan mudah dimanipulasi melalui inspect/script injector.

- **Decision 2: Strict Face Enforcement & Pre-Flight Check**
  - *Chosen Approach*: Jika mahasiswa belum pernah mendaftarkan foto wajahnya di menu Face ID (`!user.faceEnrolled`), modal presensi langsung mengarahkan dan memblokir submit hingga wajah didaftarkan.
  - *Why*: Mencegah bypass presensi tanpa foto referensi dasar.

---

## 4. Technical Architecture & Data Strategy

```
┌─────────────────────────────────────────────────────────────┐
│                      Client Frontend                        │
│  - AttendanceVerificationModal.tsx (Camera Snapshot & GPS)  │
│  - FaceRegistrationModal.tsx (Initial Profile Enrollment)   │
└──────────────────────────────┬──────────────────────────────┘
                               │ POST /api/student/tasks/:id/finalize
                               │ { faceImageBase64, lat, lng }
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                    Express Backend Server                   │
│  1. Cek User.faceEnrolled & ambil foto profil terdaftar     │
│  2. Bandingkan Foto Profil vs Foto Selfie Presensi via AI   │
│  3. Validasi Biometrik: Identitas orang sama & skor >= 75%  │
│  4. Jika lolos -> Simpan ke Database & update status        │
│  5. Jika gagal -> Return 400 { isMatch: false, reason }     │
└─────────────────────────────────────────────────────────────┘
```

### Parameter Validasi Wajah
1. **Pemeriksaan Keberadaan Wajah**: Kedua foto harus memuat satu wajah manusia yang jelas.
2. **Kecocokan Biometrik**: Struktur tulang wajah, jarak antar mata, proporsi hidung dan bibir harus cocok secara meyakinkan sebagai orang yang sama.
3. **Threshold Ketat**: Skor kecocokan minimal 75%. Bila di bawah 75% atau orang terdeteksi berbeda, respon ditolak (*reject*).
