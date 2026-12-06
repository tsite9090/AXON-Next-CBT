import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialAuthSimState,
  decryptGradePayload,
  encryptGradePayload,
  generateRandomMasterKeyHex,
  simulateLogin,
  simulateRefresh,
  simulateResetDevice,
  tamperCiphertextHex,
} from './stage1Engine.ts';

test('AES-256-GCM + HKDF + HMAC-SHA256 round-trip, tamper detection, and cross-tenant isolation', async () => {
  const masterKey = generateRandomMasterKeyHex();
  const payload = {
    final_score: 94.5,
    objective_score: 74.5,
    essay_score: 20.0,
    competency_breakdown: { 'CP-MAT-01': 96, 'CP-MAT-02': 92 },
  };

  const encrypted = await encryptGradePayload(masterKey, 'sman1-jakarta', 'part-001', 1, payload);
  assert.equal(encrypted.nonceHex.length, 24); // 12 bytes
  assert.equal(encrypted.authTagHex.length, 32); // 16 bytes
  assert.equal(encrypted.hmacSha256Hex.length, 64); // 32 bytes SHA-256

  const decrypted = await decryptGradePayload(masterKey, 'sman1-jakarta', 'part-001', encrypted);
  assert.deepEqual(decrypted, payload);

  // Cross-tenant replay must fail integrity verification
  await assert.rejects(
    () => decryptGradePayload(masterKey, 'sman2-bandung', 'part-001', encrypted),
    /ErrIntegrityMismatch/,
  );

  // Cross-participant swap must fail integrity verification
  await assert.rejects(
    () => decryptGradePayload(masterKey, 'sman1-jakarta', 'part-999', encrypted),
    /ErrIntegrityMismatch/,
  );

  // 1-bit ciphertext tampering must fail integrity verification
  const tampered = tamperCiphertextHex(encrypted);
  await assert.rejects(
    () => decryptGradePayload(masterKey, 'sman1-jakarta', 'part-001', tampered),
    /ErrIntegrityMismatch/,
  );
});

test('Unified Auth enforces 1-Device Lock, detects Refresh Reuse Attack, and allows Proktor Reset Device', () => {
  let state = createInitialAuthSimState();

  // 1. Siswa login di perangkat 1 -> 200 OK & device terkunci
  const login1 = simulateLogin(state, {
    username: 'siswa01',
    deviceId: 'chromebook-lab1-07',
    fingerprint: 'fp-lab1-07',
  });
  state = login1.state;
  assert.equal(state.lastResponse?.status, 200);
  assert.equal(state.deviceLocks.siswa01.isActive, true);
  assert.ok(login1.issuedRefreshToken);

  // 2. Siswa mencoba login di perangkat 2 -> 403 Forbidden (Device Lock)
  const login2 = simulateLogin(state, {
    username: 'siswa01',
    deviceId: 'hp-pribadi-99',
    fingerprint: 'fp-hp-99',
  });
  state = login2.state;
  assert.equal(state.lastResponse?.status, 403);

  // 3. Refresh token rotation -> 200 OK + token baru
  const oldToken = login1.issuedRefreshToken!;
  const ref1 = simulateRefresh(state, oldToken);
  state = ref1.state;
  assert.equal(state.lastResponse?.status, 200);
  assert.ok(ref1.rotatedRefreshToken);

  // 4. Replay token lama -> 401 Reuse Attack & seluruh family dicabut
  const reuse = simulateRefresh(state, oldToken);
  state = reuse.state;
  assert.equal(state.lastResponse?.status, 401);
  const famId = oldToken.split('.')[0];
  assert.equal(state.refreshFamilies[famId].revoked, true);

  // 5. Guru mencoba Reset Device -> 403 RBAC ditolak
  state = simulateResetDevice(state, 'guru01', 'siswa01');
  assert.equal(state.lastResponse?.status, 403);

  // 6. Proktor melakukan Reset Device -> 200 OK & siswa bisa login dari perangkat 2
  state = simulateResetDevice(state, 'proktor01', 'siswa01');
  assert.equal(state.lastResponse?.status, 200);
  assert.equal(state.deviceLocks.siswa01.isActive, false);

  const login3 = simulateLogin(state, {
    username: 'siswa01',
    deviceId: 'hp-pribadi-99',
    fingerprint: 'fp-hp-99',
  });
  assert.equal(login3.state.lastResponse?.status, 200);
  assert.equal(login3.state.deviceLocks.siswa01.deviceId, 'hp-pribadi-99');
});
