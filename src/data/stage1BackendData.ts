export interface Stage1FileItem {
  path: string;
  layer: 'database' | 'infra' | 'platform' | 'auth' | 'crypto' | 'master';
  layerLabel: string;
  summary: string;
  highlights: string[];
}

export interface Stage1EndpointItem {
  method: 'GET' | 'POST';
  path: string;
  protection: string;
  description: string;
}

export const STAGE1_FILES: Stage1FileItem[] = [
  {
    path: 'database/migrations/001_v2_axon_schema.sql',
    layer: 'database',
    layerLabel: 'Database V2 & ETL',
    summary: 'Skema PostgreSQL 16+ hasil evolusi db_axon (32 tabel, 11 tipe soal JSONB, Modern LMS).',
    highlights: [
      'Pemangkasan indeks redundan exam_participants (13 → 3) untuk penulisan autosave super cepat.',
      'Kolom enkripsi nilai (skor_akhir_ciphertext, skor_nonce, skor_auth_tag, skor_hmac_sha256, encryption_key_ver).',
    ],
  },
  {
    path: 'database/migrations/002_etl_from_db_axon.sql',
    layer: 'database',
    layerLabel: 'Database V2 & ETL',
    summary: 'Skrip ETL idempoten untuk migrasi data siswa, guru, bank soal, dan opsi dari MySQL db_axon.',
    highlights: [
      'Menggabungkan cbt_admins, cbt_teachers, cbt_students ke tabel users + profil terpisah.',
      'Mempertahankan legacy_id & hash bcrypt PHP $2y$ agar siswa bisa langsung login.',
    ],
  },
  {
    path: 'deploy/docker-compose.yml',
    layer: 'infra',
    layerLabel: 'Infrastruktur & DevOps',
    summary: 'Stack Docker dev 1-perintah: PostgreSQL 16 (auto-mount migrasi V2), Redis 7 AOF, dan Adminer (:8080).',
    highlights: [
      'Healthcheck pg_isready & redis-cli ping terkonfigurasi otomatis.',
      'Mount read-only 001_v2_axon_schema.sql ke /docker-entrypoint-initdb.d/.',
    ],
  },
  {
    path: 'backend/go.mod',
    layer: 'infra',
    layerLabel: 'Infrastruktur & DevOps',
    summary: 'Definisi modul Go 1.23 (Fiber v2.52.6, pgx/v5, go-redis/v9, golang-jwt/jwt/v5, x/crypto).',
    highlights: ['Dependensi minimal dan stabil untuk produksi high-concurrency.'],
  },
  {
    path: 'backend/Makefile',
    layer: 'infra',
    layerLabel: 'Infrastruktur & DevOps',
    summary: 'Otomasi developer: make up, make keys (RSA-2048 + AES key), make test, make seed, make run.',
    highlights: ['Mengurangi kesalahan konfigurasi manual saat setup awal lokal.'],
  },
  {
    path: 'backend/.env.example',
    layer: 'infra',
    layerLabel: 'Infrastruktur & DevOps',
    summary: 'Template environment variables tanpa rahasia tertanam untuk DB, Redis, JWT RS256, dan Grade Master Key.',
    highlights: ['Mendukung rotasi versi kunci enkripsi (GRADE_KEY_VERSION).'],
  },
  {
    path: 'backend/internal/platform/config.go',
    layer: 'platform',
    layerLabel: 'Platform & Middleware',
    summary: 'Env loader + pemuat file PEM RSA-2048 RS256 & 32-byte Master Key (fallback ephemeral di dev, wajib di prod).',
    highlights: ['Menolak startup produksi bila JWT_PRIVATE_KEY_PATH atau GRADE_MASTER_KEY_HEX kosong.'],
  },
  {
    path: 'backend/internal/platform/database.go',
    layer: 'platform',
    layerLabel: 'Platform & Middleware',
    summary: 'Pool pgxpool PostgreSQL (DSN aman berbasis net/url) + go-redis/v9 + HealthCheck 2 detik.',
    highlights: ['Escape karakter spesial pada password DB secara aman dan tutup koneksi saat shutdown.'],
  },
  {
    path: 'backend/internal/platform/middleware/tenant.go',
    layer: 'platform',
    layerLabel: 'Platform & Middleware',
    summary: 'Multi-Tenant Resolver dari header X-Tenant-ID (UUID/slug) atau subdomain host dengan cache Redis 5 menit.',
    highlights: ['Menginjeksikan tenant_id & tenant_slug ke Fiber Locals setiap request API v1.'],
  },
  {
    path: 'backend/internal/platform/middleware/auth.go',
    layer: 'platform',
    layerLabel: 'Platform & Middleware',
    summary: 'Validasi JWT RS256, isolasi klaim tenant_id, cek Redis blacklist jti/family, dan middleware RequireRole.',
    highlights: ['Pipelining Redis EXISTS untuk jti dan family dalam 1 round-trip.'],
  },
  {
    path: 'backend/internal/platform/middleware/ratelimit.go',
    layer: 'platform',
    layerLabel: 'Platform & Middleware',
    summary: 'Rate limiter atomik berbasis Redis Lua Script (INCR + PEXPIRE) per tenant dan IP klien.',
    highlights: ['Melindungi /auth/login (20 req/menit) dan /auth/refresh (30 req/menit) dari brute-force.'],
  },
  {
    path: 'backend/internal/auth/password.go & password_test.go',
    layer: 'auth',
    layerLabel: 'Unified Auth & Device Lock',
    summary: 'Verifikasi ganda Argon2id + bcrypt legacy PHP ($2y$/$2a$/$2b$) + unit test otomatis.',
    highlights: ['Transparent rehash otomatis meng-upgrade hash lama ke Argon2id saat user berhasil login.'],
  },
  {
    path: 'backend/internal/auth/model.go & repository.go',
    layer: 'auth',
    layerLabel: 'Unified Auth & Device Lock',
    summary: 'Model domain dan query PostgreSQL terparameterisasi untuk users, roles, device_locks, dan activity_logs.',
    highlights: ['Upsert device_locks + pencabutan token_family_id lama secara atomik.'],
  },
  {
    path: 'backend/internal/auth/service.go & handler.go',
    layer: 'auth',
    layerLabel: 'Unified Auth & Device Lock',
    summary: 'Bisnis & handler Login RS256 (15m), Refresh Rotation Cookie HttpOnly, deteksi Reuse Attack, Logout, dan Reset Device.',
    highlights: [
      'Menegakkan 1-Device Lock khusus peran siswa dengan normalisasi SHA-256 fingerprint.',
      'Reset Device oleh Proktor/Admin langsung mencabut family sesi lama di Redis.',
    ],
  },
  {
    path: 'backend/internal/crypto/grade_crypto.go & grade_crypto_test.go',
    layer: 'crypto',
    layerLabel: 'Enkripsi Nilai AES-256-GCM',
    summary: 'Engine enkripsi AES-256-GCM + HKDF-SHA256 DEK per tenant + AAD binding + Encrypt-then-MAC HMAC-SHA256.',
    highlights: [
      'Mendukung RegisterLegacyKey untuk rotasi versi kunci tanpa downtime.',
      'Unit test memverifikasi round-trip, cross-tenant replay, participant swap, dan 1-bit tampering.',
    ],
  },
  {
    path: 'backend/internal/master/{model,repository,handler}.go',
    layer: 'master',
    layerLabel: 'Master Data & Bank Soal 11 Tipe',
    summary: 'CRUD lengkap Tahun Ajaran, Kelas, Mata Pelajaran, Manajemen User RBAC, dan Bank Soal 11 Tipe JSONB.',
    highlights: [
      'Validasi ketat 11 enum tipe soal V2 (6 AKM + 5 modern) dan json.Valid untuk content_json & answer_key_json.',
      'Cegah IDOR lintas tenant dengan verifikasi kepemilikan bank_soal_id sebelum insert soal.',
    ],
  },
  {
    path: 'backend/cmd/api/main.go & cmd/seed/main.go',
    layer: 'master',
    layerLabel: 'Master Data & Bank Soal 11 Tipe',
    summary: 'Entrypoint Fiber API (Helmet, CORS allowlist, /health, graceful shutdown 10s) + Seeder dev lokal aman.',
    highlights: [
      'Seeder menolak berjalan di APP_ENV=production dan membuat password dev acak di runtime.',
      'Langsung membuat tenant sman1-jakarta, 5 role, 4 akun uji (admin, proktor01, guru01, siswa01), kelas, dan mapel.',
    ],
  },
];

export const STAGE1_ENDPOINTS: Stage1EndpointItem[] = [
  { method: 'GET', path: '/health', protection: 'Publik', description: 'Probe kesehatan PostgreSQL 16, Redis 7, dan versi kunci enkripsi' },
  { method: 'POST', path: '/api/v1/auth/login', protection: 'Tenant + RateLimit (20/m)', description: 'Login bcrypt/Argon2id, terbitkan JWT RS256 + Cookie HttpOnly + Device Lock siswa' },
  { method: 'POST', path: '/api/v1/auth/refresh', protection: 'Tenant + Cookie + RateLimit (30/m)', description: 'Rotasi Refresh Token berbasis token_family_id & deteksi reuse attack' },
  { method: 'POST', path: '/api/v1/auth/logout', protection: 'JWT RS256', description: 'Cabut jti & token_family_id ke Redis blacklist + hapus cookie' },
  { method: 'GET', path: '/api/v1/auth/me', protection: 'JWT RS256', description: 'Ambil profil & peran RBAC pengguna yang sedang aktif' },
  { method: 'POST', path: '/api/v1/auth/reset-device/:user_id', protection: 'RBAC: superadmin, admin, proktor', description: 'Buka kunci perangkat siswa & cabut rantai sesi perangkat lama di Redis' },
  { method: 'GET', path: '/api/v1/master/tahun-ajaran', protection: 'RBAC: superadmin, admin, guru', description: 'Daftar tahun ajaran & semester aktif tenant' },
  { method: 'POST', path: '/api/v1/master/tahun-ajaran', protection: 'RBAC: superadmin, admin', description: 'Tambah tahun ajaran (otomatis nonaktifkan tahun aktif sebelumnya jika is_aktif=true)' },
  { method: 'GET', path: '/api/v1/master/classes', protection: 'RBAC: superadmin, admin, guru', description: 'Daftar kelas/rombel terisolasi per tenant' },
  { method: 'POST', path: '/api/v1/master/classes', protection: 'RBAC: superadmin, admin', description: 'Tambah kelas baru pada tenant' },
  { method: 'GET', path: '/api/v1/master/subjects', protection: 'RBAC: superadmin, admin, guru', description: 'Daftar mata pelajaran / kompetensi' },
  { method: 'POST', path: '/api/v1/master/subjects', protection: 'RBAC: superadmin, admin', description: 'Tambah mata pelajaran baru (kode unik per tenant)' },
  { method: 'GET', path: '/api/v1/master/users?role=...', protection: 'RBAC: superadmin, admin', description: 'Daftar akun pengguna dengan filter peran RBAC' },
  { method: 'POST', path: '/api/v1/master/users', protection: 'RBAC: superadmin, admin', description: 'Buat akun baru (hash Argon2id + assign role + student_profiles opsional)' },
  { method: 'GET', path: '/api/v1/master/question-banks', protection: 'RBAC: superadmin, admin, guru', description: 'Daftar bank soal beserta jumlah butir soal per bank' },
  { method: 'POST', path: '/api/v1/master/question-banks', protection: 'RBAC: superadmin, admin, guru', description: 'Buat bank soal baru terikat mata pelajaran & guru pembuat' },
  { method: 'GET', path: '/api/v1/master/question-banks/:bank_id/questions', protection: 'RBAC: superadmin, admin, guru', description: 'Daftar soal lengkap termasuk answer_key_json (terisolasi dari siswa)' },
  { method: 'POST', path: '/api/v1/master/question-banks/:bank_id/questions', protection: 'RBAC: superadmin, admin, guru', description: 'Tambah soal baru untuk 11 tipe JSONB (6 AKM + 5 modern)' },
];

export const STAGE1_RUNBOOK_CMD = `# 1. Jalankan PostgreSQL 16 (auto-migrasi V2), Redis 7, dan Adminer (:8080)
cd backend && make up

# 2. Salin environment lokal & pasang dependensi Go 1.23+
cp .env.example .env && make tidy

# 3. Jalankan seluruh unit test (AES-256-GCM + HMAC + Argon2id + PHP $2y$)
make test

# 4. Seed tenant sman1-jakarta, 5 role, 4 akun uji, tahun ajaran, kelas & mapel
make seed

# 5. Jalankan Core Backend API di port 8000
make run`;
