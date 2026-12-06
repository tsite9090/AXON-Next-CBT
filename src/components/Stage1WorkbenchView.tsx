import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Unlock,
} from 'lucide-react';
import {
  STAGE1_ENDPOINTS,
  STAGE1_FILES,
  STAGE1_RUNBOOK_CMD,
  type Stage1FileItem,
} from '../data/stage1BackendData';
import {
  createInitialAuthSimState,
  decryptGradePayload,
  encryptGradePayload,
  generateRandomMasterKeyHex,
  simulateLogin,
  simulateRefresh,
  simulateResetDevice,
  tamperCiphertextHex,
  type AuthSimState,
  type EncryptedGradeHex,
  type GradePayload,
} from '../utils/stage1Engine';

type SubTab = 'crypto' | 'auth' | 'inventory';

const LAYER_OPTIONS: Array<{ id: 'all' | Stage1FileItem['layer']; label: string }> = [
  { id: 'all', label: 'Semua Modul' },
  { id: 'database', label: 'Database V2 & ETL' },
  { id: 'infra', label: 'Infrastruktur & Docker' },
  { id: 'platform', label: 'Platform & Middleware' },
  { id: 'auth', label: 'Unified Auth' },
  { id: 'crypto', label: 'Crypto AES-256-GCM' },
  { id: 'master', label: 'Master & Bank Soal' },
];

export function Stage1WorkbenchView() {
  const [activeTab, setActiveTab] = useState<SubTab>('crypto');

  // --- Crypto Lab State ---
  const [masterKeyHex, setMasterKeyHex] = useState<string>(() => generateRandomMasterKeyHex());
  const [tenantId, setTenantId] = useState('sman1-jakarta');
  const [participantId, setParticipantId] = useState('part-2026-001');
  const [finalScore, setFinalScore] = useState('92.75');
  const [objectiveScore, setObjectiveScore] = useState('72.75');
  const [essayScore, setEssayScore] = useState('20.00');
  const [encrypted, setEncrypted] = useState<EncryptedGradeHex | null>(null);
  const [decrypted, setDecrypted] = useState<GradePayload | null>(null);
  const [cryptoStatus, setCryptoStatus] = useState<{
    kind: 'idle' | 'ok' | 'error';
    message: string;
  }>({ kind: 'idle', message: 'Klik "Enkripsi Nilai" untuk menjalankan AES-256-GCM + HKDF-SHA256 + HMAC-SHA256 langsung via Web Crypto.' });

  // --- Auth & Device Lock Lab State ---
  const [authState, setAuthState] = useState<AuthSimState>(() => createInitialAuthSimState());
  const [simUser, setSimUser] = useState('siswa01');
  const [simDeviceId, setSimDeviceId] = useState('chromebook-lab1-07');
  const [simFingerprint, setSimFingerprint] = useState('fp-sha256-lab1-07');
  const [activeRefreshToken, setActiveRefreshToken] = useState<string | null>(null);
  const [staleRefreshToken, setStaleRefreshToken] = useState<string | null>(null);

  // --- Inventory & Runbook State ---
  const [layerFilter, setLayerFilter] = useState<'all' | Stage1FileItem['layer']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedRunbook, setCopiedRunbook] = useState(false);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return STAGE1_FILES.filter((item) => {
      const matchLayer = layerFilter === 'all' || item.layer === layerFilter;
      if (!matchLayer) return false;
      if (!q) return true;
      return (
        item.path.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.layerLabel.toLowerCase().includes(q)
      );
    });
  }, [layerFilter, searchQuery]);

  // --- Crypto Handlers ---
  const handleEncrypt = async () => {
    try {
      const payload: GradePayload = {
        final_score: Number(finalScore) || 0,
        objective_score: Number(objectiveScore) || 0,
        essay_score: Number(essayScore) || 0,
        competency_breakdown: { 'CP-MAT-01': 95, 'CP-MAT-02': 90 },
      };
      const enc = await encryptGradePayload(masterKeyHex, tenantId.trim() || 'sman1-jakarta', participantId.trim() || 'part-001', 1, payload);
      setEncrypted(enc);
      setDecrypted(null);
      setCryptoStatus({
        kind: 'ok',
        message: 'Nilai berhasil dienkripsi dengan DEK turunan HKDF-SHA256 per tenant + 12B Nonce + 16B GCM Tag + 64-hex HMAC-SHA256.',
      });
    } catch (err) {
      setCryptoStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengenkripsi nilai',
      });
    }
  };

  const handleDecryptValid = async () => {
    if (!encrypted) return;
    try {
      const result = await decryptGradePayload(masterKeyHex, tenantId.trim() || 'sman1-jakarta', participantId.trim() || 'part-001', encrypted);
      setDecrypted(result);
      setCryptoStatus({
        kind: 'ok',
        message: 'HMAC-SHA256 valid & AES-256-GCM AAD cocok — nilai siswa berhasil didekripsi dengan integritas 100%.',
      });
    } catch (err) {
      setDecrypted(null);
      setCryptoStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Dekripsi gagal',
      });
    }
  };

  const handleSimulateTamper = async () => {
    if (!encrypted) return;
    const tampered = tamperCiphertextHex(encrypted);
    try {
      await decryptGradePayload(masterKeyHex, tenantId.trim() || 'sman1-jakarta', participantId.trim() || 'part-001', tampered);
      setCryptoStatus({ kind: 'error', message: 'Tak terduga: tampering tidak tertolak.' });
    } catch (err) {
      setDecrypted(null);
      setCryptoStatus({
        kind: 'error',
        message: `[TERDETEKSI] Modifikasi 1-bit ciphertext ditolak: ${err instanceof Error ? err.message : ''}`,
      });
    }
  };

  const handleSimulateCrossTenant = async () => {
    if (!encrypted) return;
    try {
      await decryptGradePayload(masterKeyHex, 'tenant-sekolah-lain', participantId.trim() || 'part-001', encrypted);
      setCryptoStatus({ kind: 'error', message: 'Tak terduga: cross-tenant replay berhasil.' });
    } catch (err) {
      setDecrypted(null);
      setCryptoStatus({
        kind: 'error',
        message: `[TERDETEKSI] Cross-Tenant Replay ke "tenant-sekolah-lain" ditolak: ${err instanceof Error ? err.message : ''}`,
      });
    }
  };

  // --- Auth Lab Handlers ---
  const handleSimLogin = () => {
    const res = simulateLogin(authState, {
      username: simUser,
      deviceId: simDeviceId,
      fingerprint: simFingerprint,
    });
    setAuthState(res.state);
    if (res.issuedRefreshToken) {
      setActiveRefreshToken(res.issuedRefreshToken);
      setStaleRefreshToken(null);
    }
  };

  const handleSimRefresh = () => {
    if (!activeRefreshToken) return;
    const prevToken = activeRefreshToken;
    const res = simulateRefresh(authState, prevToken);
    setAuthState(res.state);
    if (res.rotatedRefreshToken) {
      setStaleRefreshToken(prevToken);
      setActiveRefreshToken(res.rotatedRefreshToken);
    }
  };

  const handleSimReuseAttack = () => {
    if (!staleRefreshToken) return;
    const res = simulateRefresh(authState, staleRefreshToken);
    setAuthState(res.state);
  };

  const handleSimResetDevice = (actor: 'proktor01' | 'guru01') => {
    const next = simulateResetDevice(authState, actor, 'siswa01');
    setAuthState(next);
  };

  const handleResetAuthLab = () => {
    setAuthState(createInitialAuthSimState());
    setActiveRefreshToken(null);
    setStaleRefreshToken(null);
  };

  const handleCopyRunbook = async () => {
    try {
      await navigator.clipboard.writeText(STAGE1_RUNBOOK_CMD);
      setCopiedRunbook(true);
      setTimeout(() => setCopiedRunbook(false), 1800);
    } catch {
      setCopiedRunbook(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <div className="space-y-2 border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-blue-700">
          Tahap 1 Selesai · Go 1.23 Fiber · PostgreSQL 16 (32 Tabel) · Redis 7 · AES-256-GCM
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">
          Tahap 1: Core Backend, Unified Auth &amp; Crypto Verification Lab
        </h1>
        <p className="text-sm text-slate-600 max-w-3xl">
          Seluruh fondasi backend Tahap 1 telah dibangun di folder <code className="font-mono text-xs text-slate-800">backend/</code>, <code className="font-mono text-xs text-slate-800">deploy/</code>, dan <code className="font-mono text-xs text-slate-800">database/migrations/</code>. Uji mekanisme enkripsi nilai AES-256-GCM, 1-Device Lock, rotasi Refresh Token, dan tinjau daftar file/endpoint yang telah diperbarui di bawah ini.
        </p>
      </div>

      {/* Compact Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Kode &amp; Migrasi Tahap 1</p>
          <p className="text-xl font-bold text-slate-950 tabular-nums mt-1">21 File</p>
          <p className="text-xs text-slate-500 mt-0.5">Go 1.23 · SQL V2 · Docker · Makefile</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Endpoint REST Aktif</p>
          <p className="text-xl font-bold text-slate-950 tabular-nums mt-1">{STAGE1_ENDPOINTS.length} Rute</p>
          <p className="text-xs text-slate-500 mt-0.5">Auth, Device Lock &amp; Master CRUD</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Proteksi Keamanan</p>
          <p className="text-xl font-bold text-slate-950 mt-1">RS256 + GCM</p>
          <p className="text-xs text-slate-500 mt-0.5">Redis Lua RateLimit &amp; Reuse Guard</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Kompatibilitas db_axon</p>
          <p className="text-lg sm:text-xl font-bold text-emerald-700 whitespace-nowrap mt-1">$2y$ → Argon2id</p>
          <p className="text-xs text-slate-500 mt-0.5">Auto-rehash saat login + 11 Tipe Soal</p>
        </div>
      </div>

      {/* Bottom-Border Sub-Tab Navigation */}
      <div className="border-b border-slate-200 flex gap-6 overflow-x-auto" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'crypto'}
          onClick={() => setActiveTab('crypto')}
          className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
            activeTab === 'crypto'
              ? 'border-blue-700 text-blue-700'
              : 'border-transparent text-slate-600 hover:text-slate-950'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          <span>Lab Enkripsi AES-256-GCM</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'auth'}
          onClick={() => setActiveTab('auth')}
          className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
            activeTab === 'auth'
              ? 'border-blue-700 text-blue-700'
              : 'border-transparent text-slate-600 hover:text-slate-950'
          }`}
        >
          <Lock className="w-4 h-4" />
          <span>Lab Auth, Device Lock &amp; Reuse Attack</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inventory'}
          onClick={() => setActiveTab('inventory')}
          className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
            activeTab === 'inventory'
              ? 'border-blue-700 text-blue-700'
              : 'border-transparent text-slate-600 hover:text-slate-950'
          }`}
        >
          <Terminal className="w-4 h-4" />
          <span>Daftar Update, Endpoint &amp; Runbook</span>
        </button>
      </div>

      {/* SUB-TAB 1: LIVE WEB CRYPTO AES-256-GCM GRADE LAB */}
      {activeTab === 'crypto' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Input Form */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-950">Parameter Enkripsi Nilai Siswa</h2>
                <p className="text-xs text-slate-500">Implementasi identik dengan <code className="font-mono">grade_crypto.go</code></p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMasterKeyHex(generateRandomMasterKeyHex());
                  setEncrypted(null);
                  setDecrypted(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Rotasi Master Key</span>
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="crypto-master-key" className="block text-xs font-medium text-slate-700 mb-1">
                  Master Key 256-bit (64 Hex · Ephemeral)
                </label>
                <input
                  id="crypto-master-key"
                  type="text"
                  value={masterKeyHex}
                  onChange={(e) => setMasterKeyHex(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="crypto-tenant" className="block text-xs font-medium text-slate-700 mb-1">
                    Tenant ID (Salt HKDF &amp; AAD)
                  </label>
                  <input
                    id="crypto-tenant"
                    type="text"
                    value={tenantId}
                    onChange={(e) => setTenantId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="crypto-participant" className="block text-xs font-medium text-slate-700 mb-1">
                    Participant ID (AAD Binding)
                  </label>
                  <input
                    id="crypto-participant"
                    type="text"
                    value={participantId}
                    onChange={(e) => setParticipantId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="score-final" className="block text-xs font-medium text-slate-700 mb-1">
                    Skor Akhir
                  </label>
                  <input
                    id="score-final"
                    type="number"
                    step="0.25"
                    value={finalScore}
                    onChange={(e) => setFinalScore(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs bg-white border border-slate-200 rounded-md text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="score-obj" className="block text-xs font-medium text-slate-700 mb-1">
                    Objektif
                  </label>
                  <input
                    id="score-obj"
                    type="number"
                    step="0.25"
                    value={objectiveScore}
                    onChange={(e) => setObjectiveScore(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs bg-white border border-slate-200 rounded-md text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="score-essay" className="block text-xs font-medium text-slate-700 mb-1">
                    Esai
                  </label>
                  <input
                    id="score-essay"
                    type="number"
                    step="0.25"
                    value={essayScore}
                    onChange={(e) => setEssayScore(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs bg-white border border-slate-200 rounded-md text-slate-900 tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleEncrypt}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
              >
                Enkripsi Nilai (AES-256-GCM)
              </button>
              <button
                type="button"
                disabled={!encrypted}
                onClick={handleDecryptValid}
                className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors"
              >
                Dekripsi &amp; Verifikasi
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <p className="text-xs font-semibold text-slate-700">Uji Pertahanan Integritas:</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!encrypted}
                  onClick={handleSimulateTamper}
                  className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 disabled:opacity-40 transition-colors"
                >
                  Simulasi Tamper 1-Bit Ciphertext
                </button>
                <button
                  type="button"
                  disabled={!encrypted}
                  onClick={handleSimulateCrossTenant}
                  className="px-3 py-1.5 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 disabled:opacity-40 transition-colors"
                >
                  Uji Replay Lintas Tenant
                </button>
              </div>
            </div>
          </div>

          {/* Output Inspector */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-950 border-b border-slate-100 pb-3">
              Kolom Terenkripsi PostgreSQL (<code className="font-mono text-xs text-blue-800">exam_participants</code>)
            </h2>

            <div
              className={`p-3.5 rounded-md border text-xs flex items-start gap-2.5 ${
                cryptoStatus.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : cryptoStatus.kind === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {cryptoStatus.kind === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              ) : cryptoStatus.kind === 'error' ? (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
              ) : (
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-blue-700" />
              )}
              <span className="leading-relaxed">{cryptoStatus.message}</span>
            </div>

            {encrypted ? (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                    <p className="font-mono text-[11px] text-slate-500">skor_nonce (12-byte IV)</p>
                    <p className="font-mono text-slate-900 break-all mt-1">{encrypted.nonceHex}</p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                    <p className="font-mono text-[11px] text-slate-500">skor_auth_tag (16-byte GCM)</p>
                    <p className="font-mono text-slate-900 break-all mt-1">{encrypted.authTagHex}</p>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <p className="font-mono text-[11px] text-slate-500">skor_akhir_ciphertext (BYTEA hex)</p>
                  <p className="font-mono text-slate-900 break-all mt-1">{encrypted.ciphertextHex}</p>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <p className="font-mono text-[11px] text-slate-500">skor_hmac_sha256 (CHAR(64) Encrypt-then-MAC)</p>
                  <p className="font-mono text-slate-900 break-all mt-1">{encrypted.hmacSha256Hex}</p>
                </div>

                <p className="font-mono text-[11px] text-slate-500">
                  AAD Binding: <span className="text-slate-800">{encrypted.aadText}</span> · encryption_key_ver:{' '}
                  <span className="text-slate-800">v{encrypted.encryptionKeyVer}</span>
                </p>

                {decrypted && (
                  <div className="pt-2 border-t border-slate-200">
                    <p className="text-xs font-semibold text-emerald-800 mb-1.5">Hasil Dekripsi Terverifikasi:</p>
                    <pre className="p-3 bg-slate-950 text-emerald-300 rounded-md font-mono text-xs whitespace-pre-wrap break-words">
                      {JSON.stringify(decrypted, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
                Belum ada ciphertext. Tekan <strong>Enkripsi Nilai (AES-256-GCM)</strong> di sebelah kiri untuk menghasilkan paket terenkripsi nyata.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: INTERACTIVE UNIFIED AUTH, DEVICE LOCK & REFRESH REUSE LAB */}
      {activeTab === 'auth' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-950">Simulator Auth &amp; Device Lock</h2>
                <p className="text-xs text-slate-500">Tenant aktif: <code className="font-mono text-slate-800">sman1-jakarta</code></p>
              </div>
              <button
                type="button"
                onClick={handleResetAuthLab}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Lab</span>
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="sim-user" className="block text-xs font-medium text-slate-700 mb-1">
                  Akun Uji (Hasil Seeder)
                </label>
                <select
                  id="sim-user"
                  value={simUser}
                  onChange={(e) => setSimUser(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                >
                  <option value="siswa01">siswa01 — Role: siswa (1-Device Lock aktif, bcrypt $2y$)</option>
                  <option value="proktor01">proktor01 — Role: proktor (Izin Reset Device)</option>
                  <option value="admin">admin — Role: admin (Full Master &amp; Reset Device)</option>
                  <option value="guru01">guru01 — Role: guru (Bank Soal, tanpa Reset Device)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sim-device" className="block text-xs font-medium text-slate-700 mb-1">
                    Device ID
                  </label>
                  <input
                    id="sim-device"
                    type="text"
                    value={simDeviceId}
                    onChange={(e) => setSimDeviceId(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="sim-fp" className="block text-xs font-medium text-slate-700 mb-1">
                    Device Fingerprint
                  </label>
                  <input
                    id="sim-fp"
                    type="text"
                    value={simFingerprint}
                    onChange={(e) => setSimFingerprint(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSimUser('siswa01');
                    setSimDeviceId('chromebook-lab1-07');
                    setSimFingerprint('fp-sha256-lab1-07');
                  }}
                  className="px-2.5 py-1 border border-slate-200 rounded bg-slate-50 text-slate-700 hover:bg-slate-100"
                >
                  Preset: Perangkat 1 (Lab)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSimUser('siswa01');
                    setSimDeviceId('hp-pribadi-99');
                    setSimFingerprint('fp-sha256-hp-99');
                  }}
                  className="px-2.5 py-1 border border-slate-200 rounded bg-slate-50 text-slate-700 hover:bg-slate-100"
                >
                  Preset: Perangkat 2 (HP Lain)
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700">Eksekusi Endpoint Auth:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSimLogin}
                  className="px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
                >
                  1. POST /auth/login
                </button>
                <button
                  type="button"
                  disabled={!activeRefreshToken}
                  onClick={handleSimRefresh}
                  className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors"
                >
                  2. POST /auth/refresh
                </button>
                <button
                  type="button"
                  disabled={!staleRefreshToken}
                  onClick={handleSimReuseAttack}
                  className="px-3 py-2 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 disabled:opacity-40 transition-colors"
                >
                  3. Uji Reuse Token Lama
                </button>
                <button
                  type="button"
                  onClick={() => handleSimResetDevice('proktor01')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>4. Proktor Reset Device</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleSimResetDevice('guru01')}
                className="w-full px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 transition-colors"
              >
                Uji RBAC: Guru Mencoba Reset Device (Harus 403 Forbidden)
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-5">
            {/* Last HTTP Response */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-950">Respons API Terbaru</h2>
                {authState.lastResponse && (
                  <span
                    className={`font-mono text-xs font-bold ${
                      authState.lastResponse.status < 300 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    HTTP {authState.lastResponse.status} · {authState.lastResponse.endpoint}
                  </span>
                )}
              </div>
              <pre className="p-3.5 bg-slate-950 text-slate-100 rounded-md font-mono text-xs whitespace-pre-wrap break-words max-h-60 overflow-y-auto">
                {authState.lastResponse
                  ? JSON.stringify(authState.lastResponse.body, null, 2)
                  : '// Tekan "1. POST /auth/login" untuk melihat payload JWT RS256, Cookie HttpOnly, dan status Device Lock.'}
              </pre>
            </div>

            {/* Live State Snapshot: PostgreSQL device_locks & Redis Families */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                <p className="text-xs font-bold text-slate-900">
                  PostgreSQL · <code className="font-mono text-blue-800">device_locks</code>
                </p>
                {Object.keys(authState.deviceLocks).length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada perangkat terkunci.</p>
                ) : (
                  Object.values(authState.deviceLocks).map((lock) => (
                    <div key={lock.studentUsername} className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-slate-900">{lock.studentUsername}</span>
                        <span className={`font-mono text-[11px] font-semibold ${lock.isActive ? 'text-blue-700' : 'text-slate-500'}`}>
                          {lock.isActive ? 'LOCKED' : 'UNLOCKED'}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-600">device: {lock.deviceId}</p>
                      <p className="font-mono text-[11px] text-slate-500">family: {lock.tokenFamilyId}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                <p className="text-xs font-bold text-slate-900">
                  Redis · <code className="font-mono text-blue-800">axon:auth:rt:*</code>
                </p>
                {Object.keys(authState.refreshFamilies).length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada family sesi di Redis.</p>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {Object.values(authState.refreshFamilies).map((fam) => (
                      <div key={fam.familyId} className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs space-y-0.5">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-slate-900">{fam.familyId}</span>
                          <span className={`font-mono text-[11px] font-semibold ${fam.revoked ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {fam.revoked ? 'REVOKED' : `ACTIVE (rot #${fam.rotationCount})`}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-600 truncate">token: {fam.currentToken}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Audit Trail */}
            {authState.auditLogs.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                <p className="text-xs font-bold text-slate-900">
                  Jejak Audit (<code className="font-mono text-blue-800">activity_logs</code>)
                </p>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {authState.auditLogs.map((log) => (
                    <div key={log.id} className="flex items-start gap-2 text-xs py-1 border-b border-slate-100 last:border-0">
                      {log.severity === 'error' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">[{log.status}]</span>
                      <span className="text-slate-700">{log.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: COMPLETE STAGE 1 FILE INVENTORY, ENDPOINTS & RUNBOOK */}
      {activeTab === 'inventory' && (
        <div className="space-y-8">
          {/* File Inventory */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-950">
                01. Daftar File &amp; Pembaruan Tahap 1 ({filteredFiles.length} grup modul)
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari path file atau fitur..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {LAYER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayerFilter(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                    layerFilter === opt.id
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFiles.map((file) => (
                <div key={file.path} className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <code className="font-mono text-xs font-bold text-blue-800 break-all">{file.path}</code>
                    <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                      {file.layerLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{file.summary}</p>
                  <ul className="space-y-1 pt-1 border-t border-slate-100">
                    {file.highlights.map((hl, idx) => (
                      <li key={idx} className="text-xs text-slate-600 flex items-start gap-1.5">
                        <span className="text-emerald-600 font-bold">·</span>
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          {/* 18 REST Endpoints Table */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-950">
              02. Katalog Endpoint REST Tahap 1 ({STAGE1_ENDPOINTS.length} Rute Aktif)
            </h2>
            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-semibold">Method</th>
                    <th className="py-2.5 px-4 font-semibold">Endpoint</th>
                    <th className="py-2.5 px-4 font-semibold">Proteksi &amp; RBAC</th>
                    <th className="py-2.5 px-4 font-semibold">Fungsi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {STAGE1_ENDPOINTS.map((ep) => (
                    <tr key={`${ep.method}-${ep.path}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-bold text-blue-700 whitespace-nowrap">{ep.method}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">{ep.path}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">{ep.protection}</td>
                      <td className="py-2.5 px-4 text-slate-700">{ep.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Quick Runbook */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-950">03. Perintah Cepat Menjalankan Tahap 1 Secara Lokal</h2>
                <p className="text-xs text-slate-500">Menggunakan <code className="font-mono">backend/Makefile</code> dan <code className="font-mono">deploy/docker-compose.yml</code></p>
              </div>
              <button
                type="button"
                onClick={handleCopyRunbook}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors shrink-0"
              >
                {copiedRunbook ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Perintah</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 bg-slate-950 text-slate-100 rounded-md font-mono text-xs whitespace-pre-wrap break-words">
              {STAGE1_RUNBOOK_CMD}
            </pre>
          </section>
        </div>
      )}
    </div>
  );
}
