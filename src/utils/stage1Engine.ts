export interface GradePayload {
  final_score: number;
  objective_score: number;
  essay_score: number;
  competency_breakdown?: Record<string, number>;
}

export interface EncryptedGradeHex {
  ciphertextHex: string;
  nonceHex: string;
  authTagHex: string;
  hmacSha256Hex: string;
  encryptionKeyVer: number;
  aadText: string;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/.test(clean)) {
    throw new Error('Format hex tidak valid');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function generateRandomMasterKeyHex(): string {
  const buf = new Uint8Array(32);
  globalThis.crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return copy.buffer;
}

async function deriveTenantKeys(
  masterKeyHex: string,
  tenantId: string,
  keyVersion: number,
): Promise<{ aesKey: CryptoKey; macKey: CryptoKey }> {
  const masterBytes = hexToBytes(masterKeyHex);
  if (masterBytes.byteLength !== 32) {
    throw new Error('Master key harus tepat 32 byte (64 karakter hex)');
  }

  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(masterBytes),
    'HKDF',
    false,
    ['deriveBits'],
  );

  const salt = textEncoder.encode(`axon-grade-v${keyVersion}:${tenantId}`);
  const info = textEncoder.encode('axon-aes256gcm-hmac');

  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(info),
    },
    baseKey,
    512, // 64 bytes: 32B AES-256 + 32B HMAC-SHA256
  );

  const derived = new Uint8Array(derivedBits);
  const encRaw = derived.slice(0, 32);
  const macRaw = derived.slice(32, 64);

  const aesKey = await globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encRaw),
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );

  const macKey = await globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(macRaw),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );

  return { aesKey, macKey };
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function encryptGradePayload(
  masterKeyHex: string,
  tenantId: string,
  participantId: string,
  keyVersion: number,
  payload: GradePayload,
): Promise<EncryptedGradeHex> {
  const { aesKey, macKey } = await deriveTenantKeys(masterKeyHex, tenantId, keyVersion);
  const nonce = new Uint8Array(12);
  globalThis.crypto.getRandomValues(nonce);

  const aadText = `v${keyVersion}|tenant:${tenantId}|participant:${participantId}`;
  const aadBytes = textEncoder.encode(aadText);
  const plaintext = textEncoder.encode(JSON.stringify(payload));

  const sealedBuf = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(nonce),
      additionalData: toArrayBuffer(aadBytes),
      tagLength: 128,
    },
    aesKey,
    toArrayBuffer(plaintext),
  );

  const sealed = new Uint8Array(sealedBuf);
  const ciphertext = sealed.slice(0, sealed.byteLength - 16);
  const authTag = sealed.slice(sealed.byteLength - 16);

  const macInput = concatBytes(aadBytes, nonce, ciphertext, authTag);
  const macBuf = await globalThis.crypto.subtle.sign('HMAC', macKey, toArrayBuffer(macInput));

  return {
    ciphertextHex: bytesToHex(ciphertext),
    nonceHex: bytesToHex(nonce),
    authTagHex: bytesToHex(authTag),
    hmacSha256Hex: bytesToHex(new Uint8Array(macBuf)),
    encryptionKeyVer: keyVersion,
    aadText,
  };
}

export async function decryptGradePayload(
  masterKeyHex: string,
  tenantId: string,
  participantId: string,
  enc: EncryptedGradeHex,
): Promise<GradePayload> {
  const { aesKey, macKey } = await deriveTenantKeys(masterKeyHex, tenantId, enc.encryptionKeyVer);
  const aadText = `v${enc.encryptionKeyVer}|tenant:${tenantId}|participant:${participantId}`;
  const aadBytes = textEncoder.encode(aadText);

  const nonce = hexToBytes(enc.nonceHex);
  const ciphertext = hexToBytes(enc.ciphertextHex);
  const authTag = hexToBytes(enc.authTagHex);
  const expectedMac = hexToBytes(enc.hmacSha256Hex);

  const macInput = concatBytes(aadBytes, nonce, ciphertext, authTag);
  const macValid = await globalThis.crypto.subtle.verify(
    'HMAC',
    macKey,
    toArrayBuffer(expectedMac),
    toArrayBuffer(macInput),
  );
  if (!macValid) {
    throw new Error('ErrIntegrityMismatch: verifikasi HMAC-SHA256 gagal (indikasi tampering atau lintas tenant/peserta)');
  }

  const sealed = concatBytes(ciphertext, authTag);
  try {
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(nonce),
        additionalData: toArrayBuffer(aadBytes),
        tagLength: 128,
      },
      aesKey,
      toArrayBuffer(sealed),
    );
    return JSON.parse(textDecoder.decode(plainBuf)) as GradePayload;
  } catch {
    throw new Error('ErrDecryptionFailed: dekripsi AES-256-GCM gagal');
  }
}

export function tamperCiphertextHex(enc: EncryptedGradeHex): EncryptedGradeHex {
  const bytes = hexToBytes(enc.ciphertextHex);
  if (bytes.length > 0) {
    bytes[0] = bytes[0] ^ 0xff;
  }
  return {
    ...enc,
    ciphertextHex: bytesToHex(bytes),
  };
}

// ============================================================================
// Unified Auth + 1-Device Lock + Refresh Token Family Rotation State Machine
// ============================================================================

export type SimRole = 'admin' | 'proktor' | 'guru' | 'siswa';

export interface SimDeviceLock {
  studentUsername: string;
  deviceId: string;
  fingerprint: string;
  tokenFamilyId: string;
  isActive: boolean;
  updatedAt: string;
}

export interface SimRefreshFamily {
  familyId: string;
  username: string;
  roles: SimRole[];
  deviceId: string;
  currentToken: string;
  rotationCount: number;
  revoked: boolean;
}

export interface SimAuditLog {
  id: string;
  timestamp: string;
  status: number;
  endpoint: string;
  actor: string;
  message: string;
  severity: 'ok' | 'warn' | 'error';
}

export interface AuthSimState {
  tenantSlug: string;
  deviceLocks: Record<string, SimDeviceLock>;
  refreshFamilies: Record<string, SimRefreshFamily>;
  revokedJtis: string[];
  auditLogs: SimAuditLog[];
  lastResponse: {
    status: number;
    endpoint: string;
    body: Record<string, unknown>;
  } | null;
}

const SIM_USERS: Record<string, { id: string; name: string; roles: SimRole[]; hashScheme: string }> = {
  siswa01: {
    id: 'usr-siswa-001',
    name: 'Alya Putri (XII IPA 1)',
    roles: ['siswa'],
    hashScheme: '$2y$10$ (Legacy PHP db_axon → Auto-upgrade Argon2id)',
  },
  proktor01: {
    id: 'usr-proktor-001',
    name: 'Budi Santoso (Proktor Lab 1)',
    roles: ['proktor'],
    hashScheme: '$argon2id$v=19$m=65536,t=3,p=2$',
  },
  admin: {
    id: 'usr-admin-001',
    name: 'Admin Utama SMAN 1',
    roles: ['admin'],
    hashScheme: '$argon2id$v=19$m=65536,t=3,p=2$',
  },
  guru01: {
    id: 'usr-guru-001',
    name: 'Siti Rahma, M.Pd.',
    roles: ['guru'],
    hashScheme: '$argon2id$v=19$m=65536,t=3,p=2$',
  },
};

function makeShortId(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(4, '0')}`;
}

export function createInitialAuthSimState(): AuthSimState {
  return {
    tenantSlug: 'sman1-jakarta',
    deviceLocks: {},
    refreshFamilies: {},
    revokedJtis: [],
    auditLogs: [],
    lastResponse: null,
  };
}

export function simulateLogin(
  prev: AuthSimState,
  input: { username: string; deviceId: string; fingerprint: string },
): { state: AuthSimState; issuedRefreshToken: string | null } {
  const user = SIM_USERS[input.username];
  const now = new Date().toISOString();
  const seq = prev.auditLogs.length + 1;

  if (!user) {
    const body = { error: 'username atau password salah' };
    return {
      issuedRefreshToken: null,
      state: {
        ...prev,
        lastResponse: { status: 401, endpoint: 'POST /api/v1/auth/login', body },
        auditLogs: [
          {
            id: makeShortId('log', seq),
            timestamp: now,
            status: 401,
            endpoint: 'POST /api/v1/auth/login',
            actor: input.username,
            message: 'Login gagal: kredensial tidak valid',
            severity: 'error',
          },
          ...prev.auditLogs,
        ],
      },
    };
  }

  const isStudent = user.roles.includes('siswa');
  const nextLocks = { ...prev.deviceLocks };
  const nextFamilies = { ...prev.refreshFamilies };
  let lockStatus = 'not_applicable';

  if (isStudent) {
    if (!input.deviceId.trim() || !input.fingerprint.trim()) {
      const body = { error: 'device_id dan device_fingerprint wajib disertakan untuk peserta ujian' };
      return {
        issuedRefreshToken: null,
        state: {
          ...prev,
          lastResponse: { status: 400, endpoint: 'POST /api/v1/auth/login', body },
          auditLogs: [
            {
              id: makeShortId('log', seq),
              timestamp: now,
              status: 400,
              endpoint: 'POST /api/v1/auth/login',
              actor: input.username,
              message: 'Login ditolak: device_id/fingerprint kosong',
              severity: 'warn',
            },
            ...prev.auditLogs,
          ],
        },
      };
    }

    const existing = nextLocks[input.username];
    if (existing && existing.isActive) {
      const sameDevice =
        existing.deviceId === input.deviceId.trim() &&
        existing.fingerprint === input.fingerprint.trim();
      if (!sameDevice) {
        const body = {
          error: 'akun terkunci pada perangkat lain; hubungi Proktor untuk Reset Device',
          locked_device_id: existing.deviceId,
        };
        return {
          issuedRefreshToken: null,
          state: {
            ...prev,
            lastResponse: { status: 403, endpoint: 'POST /api/v1/auth/login', body },
            auditLogs: [
              {
                id: makeShortId('log', seq),
                timestamp: now,
                status: 403,
                endpoint: 'POST /api/v1/auth/login',
                actor: input.username,
                message: `Device Lock menolak perangkat "${input.deviceId}" (terkunci pada "${existing.deviceId}")`,
                severity: 'error',
              },
              ...prev.auditLogs,
            ],
          },
        };
      }
      if (nextFamilies[existing.tokenFamilyId]) {
        nextFamilies[existing.tokenFamilyId] = {
          ...nextFamilies[existing.tokenFamilyId],
          revoked: true,
        };
      }
      lockStatus = 'matched_existing_lock';
    } else {
      lockStatus = 'newly_locked';
    }
  }

  const familyId = makeShortId('fam', seq);
  const jti = makeShortId('jti', seq);
  const rawRefresh = `${familyId}.rt_v1_${seq}`;

  if (isStudent) {
    nextLocks[input.username] = {
      studentUsername: input.username,
      deviceId: input.deviceId.trim(),
      fingerprint: input.fingerprint.trim(),
      tokenFamilyId: familyId,
      isActive: true,
      updatedAt: now,
    };
  }

  nextFamilies[familyId] = {
    familyId,
    username: input.username,
    roles: user.roles,
    deviceId: input.deviceId.trim(),
    currentToken: rawRefresh,
    rotationCount: 0,
    revoked: false,
  };

  const body = {
    token_type: 'Bearer',
    expires_in: 900,
    device_lock_status: lockStatus,
    password_hash_verified: user.hashScheme,
    jwt_claims_rs256: {
      sub: user.id,
      tid: prev.tenantSlug,
      usr: input.username,
      roles: user.roles,
      jti,
      fid: familyId,
      did: input.deviceId.trim() || undefined,
    },
    http_only_cookie: `axon_refresh_token=${rawRefresh}; HttpOnly; SameSite=Lax; Path=/api/v1/auth`,
  };

  return {
    issuedRefreshToken: rawRefresh,
    state: {
      ...prev,
      deviceLocks: nextLocks,
      refreshFamilies: nextFamilies,
      lastResponse: { status: 200, endpoint: 'POST /api/v1/auth/login', body },
      auditLogs: [
        {
          id: makeShortId('log', seq),
          timestamp: now,
          status: 200,
          endpoint: 'POST /api/v1/auth/login',
          actor: input.username,
          message: `Login RS256 berhasil (${lockStatus}, family=${familyId})`,
          severity: 'ok',
        },
        ...prev.auditLogs,
      ],
    },
  };
}

export function simulateRefresh(
  prev: AuthSimState,
  rawRefreshToken: string,
): { state: AuthSimState; rotatedRefreshToken: string | null } {
  const now = new Date().toISOString();
  const seq = prev.auditLogs.length + 1;
  const [familyId] = rawRefreshToken.split('.');
  const fam = familyId ? prev.refreshFamilies[familyId] : undefined;

  if (!fam) {
    const body = { error: 'refresh token tidak valid atau sudah kedaluwarsa' };
    return {
      rotatedRefreshToken: null,
      state: {
        ...prev,
        lastResponse: { status: 401, endpoint: 'POST /api/v1/auth/refresh', body },
        auditLogs: [
          {
            id: makeShortId('log', seq),
            timestamp: now,
            status: 401,
            endpoint: 'POST /api/v1/auth/refresh',
            actor: 'anonymous',
            message: 'Refresh ditolak: family tidak ditemukan di Redis',
            severity: 'warn',
          },
          ...prev.auditLogs,
        ],
      },
    };
  }

  if (fam.revoked || fam.currentToken !== rawRefreshToken) {
    const nextFamilies = {
      ...prev.refreshFamilies,
      [familyId]: { ...fam, revoked: true },
    };
    const body = {
      error: 'terdeteksi penyalahgunaan refresh token (reuse attack); seluruh sesi dicabut',
      revoked_redis_key: `axon:auth:revoked_family:${familyId}`,
    };
    return {
      rotatedRefreshToken: null,
      state: {
        ...prev,
        refreshFamilies: nextFamilies,
        lastResponse: { status: 401, endpoint: 'POST /api/v1/auth/refresh', body },
        auditLogs: [
          {
            id: makeShortId('log', seq),
            timestamp: now,
            status: 401,
            endpoint: 'POST /api/v1/auth/refresh',
            actor: fam.username,
            message: `REUSE ATTACK terdeteksi pada ${familyId}! Seluruh family dicabut di Redis.`,
            severity: 'error',
          },
          ...prev.auditLogs,
        ],
      },
    };
  }

  const nextRotation = fam.rotationCount + 1;
  const rotatedToken = `${familyId}.rt_v${nextRotation + 1}_${seq}`;
  const nextFamilies = {
    ...prev.refreshFamilies,
    [familyId]: {
      ...fam,
      currentToken: rotatedToken,
      rotationCount: nextRotation,
    },
  };

  const body = {
    token_type: 'Bearer',
    expires_in: 900,
    rotated_family: familyId,
    rotation_count: nextRotation,
    new_jti: makeShortId('jti', seq),
    http_only_cookie: `axon_refresh_token=${rotatedToken}; HttpOnly; SameSite=Lax`,
  };

  return {
    rotatedRefreshToken: rotatedToken,
    state: {
      ...prev,
      refreshFamilies: nextFamilies,
      lastResponse: { status: 200, endpoint: 'POST /api/v1/auth/refresh', body },
      auditLogs: [
        {
          id: makeShortId('log', seq),
          timestamp: now,
          status: 200,
          endpoint: 'POST /api/v1/auth/refresh',
          actor: fam.username,
          message: `Refresh token dirotasi (#${nextRotation}) pada ${familyId}; token lama otomatis hangus`,
          severity: 'ok',
        },
        ...prev.auditLogs,
      ],
    },
  };
}

export function simulateResetDevice(
  prev: AuthSimState,
  actorUsername: string,
  targetUsername: string,
): AuthSimState {
  const now = new Date().toISOString();
  const seq = prev.auditLogs.length + 1;
  const actor = SIM_USERS[actorUsername];

  if (!actor || (!actor.roles.includes('admin') && !actor.roles.includes('proktor'))) {
    const body = { error: 'akses ditolak: peran Anda tidak memiliki izin untuk aksi ini' };
    return {
      ...prev,
      lastResponse: { status: 403, endpoint: `POST /api/v1/auth/reset-device/${targetUsername}`, body },
      auditLogs: [
        {
          id: makeShortId('log', seq),
          timestamp: now,
          status: 403,
          endpoint: `POST /api/v1/auth/reset-device/${targetUsername}`,
          actor: actorUsername,
          message: `RBAC menolak Reset Device oleh "${actorUsername}" (hanya superadmin/admin/proktor)`,
          severity: 'error',
        },
        ...prev.auditLogs,
      ],
    };
  }

  const nextLocks = { ...prev.deviceLocks };
  const nextFamilies = { ...prev.refreshFamilies };
  const existing = nextLocks[targetUsername];
  let unlocked = 0;
  let revokedChains = 0;

  if (existing && existing.isActive) {
    nextLocks[targetUsername] = { ...existing, isActive: false, updatedAt: now };
    unlocked = 1;
    if (nextFamilies[existing.tokenFamilyId]) {
      nextFamilies[existing.tokenFamilyId] = {
        ...nextFamilies[existing.tokenFamilyId],
        revoked: true,
      };
      revokedChains = 1;
    }
  }

  const body = {
    target_user_id: SIM_USERS[targetUsername]?.id ?? targetUsername,
    unlocked_devices: unlocked,
    revoked_token_chains: revokedChains,
    message: `Kunci perangkat untuk ${targetUsername} berhasil direset oleh ${actorUsername}`,
  };

  return {
    ...prev,
    deviceLocks: nextLocks,
    refreshFamilies: nextFamilies,
    lastResponse: { status: 200, endpoint: `POST /api/v1/auth/reset-device/${targetUsername}`, body },
    auditLogs: [
      {
        id: makeShortId('log', seq),
        timestamp: now,
        status: 200,
        endpoint: `POST /api/v1/auth/reset-device/${targetUsername}`,
        actor: actorUsername,
        message: `Reset Device sukses untuk ${targetUsername} (${unlocked} perangkat dibuka, ${revokedChains} family dicabut)`,
        severity: 'ok',
      },
      ...prev.auditLogs,
    ],
  };
}
