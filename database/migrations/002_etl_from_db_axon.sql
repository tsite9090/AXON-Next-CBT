-- ============================================================================
-- SKRIP ETL MIGRASI DATA: MySQL `db_axon` (staging schema `legacy_axon`) -> V2
-- File: database/migrations/002_etl_from_db_axon.sql
--
-- Prasyarat Eksekusi:
--   1. Muat dump MySQL `db_axon` ke schema sementara `legacy_axon` di PostgreSQL
--      menggunakan `pgloader mysql://... postgresql://...` atau Go ETL CLI.
--   2. Jalankan skrip ini secara idempoten (ON CONFLICT DO NOTHING / DO UPDATE).
--   3. Hash bcrypt PHP `$2y$` otomatis dinormalisasi ke `$2a$` agar valid
--      langsung oleh `golang.org/x/crypto/bcrypt` tanpa siswa reset password!
-- ============================================================================

BEGIN;

-- STEP 1: Buat Tenant Default & Migrasi `cbt_settings` -> `tenants` + `settings`
WITH default_tenant AS (
    INSERT INTO tenants (slug, name, type)
    SELECT
        'default-school',
        COALESCE(NULLIF(TRIM(nama_sekolah), ''), 'Sekolah Utama AXON'),
        'school'
    FROM legacy_axon.cbt_settings
    ORDER BY id ASC
    LIMIT 1
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id
)
INSERT INTO settings (
    tenant_id, nama_sekolah, jenjang_sekolah, kepala_sekolah, nip_kepala,
    alamat_sekolah, logo, email_sekolah, judul_kartu, kota, tgl_cetak,
    waiting_room_enabled, waiting_room_rate, waiting_room_timeout
)
SELECT
    dt.id,
    s.nama_sekolah, s.jenjang_sekolah, s.kepala_sekolah, s.nip_kepala,
    s.alamat_sekolah, s.logo, s.email_sekolah, s.judul_kartu, s.kota, s.tgl_cetak,
    (s.waiting_room_enabled = 1), s.waiting_room_rate, s.waiting_room_timeout
FROM legacy_axon.cbt_settings s
CROSS JOIN default_tenant dt
ORDER BY s.id ASC
LIMIT 1
ON CONFLICT (tenant_id) DO NOTHING;

-- STEP 2: Seed 5 Role RBAC Standar per Tenant
INSERT INTO roles (tenant_id, code, name, permissions)
SELECT t.id, r.code::user_role_code, r.name, r.perms::jsonb
FROM tenants t
CROSS JOIN (VALUES
    ('superadmin', 'Super Administrator', '["*"]'),
    ('admin',      'Administrator',       '["tenant:manage","exam:*","lms:*","grade:decrypt"]'),
    ('proktor',    'Proktor Ujian',       '["exam:proctor","device:reset","display:manage"]'),
    ('guru',       'Guru / Instruktur',   '["bank:*","exam:manage","lms:teach","grade:decrypt"]'),
    ('siswa',      'Siswa / Peserta',     '["exam:take","lms:learn"]')
) AS r(code, name, perms)
WHERE t.slug = 'default-school'
ON CONFLICT (tenant_id, code) DO NOTHING;

-- STEP 3: Migrasi Master Akademik (tahun_ajaran, classes, subjects, sesi, events)
INSERT INTO tahun_ajaran (tenant_id, legacy_id, tahun, semester, is_aktif)
SELECT t.id, ta.id, ta.tahun, ta.semester::semester_type, (ta.is_aktif = 1)
FROM legacy_axon.cbt_tahun_ajaran ta
JOIN tenants t ON t.slug = 'default-school'
ON CONFLICT (tenant_id, tahun, semester) DO NOTHING;

INSERT INTO classes (tenant_id, legacy_id, nama_kelas, jenjang, is_aktif)
SELECT t.id, c.id, c.nama_kelas, c.jenjang, (c.is_aktif = 1)
FROM legacy_axon.cbt_classes c
JOIN tenants t ON t.slug = 'default-school'
ON CONFLICT (tenant_id, nama_kelas) DO NOTHING;

INSERT INTO subjects (tenant_id, legacy_id, kode_mapel, nama_mapel, is_aktif)
SELECT t.id, s.id, s.kode_mapel, s.nama_mapel, (s.is_aktif = 1)
FROM legacy_axon.cbt_subjects s
JOIN tenants t ON t.slug = 'default-school'
ON CONFLICT (tenant_id, kode_mapel) DO NOTHING;

INSERT INTO sesi (tenant_id, legacy_id, nomor_sesi, nama_sesi, jam_mulai, jam_selesai, is_aktif)
SELECT
    t.id, s.id, ROW_NUMBER() OVER (ORDER BY s.id),
    s.nama_sesi, s.jam_mulai, s.jam_selesai, (s.is_aktif = 1)
FROM legacy_axon.cbt_sesi s
JOIN tenants t ON t.slug = 'default-school'
ON CONFLICT (tenant_id, nomor_sesi) DO NOTHING;

INSERT INTO events (tenant_id, legacy_id, kode_event, nama_event, jenis, tahun_ajaran_label, semester, is_active, keterangan)
SELECT
    t.id, e.id, e.kode_event, e.nama_event, e.jenis::event_kind,
    e.tahun_ajaran, e.semester::semester_type, (e.is_active = 1), e.keterangan
FROM legacy_axon.cbt_events e
JOIN tenants t ON t.slug = 'default-school'
ON CONFLICT (tenant_id, kode_event) DO NOTHING;

-- STEP 4: Unified Users — Gabungkan cbt_admins, cbt_teachers, cbt_students
-- 4a. Admins & Proktors
INSERT INTO users (tenant_id, username, email, nama_lengkap, password_hash, is_aktif, legacy_source_table, legacy_source_id)
SELECT
    t.id, a.username, a.email, a.nama_lengkap,
    REGEXP_REPLACE(a.password, '^\$2y\$', '$2a$'),
    TRUE, 'cbt_admins', a.id
FROM legacy_axon.cbt_admins a
JOIN tenants t ON t.slug = 'default-school'
ON CONFLICT (tenant_id, legacy_source_table, legacy_source_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
JOIN legacy_axon.cbt_admins a ON u.legacy_source_table = 'cbt_admins' AND u.legacy_source_id = a.id
JOIN roles r ON r.tenant_id = u.tenant_id AND r.code::text = a.role
ON CONFLICT DO NOTHING;

INSERT INTO admin_profiles (user_id, tenant_id)
SELECT u.id, u.tenant_id FROM users u WHERE u.legacy_source_table = 'cbt_admins'
ON CONFLICT DO NOTHING;

-- 4b. Teachers (resolusi bentrok username otomatis jika bentrok dengan admin)
INSERT INTO users (tenant_id, username, nama_lengkap, password_hash, is_aktif, legacy_source_table, legacy_source_id)
SELECT
    t.id,
    CASE WHEN EXISTS (SELECT 1 FROM users u2 WHERE u2.tenant_id = t.id AND u2.username = g.username)
         THEN 'guru_' || g.username ELSE g.username END,
    g.nama_lengkap,
    REGEXP_REPLACE(g.password, '^\$2y\$', '$2a$'),
    (g.is_aktif = 1), 'cbt_teachers', g.id
FROM legacy_axon.cbt_teachers g
JOIN tenants t ON t.slug = 'default-school'
ON CONFLICT (tenant_id, legacy_source_table, legacy_source_id) DO NOTHING;

INSERT INTO teacher_profiles (user_id, tenant_id, nip)
SELECT u.id, u.tenant_id, NULLIF(TRIM(g.nip), '')
FROM users u
JOIN legacy_axon.cbt_teachers g ON u.legacy_source_table = 'cbt_teachers' AND u.legacy_source_id = g.id
ON CONFLICT DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
JOIN roles r ON r.tenant_id = u.tenant_id AND r.code = 'guru'
WHERE u.legacy_source_table = 'cbt_teachers'
ON CONFLICT DO NOTHING;

-- 4c. Students + student_profiles + riwayat_kelas
INSERT INTO users (tenant_id, username, nama_lengkap, password_hash, foto_url, is_aktif, legacy_source_table, legacy_source_id)
SELECT
    t.id,
    CASE WHEN EXISTS (SELECT 1 FROM users u2 WHERE u2.tenant_id = t.id AND u2.username = s.username)
         THEN 'siswa_' || s.username ELSE s.username END,
    s.nama_lengkap,
    REGEXP_REPLACE(s.password, '^\$2y\$', '$2a$'),
    s.foto, (s.is_aktif = 1), 'cbt_students', s.id
FROM legacy_axon.cbt_students s
JOIN tenants t ON t.slug = 'default-school'
ON CONFLICT (tenant_id, legacy_source_table, legacy_source_id) DO NOTHING;

INSERT INTO student_profiles (user_id, tenant_id, nisn, kartu, class_id, tahun_ajaran_id, sesi_nomor, agama, status)
SELECT
    u.id, u.tenant_id, s.nisn, s.kartu,
    c.id, ta.id, s.sesi, s.agama, s.status::student_status
FROM users u
JOIN legacy_axon.cbt_students s ON u.legacy_source_table = 'cbt_students' AND u.legacy_source_id = s.id
LEFT JOIN classes c ON c.tenant_id = u.tenant_id AND c.legacy_id = s.class_id
LEFT JOIN tahun_ajaran ta ON ta.tenant_id = u.tenant_id AND ta.legacy_id = s.tahun_ajaran_id
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
JOIN roles r ON r.tenant_id = u.tenant_id AND r.code = 'siswa'
WHERE u.legacy_source_table = 'cbt_students'
ON CONFLICT DO NOTHING;

INSERT INTO riwayat_kelas (tenant_id, student_user_id, class_id, tahun_ajaran_id)
SELECT u.tenant_id, u.id, c.id, ta.id
FROM legacy_axon.cbt_riwayat_kelas rk
JOIN users u ON u.legacy_source_table = 'cbt_students' AND u.legacy_source_id = rk.student_id
JOIN classes c ON c.tenant_id = u.tenant_id AND c.legacy_id = rk.class_id
JOIN tahun_ajaran ta ON ta.tenant_id = u.tenant_id AND ta.legacy_id = rk.tahun_ajaran_id
ON CONFLICT DO NOTHING;

-- STEP 5: Migrasi Bank Soal & Transformasi 6 Tipe Soal AKM -> JSONB V2
INSERT INTO question_banks (tenant_id, legacy_id, kode_bank_soal, nama_bank_soal, subject_id, event_id, jenjang, teacher_user_id, is_aktif)
SELECT
    t.id, b.id, b.kode_bank_soal, b.nama_bank_soal,
    sub.id, ev.id, b.jenjang, tu.id, (b.status = 'aktif')
FROM legacy_axon.cbt_bank_soal b
JOIN tenants t ON t.slug = 'default-school'
JOIN subjects sub ON sub.tenant_id = t.id AND sub.legacy_id = b.subject_id
JOIN users tu ON tu.tenant_id = t.id AND tu.legacy_source_table = 'cbt_teachers' AND tu.legacy_source_id = b.teacher_id
LEFT JOIN events ev ON ev.tenant_id = t.id AND ev.legacy_id = b.event_id
ON CONFLICT (tenant_id, kode_bank_soal) DO NOTHING;

-- Agregasi `cbt_questions` + `cbt_question_options` menjadi JSONB terstruktur
INSERT INTO questions (
    tenant_id, bank_soal_id, legacy_id, tipe, konten_soal, media_files,
    tingkat_kesulitan, acak_opsi, bobot_skor, content_json, answer_key_json, scoring_rule_json
)
SELECT
    qb.tenant_id,
    qb.id,
    q.id,
    q.tipe::question_type,
    q.konten_soal,
    COALESCE(NULLIF(q.media_files, '')::jsonb, '[]'::jsonb),
    q.tingkat_kesulitan::difficulty_level,
    (q.acak_opsi = 1),
    q.bobot_skor,
    -- content_json (TANPA is_correct!)
    CASE
        WHEN q.tipe IN ('pg', 'pg_kompleks') THEN jsonb_build_object(
            'options', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('id', o.id::text, 'html', o.label) ORDER BY o.id)
                FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id
            ), '[]'::jsonb)
        )
        WHEN q.tipe = 'benar_salah' THEN jsonb_build_object(
            'statements', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('id', o.id::text, 'text', o.label) ORDER BY o.id)
                FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id
            ), '[]'::jsonb)
        )
        WHEN q.tipe = 'menjodohkan' THEN jsonb_build_object(
            'left_items', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('id', o.id::text, 'html', o.label) ORDER BY o.id)
                FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id
            ), '[]'::jsonb),
            'right_items', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('id', 'T_' || o.id::text, 'html', o.value_target) ORDER BY o.id)
                FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id AND o.value_target IS NOT NULL
            ), '[]'::jsonb)
        )
        ELSE jsonb_build_object('input_mode', q.tipe)
    END,
    -- answer_key_json (TERISOLASI DI SERVER)
    CASE
        WHEN q.tipe = 'pg' THEN jsonb_build_object(
            'correct_option_id', (SELECT o.id::text FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id AND o.is_correct = 1 LIMIT 1)
        )
        WHEN q.tipe = 'pg_kompleks' THEN jsonb_build_object(
            'correct_option_ids', COALESCE((
                SELECT jsonb_agg(o.id::text ORDER BY o.id)
                FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id AND o.is_correct = 1
            ), '[]'::jsonb)
        )
        WHEN q.tipe = 'benar_salah' THEN jsonb_build_object(
            'mapping', COALESCE((
                SELECT jsonb_object_agg(o.id::text, (o.is_correct = 1))
                FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id
            ), '{}'::jsonb)
        )
        WHEN q.tipe = 'menjodohkan' THEN jsonb_build_object(
            'pairs', COALESCE((
                SELECT jsonb_object_agg(o.id::text, 'T_' || o.id::text)
                FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id
            ), '{}'::jsonb)
        )
        WHEN q.tipe = 'isian' THEN jsonb_build_object(
            'accepted_answers', COALESCE((
                SELECT jsonb_agg(o.label)
                FROM legacy_axon.cbt_question_options o WHERE o.question_id = q.id AND o.is_correct = 1
            ), '[]'::jsonb),
            'max_levenshtein_distance', 1
        )
        ELSE jsonb_build_object('rubric_criteria', '[]'::jsonb, 'ai_assisted_grading', true)
    END,
    jsonb_build_object('mode', CASE WHEN q.tipe = 'essay' THEN 'manual_rubric' ELSE 'auto' END, 'max_points', q.bobot_skor)
FROM legacy_axon.cbt_questions q
JOIN question_banks qb ON qb.legacy_id = q.bank_soal_id;

COMMIT;
