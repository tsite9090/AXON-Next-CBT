export interface MonorepoNode {
  id: string;
  path: string;
  name: string;
  kind: 'folder' | 'file';
  stack: string;
  summary: string;
  details: string[];
  children?: MonorepoNode[];
}

export interface ConcurrencyLayer {
  id: string;
  step: string;
  title: string;
  mechanism: string;
  benefit: string;
  metric: string;
}

export interface TableSpec {
  name: string;
  domain: 'tenant-auth' | 'question-bank' | 'lms' | 'exam-proctor' | 'analytics-notify';
  domainLabel: string;
  purpose: string;
  keyColumns: string[];
  indexesOrConstraints: string;
}

export interface JsonbQuestionTypeSpec {
  id: string;
  index: string;
  enumCode: string;
  label: string;
  category: string;
  gradingMode: string;
  description: string;
  contentJson: Record<string, unknown>;
  answerKeyJson: Record<string, unknown>;
  scoringRuleJson: Record<string, unknown>;
}

export interface ApiEndpointSpec {
  id: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'WS';
  path: string;
  domain: 'auth' | 'exam' | 'proctoring' | 'lms' | 'analytics';
  domainLabel: string;
  auth: string;
  summary: string;
  notes: string;
  requestPayload?: Record<string, unknown>;
  responsePayload: Record<string, unknown>;
}

export interface SecurityPillar {
  id: string;
  title: string;
  mechanism: string;
  enforcement: string;
  protectionTarget: string;
}

export interface RoadmapPhase {
  phase: string;
  duration: string;
  title: string;
  focus: string;
  deliverables: string[];
  exitCriteria: string;
}

export interface StarterModuleOption {
  id: string;
  title: string;
  stack: string;
  description: string;
  promptTemplate: string;
}

export const MONOREPO_TREE: MonorepoNode[] = [
  {
    id: 'backend',
    path: 'backend/',
    name: 'backend (Go 1.23+ Modular Monolith)',
    kind: 'folder',
    stack: 'Go 1.23 · Fiber v3 · pgx/v5 · Redis · WebSocket',
    summary: 'Backend berkinerja tinggi berbasis Clean Architecture dengan pemisahan domain ketat yang siap dipecah menjadi microservices.',
    details: [
      'Menangani 10.000+ koneksi simultan menggunakan goroutine ringan dan connection pool PgBouncer/pgxpool.',
      'Setiap modul domain (auth, exam, lms, proctor, analytics) terisolasi via interface repository sehingga bebas circular dependency.',
      'Dilengkapi worker terpisah untuk flushing Redis write-behind, auto-grading asinkron, dan pengiriman Web Push.'
    ],
    children: [
      {
        id: 'backend-cmd',
        path: 'backend/cmd/',
        name: 'cmd/ (api, worker, migrate)',
        kind: 'folder',
        stack: 'Go Entrypoints',
        summary: 'Entrypoint biner terpisah untuk HTTP/WS Server, Background Worker, dan CLI Migrasi.',
        details: [
          'cmd/api/main.go — Menjalankan Fiber HTTP server + WebSocket Upgrade + graceful shutdown.',
          'cmd/worker/main.go — Menjalankan Redis Write-Behind Flusher (batch 5 detik), Auto-Submitter, dan Push Scheduler.',
          'cmd/migrate/main.go — Eksekusi migrasi SQL terversi menggunakan goose/golang-migrate.'
        ]
      },
      {
        id: 'backend-auth',
        path: 'backend/internal/auth/',
        name: 'internal/auth (JWT, RBAC & Device Lock)',
        kind: 'folder',
        stack: 'RS256 JWT · Argon2id · Redis Blacklist',
        summary: 'Autentikasi multi-tenant, rotasi refresh token, dan penguncian 1 perangkat aktif.',
        details: [
          'Access Token berumur pendek (15 menit) + Refresh Token Rotation dengan token_family_id untuk deteksi reuse.',
          'Verifikasi Device Fingerprint (UA + Screen + Timezone) + cookie HttpOnly 32-byte untuk Device Lock ujian.',
          'Middleware tenant_id isolation & permission RBAC (Superadmin, Admin, Guru, Proktor, Siswa).'
        ]
      },
      {
        id: 'backend-exam',
        path: 'backend/internal/exam/',
        name: 'internal/exam (Exam Engine & Auto-Grading)',
        kind: 'folder',
        stack: 'JSONB · Seeded Shuffle · Redis Buffer',
        summary: 'Siklus inti ujian: Start, Single-Payload Package, Autosave Buffer, Server Timer, dan Penilaian Otomatis 10+ tipe soal.',
        details: [
          'Seeded PRNG per peserta menjamin urutan soal & opsi identik saat browser di-refresh atau ganti jaringan.',
          'Isolasi total answer_key_json di server: payload soal siswa tidak pernah mengandung kunci jawaban.',
          'Engine penilaian mendukung partial credit PG Kompleks, Levenshtein tolerance Isian Singkat, evaluasi LaTeX, dan sandbox Code Runner.'
        ]
      },
      {
        id: 'backend-proctor',
        path: 'backend/internal/proctor/',
        name: 'internal/proctor (WebSocket Hub & Anti-Cheat)',
        kind: 'folder',
        stack: 'Fiber WebSocket · Redis Pub/Sub',
        summary: 'Pengawasan ujian real-time lintas node dengan distribusi status via Redis Pub/Sub.',
        details: [
          'Room terisolasi per tenant_id + exam_id sehingga proktor hanya menerima telemetri kelas/ujiannya.',
          'Menangani event tab_switch, fullscreen_exit, split_screen, multi_touch_3, serta perintah paksa Lock, Unlock, Extra Time, dan Force Submit.',
          'Auto-block otomatis setelah ambang batas 3x pelanggaran kritis tercatat di proctoring_events.'
        ]
      },
      {
        id: 'backend-lms',
        path: 'backend/internal/lms/',
        name: 'internal/lms (Modern LMS & Gamifikasi)',
        kind: 'folder',
        stack: 'PostgreSQL · S3/MinIO Signed URL',
        summary: 'Manajemen kursus, modul materi (Video/PDF/Interaktif), penugasan, forum diskusi, absensi, dan XP/Badge.',
        details: [
          'Tracking progres belajar per materi dengan update persentase otomatis ke course_enrollments.',
          'Penugasan mendukung rubrik JSONB dan enkripsi nilai tugas AES-256-GCM.',
          'Gamifikasi otomatis memberikan XP dan badge saat siswa menyelesaikan modul atau mempertahankan streak.'
        ]
      },
      {
        id: 'backend-crypto',
        path: 'backend/internal/crypto/',
        name: 'internal/crypto (Enkripsi Nilai AES-256-GCM)',
        kind: 'folder',
        stack: 'AES-256-GCM · HKDF · HMAC-SHA256',
        summary: 'Enkripsi tingkat kolom untuk menjaga kerahasiaan nilai siswa di PostgreSQL.',
        details: [
          'Master key (KEK) disimpan di KMS/Secret Manager; DEK per tenant diturunkan via HKDF-SHA256.',
          'Setiap record nilai memakai nonce acak 12-byte unik + auth_tag 16-byte + score_hmac_sha256 untuk deteksi manipulasi DB.',
          'Hanya role berizin grade:decrypt (Guru pengampu, Admin, atau siswa pemilik jika rilis nilai aktif) yang dapat mendekripsi.'
        ]
      }
    ]
  },
  {
    id: 'exam-runner-vue',
    path: 'apps/exam-runner-vue/',
    name: 'apps/exam-runner-vue (Vue 3 Exam Runner)',
    kind: 'folder',
    stack: 'Vue 3.5 · Pinia · Tailwind CSS · IndexedDB · Workbox PWA',
    summary: 'Aplikasi khusus peserta ujian yang sangat ringan (<120KB gzip), navigasi soal 0ms, dan tahan putus koneksi.',
    details: [
      'Single-Payload Exam Package: seluruh soal diunduh sekali saat Start ke Pinia + IndexedDB sehingga pindah nomor berjalan 0ms.',
      'Offline-First Sync Queue: jawaban disimpan lokal terlebih dahulu, lalu di-batch sync dengan debounce 1500ms dan jittered retry.',
      'Anti-Cheat Client Guard: Fullscreen monitor, focus polling 1s, split-screen guard, watermark identitas siswa, dan blokir copy/cut/paste.'
    ],
    children: [
      {
        id: 'vue-stores',
        path: 'apps/exam-runner-vue/src/stores/',
        name: 'src/stores/ (examStore, syncQueueStore, proctorStore)',
        kind: 'folder',
        stack: 'Pinia + IndexedDB (Dexie)',
        summary: 'State management terisolasi per siswa dengan pembersihan total saat pindah mapel (anti zombie retry).',
        details: [
          'Menyimpan monotonic client_seq agar jawaban lama dari jaringan lambat tidak menimpa jawaban terbaru.',
          'Auto-pause timer lokal saat offline lalu sinkronisasi ulang terhadap server_deadline_at saat reconnect.'
        ]
      },
      {
        id: 'vue-renderers',
        path: 'apps/exam-runner-vue/src/components/questions/',
        name: 'src/components/questions/ (10+ Question Renderers)',
        kind: 'folder',
        stack: 'KaTeX · RTL Arab/Jawa · Touch Drag-Drop',
        summary: 'Komponen modular untuk 10+ tipe soal AKM & modern termasuk Hotspot Gambar, Audio Recorder, LaTeX, dan Code Editor ringan.',
        details: [
          'Mendukung swipe antar-nomor, pinch-to-zoom gambar soal, dan auto drop-up dropdown menjodohkan di layar HP.',
          'Pembersihan otomatis seluruh listener & timer lewat cleanupUjianView() saat ujian selesai.'
        ]
      }
    ]
  },
  {
    id: 'portal-react',
    path: 'apps/portal-react/',
    name: 'apps/portal-react (React 19 Admin, Guru & LMS)',
    kind: 'folder',
    stack: 'React 19 · TypeScript · TanStack Query · Tailwind CSS',
    summary: 'Portal komprehensif untuk Superadmin, Admin, Guru, Proktor, Siswa LMS, dan Layar Publik Leaderboard.',
    details: [
      'Dashboard Proctoring Real-Time via WebSocket: monitor status peserta, log pelanggaran, Device Lock warning, dan aksi cepat proktor.',
      'Bank Soal Authoring Studio: editor 10+ tipe soal JSONB, import/export Word & Excel, preview rumus KaTeX, dan distribusi bobot.',
      'Analitik Performa & Modern LMS: grafik penguasaan kompetensi per KD/CP, progres kursus, koreksi esai + rubrik, dan laporan terenkripsi.'
    ],
    children: [
      {
        id: 'react-proctoring',
        path: 'apps/portal-react/src/features/proctoring/',
        name: 'src/features/proctoring/ (Live Monitor & Device Lock)',
        kind: 'folder',
        stack: 'WebSocket + Virtualized Table',
        summary: 'Pemantauan ribuan peserta aktif tanpa lag browser menggunakan virtualisasi baris dan delta updates.',
        details: [
          'Menyorot perangkat berisiko (Linux Desktop, VM, Tor, Modifikasi Ekstensi) di baris paling atas secara otomatis.',
          'Aksi proktor satu klik: Lock/Unlock, Tambah Waktu (+5/+15 menit), Force Finish, dan Reset Device Lock.'
        ]
      },
      {
        id: 'react-analytics',
        path: 'apps/portal-react/src/features/analytics/',
        name: 'src/features/analytics/ (Analitik & Pelaporan Nilai)',
        kind: 'folder',
        stack: 'TanStack Query · Recharts · Export PDF/Excel',
        summary: 'Pelaporan skor otomatis, analisis butir soal (tingkat kesukaran & daya pembeda), dan progres kompetensi siswa.',
        details: [
          'Mendekripsi skor secara on-demand di backend sesuai hak akses RBAC dan mencatat audit trail akses nilai.',
          'Menyediakan tombol Recalculate batch bila guru merevisi kunci jawaban setelah ujian selesai.'
        ]
      }
    ]
  },
  {
    id: 'database-dir',
    path: 'database/',
    name: 'database/ (SQL Migrations & Seeds)',
    kind: 'folder',
    stack: 'PostgreSQL 16+ · PgBouncer',
    summary: 'Skema migrasi terversi, indeks GIN untuk JSONB, dan seeder tenant/role awal.',
    details: [
      'database/migrations/001_initial_schema.sql sudah tersedia di repositori ini dan siap dieksekusi.',
      'Seluruh tabel berorientasi multi-tenant dengan tenant_id terindeks untuk isolasi data ketat dan kesiapan RLS.'
    ]
  },
  {
    id: 'deploy-dir',
    path: 'deploy/',
    name: 'deploy/ (Docker, Nginx, Redis & K8s)',
    kind: 'folder',
    stack: 'Docker Compose · Nginx · PgBouncer · Prometheus',
    summary: 'Konfigurasi produksi siap skala horizontal untuk menampung lonjakan ujian serentak.',
    details: [
      'Reverse proxy Nginx memisahkan routing /exam/* ke bundle statis Vue 3, /portal/* ke React 19, dan /api + /ws ke cluster Go.',
      'PgBouncer mode transaction pool menjaga koneksi aktif PostgreSQL tetap stabil di bawah 150 koneksi walau 10.000 peserta online.'
    ]
  }
];

export const CONCURRENCY_LAYERS: ConcurrencyLayer[] = [
  {
    id: 'single-payload',
    step: '01',
    title: 'Single-Payload Exam Package (Navigasi 0 ms)',
    mechanism: 'Saat POST /exams/{id}/start dipanggil, server mengembalikan seluruh butir soal yang sudah diacak deterministik (tanpa answer_key_json) dalam 1 paket terkompresi Brotli/Gzip ke Pinia + IndexedDB.',
    benefit: 'Menghilangkan 95% request GET soal selama ujian berlangsung; perpindahan antar-nomor instan di HP kelas bawah.',
    metric: '0 ms navigasi soal'
  },
  {
    id: 'redis-write-behind',
    step: '02',
    title: 'Redis Write-Behind Autosave Buffer',
    mechanism: 'Endpoint PATCH /attempts/{id}/answers tidak langsung menulis ke PostgreSQL. Go menulis delta jawaban ke Redis Hash (exam:buf:{attempt_id}) dengan Lua script atomik pengecekan client_seq, lalu Go Worker melakukan bulk UPSERT ke PostgreSQL setiap 5 detik.',
    benefit: 'Mampu menyerap 10.000+ autosave/detik tanpa mengunci baris (row lock) atau membuat IOPS PostgreSQL jenuh.',
    metric: '10.000+ write/detik'
  },
  {
    id: 'offline-pwa',
    step: '03',
    title: 'PWA Offline-First & Jittered Retry Queue',
    mechanism: 'Vue 3 Exam Runner menyimpan setiap perubahan jawaban ke IndexedDB secara sinkron, melakukan debounce 1500 ms untuk soal isian/esai, dan mengantrekan sync dengan exponential backoff + jitter (maks. 8x, berhenti total saat status terminal exam_finished).',
    benefit: 'Tahan putus Wi-Fi sekolah atau pergantian sinyal seluler tanpa kehilangan jawaban maupun zombie retry loop.',
    metric: '100% tahan offline'
  },
  {
    id: 'anti-race-herd',
    step: '04',
    title: 'Pencegahan Race Condition & Thundering Herd',
    mechanism: 'Setiap jawaban membawa monotonic client_seq sehingga paket lama dari jaringan lambat ditolak secara idempoten. Saat waktu habis, klien menerapkan random finish jitter 0–4 detik + Redis distributed lock untuk mencegah double-submit.',
    benefit: 'Menghilangkan error 504/5xx saat ribuan peserta mengakhiri ujian secara bersamaan.',
    metric: '0% double-submit'
  }
];

export const TABLE_CATALOG: TableSpec[] = [
  {
    name: 'tenants',
    domain: 'tenant-auth',
    domainLabel: 'Multi-Tenant & Auth',
    purpose: 'Isolasi institusi (sekolah, bimbel, lembaga sertifikasi, rekrutmen) beserta konfigurasi anti-cheat & versi kunci enkripsi.',
    keyColumns: ['id (UUID)', 'slug (CITEXT)', 'type (ENUM)', 'settings_json (JSONB)'],
    indexesOrConstraints: 'UNIQUE(slug)'
  },
  {
    name: 'academic_periods & classrooms',
    domain: 'tenant-auth',
    domainLabel: 'Multi-Tenant & Auth',
    purpose: 'Manajemen tahun ajaran/gelombang dan rombongan belajar/kelas lintas periode.',
    keyColumns: ['tenant_id', 'academic_period_id', 'grade_level', 'name'],
    indexesOrConstraints: 'UNIQUE(tenant_id, academic_period_id, name)'
  },
  {
    name: 'users, roles & user_roles',
    domain: 'tenant-auth',
    domainLabel: 'Multi-Tenant & Auth',
    purpose: 'Identitas pengguna multi-tenant dengan RBAC granular (Superadmin, Admin, Guru, Proktor, Siswa).',
    keyColumns: ['tenant_id', 'identity_number', 'username', 'password_hash', 'permissions (JSONB)'],
    indexesOrConstraints: 'UNIQUE(tenant_id, username), UNIQUE(tenant_id, identity_number)'
  },
  {
    name: 'auth_sessions',
    domain: 'tenant-auth',
    domainLabel: 'Multi-Tenant & Auth',
    purpose: 'Refresh Token Rotation (token_family_id), Device Fingerprinting, Device Lock cookie hash, dan risk_flags perangkat.',
    keyColumns: ['refresh_token_hash', 'token_family_id', 'device_fingerprint', 'device_cookie_hash', 'risk_flags'],
    indexesOrConstraints: 'Partial Index aktif (tenant_id, user_id) WHERE revoked_at IS NULL'
  },
  {
    name: 'question_banks & questions',
    domain: 'question-bank',
    domainLabel: 'Bank Soal JSONB',
    purpose: 'Penyimpanan 10+ tipe soal fleksibel berbasis JSONB dengan isolasi mutlak answer_key_json & scoring_rule_json.',
    keyColumns: ['q_type (ENUM 11 tipe)', 'stem_html', 'content_json (JSONB)', 'answer_key_json (JSONB)', 'competency_code'],
    indexesOrConstraints: 'GIN index pada topic_tags & content_json (jsonb_path_ops)'
  },
  {
    name: 'courses, course_modules & course_materials',
    domain: 'lms',
    domainLabel: 'Modern LMS',
    purpose: 'Struktur kurikulum LMS: mata pelajaran/kursus, modul terurut dengan jadwal buka, dan materi Video/PDF/Interaktif.',
    keyColumns: ['course_id', 'instructor_id', 'material_type', 'duration_minutes', 'xp_reward'],
    indexesOrConstraints: 'UNIQUE(tenant_id, code) pada courses'
  },
  {
    name: 'course_enrollments & learning_progress',
    domain: 'lms',
    domainLabel: 'Modern LMS',
    purpose: 'Pendaftaran peserta ke kursus dan pelacakan progres belajar per materi serta durasi belajar.',
    keyColumns: ['user_id', 'material_id', 'completion_pct', 'time_spent_sec', 'completed_at'],
    indexesOrConstraints: 'UNIQUE(user_id, material_id)'
  },
  {
    name: 'assignments & assignment_submissions',
    domain: 'lms',
    domainLabel: 'Modern LMS',
    purpose: 'Penugasan dengan rubrik JSONB dan pengumpulan tugas siswa dengan nilai terenkripsi AES-256-GCM.',
    keyColumns: ['rubric_json', 'due_at', 'score_encrypted (BYTEA)', 'score_nonce (BYTEA)'],
    indexesOrConstraints: 'UNIQUE(assignment_id, student_id)'
  },
  {
    name: 'discussion_threads, posts & attendance_records',
    domain: 'lms',
    domainLabel: 'Modern LMS',
    purpose: 'Forum diskusi berjenjang (nested replies + upvote) dan pencatatan absensi pertemuan kursus.',
    keyColumns: ['thread_id', 'parent_post_id', 'session_date', 'status (attendance_status)'],
    indexesOrConstraints: 'UNIQUE(course_id, student_id, session_date)'
  },
  {
    name: 'gamification_profiles, badges & user_badges',
    domain: 'lms',
    domainLabel: 'Modern LMS',
    purpose: 'Sistem XP, level, streak harian, lencana pencapaian, dan leaderboard belajar.',
    keyColumns: ['total_xp', 'current_level', 'streak_days', 'criteria_json (JSONB)'],
    indexesOrConstraints: 'UNIQUE(tenant_id, code) pada badges'
  },
  {
    name: 'exam_events, exams & exam_sessions',
    domain: 'exam-proctor',
    domainLabel: 'Ujian & Proctoring',
    purpose: 'Jadwal ujian multi-sesi, rotasi token HMAC, pengaturan acak soal/opsi, durasi, dan batas pelanggaran.',
    keyColumns: ['window_start_at', 'duration_minutes', 'exam_token_hash', 'shuffle_questions', 'max_violations'],
    indexesOrConstraints: 'CHECK(duration_minutes > 0), CHECK(question_count > 0)'
  },
  {
    name: 'exam_attempts',
    domain: 'exam-proctor',
    domainLabel: 'Ujian & Proctoring',
    purpose: 'State sesi pengerjaan peserta: seeded shuffle konsisten, server_deadline_at otoritatif, dan skor terenkripsi AES-256-GCM + HMAC.',
    keyColumns: ['shuffle_seed', 'question_order_json', 'server_deadline_at', 'score_ciphertext', 'score_hmac_sha256'],
    indexesOrConstraints: 'UNIQUE(exam_id, student_id), Index proctoring live'
  },
  {
    name: 'exam_answers',
    domain: 'exam-proctor',
    domainLabel: 'Ujian & Proctoring',
    purpose: 'Penyimpanan jawaban hasil flush Redis dengan monotonic client_seq, penanda Ragu-Ragu, dan skor otomatis/manual.',
    keyColumns: ['attempt_id', 'question_id', 'answer_payload (JSONB)', 'client_seq', 'is_flagged'],
    indexesOrConstraints: 'UNIQUE(attempt_id, question_id)'
  },
  {
    name: 'proctoring_events',
    domain: 'exam-proctor',
    domainLabel: 'Ujian & Proctoring',
    purpose: 'Audit trail pelanggaran anti-curang dan aksi intervensi proktor secara kronologis.',
    keyColumns: ['attempt_id', 'event_code', 'severity', 'metadata_json', 'server_received_at'],
    indexesOrConstraints: 'Index (tenant_id, attempt_id, server_received_at DESC)'
  },
  {
    name: 'student_competency_metrics',
    domain: 'analytics-notify',
    domainLabel: 'Analitik & Notifikasi',
    purpose: 'Agregasi penguasaan kompetensi per siswa per KD/CP dan rata-rata waktu jawab untuk dasbor guru.',
    keyColumns: ['student_id', 'subject_code', 'competency_code', 'mastery_pct', 'avg_response_sec'],
    indexesOrConstraints: 'UNIQUE(tenant_id, student_id, subject_code, competency_code)'
  },
  {
    name: 'push_subscriptions, scheduled_notifications & public_display_tokens',
    domain: 'analytics-notify',
    domainLabel: 'Analitik & Notifikasi',
    purpose: 'Langganan Web Push (VAPID), jadwal pengingat ujian otomatis, dan token pendek layar publik leaderboard.',
    keyColumns: ['endpoint_url', 'p256dh_key', 'scheduled_for', 'delivery_status', 'short_code'],
    indexesOrConstraints: 'Partial index pending notifications & UNIQUE(short_code)'
  }
];

export const JSONB_QUESTION_TYPES: JsonbQuestionTypeSpec[] = [
  {
    id: 'single_choice',
    index: '01',
    enumCode: 'single_choice',
    label: 'Pilihan Ganda (Single Choice)',
    category: 'AKM Standar',
    gradingMode: 'Otomatis · Exact Match',
    description: 'Satu jawaban benar dari daftar opsi yang dapat diacak secara deterministik per peserta.',
    contentJson: {
      options: [
        { id: 'A', html: 'Mitokondria' },
        { id: 'B', html: 'Ribosom' },
        { id: 'C', html: 'Lisosom' },
        { id: 'D', html: 'Badan Golgi' }
      ],
      layout: 'vertical'
    },
    answerKeyJson: {
      correct_option_id: 'A'
    },
    scoringRuleJson: {
      mode: 'exact',
      max_points: 1,
      wrong_penalty: 0
    }
  },
  {
    id: 'multiple_response',
    index: '02',
    enumCode: 'multiple_response',
    label: 'Pilihan Ganda Kompleks',
    category: 'AKM Standar',
    gradingMode: 'Otomatis · Partial Credit',
    description: 'Peserta memilih lebih dari satu jawaban benar dengan batas pilihan dan dukungan nilai parsial.',
    contentJson: {
      min_select: 2,
      max_select: 3,
      options: [
        { id: 'O1', html: 'Energi surya bersifat terbarukan' },
        { id: 'O2', html: 'Batu bara bebas emisi karbon' },
        { id: 'O3', html: 'Panas bumi memanfaatkan energi geotermal' },
        { id: 'O4', html: 'Turbin angin mengubah energi kinetik' }
      ]
    },
    answerKeyJson: {
      correct_option_ids: ['O1', 'O3', 'O4']
    },
    scoringRuleJson: {
      mode: 'partial_proportional',
      penalty_per_wrong: 0.25,
      min_points: 0
    }
  },
  {
    id: 'true_false_matrix',
    index: '03',
    enumCode: 'true_false_matrix',
    label: 'Benar / Salah & Tabel Pernyataan',
    category: 'AKM Standar',
    gradingMode: 'Otomatis · Per Baris',
    description: 'Evaluasi satu atau banyak pernyataan sekaligus dalam format matriks Benar/Salah atau Sesuai/Tidak Sesuai.',
    contentJson: {
      columns: ['Benar', 'Salah'],
      statements: [
        { id: 'S1', text: 'PostgreSQL mendukung indeks GIN pada kolom JSONB.' },
        { id: 'S2', text: 'AES-256-GCM adalah algoritma hashing satu arah.' }
      ]
    },
    answerKeyJson: {
      mapping: { S1: true, S2: false }
    },
    scoringRuleJson: {
      mode: 'per_row_equal',
      max_points: 2
    }
  },
  {
    id: 'matching_pairs',
    index: '04',
    enumCode: 'matching_pairs',
    label: 'Menjodohkan (Drag-and-Drop Pairs)',
    category: 'AKM Standar',
    gradingMode: 'Otomatis · Pair Match',
    description: 'Memasangkan premis kiri dengan respons kanan; mendukung dropdown auto drop-up di layar HP.',
    contentJson: {
      left_items: [
        { id: 'L1', html: 'Hukum Newton II' },
        { id: 'L2', html: 'Hukum Ohm' }
      ],
      right_items: [
        { id: 'R1', html: '$V = I \\cdot R$' },
        { id: 'R2', html: '$F = m \\cdot a$' },
        { id: 'R3', html: '$E = m \\cdot c^2$' }
      ]
    },
    answerKeyJson: {
      pairs: { L1: 'R2', L2: 'R1' }
    },
    scoringRuleJson: {
      mode: 'per_pair_proportional',
      max_points: 2
    }
  },
  {
    id: 'short_answer',
    index: '05',
    enumCode: 'short_answer',
    label: 'Isian Singkat (Toleransi Typo)',
    category: 'AKM Standar',
    gradingMode: 'Otomatis · Normalisasi & Levenshtein',
    description: 'Mendukung banyak variasi jawaban benar, abaikan huruf besar/kecil, dan toleransi salah ketik terkontrol.',
    contentJson: {
      input_type: 'text',
      placeholder: 'Ketik jawaban singkat...',
      max_chars: 64
    },
    answerKeyJson: {
      accepted_answers: ['fotosintesis', 'photosynthesis'],
      case_sensitive: false,
      trim_whitespace: true,
      max_levenshtein_distance: 1
    },
    scoringRuleJson: {
      mode: 'fuzzy_text',
      max_points: 2
    }
  },
  {
    id: 'essay_rubric',
    index: '06',
    enumCode: 'essay_rubric',
    label: 'Uraian / Esai (Rubrik & AI-Assisted)',
    category: 'AKM Standar',
    gradingMode: 'Manual Guru + Rekomendasi Rubrik',
    description: 'Soal esai terstruktur dengan rubrik kriteria berbobot yang terhubung langsung ke fitur koreksi guru.',
    contentJson: {
      min_words: 30,
      max_words: 500,
      allow_rich_text: false
    },
    answerKeyJson: {
      reference_answer: 'Dampak utama adalah stabilitas iklim dan keseimbangan ekosistem...',
      rubric_criteria: [
        { id: 'C1', label: 'Ketepatan Konsep', max_score: 4 },
        { id: 'C2', label: 'Kelengkapan Argumen & Bukti', max_score: 4 },
        { id: 'C3', label: 'Struktur Bahasa', max_score: 2 }
      ],
      ai_assisted_grading: true
    },
    scoringRuleJson: {
      mode: 'rubric_manual_with_ai_hint',
      max_points: 10
    }
  },
  {
    id: 'ordering_sequence',
    index: '07',
    enumCode: 'ordering_sequence',
    label: 'Pengurutan (Ordering / Sequencing)',
    category: 'Modern CBT',
    gradingMode: 'Otomatis · Urutan / Kendall Tau',
    description: 'Mengurutkan kronologi sejarah, langkah algoritma, atau tahapan proses biologis dengan drag-and-drop.',
    contentJson: {
      items: [
        { id: 'I1', text: 'Proklamasi Kemerdekaan RI' },
        { id: 'I2', text: 'Peristiwa Rengasdengklok' },
        { id: 'I3', text: 'Sidang PPKI Pertama' }
      ]
    },
    answerKeyJson: {
      correct_order: ['I2', 'I1', 'I3']
    },
    scoringRuleJson: {
      mode: 'exact_or_adjacent_pairs',
      max_points: 3
    }
  },
  {
    id: 'image_hotspot',
    index: '08',
    enumCode: 'image_hotspot',
    label: 'Hotspot / Klik Area Gambar',
    category: 'Modern CBT',
    gradingMode: 'Otomatis · Geometri Poligon/Lingkaran',
    description: 'Peserta mengklik koordinat tertentu pada gambar anatomi, peta geografis, atau diagram rangkaian listrik.',
    contentJson: {
      image_url: '/media/anatomi-jantung.png',
      natural_width: 1200,
      natural_height: 800,
      max_pins: 1
    },
    answerKeyJson: {
      target_zones: [
        { id: 'Z1', shape: 'circle', cx_pct: 58.4, cy_pct: 42.1, radius_pct: 7.5 }
      ]
    },
    scoringRuleJson: {
      mode: 'point_in_zone',
      max_points: 2
    }
  },
  {
    id: 'audio_speaking',
    index: '09',
    enumCode: 'audio_speaking',
    label: 'Audio / Speaking Response',
    category: 'Ujian Bahasa',
    gradingMode: 'Audio Upload + Rubrik Pelafalan',
    description: 'Peserta merekam jawaban suara langsung di browser (Opus/WebM terkompresi) untuk ujian Speaking Bahasa Inggris/Arab.',
    contentJson: {
      prompt_audio_url: '/media/speaking-prompt-04.mp3',
      max_duration_sec: 90,
      max_retakes: 2,
      codec: 'audio/webm;codecs=opus'
    },
    answerKeyJson: {
      transcript_keywords: ['renewable', 'sustainability', 'carbon footprint'],
      rubric: ['Fluency', 'Pronunciation', 'Grammar', 'Coherence']
    },
    scoringRuleJson: {
      mode: 'manual_or_stt_assisted',
      max_points: 10
    }
  },
  {
    id: 'math_code',
    index: '10',
    enumCode: 'math_formula / code_runner',
    label: 'Formula Matematika (LaTeX) & Code Runner',
    category: 'STEM & Sertifikasi',
    gradingMode: 'Otomatis · Symbolic Equivalence & Sandbox Test Cases',
    description: 'Mendukung input persamaan LaTeX (evaluasi ekuivalensi aljabar) dan eksekusi kode terisolasi berbasis kontainer.',
    contentJson: {
      mode: 'code_runner',
      language: 'go',
      time_limit_ms: 1500,
      memory_limit_mb: 128,
      starter_code: 'package main\nfunc SumEven(nums []int) int {\n  // tulis solusi\n  return 0\n}',
      latex_preview: '\\int_{0}^{\\pi} \\sin(x)\\,dx = 2'
    },
    answerKeyJson: {
      expected_latex_canonical: '2',
      test_cases: [
        { input: '[1,2,3,4,6]', expected: '12', weight: 0.5, hidden: false },
        { input: '[-2,5,8,0]', expected: '6', weight: 0.5, hidden: true }
      ]
    },
    scoringRuleJson: {
      mode: 'weighted_test_cases',
      max_points: 10
    }
  }
];

export const API_ENDPOINTS: ApiEndpointSpec[] = [
  {
    id: 'auth-login',
    method: 'POST',
    path: '/api/v1/auth/login',
    domain: 'auth',
    domainLabel: 'Auth & Keamanan',
    auth: 'Public (Rate Limited)',
    summary: 'Login multi-tenant dengan verifikasi Argon2id, penerbitan JWT RS256, Refresh Token, dan pengikatan Device Fingerprint.',
    notes: 'Mengembalikan cookie HttpOnly device_lock_token + access_token di response JSON. Menyimpan risk_flags perangkat (VM/Tor/Linux Mod) untuk Device Lock.',
    requestPayload: {
      tenant_slug: 'sman-1-nusantara',
      username: '2026120045',
      password: '********',
      device_fingerprint: 'a94f3c8e...64hex',
      client_signals: {
        screen: '390x844',
        timezone: 'Asia/Jakarta',
        touch_points: 5,
        webdriver: false
      }
    },
    responsePayload: {
      access_token: 'eyJhbGciOiJSUzI1NiIs...',
      expires_in: 900,
      user: {
        id: 'u_91b2',
        full_name: 'Nadia Kusuma',
        roles: ['student'],
        classroom: 'XII IPA 1'
      },
      device_lock_status: 'bound'
    }
  },
  {
    id: 'auth-refresh',
    method: 'POST',
    path: '/api/v1/auth/refresh',
    domain: 'auth',
    domainLabel: 'Auth & Keamanan',
    auth: 'HttpOnly Refresh Cookie',
    summary: 'Rotasi Refresh Token dengan deteksi reuse pada token_family_id.',
    notes: 'Jika refresh token lama dipakai ulang (indikasi pencurian token), seluruh keluarga sesi langsung direvoke dan dicatat di audit log.',
    responsePayload: {
      access_token: 'eyJhbGciOiJSUzI1NiIs...new',
      expires_in: 900
    }
  },
  {
    id: 'waiting-room-join',
    method: 'POST',
    path: '/api/v1/exams/{exam_id}/waiting-room/join',
    domain: 'exam',
    domainLabel: 'Waiting Room & Exam',
    auth: 'Bearer JWT (Role: siswa)',
    summary: 'Masuk antrean Waiting Room berbasis Redis (pengganti cbt_waiting_room_queue) saat gerbang ujian dibuka serentak.',
    notes: 'Menggunakan Redis Sorted Set + Token Bucket berdasarkan settings.waiting_room_rate (mis. 25 siswa/detik) sehingga lonjakan 10.000 klik Start tidak membebani PostgreSQL.',
    requestPayload: {
      device_fingerprint: 'a94f3c8e...64hex'
    },
    responsePayload: {
      ticket_code: 'WR-9841A2',
      status: 'waiting',
      queue_position: 142,
      estimated_wait_sec: 6,
      poll_after_ms: 2000
    }
  },
  {
    id: 'exam-start',
    method: 'POST',
    path: '/api/v1/exams/{exam_id}/start',
    domain: 'exam',
    domainLabel: 'Waiting Room & Exam',
    auth: 'Bearer JWT + Waiting Ticket (jika aktif)',
    summary: 'Validasi token ujian constant-time & tiket admitted, susun soal sesuai distribusi_tipe/kesulitan, dan kirim Single-Payload Exam Package.',
    notes: 'Idempoten saat refresh: jika exam_participants sudah working, soal_ids & server_deadline_at dikembalikan identik tanpa reset waktu.',
    requestPayload: {
      exam_token: 'AXN-94K2',
      waiting_ticket: 'WR-9841A2',
      device_fingerprint: 'a94f3c8e...64hex',
      readiness_confirmed: true
    },
    responsePayload: {
      participant_id: 'ep_77c1',
      status: 'working',
      server_now: '2026-12-06T08:00:00Z',
      server_deadline_at: '2026-12-06T09:30:00Z',
      remaining_seconds: 5400,
      questions: [
        {
          no: 1,
          question_id: 'q_101',
          tipe: 'pg',
          konten_soal: '<p>Organel sel penghasil ATP utama adalah...</p>',
          content_json: { options: [{ id: 'C', html: 'Lisosom' }, { id: 'A', html: 'Mitokondria' }] }
        }
      ],
      saved_answers: {}
    }
  },
  {
    id: 'exam-sync',
    method: 'PATCH',
    path: '/api/v1/attempts/{attempt_id}/answers/sync',
    domain: 'exam',
    domainLabel: 'Exam Engine',
    auth: 'Bearer JWT + Device Lock',
    summary: 'Batch autosave jawaban ke Redis Write-Behind Buffer dengan proteksi monotonic client_seq.',
    notes: 'Jika attempt sudah terminal (submitted/auto_finalized/blocked), mengembalikan retryable: false agar Vue 3 segera mematikan antrean retry.',
    requestPayload: {
      items: [
        {
          question_id: 'q_101',
          answer_payload: { selected_option_id: 'A' },
          is_flagged: false,
          client_seq: 14
        },
        {
          question_id: 'q_104',
          answer_payload: { pairs: { L1: 'R2', L2: 'R1' } },
          is_flagged: true,
          client_seq: 15
        }
      ]
    },
    responsePayload: {
      synced_count: 2,
      answered_total: 18,
      server_remaining_seconds: 4120,
      status: 'working',
      retryable: true
    }
  },
  {
    id: 'exam-heartbeat',
    method: 'POST',
    path: '/api/v1/attempts/{attempt_id}/heartbeat',
    domain: 'exam',
    domainLabel: 'Exam Engine',
    auth: 'Bearer JWT + Device Lock',
    summary: 'Sinkronisasi server-side timer setiap 30 detik, deteksi timer tampering, dan cek instruksi proktor.',
    notes: 'Mengembalikan perubahan extra_time_seconds atau status locked_by_proctor secara otoritatif walau WebSocket terputus.',
    requestPayload: {
      client_uptime_ms: 1280400,
      visible: true,
      fullscreen: true
    },
    responsePayload: {
      status: 'working',
      server_now: '2026-12-06T08:21:20Z',
      server_deadline_at: '2026-12-06T09:30:00Z',
      remaining_seconds: 4120,
      extra_time_seconds: 0
    }
  },
  {
    id: 'exam-submit',
    method: 'POST',
    path: '/api/v1/attempts/{attempt_id}/submit',
    domain: 'exam',
    domainLabel: 'Exam Engine',
    auth: 'Bearer JWT + Device Lock',
    summary: 'Flush final buffer Redis ke PostgreSQL, jalankan auto-scoring, enkripsi skor AES-256-GCM, dan update analitik kompetensi.',
    notes: 'Dilindungi Redis distributed lock agar double-click tidak memicu kalkulasi ganda.',
    requestPayload: {
      final_answers: [],
      submit_reason: 'user_confirmed'
    },
    responsePayload: {
      attempt_id: 'att_77c1',
      status: 'submitted',
      finished_at: '2026-12-06T09:12:04Z',
      score_visible: true,
      auto_graded_score: 88.5,
      needs_manual_grading: false,
      encrypted_receipt_hmac: 'f3d8a21c...e901'
    }
  },
  {
    id: 'ws-proctor',
    method: 'WS',
    path: '/ws/v1/proctoring/{exam_id}',
    domain: 'proctoring',
    domainLabel: 'WebSocket Proctoring',
    auth: 'Short-lived WS Ticket (JWT)',
    summary: 'Kanal real-time dua arah antara Exam Runner siswa dan Dashboard Proktor/Admin lintas server via Redis Pub/Sub.',
    notes: 'Mendukung event student:cheat_alert, student:progress_delta, proctor:command (lock, unlock, add_time, force_submit), dan live leaderboard update.',
    requestPayload: {
      event: 'proctor:command',
      payload: {
        attempt_id: 'att_77c1',
        action: 'add_time',
        extra_seconds: 600,
        reason: 'Gangguan listrik ruang lab 2'
      }
    },
    responsePayload: {
      event: 'student:cheat_alert',
      payload: {
        attempt_id: 'att_77c1',
        student_name: 'Nadia Kusuma',
        event_code: 'tab_switch',
        severity: 'warning',
        violation_count: 2,
        max_violations: 3,
        server_time: '2026-12-06T08:34:12Z'
      }
    }
  },
  {
    id: 'live-display-tv',
    method: 'GET',
    path: '/api/v1/display/{short_code}/live',
    domain: 'proctoring',
    domainLabel: 'WebSocket & Live TV',
    auth: 'Public Short-Code Token (display_tokens)',
    summary: 'Feed Live TV Monitoring proyektor dari cache Redis (evolusi cbt_display_tokens) tanpa perlu login admin/guru.',
    notes: 'Membaca config_json slot [{exam_id, class_id, top_limit, mask_names, banner_tpl}] dan mengembalikan leaderboard serta statistik peserta aktif dari Redis cache 3 detik.',
    responsePayload: {
      label: 'PSAS Matematika XII — 6 Des 2026',
      is_active: true,
      slots: [
        {
          exam_title: 'Matematika Wajib XII',
          class_name: 'XII IPA 1',
          working: 34,
          finished: 2,
          blocked: 0,
          leaderboard: [
            { rank: 1, student_label: 'N***a K.', progress_pct: 100, score: 94.5 }
          ]
        }
      ]
    }
  },
  {
    id: 'lms-courses',
    method: 'GET',
    path: '/api/v1/lms/courses/{course_id}/modules',
    domain: 'lms',
    domainLabel: 'Modern LMS',
    auth: 'Bearer JWT (Enrolled User)',
    summary: 'Ambil daftar modul materi, status kelulusan materi, penugasan aktif, dan XP/Badge kursus.',
    notes: 'URL video dan PDF diberikan sebagai signed URL berumur singkat dari object storage agar materi tidak mudah disebarluaskan.',
    responsePayload: {
      course_id: 'crs_mat12',
      title: 'Matematika Lanjut XII',
      overall_progress_pct: 74.5,
      gamification: { total_xp: 1450, level: 7, streak_days: 12 },
      modules: [
        {
          id: 'mod_01',
          title: 'Integral Tentu & Aplikasinya',
          materials_count: 4,
          completed_count: 4
        }
      ]
    }
  },
  {
    id: 'lms-progress',
    method: 'POST',
    path: '/api/v1/lms/materials/{material_id}/progress',
    domain: 'lms',
    domainLabel: 'Modern LMS',
    auth: 'Bearer JWT (Role: student)',
    summary: 'Catat progres belajar materi (video/PDF/interaktif) dan klaim reward XP/Badge secara idempoten.',
    notes: 'Memperbarui tabel learning_progress, menghitung ulang progress_pct di course_enrollments, dan mengevaluasi streak harian.',
    requestPayload: {
      completion_pct: 100,
      time_spent_delta_sec: 420
    },
    responsePayload: {
      material_id: 'mat_08',
      completion_pct: 100,
      xp_awarded: 25,
      badge_unlocked: 'Konsisten 7 Hari'
    }
  },
  {
    id: 'analytics-report',
    method: 'GET',
    path: '/api/v1/analytics/exams/{exam_id}/performance',
    domain: 'analytics',
    domainLabel: 'Analitik & Notifikasi',
    auth: 'Bearer JWT (Permission: grade:decrypt)',
    summary: 'Laporan skor terdekripsi, analisis butir soal, dan peta penguasaan kompetensi siswa untuk Guru & Admin.',
    notes: 'Setiap panggilan mendekripsi score_ciphertext di memori Go, memverifikasi score_hmac_sha256, dan menulis audit trail.',
    responsePayload: {
      exam_id: 'exm_psas_mat',
      participants_finished: 412,
      mean_score: 81.4,
      median_score: 84.0,
      integrity_verified: true,
      competency_breakdown: [
        { code: 'CP-MAT-01', topic: 'Limit & Turunan', avg_mastery_pct: 86.2 },
        { code: 'CP-MAT-02', topic: 'Integral Tentu', avg_mastery_pct: 68.9 }
      ]
    }
  },
  {
    id: 'notify-push',
    method: 'POST',
    path: '/api/v1/notifications/push/subscribe',
    domain: 'analytics',
    domainLabel: 'Analitik & Notifikasi',
    auth: 'Bearer JWT',
    summary: 'Daftarkan perangkat siswa untuk menerima pengingat Web Push otomatis (H-24 jam, H-30 menit, dan pengumuman hasil).',
    notes: 'Go Worker memproses antrean scheduled_notifications via protokol VAPID Web Push tanpa ketergantungan layanan berbayar.',
    requestPayload: {
      endpoint_url: 'https://fcm.googleapis.com/fcm/send/...',
      keys: {
        p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ...',
        auth: 'tBHItJI5svbpez7KI4CCXg=='
      }
    },
    responsePayload: {
      subscription_id: 'sub_441',
      status: 'active',
      upcoming_reminders: 3
    }
  }
];

export const SECURITY_PILLARS: SecurityPillar[] = [
  {
    id: 'jwt-rotation',
    title: 'JWT RS256 + Refresh Token Family Rotation',
    mechanism: 'Access token asimetris berumur 15 menit + Refresh token SHA-256 di cookie HttpOnly dengan token_family_id.',
    enforcement: 'Jika refresh token lama dipakai ulang, seluruh sesi dalam family langsung dicabut otomatis di Redis & PostgreSQL.',
    protectionTarget: 'Mencegah session hijacking dan replay token.'
  },
  {
    id: 'device-fingerprint',
    title: 'Device Fingerprinting & 1-Device Lock',
    mechanism: 'Kombinasi cookie HttpOnly 32-byte + fingerprint perangkat + deteksi pasif (VM, Tor, Linux Desktop, Modifikasi Ekstensi).',
    enforcement: 'Akun siswa terkunci pada 1 perangkat aktif selama ujian; ganti perangkat membutuhkan aksi Reset Device oleh proktor.',
    protectionTarget: 'Mencegah joki ujian dan login ganda lintas perangkat.'
  },
  {
    id: 'server-timer',
    title: 'Server-Side Authoritative Timer & Anti-Cheat 3-Strike',
    mechanism: 'Batas waktu ditentukan eksklusif oleh server_deadline_at + heartbeat 30 detik. Deteksi pindah tab, split-screen, fullscreen exit, dan fokus OS.',
    enforcement: 'Toleransi maksimal 3 pelanggaran memicu auto-block (blocked_anticheat) dan notifikasi instan ke WebSocket proktor.',
    protectionTarget: 'Mencegah manipulasi jam perangkat dan kecurangan browser.'
  },
  {
    id: 'grade-encryption',
    title: 'Enkripsi Nilai AES-256-GCM + HMAC Integrity',
    mechanism: 'Nilai akhir & breakdown domain dienkripsi tingkat kolom (score_ciphertext, score_nonce, score_auth_tag) menggunakan DEK per tenant via HKDF.',
    enforcement: 'Verifikasi score_hmac_sha256 saat dekripsi; mendukung key versioning untuk rotasi kunci berkala tanpa downtime.',
    protectionTarget: 'Menjaga kerahasiaan nilai siswa bahkan jika dump database bocor.'
  }
];

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    phase: 'Fase 1 (Selesai)',
    duration: 'Minggu 1–3',
    title: 'Fondasi Core Backend Go, Migrasi PostgreSQL V2 & Auth Multi-Tenant',
    focus: 'Skema SQL V2 32 tabel (evolusi db_axon), Docker Compose, JWT RS256 + Refresh Rotation, Device Lock, Redis Rate Limiter, AES-256-GCM, dan Master Data + Bank Soal 11 Tipe.',
    deliverables: [
      'Setup Go 1.23 Modular Monolith (Fiber v2 + pgxpool + Redis 7 + Docker Compose + migrasi 001_v2_axon_schema.sql & 002_etl_from_db_axon.sql).',
      'Unified Auth multi-tenant (Argon2id + PHP $2y$ auto-rehash), RBAC 5 peran, Redis Lua Rate Limiter, Device Lock siswa, dan GradeCrypto AES-256-GCM + HMAC-SHA256.',
      'CRUD Master Data (Tahun Ajaran, Kelas, Mapel, User RBAC) serta Bank Soal & 11 Tipe Soal JSONB + Dev Seeder & Makefile.'
    ],
    exitCriteria: 'Unit test Crypto/Auth lulus, 18 endpoint REST v1 terproteksi isolasi tenant + RBAC, dan migrasi PostgreSQL berjalan deterministik.'
  },
  {
    phase: 'Fase 2',
    duration: 'Minggu 4–6',
    title: 'High-Concurrency Exam Engine & Vue 3 Exam Runner (PWA)',
    focus: 'Siklus ujian 10.000+ peserta serentak, 10+ tipe soal JSONB, Redis write-behind, dan offline-first sync.',
    deliverables: [
      'API Start (Single-Payload + Seeded Shuffle), Batch Sync via Redis Buffer + Go Worker, Heartbeat, dan Submit.',
      'Aplikasi Vue 3 + Pinia + IndexedDB PWA dengan renderer 10+ tipe soal (KaTeX, Arab/Jawa, Hotspot, Audio, Code Runner).',
      'Lapisan Anti-Cheat klien (fullscreen, focus polling, watermark, 3-strike guard) + load test k6 10.000 VU.'
    ],
    exitCriteria: 'Simulasi 10.000 peserta mencatat 0 error 5xx, navigasi soal 0ms, dan pemulihan offline 100% akurat.'
  },
  {
    phase: 'Fase 3',
    duration: 'Minggu 7–9',
    title: 'Real-Time WebSocket Proctoring, Auto-Scoring & React 19 Admin Portal',
    focus: 'Pengawasan langsung, intervensi proktor, penilaian otomatis/rubrik, enkripsi nilai, dan analitik performa.',
    deliverables: [
      'WebSocket Hub berbasis Redis Pub/Sub untuk monitoring status live, log pelanggaran, dan Device Lock warning.',
      'Dashboard Admin & Guru React 19 + TanStack Query: koreksi esai rubrik, Recalculate batch, dan analisis butir soal.',
      'Layar Publik Leaderboard berbasis short-code token + laporan PDF/Excel terverifikasi HMAC.'
    ],
    exitCriteria: 'Latency broadcast proctoring <150ms dan seluruh laporan skor terenkripsi/terdekripsi sesuai RBAC.'
  },
  {
    phase: 'Fase 4',
    duration: 'Minggu 10–12',
    title: 'Modern LMS, Gamifikasi, Web Push Notifications & Production Hardening',
    focus: 'Ekosistem pembelajaran terpadu, pengingat ujian otomatis, dan kesiapan deploy skala besar.',
    deliverables: [
      'Modul Modern LMS: Kursus, Materi Video/PDF/Interaktif, Penugasan, Forum Diskusi, Absensi, dan XP/Badge.',
      'Sistem Web Push VAPID terjadwal untuk pengingat jadwal ujian dan notifikasi rilis nilai.',
      'Observability (Prometheus/Grafana), audit keamanan SAST, dan optimasi Docker/PgBouncer produksi.'
    ],
    exitCriteria: 'Platform siap produksi penuh untuk skenario sekolah, bimbel, sertifikasi, dan rekrutmen.'
  }
];

export const STARTER_MODULES: StarterModuleOption[] = [
  {
    id: 'go-backend',
    title: '1. Setup Backend Golang + Migrasi PostgreSQL + Crypto & Auth',
    stack: 'Go 1.23 · Fiber · pgx/v5 · Redis · AES-256-GCM',
    description: 'Membangun kerangka server Go Clean Architecture, migrasi DB, JWT + Device Lock, serta layanan enkripsi nilai.',
    promptTemplate: 'Lanjut generate modul 1: Setup Backend Golang + Migrasi DB + JWT Auth & Enkripsi AES-256-GCM'
  },
  {
    id: 'vue-exam-runner',
    title: '2. Exam Runner Vue 3 (PWA Offline-First + 10 Tipe Soal)',
    stack: 'Vue 3 · Composition API · Pinia · IndexedDB · Anti-Cheat',
    description: 'Membangun aplikasi ruang ujian siswa 0ms navigasi dengan antrean sync offline, timer server, dan renderer 10 tipe soal.',
    promptTemplate: 'Lanjut generate modul 2: Exam Runner Vue 3 (PWA Offline-First + 10 Tipe Soal + Anti-Cheat)'
  },
  {
    id: 'react-lms-proctor',
    title: '3. Portal Admin, Guru, Proctoring WebSocket & LMS React 19',
    stack: 'React 19 · TypeScript · TanStack Query · WebSocket',
    description: 'Membangun dashboard pengawasan live, Bank Soal Studio JSONB, analitik performa siswa, dan portal LMS modern.',
    promptTemplate: 'Lanjut generate modul 3: Portal Admin, Proctoring Real-Time & Modern LMS Dashboard React 19'
  }
];
