export interface RedisOffloadSpec {
  legacyTable: string;
  redisStructure: string;
  keyPattern: string;
  ttlPolicy: string;
  rationale: string;
}

export interface IndexPruningSpec {
  legacyTable: string;
  v2Table: string;
  beforeCount: number;
  afterCount: number;
  removedRedundancies: string;
  writeGain: string;
}

export interface EtlMappingStep {
  step: string;
  sourceTables: string;
  targetTables: string;
  transformationRule: string;
  zeroDowntimeNote: string;
}

export interface StepByStepModule {
  order: string;
  code: string;
  title: string;
  stack: string;
  dependsOn: string;
  scope: string[];
  promptCommand: string;
}

export const REDIS_OFFLOAD_SPECS: RedisOffloadSpec[] = [
  {
    legacyTable: 'cbt_waiting_room_queue',
    redisStructure: 'Sorted Set (ZSET) + Hash + Token Bucket',
    keyPattern: 'axon:wr:q:{tenant}:{exam_id} · axon:wr:ticket:{ticket_code}',
    ttlPolicy: 'TTL 30 detik (last_ping) / 2 jam post-admit',
    rationale: 'Menghilangkan ribuan UPDATE last_ping/detik di SQL saat pembukaan gerbang ujian. Rate admission (waiting_room_rate) dieksekusi atomik via Redis Lua script.'
  },
  {
    legacyTable: 'cbt_online_sessions',
    redisStructure: 'Sorted Set (ZSET skor = unix timestamp)',
    keyPattern: 'axon:online:{tenant}:{role}',
    ttlPolicy: 'Sliding prune ZREMRANGEBYSCORE < now - 90s',
    rationale: 'Menghitung total siswa/guru online secara O(log N) tanpa memicu table write contention di PostgreSQL.'
  },
  {
    legacyTable: 'cache',
    redisStructure: 'String / Hash (Brotli payload)',
    keyPattern: 'axon:cache:{tenant}:{namespace}:{key}',
    ttlPolicy: 'TTL dinamis (60s–3600s)',
    rationale: 'Menyimpan Single-Payload Exam Package (tanpa kunci jawaban) dan snapshot Live TV Display agar ribuan pembacaan tidak menyentuh disk DB.'
  },
  {
    legacyTable: 'cache_locks',
    redisStructure: 'Distributed Lock (SET NX PX)',
    keyPattern: 'axon:lock:{tenant}:{resource_id}',
    ttlPolicy: 'Auto-expire 5s–30s dengan owner token',
    rationale: 'Mencegah double-submit ujian, mencegah recalculate ganda, dan mengeksekusi auto-finalize lintas node Go secara atomik.'
  },
  {
    legacyTable: 'sessions',
    redisStructure: 'JWT RS256 Stateless + Redis Refresh Whitelist',
    keyPattern: 'axon:auth:rt:{family_id} · axon:auth:revoked:{jti}',
    ttlPolicy: 'Access 15m · Refresh 7d (rotation)',
    rationale: 'Menghilangkan 100% session file/DB locking (session_write_close issue di PHP lama) serta mendukung deteksi refresh token reuse.'
  },
  {
    legacyTable: 'Autosave & Heartbeat Buffer (Baru)',
    redisStructure: 'Hash + Dirty Set (Write-Behind)',
    keyPattern: 'axon:buf:ans:{participant_id} · axon:buf:dirty_participants',
    ttlPolicy: 'Flush tiap 5 detik oleh Go Worker -> PG',
    rationale: 'Menyerap lonjakan 10.000+ autosave & heartbeat/detik di RAM Redis sebelum melakukan bulk UPSERT ke exam_answers & exam_participants.'
  }
];

export const INDEX_PRUNING_SPECS: IndexPruningSpec[] = [
  {
    legacyTable: 'cbt_exam_participants',
    v2Table: 'exam_participants',
    beforeCount: 13,
    afterCount: 3,
    removedRedundancies: 'Menghapus 10 indeks tumpang tindih (status, idx_part_student, idx_exam_student_status, idx_ep_heartbeat, idx_ep_exam_status_id, dll.).',
    writeGain: '-75% write amplification saat heartbeat & update skor'
  },
  {
    legacyTable: 'cbt_student_answers',
    v2Table: 'exam_answers',
    beforeCount: 6,
    afterCount: 2,
    removedRedundancies: 'Menghapus prefix index jawaban_simpan(10), idx_ans_part_ragu, idx_ans_part_graded, idx_ans_part_quest_ragu yang duplikat dengan PK (participant_id, question_id).',
    writeGain: 'Bulk UPSERT 3x lebih cepat saat Redis flush'
  },
  {
    legacyTable: 'cbt_device_locks',
    v2Table: 'device_locks',
    beforeCount: 5,
    afterCount: 2,
    removedRedundancies: 'Menghapus idx_device_student, idx_device_created, idx_device_created_student; diganti partial index aktif.',
    writeGain: 'Login serentak bebas lock contention'
  },
  {
    legacyTable: 'cbt_cheat_logs',
    v2Table: 'cheat_logs',
    beforeCount: 4,
    afterCount: 2,
    removedRedundancies: 'Menghapus 2 indeks komposit duplikat; fokus pada (tenant_id, exam_id, waktu_kejadian DESC) & (exam_id, student_user_id).',
    writeGain: 'Append log pelanggaran real-time lebih ringan'
  },
  {
    legacyTable: 'cbt_exam_questions',
    v2Table: 'exam_questions',
    beforeCount: 5,
    afterCount: 2,
    removedRedundancies: 'Menghapus duplikasi identik idx_eq_exam_quest & uq_exam_question; memakai PK komposit + order index.',
    writeGain: 'Hemat ~40% ruang indeks'
  }
];

export const ETL_MAPPING_STEPS: EtlMappingStep[] = [
  {
    step: '01',
    sourceTables: 'cbt_settings',
    targetTables: 'tenants + settings + roles',
    transformationRule: 'Buat tenant default ("default-school"), salin profil sekolah + waiting_room_rate/timeout, dan seed 5 role RBAC (superadmin, admin, proktor, guru, siswa).',
    zeroDowntimeNote: 'Idempoten via ON CONFLICT (slug) DO UPDATE.'
  },
  {
    step: '02',
    sourceTables: 'cbt_tahun_ajaran, cbt_classes, cbt_subjects, cbt_sesi, cbt_events',
    targetTables: 'tahun_ajaran, classes, subjects, sesi, events',
    transformationRule: 'Simpan legacy_id (BIGINT MySQL) di tiap tabel V2 untuk referensi foreign key deterministik saat memetakan relasi ke UUID.',
    zeroDowntimeNote: 'Semua enum MySQL (ganjil/genap, psas/tryout) kompatibel langsung.'
  },
  {
    step: '03',
    sourceTables: 'cbt_admins + cbt_teachers + cbt_students',
    targetTables: 'users + user_roles + admin_profiles + teacher_profiles + student_profiles',
    transformationRule: 'Gabungkan 3 tabel ke users dengan legacy_source_table + legacy_source_id. Normalisasi prefix bcrypt PHP ($2y$ -> $2a$) agar Go bcrypt memverifikasi password lama tanpa reset. Resolusi bentrok username antar-tabel via prefix guru_/siswa_.',
    zeroDowntimeNote: 'Siswa, guru, dan admin bisa langsung login memakai password lama.'
  },
  {
    step: '04',
    sourceTables: 'cbt_riwayat_kelas',
    targetTables: 'riwayat_kelas',
    transformationRule: 'Remap student_id -> users.id, class_id -> classes.id, dan tahun_ajaran_id -> tahun_ajaran.id melalui join legacy_id.',
    zeroDowntimeNote: 'Riwayat kenaikan kelas & alumni 100% utuh.'
  },
  {
    step: '05',
    sourceTables: 'cbt_bank_soal + cbt_questions + cbt_question_options',
    targetTables: 'question_banks + questions (JSONB)',
    transformationRule: 'Agregasi baris cbt_question_options menjadi content_json (tanpa is_correct) dan answer_key_json (khusus server) sesuai 6 tipe AKM (pg, pg_kompleks, benar_salah, menjodohkan, isian, essay).',
    zeroDowntimeNote: 'Kunci jawaban otomatis terisolasi; siap ditambah 5 tipe soal modern.'
  },
  {
    step: '06',
    sourceTables: 'cbt_exams, cbt_exam_participants, cbt_student_answers, cbt_display_tokens, cbt_device_locks, cbt_cheat_logs',
    targetTables: 'exams, exam_participants, exam_answers, display_tokens, device_locks, cheat_logs',
    transformationRule: 'Remap ID ke UUID, konversi skor_akhir historis menjadi ciphertext AES-256-GCM via Go ETL worker, dan migrasikan config_json Live TV Display.',
    zeroDowntimeNote: 'Verifikasi baris (row-count & checksum) sebelum cutover DNS.'
  }
];

export const STEP_BY_STEP_MODULES: StepByStepModule[] = [
  {
    order: 'Modul 1',
    code: 'go-core-db',
    title: 'Core Backend Go 1.23 + Skema V2 PostgreSQL + Auth JWT & Crypto AES-256-GCM',
    stack: 'Go 1.23 · Fiber v3 · pgx/v5 · Redis · Argon2id/Bcrypt · AES-256-GCM',
    dependsOn: 'Tahap 1 (Blueprint & SQL V2 selesai)',
    scope: [
      'Scaffolding Clean Architecture Go (`cmd/api`, `cmd/worker`, `cmd/migrate`) + Docker Compose (PostgreSQL 16, PgBouncer, Redis 7).',
      'Unified Auth (JWT RS256 + Refresh Rotation + bcrypt $2y$ compat) + RBAC 5 Role + Device Lock & Fingerprinting.',
      'Layanan Enkripsi Skor AES-256-GCM + HKDF + HMAC-SHA256 + Go ETL CLI migrasi dari `db_axon`.'
    ],
    promptCommand: 'Bangun Modul 1: Core Backend Go 1.23 + Migrasi V2 + Unified Auth JWT/Device Lock + Crypto AES-256-GCM'
  },
  {
    order: 'Modul 2',
    code: 'exam-engine-waiting-room',
    title: 'Waiting Room Redis + Exam Engine (11 Tipe Soal JSONB) + Redis Autosave Worker',
    stack: 'Go Lua Scripts · Redis Write-Behind · Auto-Grader · Seeded Shuffle',
    dependsOn: 'Modul 1',
    scope: [
      'Redis Waiting Room Gate (`waiting_room_rate`, `waiting_room_timeout`, ticket admission) pengganti `cbt_waiting_room_queue`.',
      'Endpoint Start (Single-Payload + distribusi tipe/kesulitan), Batch Sync via Redis Buffer + 5s Flusher Worker, Heartbeat, dan Submit.',
      'Auto-Grader 11 tipe soal (6 AKM + Ordering, Hotspot, Audio, LaTeX, Code Runner).'
    ],
    promptCommand: 'Bangun Modul 2: Waiting Room Redis + Exam Engine 11 Tipe Soal + Autosave Worker Go'
  },
  {
    order: 'Modul 3',
    code: 'vue3-exam-runner',
    title: 'Exam Runner Vue 3 (PWA Offline-First + 11 Question Renderers + Anti-Cheat)',
    stack: 'Vue 3.5 · Composition API · Pinia · IndexedDB (Dexie) · Tailwind · KaTeX',
    dependsOn: 'Modul 2',
    scope: [
      'Alur Waiting Room -> Konfirmasi Token -> Ruang Ujian 0ms Navigasi dengan antrean sync IndexedDB & anti zombie-retry.',
      '11 komponen renderer soal responsif HP (auto drop-up menjodohkan, pinch-to-zoom hotspot, perekam audio, LaTeX & code editor).',
      'Anti-Cheat Client Guard (fullscreen, focus polling, split-screen, watermark identitas, 3-strike auto-block).'
    ],
    promptCommand: 'Bangun Modul 3: Exam Runner Vue 3 PWA Offline-First + 11 Tipe Soal + Anti-Cheat'
  },
  {
    order: 'Modul 4',
    code: 'ws-proctoring-live-tv',
    title: 'WebSocket Real-Time Proctoring + Live TV Display (`display_tokens`) + React 19 Admin Portal',
    stack: 'Go WebSocket + Redis Pub/Sub · React 19 · TanStack Query · Export PDF/Excel',
    dependsOn: 'Modul 2',
    scope: [
      'WebSocket Hub real-time proctoring: pantau ribuan peserta, log pelanggaran, Device Lock warning, Lock/Unlock/Extra Time/Force Finish.',
      'Bank Soal Authoring Studio (11 tipe + import Word/Excel), koreksi esai rubrik, Recalculate batch, dan analitik performa kompetensi.',
      'Halaman Proyektor Live TV Leaderboard berbasis `display_tokens` (`?c=short_code`).'
    ],
    promptCommand: 'Bangun Modul 4: WebSocket Proctoring + Live TV Display + Dashboard Admin/Guru React 19'
  },
  {
    order: 'Modul 5',
    code: 'modern-lms-push',
    title: 'Modern LMS (Kursus, Lessons, Tugas, Forum, Gamifikasi XP) + Web Push Reminders',
    stack: 'Go LMS Module · VAPID Web Push Worker · React 19 LMS Portal',
    dependsOn: 'Modul 1 & Modul 4',
    scope: [
      'Manajemen Kursus, Modul & Lessons (Video, PDF, Interaktif, Kuis Latihan tertaut Exam Engine), Penugasan, dan Forum Diskusi.',
      'Pelacakan `learning_progress`, `xp_logs`, `badges`, dan papan peringkat pembelajaran.',
      'Worker notifikasi Web Push otomatis untuk pengingat jadwal ujian & rilis nilai.'
    ],
    promptCommand: 'Bangun Modul 5: Modern LMS + Gamifikasi XP/Badge + Web Push Notification Worker'
  }
];
