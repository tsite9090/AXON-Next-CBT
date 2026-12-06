-- ============================================================================
-- AXON NEXT-GEN CBT & MODERN LMS — POSTGRESQL 16+ INITIAL MIGRATION SCHEMA
-- File: database/migrations/001_initial_schema.sql
-- Arsitektur: Multi-Tenant, RBAC Dinamis, 10+ Tipe Soal JSONB, LMS, Proctoring,
--             Enkripsi Nilai AES-256-GCM, Push Notification & Analitik Performa
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "citext";

-- ============================================================================
-- 1. ENUM TYPES
-- ============================================================================

CREATE TYPE tenant_type AS ENUM ('school', 'bimbel', 'certification', 'recruitment', 'university');
CREATE TYPE user_role_code AS ENUM ('superadmin', 'admin', 'teacher', 'proctor', 'student');

CREATE TYPE question_type AS ENUM (
    'single_choice',       -- 1. Pilihan Ganda (PG)
    'multiple_response',   -- 2. Pilihan Ganda Kompleks
    'true_false_matrix',   -- 3. Benar / Salah & Tabel Pernyataan
    'matching_pairs',      -- 4. Menjodohkan (Drag-and-Drop Pairs)
    'short_answer',        -- 5. Isian Singkat (variasi kunci & toleransi typo)
    'essay_rubric',        -- 6. Uraian / Esai (rubrik & AI-assisted grading)
    'ordering_sequence',   -- 7. Pengurutan (Sequencing)
    'image_hotspot',       -- 8. Hotspot / Klik Area Gambar
    'audio_speaking',      -- 9. Audio / Speaking Response
    'math_formula',        -- 10a. Formula Matematika (LaTeX & Symbolic Eval)
    'code_runner'          -- 10b. Pemrograman (Sandboxed Test Cases)
);

CREATE TYPE exam_attempt_status AS ENUM (
    'ready',
    'working',
    'paused_offline',
    'locked_by_proctor',
    'blocked_anticheat',
    'submitted',
    'auto_finalized'
);

CREATE TYPE cheat_severity AS ENUM ('info', 'warning', 'critical');
CREATE TYPE lms_material_type AS ENUM ('video', 'pdf', 'interactive_embed', 'article', 'quiz_practice');
CREATE TYPE attendance_status AS ENUM ('present', 'late', 'excused', 'absent');
CREATE TYPE notification_channel AS ENUM ('web_push', 'in_app', 'email');

-- ============================================================================
-- 2. MULTI-TENANT, IDENTITAS, RBAC & KEAMANAN JWT / DEVICE LOCK
-- ============================================================================

CREATE TABLE tenants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            CITEXT NOT NULL UNIQUE,
    name            VARCHAR(180) NOT NULL,
    type            tenant_type NOT NULL DEFAULT 'school',
    logo_url        TEXT,
    settings_json   JSONB NOT NULL DEFAULT '{
        "require_exam_browser": false,
        "max_cheat_violations": 3,
        "autosave_debounce_ms": 1500,
        "heartbeat_interval_sec": 30,
        "encryption_key_version": 1
    }'::jsonb,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE academic_periods (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(80) NOT NULL, -- mis. "2026/2027 Ganjil"
    is_active       BOOLEAN NOT NULL DEFAULT FALSE,
    starts_at       DATE NOT NULL,
    ends_at         DATE NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, name)
);

CREATE TABLE classrooms (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    academic_period_id  UUID NOT NULL REFERENCES academic_periods(id) ON DELETE RESTRICT,
    grade_level         VARCHAR(24) NOT NULL, -- X, XI, XII, Umum, Batch-1
    name                VARCHAR(80) NOT NULL, -- XII IPA 1
    homeroom_teacher_id UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, academic_period_id, name)
);

CREATE TABLE roles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID REFERENCES tenants(id) ON DELETE CASCADE, -- NULL = global template
    code            user_role_code NOT NULL,
    name            VARCHAR(64) NOT NULL,
    permissions     JSONB NOT NULL DEFAULT '[]'::jsonb, -- ["exam:proctor", "grade:decrypt", ...]
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE users (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    classroom_id        UUID REFERENCES classrooms(id) ON DELETE SET NULL,
    identity_number     VARCHAR(64), -- NISN / NIP / Nomor Peserta
    username            CITEXT NOT NULL,
    email               CITEXT,
    full_name           VARCHAR(160) NOT NULL,
    password_hash       TEXT NOT NULL, -- Argon2id / bcrypt
    avatar_url          TEXT,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, username),
    UNIQUE (tenant_id, identity_number)
);

CREATE TABLE user_roles (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id         UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role_id)
);

-- Refresh Token Rotation + Device Fingerprinting (1 akun = 1 device aktif saat ujian)
CREATE TABLE auth_sessions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    refresh_token_hash  CHAR(64) NOT NULL UNIQUE, -- SHA-256 hex
    token_family_id     UUID NOT NULL,            -- deteksi refresh token reuse
    device_fingerprint  CHAR(64) NOT NULL,        -- hash Canvas/UA/Screen/Timezone
    device_cookie_hash  CHAR(64) NOT NULL,        -- HttpOnly 32-byte device lock token
    user_agent          TEXT NOT NULL,
    os_name             VARCHAR(64),
    browser_name        VARCHAR(64),
    ip_address          INET NOT NULL,
    risk_flags          JSONB NOT NULL DEFAULT '[]'::jsonb, -- ["linux_desktop", "vm_detected", "tor"]
    is_device_locked    BOOLEAN NOT NULL DEFAULT FALSE,
    revoked_at          TIMESTAMPTZ,
    expires_at          TIMESTAMPTZ NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_auth_sessions_user_active
    ON auth_sessions (tenant_id, user_id) WHERE revoked_at IS NULL;

-- ============================================================================
-- 3. BANK SOAL FLEKSIBEL BERBASIS JSONB (10+ TIPE SOAL)
-- ============================================================================

CREATE TABLE question_banks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    author_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    subject_code    VARCHAR(32) NOT NULL,
    title           VARCHAR(200) NOT NULL,
    grade_level     VARCHAR(24),
    description     TEXT,
    is_shared       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE questions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    bank_id             UUID NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
    author_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    q_type              question_type NOT NULL,
    difficulty          SMALLINT NOT NULL DEFAULT 2 CHECK (difficulty BETWEEN 1 AND 5),
    topic_tags          TEXT[] NOT NULL DEFAULT '{}',
    competency_code     VARCHAR(48), -- KD / CP / Indikator Kurikulum
    default_weight      NUMERIC(6,2) NOT NULL DEFAULT 1.00,

    -- Stimulus & struktur soal yang aman dikirim ke siswa (TANPA kunci jawaban)
    stem_html           TEXT NOT NULL, -- Sanitasi ketat di backend, mendukung KaTeX & RTL Arab/Jawa
    media_assets        JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{type:"image|audio", url, alt}]
    content_json        JSONB NOT NULL, -- Struktur dinamis sesuai q_type (opsi, pairs, hotspots, starter_code)

    -- ISOLASI MUTLAK: Kolom berikut TIDAK PERNAH di-SELECT untuk payload Exam Runner siswa
    answer_key_json     JSONB NOT NULL, -- Kunci jawaban, variasi typo, rubrik, atau test cases
    scoring_rule_json   JSONB NOT NULL DEFAULT '{"mode":"exact","partial_credit":false,"penalty":0}'::jsonb,
    explanation_html    TEXT,

    version             INT NOT NULL DEFAULT 1,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_questions_bank_type ON questions (tenant_id, bank_id, q_type) WHERE is_active = TRUE;
CREATE INDEX idx_questions_tags_gin ON questions USING GIN (topic_tags);
CREATE INDEX idx_questions_content_gin ON questions USING GIN (content_json jsonb_path_ops);

-- ============================================================================
-- 4. MODERN LMS (KURSUS, MODUL, PENUGASAN, FORUM, ABSENSI & GAMIFIKASI)
-- ============================================================================

CREATE TABLE courses (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    academic_period_id  UUID REFERENCES academic_periods(id) ON DELETE SET NULL,
    instructor_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    code                VARCHAR(32) NOT NULL,
    title               VARCHAR(180) NOT NULL,
    summary             TEXT,
    cover_url           TEXT,
    is_published        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE course_enrollments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id       UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    enrolled_role   VARCHAR(24) NOT NULL DEFAULT 'student', -- student | co_teacher
    progress_pct    NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    enrolled_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (course_id, user_id)
);

CREATE TABLE course_modules (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id       UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title           VARCHAR(180) NOT NULL,
    sort_order      INT NOT NULL DEFAULT 1,
    unlock_at       TIMESTAMPTZ,
    is_published    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE course_materials (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    module_id           UUID NOT NULL REFERENCES course_modules(id) ON DELETE CASCADE,
    title               VARCHAR(200) NOT NULL,
    material_type       lms_material_type NOT NULL,
    content_url         TEXT,
    body_markdown       TEXT,
    duration_minutes    INT NOT NULL DEFAULT 10,
    xp_reward           INT NOT NULL DEFAULT 25,
    sort_order          INT NOT NULL DEFAULT 1,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE learning_progress (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    material_id         UUID NOT NULL REFERENCES course_materials(id) ON DELETE CASCADE,
    completion_pct      SMALLINT NOT NULL DEFAULT 0 CHECK (completion_pct BETWEEN 0 AND 100),
    time_spent_sec      INT NOT NULL DEFAULT 0,
    completed_at        TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, material_id)
);

CREATE TABLE assignments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id       UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    module_id       UUID REFERENCES course_modules(id) ON DELETE SET NULL,
    title           VARCHAR(200) NOT NULL,
    instructions    TEXT NOT NULL,
    rubric_json     JSONB NOT NULL DEFAULT '[]'::jsonb,
    max_score       NUMERIC(6,2) NOT NULL DEFAULT 100.00,
    due_at          TIMESTAMPTZ NOT NULL,
    allow_late      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE assignment_submissions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    assignment_id       UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    student_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    submission_text     TEXT,
    attachments_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
    score_encrypted     BYTEA, -- AES-256-GCM ciphertext
    score_nonce         BYTEA, -- 12-byte GCM IV
    feedback            TEXT,
    graded_by           UUID REFERENCES users(id) ON DELETE SET NULL,
    submitted_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    graded_at           TIMESTAMPTZ,
    UNIQUE (assignment_id, student_id)
);

CREATE TABLE discussion_threads (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id       UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    author_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title           VARCHAR(200) NOT NULL,
    body            TEXT NOT NULL,
    is_pinned       BOOLEAN NOT NULL DEFAULT FALSE,
    is_locked       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE discussion_posts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    thread_id       UUID NOT NULL REFERENCES discussion_threads(id) ON DELETE CASCADE,
    parent_post_id  UUID REFERENCES discussion_posts(id) ON DELETE CASCADE,
    author_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body            TEXT NOT NULL,
    upvotes         INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE attendance_records (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id       UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    student_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_date    DATE NOT NULL,
    status          attendance_status NOT NULL,
    note            VARCHAR(255),
    recorded_by     UUID REFERENCES users(id) ON DELETE SET NULL,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (course_id, student_id, session_date)
);

CREATE TABLE gamification_profiles (
    user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    total_xp            INT NOT NULL DEFAULT 0,
    current_level       INT NOT NULL DEFAULT 1,
    streak_days         INT NOT NULL DEFAULT 0,
    last_activity_date  DATE,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE badges (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code            VARCHAR(48) NOT NULL,
    name            VARCHAR(100) NOT NULL,
    criteria_json   JSONB NOT NULL,
    xp_bonus        INT NOT NULL DEFAULT 50,
    UNIQUE (tenant_id, code)
);

CREATE TABLE user_badges (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    badge_id        UUID NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
    awarded_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, badge_id)
);

-- ============================================================================
-- 5. ENGINE UJIAN CBT, PENGACAKAN KONSISTEN, AUTOSAVE & PROCTORING REAL-TIME
-- ============================================================================

CREATE TABLE exam_events (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    academic_period_id  UUID REFERENCES academic_periods(id) ON DELETE SET NULL,
    name                VARCHAR(160) NOT NULL, -- mis. "PSAS Genap 2026"
    starts_at           TIMESTAMPTZ NOT NULL,
    ends_at             TIMESTAMPTZ NOT NULL,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE exams (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    event_id                UUID REFERENCES exam_events(id) ON DELETE SET NULL,
    course_id               UUID REFERENCES courses(id) ON DELETE SET NULL,
    bank_id                 UUID NOT NULL REFERENCES question_banks(id) ON DELETE RESTRICT,
    creator_id              UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title                   VARCHAR(200) NOT NULL,
    target_grades           TEXT[] NOT NULL DEFAULT '{}',
    duration_minutes        INT NOT NULL CHECK (duration_minutes > 0),
    window_start_at         TIMESTAMPTZ NOT NULL,
    window_end_at           TIMESTAMPTZ NOT NULL,
    exam_token_hash         CHAR(64), -- constant-time verification via HMAC-SHA256
    token_rotates_every_min INT NOT NULL DEFAULT 15,
    question_count          INT NOT NULL CHECK (question_count > 0),
    shuffle_questions       BOOLEAN NOT NULL DEFAULT TRUE,
    shuffle_options         BOOLEAN NOT NULL DEFAULT TRUE,
    show_score_on_finish    BOOLEAN NOT NULL DEFAULT FALSE,
    allow_submit_before_min INT NOT NULL DEFAULT 5,
    max_violations          SMALLINT NOT NULL DEFAULT 3,
    is_published            BOOLEAN NOT NULL DEFAULT FALSE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE exam_sessions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    exam_id         UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    session_label   VARCHAR(64) NOT NULL, -- Sesi 1 (07:30 - 09:00)
    starts_at       TIMESTAMPTZ NOT NULL,
    ends_at         TIMESTAMPTZ NOT NULL,
    max_capacity    INT NOT NULL DEFAULT 500
);

-- Sesi pengerjaan per peserta dengan seeded shuffle & server-side timer otoritatif
CREATE TABLE exam_attempts (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    exam_id                 UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    exam_session_id         UUID REFERENCES exam_sessions(id) ON DELETE SET NULL,
    student_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    auth_session_id         UUID REFERENCES auth_sessions(id) ON DELETE SET NULL,

    status                  exam_attempt_status NOT NULL DEFAULT 'ready',
    shuffle_seed            BIGINT NOT NULL, -- deterministik agar urutan soal & opsi konsisten saat refresh
    question_order_json     JSONB NOT NULL,  -- [{"q_id":"uuid","opt_order":["A","C","B","D"]}]
    answered_count          INT NOT NULL DEFAULT 0,
    violation_count         SMALLINT NOT NULL DEFAULT 0,

    -- Server-Side Authoritative Timer
    started_at              TIMESTAMPTZ,
    server_deadline_at      TIMESTAMPTZ,
    extra_time_seconds      INT NOT NULL DEFAULT 0,
    last_heartbeat_at       TIMESTAMPTZ,
    finished_at             TIMESTAMPTZ,

    -- Enkripsi Nilai Tingkat Kolom (AES-256-GCM + Key Versioning untuk Rotasi Kunci)
    score_ciphertext        BYTEA,          -- Ciphertext nilai akhir + breakdown per domain
    score_nonce             BYTEA,          -- 12-byte random nonce per record
    score_auth_tag          BYTEA,          -- 16-byte GCM authentication tag
    encryption_key_ver      SMALLINT NOT NULL DEFAULT 1,
    score_hmac_sha256       CHAR(64),       -- Deteksi tampering integritas nilai
    needs_manual_grading    BOOLEAN NOT NULL DEFAULT FALSE,

    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exam_id, student_id)
);

CREATE INDEX idx_exam_attempts_live_proctor
    ON exam_attempts (tenant_id, exam_id, status, last_heartbeat_at DESC);

-- Autosave Jawaban (di-flush berkala dari Redis Write-Behind Buffer)
CREATE TABLE exam_answers (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    attempt_id          UUID NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
    question_id         UUID NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
    answer_payload      JSONB NOT NULL, -- Format mengikuti q_type
    is_flagged          BOOLEAN NOT NULL DEFAULT FALSE, -- Ragu-ragu
    client_seq          BIGINT NOT NULL DEFAULT 0,      -- Mencegah race condition / out-of-order overwrite
    auto_score          NUMERIC(6,2),
    manual_score        NUMERIC(6,2),
    graded_by           UUID REFERENCES users(id) ON DELETE SET NULL,
    saved_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (attempt_id, question_id)
);

CREATE INDEX idx_exam_answers_attempt ON exam_answers (attempt_id);

-- Log Aktivitas Anti-Curang & Proctoring Real-Time
CREATE TABLE proctoring_events (
    id                  BIGSERIAL PRIMARY KEY,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    attempt_id          UUID NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
    student_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_code          VARCHAR(48) NOT NULL, -- tab_switch, fullscreen_exit, split_screen, multi_touch_3, vm_detected, proctor_unlock
    severity            cheat_severity NOT NULL DEFAULT 'warning',
    metadata_json       JSONB NOT NULL DEFAULT '{}'::jsonb,
    client_timestamp    TIMESTAMPTZ,
    server_received_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_proctoring_events_attempt_time
    ON proctoring_events (tenant_id, attempt_id, server_received_at DESC);

-- ============================================================================
-- 6. ANALITIK PERFORMA, PUSH NOTIFICATION & LAYAR PUBLIK LEADERBOARD
-- ============================================================================

CREATE TABLE student_competency_metrics (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    student_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_code        VARCHAR(32) NOT NULL,
    competency_code     VARCHAR(48) NOT NULL,
    attempts_total      INT NOT NULL DEFAULT 0,
    correct_total       INT NOT NULL DEFAULT 0,
    mastery_pct         NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    avg_response_sec    NUMERIC(7,2) NOT NULL DEFAULT 0.00,
    last_evaluated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, student_id, subject_code, competency_code)
);

CREATE TABLE push_subscriptions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel         notification_channel NOT NULL DEFAULT 'web_push',
    endpoint_url    TEXT NOT NULL,
    p256dh_key      TEXT NOT NULL,
    auth_secret     TEXT NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, endpoint_url)
);

CREATE TABLE scheduled_notifications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    exam_id         UUID REFERENCES exams(id) ON DELETE CASCADE,
    target_user_id  UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = broadcast kelas/ujian
    title           VARCHAR(160) NOT NULL,
    body            TEXT NOT NULL,
    scheduled_for   TIMESTAMPTZ NOT NULL,
    sent_at         TIMESTAMPTZ,
    delivery_status VARCHAR(24) NOT NULL DEFAULT 'pending', -- pending | sent | failed
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_pending
    ON scheduled_notifications (scheduled_for) WHERE delivery_status = 'pending';

CREATE TABLE public_display_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    exam_id         UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    short_code      VARCHAR(16) NOT NULL UNIQUE,
    is_enabled      BOOLEAN NOT NULL DEFAULT TRUE,
    show_names      BOOLEAN NOT NULL DEFAULT TRUE,
    created_by      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    expires_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
