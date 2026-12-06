-- ============================================================================
-- AXON CBT + MODERN LMS V2 — EVOLUSI SKEMA PRODUKSI `db_axon` (POSTGRESQL 16+)
-- File: database/migrations/001_v2_axon_schema.sql
--
-- Evolusi Utama dari MySQL `db_axon`:
--   1. Multi-Tenant (`tenants`) mempertahankan tahun_ajaran, riwayat_kelas,
--      events, sesi, classes, subjects, dan settings.
--   2. Unified Auth + RBAC (`users` + `roles` + `user_roles`) menyatukan
--      cbt_admins, cbt_teachers, cbt_students dengan profil terpisah.
--   3. Upgrade `cbt_questions` + `cbt_question_options` -> JSONB 10+ tipe soal
--      (6 AKM + ordering, hotspot_gambar, audio_response, formula_latex, code_runner).
--   4. Modul Modern LMS (courses, course_modules, lessons, assignments,
--      submissions, discussions, learning_progress, xp_logs, badges).
--   5. Pertahankan fitur unggulan db_axon: display_tokens (Live TV),
--      device_locks, cheat_logs, exam_participants (indeks dipangkas 13 -> 3).
--   6. Tabel ephemeral dipindahkan ke Redis: cbt_waiting_room_queue,
--      cbt_online_sessions, cache, cache_locks, sessions.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "citext";

-- ============================================================================
-- 1. ENUM TYPES (EVOLUSI LANGSUNG DARI ENUM `db_axon`)
-- ============================================================================

CREATE TYPE tenant_type AS ENUM ('school', 'bimbel', 'certification', 'recruitment', 'university');
CREATE TYPE user_role_code AS ENUM ('superadmin', 'admin', 'proktor', 'guru', 'siswa');
CREATE TYPE semester_type AS ENUM ('ganjil', 'genap');
CREATE TYPE student_status AS ENUM ('aktif', 'alumni', 'nonaktif');
CREATE TYPE event_kind AS ENUM ('psas', 'psat', 'tryout', 'uh', 'sts', 'sertifikasi', 'rekrutmen', 'lainnya');
CREATE TYPE difficulty_level AS ENUM ('mudah', 'sedang', 'sulit');

-- 6 Tipe AKM db_axon + 5 Tipe Modern (Total 11 Tipe Soal)
CREATE TYPE question_type AS ENUM (
    'pg',               -- 1. Pilihan Ganda (AKM)
    'pg_kompleks',      -- 2. Pilihan Ganda Kompleks (AKM)
    'isian',            -- 3. Isian Singkat + toleransi typo (AKM)
    'benar_salah',      -- 4. Benar / Salah & Tabel Pernyataan (AKM)
    'menjodohkan',      -- 5. Menjodohkan / Matching Pairs (AKM)
    'essay',            -- 6. Uraian / Esai + Rubrik & AI-assisted (AKM)
    'ordering',         -- 7. Pengurutan / Sequencing (Modern)
    'hotspot_gambar',   -- 8. Hotspot / Klik Area Gambar (Modern)
    'audio_response',   -- 9. Rekaman Audio / Speaking (Modern)
    'formula_latex',    -- 10. Formula Matematika LaTeX (Modern)
    'code_runner'       -- 11. Pemrograman + Test Cases Sandbox (Modern)
);

CREATE TYPE exam_status AS ENUM ('draft', 'aktif', 'selesai');
CREATE TYPE participant_status AS ENUM ('ready', 'working', 'finished', 'locked', 'blocked');
CREATE TYPE score_status AS ENUM ('pending', 'final');
CREATE TYPE cheat_severity AS ENUM ('info', 'warning', 'critical');
CREATE TYPE lesson_type AS ENUM ('video', 'pdf', 'interaktif', 'artikel', 'kuis_latihan');
CREATE TYPE notification_channel AS ENUM ('web_push', 'in_app', 'email');

-- ============================================================================
-- 2. MULTI-TENANT, PENGATURAN INSTITUSI & MASTER AKADEMIK (EVOLUSI `db_axon`)
-- ============================================================================

CREATE TABLE tenants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            CITEXT NOT NULL UNIQUE,
    name            VARCHAR(200) NOT NULL,
    type            tenant_type NOT NULL DEFAULT 'school',
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Evolusi `cbt_settings` (1-to-1 per tenant)
CREATE TABLE settings (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               UUID NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
    nama_sekolah            VARCHAR(255) NOT NULL,
    jenjang_sekolah         VARCHAR(20) NOT NULL DEFAULT 'universal',
    kepala_sekolah          VARCHAR(255) NOT NULL DEFAULT '',
    nip_kepala              VARCHAR(255) NOT NULL DEFAULT '',
    alamat_sekolah          TEXT NOT NULL DEFAULT '',
    logo                    VARCHAR(255),
    email_sekolah           VARCHAR(255),
    judul_kartu             VARCHAR(255),
    kota                    VARCHAR(255),
    tgl_cetak               TIMESTAMPTZ,
    -- Konfigurasi Waiting Room (antrean live dieksekusi di Redis)
    waiting_room_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
    waiting_room_rate       INT NOT NULL DEFAULT 25,
    waiting_room_timeout    INT NOT NULL DEFAULT 15,
    -- Kebijakan Keamanan & Enkripsi
    max_cheat_violations    SMALLINT NOT NULL DEFAULT 3,
    require_exam_browser    BOOLEAN NOT NULL DEFAULT FALSE,
    encryption_key_version  SMALLINT NOT NULL DEFAULT 1,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Evolusi `cbt_tahun_ajaran`
CREATE TABLE tahun_ajaran (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    legacy_id       BIGINT,
    tahun           VARCHAR(9) NOT NULL, -- mis. "2026/2027"
    semester        semester_type NOT NULL,
    is_aktif        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, tahun, semester)
);

-- Evolusi `cbt_classes`
CREATE TABLE classes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    legacy_id       BIGINT,
    nama_kelas      VARCHAR(80) NOT NULL,
    jenjang         VARCHAR(20) NOT NULL DEFAULT '10',
    is_aktif        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, nama_kelas)
);

-- Evolusi `cbt_subjects`
CREATE TABLE subjects (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    legacy_id       BIGINT,
    kode_mapel      VARCHAR(64) NOT NULL,
    nama_mapel      VARCHAR(255) NOT NULL,
    is_aktif        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, kode_mapel)
);

-- Evolusi `cbt_sesi`
CREATE TABLE sesi (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    legacy_id       BIGINT,
    nomor_sesi      SMALLINT NOT NULL DEFAULT 1,
    nama_sesi       VARCHAR(120) NOT NULL,
    jam_mulai       TIME NOT NULL,
    jam_selesai     TIME NOT NULL,
    is_aktif        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, nomor_sesi)
);

-- Evolusi `cbt_events`
CREATE TABLE events (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    tahun_ajaran_id     UUID REFERENCES tahun_ajaran(id) ON DELETE SET NULL,
    legacy_id           BIGINT,
    kode_event          VARCHAR(50) NOT NULL,
    nama_event          VARCHAR(255) NOT NULL,
    jenis               event_kind NOT NULL DEFAULT 'psas',
    tahun_ajaran_label  VARCHAR(20) NOT NULL DEFAULT '2026/2027',
    semester            semester_type NOT NULL DEFAULT 'ganjil',
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    keterangan          TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, kode_event)
);

-- ============================================================================
-- 3. UNIFIED AUTH + RBAC (PENYATUAN cbt_admins, cbt_teachers, cbt_students)
-- ============================================================================

CREATE TABLE roles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID REFERENCES tenants(id) ON DELETE CASCADE, -- NULL = global role template
    code            user_role_code NOT NULL,
    name            VARCHAR(64) NOT NULL,
    permissions     JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE users (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    username            CITEXT NOT NULL,
    email               CITEXT,
    nama_lengkap        VARCHAR(255) NOT NULL,
    password_hash       TEXT NOT NULL, -- Kompatibel bcrypt ($2a$/$2y$) & Argon2id
    foto_url            VARCHAR(255),
    is_aktif            BOOLEAN NOT NULL DEFAULT TRUE,
    -- Kolom pelacakan ETL idempoten dari db_axon
    legacy_source_table VARCHAR(32), -- 'cbt_admins' | 'cbt_teachers' | 'cbt_students'
    legacy_source_id    BIGINT,
    last_login_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, username),
    UNIQUE (tenant_id, legacy_source_table, legacy_source_id)
);

CREATE TABLE user_roles (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id         UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role_id)
);

-- Profil khusus Admin & Proktor (evolusi cbt_admins)
CREATE TABLE admin_profiles (
    user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    jabatan         VARCHAR(100),
    scope_ruang     VARCHAR(100),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Profil khusus Guru / Instruktur (evolusi cbt_teachers)
CREATE TABLE teacher_profiles (
    user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    nip             VARCHAR(30),
    spesialisasi    VARCHAR(150),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, nip)
);

-- Profil khusus Siswa / Peserta (evolusi cbt_students)
CREATE TABLE student_profiles (
    user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    nisn                VARCHAR(30) NOT NULL,
    kartu               VARCHAR(255),
    class_id            UUID REFERENCES classes(id) ON DELETE SET NULL,
    tahun_ajaran_id     UUID REFERENCES tahun_ajaran(id) ON DELETE SET NULL,
    sesi_id             UUID REFERENCES sesi(id) ON DELETE SET NULL,
    sesi_nomor          SMALLINT NOT NULL DEFAULT 1,
    agama               VARCHAR(20),
    status              student_status NOT NULL DEFAULT 'aktif',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, nisn)
);

CREATE INDEX idx_student_profiles_class_status
    ON student_profiles (tenant_id, class_id, status);

-- Evolusi `cbt_riwayat_kelas`
CREATE TABLE riwayat_kelas (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    student_user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id            UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    tahun_ajaran_id     UUID NOT NULL REFERENCES tahun_ajaran(id) ON DELETE CASCADE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, student_user_id, tahun_ajaran_id)
);

-- ============================================================================
-- 4. BANK SOAL & SOAL V2 BERBASIS JSONB (11 TIPE SOAL: 6 AKM + 5 MODERN)
-- ============================================================================

-- Evolusi `cbt_bank_soal`
CREATE TABLE question_banks (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    legacy_id           BIGINT,
    kode_bank_soal      VARCHAR(100) NOT NULL,
    nama_bank_soal      VARCHAR(255) NOT NULL,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    event_id            UUID REFERENCES events(id) ON DELETE SET NULL,
    jenjang             VARCHAR(20),
    teacher_user_id     UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    is_aktif            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, kode_bank_soal)
);

-- Evolusi `cbt_questions` + `cbt_question_options` (terkonsolidasi ke JSONB)
CREATE TABLE questions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    bank_soal_id        UUID NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
    legacy_id           BIGINT,
    tipe                question_type NOT NULL,
    konten_soal         TEXT NOT NULL, -- Rich HTML tersanitasi + KaTeX + RTL Arab/Jawa
    media_files         JSONB NOT NULL DEFAULT '[]'::jsonb,
    tingkat_kesulitan   difficulty_level NOT NULL DEFAULT 'sedang',
    acak_opsi           BOOLEAN NOT NULL DEFAULT TRUE,
    bobot_skor          NUMERIC(6,2) NOT NULL DEFAULT 1.00,
    competency_code     VARCHAR(48), -- Indikator KD/CP untuk analitik guru
    topic_tags          TEXT[] NOT NULL DEFAULT '{}',

    -- Payload Struktur Soal (AMAN dikirim ke Exam Runner Vue 3)
    -- pg/pg_kompleks: {options:[{id,label}]} | menjodohkan: {left:[...],right:[...]}
    -- ordering: {items:[...]} | hotspot_gambar: {image_url,max_pins} | code_runner: {lang,starter_code}
    content_json        JSONB NOT NULL DEFAULT '{}'::jsonb,

    -- ISOLASI MUTLAK SERVER: TIDAK PERNAH di-SELECT untuk payload siswa
    answer_key_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
    scoring_rule_json   JSONB NOT NULL DEFAULT '{"mode":"exact","partial_credit":false}'::jsonb,
    explanation_html    TEXT,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indeks efisien (menghapus duplikasi prefix)
CREATE INDEX idx_questions_bank_dist
    ON questions (tenant_id, bank_soal_id, tipe, tingkat_kesulitan);
CREATE INDEX idx_questions_tags_gin ON questions USING GIN (topic_tags);

-- ============================================================================
-- 5. ENGINE UJIAN, AUTOSAVE SUPER CEPAT, PROCTORING & LIVE TV DISPLAY
-- ============================================================================

-- Evolusi `cbt_exams` (mempertahankan distribusi_tipe & distribusi_kesulitan)
CREATE TABLE exams (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    legacy_id               BIGINT,
    nama_mapel_ujian        VARCHAR(255) NOT NULL,
    jenjang                 VARCHAR(20),
    bank_soal_id            UUID NOT NULL REFERENCES question_banks(id) ON DELETE RESTRICT,
    event_id                UUID REFERENCES events(id) ON DELETE SET NULL,
    subject_id              UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    teacher_user_id         UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    durasi_menit            SMALLINT NOT NULL CHECK (durasi_menit > 0),
    mulai_pada              TIMESTAMPTZ,
    selesai_pada            TIMESTAMPTZ,
    status                  exam_status NOT NULL DEFAULT 'draft',
    token_hash              CHAR(64), -- HMAC-SHA256 constant-time (pengganti plaintext token)
    is_token_aktif          BOOLEAN NOT NULL DEFAULT TRUE,
    acak_soal               BOOLEAN NOT NULL DEFAULT TRUE,
    acak_opsi               BOOLEAN NOT NULL DEFAULT TRUE,
    tampilkan_nilai         BOOLEAN NOT NULL DEFAULT FALSE,
    jumlah_soal_limit       INT,
    distribusi_soal         JSONB,
    distribusi_tipe         JSONB,      -- mis. {"pg":30,"isian":5,"essay":5}
    distribusi_kesulitan    JSONB,      -- mis. {"mudah":10,"sedang":20,"sulit":10}
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_exams_tenant_status_window
    ON exams (tenant_id, status, mulai_pada DESC);

-- Evolusi `cbt_exam_questions` (dipangkas dari 5 indeks -> 2 indeks)
CREATE TABLE exam_questions (
    exam_id         UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    question_id     UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    order_number    INT NOT NULL DEFAULT 1,
    PRIMARY KEY (exam_id, question_id)
);

CREATE INDEX idx_exam_questions_order ON exam_questions (exam_id, order_number);

-- Evolusi `cbt_exam_participants`
-- OPTIMASI KRITIS: Dipangkas dari 13 indeks redundan -> 3 indeks ramping!
-- Heartbeat & sisa_waktu realtime di-buffer di Redis, hanya di-flush periodik.
CREATE TABLE exam_participants (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    exam_id                 UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    student_user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id                UUID REFERENCES classes(id) ON DELETE SET NULL,
    status                  participant_status NOT NULL DEFAULT 'ready',

    -- Urutan soal & opsi deterministik per siswa saat refresh
    shuffle_seed            BIGINT NOT NULL DEFAULT 0,
    soal_ids                JSONB, -- [{"q_id":"uuid","opt_order":["A","C","B","D"]}]

    -- Timer Otoritatif Server
    waktu_mulai             TIMESTAMPTZ,
    waktu_selesai           TIMESTAMPTZ,
    server_deadline_at      TIMESTAMPTZ,
    tambahan_waktu_menit    SMALLINT NOT NULL DEFAULT 0,
    disconnect_count        INT NOT NULL DEFAULT 0,
    total_pause_seconds     INT NOT NULL DEFAULT 0,
    sisa_waktu_detik        INT,
    last_heartbeat          TIMESTAMPTZ,

    -- Skor Terenkripsi AES-256-GCM + Kompatibilitas Kolom Skor
    skor_akhir_ciphertext   BYTEA,      -- Ciphertext skor akhir + rincian kompetensi
    skor_nonce              BYTEA,      -- 12-byte GCM IV
    skor_auth_tag           BYTEA,      -- 16-byte GCM tag
    skor_hmac_sha256        CHAR(64),   -- Verifikasi anti-tampering
    encryption_key_ver      SMALLINT NOT NULL DEFAULT 1,
    nilai_objektif          NUMERIC(5,2),
    nilai_esai              NUMERIC(5,2),
    skor_status             score_status NOT NULL DEFAULT 'final',

    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exam_id, student_user_id)
);

-- Hanya 3 indeks (menggantikan 13 indeks lama di db_axon)
CREATE INDEX idx_ep_monitor_live ON exam_participants (tenant_id, exam_id, status, waktu_mulai DESC);
CREATE INDEX idx_ep_student_history ON exam_participants (tenant_id, student_user_id, status);
CREATE INDEX idx_ep_class_report ON exam_participants (exam_id, class_id) WHERE status = 'finished';

-- Evolusi `cbt_student_answers`
-- OPTIMASI KRITIS: Dipangkas dari 6 indeks -> 2 indeks untuk bulk UPSERT Redis worker!
CREATE TABLE exam_answers (
    participant_id      UUID NOT NULL REFERENCES exam_participants(id) ON DELETE CASCADE,
    question_id         UUID NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    jawaban_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_ragu             BOOLEAN NOT NULL DEFAULT FALSE,
    client_seq          BIGINT NOT NULL DEFAULT 0, -- Guard anti race-condition
    skor_didapat        NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    is_graded           BOOLEAN NOT NULL DEFAULT FALSE,
    graded_by_user_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (participant_id, question_id)
);

CREATE INDEX idx_exam_answers_item_analysis ON exam_answers (tenant_id, question_id);

-- Evolusi `cbt_device_locks` (dipangkas dari 5 indeks -> 2 indeks + risk_flags)
CREATE TABLE device_locks (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    student_user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id           VARCHAR(255) NOT NULL,
    device_fingerprint  CHAR(64) NOT NULL,
    user_agent          TEXT NOT NULL,
    ip_address          INET NOT NULL,
    token_family_id     UUID,
    risk_flags          JSONB NOT NULL DEFAULT '[]'::jsonb, -- ["vm","linux_desktop","tor"]
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, student_user_id, device_id)
);

CREATE INDEX idx_device_locks_active
    ON device_locks (tenant_id, student_user_id, created_at DESC) WHERE is_active = TRUE;

-- Evolusi `cbt_cheat_logs` (dipangkas dari 4 indeks -> 2 indeks)
CREATE TABLE cheat_logs (
    id                  BIGSERIAL PRIMARY KEY,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    exam_id             UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    student_user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tipe_pelanggaran    VARCHAR(100) NOT NULL,
    severity            cheat_severity NOT NULL DEFAULT 'warning',
    metadata_json       JSONB NOT NULL DEFAULT '{}'::jsonb,
    waktu_kejadian      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cheat_logs_exam_time
    ON cheat_logs (tenant_id, exam_id, waktu_kejadian DESC);
CREATE INDEX idx_cheat_logs_student_exam
    ON cheat_logs (exam_id, student_user_id);

-- Evolusi `cbt_display_tokens` (Live TV Monitoring Proyektor)
CREATE TABLE display_tokens (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    token_hash          CHAR(64) NOT NULL UNIQUE,
    short_code          VARCHAR(12) UNIQUE,
    label               VARCHAR(255) NOT NULL,
    config_json         JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{exam_id,class_id,top_limit,mask_names,banner_tpl}]
    created_by_user_id  UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. MODUL MODERN LMS & GAMIFIKASI (BARU DI V2)
-- ============================================================================

CREATE TABLE courses (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    tahun_ajaran_id     UUID REFERENCES tahun_ajaran(id) ON DELETE SET NULL,
    subject_id          UUID REFERENCES subjects(id) ON DELETE SET NULL,
    class_id            UUID REFERENCES classes(id) ON DELETE SET NULL,
    instructor_user_id  UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    code                VARCHAR(48) NOT NULL,
    title               VARCHAR(200) NOT NULL,
    summary             TEXT,
    cover_url           TEXT,
    is_published        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE course_enrollments (
    course_id           UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    progress_pct        NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    enrolled_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (course_id, user_id)
);

CREATE TABLE course_modules (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id           UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title               VARCHAR(200) NOT NULL,
    sort_order          INT NOT NULL DEFAULT 1,
    unlock_at           TIMESTAMPTZ,
    is_published        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE lessons (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    module_id           UUID NOT NULL REFERENCES course_modules(id) ON DELETE CASCADE,
    title               VARCHAR(200) NOT NULL,
    lesson_kind         lesson_type NOT NULL,
    content_url         TEXT,
    body_markdown       TEXT,
    duration_minutes    INT NOT NULL DEFAULT 10,
    xp_reward           INT NOT NULL DEFAULT 25,
    linked_exam_id      UUID REFERENCES exams(id) ON DELETE SET NULL,
    sort_order          INT NOT NULL DEFAULT 1,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE learning_progress (
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id           UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    completion_pct      SMALLINT NOT NULL DEFAULT 0 CHECK (completion_pct BETWEEN 0 AND 100),
    time_spent_sec      INT NOT NULL DEFAULT 0,
    completed_at        TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE assignments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id           UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    module_id           UUID REFERENCES course_modules(id) ON DELETE SET NULL,
    title               VARCHAR(200) NOT NULL,
    instructions        TEXT NOT NULL,
    rubric_json         JSONB NOT NULL DEFAULT '[]'::jsonb,
    max_score           NUMERIC(6,2) NOT NULL DEFAULT 100.00,
    due_at              TIMESTAMPTZ NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE submissions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    assignment_id       UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    student_user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    submission_text     TEXT,
    attachments_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
    score_ciphertext    BYTEA,
    score_nonce         BYTEA,
    feedback            TEXT,
    graded_by_user_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    submitted_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    graded_at           TIMESTAMPTZ,
    UNIQUE (assignment_id, student_user_id)
);

CREATE TABLE discussions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id           UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    parent_id           UUID REFERENCES discussions(id) ON DELETE CASCADE,
    author_user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title               VARCHAR(200),
    body                TEXT NOT NULL,
    is_pinned           BOOLEAN NOT NULL DEFAULT FALSE,
    upvotes             INT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE xp_logs (
    id                  BIGSERIAL PRIMARY KEY,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_type         VARCHAR(32) NOT NULL, -- 'lesson_complete' | 'exam_finish' | 'assignment' | 'streak'
    source_id           UUID,
    xp_delta            INT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_xp_logs_user_time ON xp_logs (tenant_id, user_id, created_at DESC);

CREATE TABLE badges (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code                VARCHAR(48) NOT NULL,
    name                VARCHAR(100) NOT NULL,
    criteria_json       JSONB NOT NULL,
    xp_bonus            INT NOT NULL DEFAULT 50,
    UNIQUE (tenant_id, code)
);

CREATE TABLE user_badges (
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    badge_id            UUID NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
    awarded_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, badge_id)
);

-- ============================================================================
-- 7. AUDIT LOGS, ANALITIK KOMPETENSI & WEB PUSH NOTIFICATIONS
-- ============================================================================

CREATE TABLE activity_logs (
    id                  BIGSERIAL PRIMARY KEY,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id             UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_name          VARCHAR(150) NOT NULL DEFAULT 'System',
    actor_role          VARCHAR(24) NOT NULL DEFAULT 'system',
    activity            TEXT NOT NULL,
    category            VARCHAR(32) NOT NULL DEFAULT 'umum',
    ip_address          INET,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_activity_logs_tenant_time
    ON activity_logs (tenant_id, category, created_at DESC);

CREATE TABLE backup_logs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    file_name           VARCHAR(255) NOT NULL,
    file_size_bytes     BIGINT NOT NULL DEFAULT 0,
    status              VARCHAR(32) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE push_subscriptions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel             notification_channel NOT NULL DEFAULT 'web_push',
    endpoint_url        TEXT NOT NULL,
    p256dh_key          TEXT NOT NULL,
    auth_secret         TEXT NOT NULL,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, endpoint_url)
);

COMMIT;
