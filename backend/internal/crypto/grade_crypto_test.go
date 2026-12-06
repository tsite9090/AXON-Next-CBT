package crypto

import (
	"crypto/rand"
	"errors"
	"testing"
)

func randomKey(t *testing.T) []byte {
	t.Helper()
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatalf("failed to generate key: %v", err)
	}
	return key
}

func TestGradeCrypto_EncryptDecryptRoundTrip(t *testing.T) {
	svc, err := NewGradeCrypto(1, randomKey(t))
	if err != nil {
		t.Fatalf("NewGradeCrypto error: %v", err)
	}

	input := GradePayload{
		FinalScore:     92.75,
		ObjectiveScore: 72.75,
		EssayScore:     20.00,
		CompetencyBreakdown: map[string]float64{
			"CP-MAT-01": 95.0,
			"CP-MAT-02": 88.5,
		},
	}

	enc, err := svc.Encrypt("tenant-sman1", "participant-001", input)
	if err != nil {
		t.Fatalf("Encrypt failed: %v", err)
	}

	if len(enc.Nonce) != 12 {
		t.Fatalf("expected 12-byte nonce, got %d", len(enc.Nonce))
	}
	if len(enc.AuthTag) != 16 {
		t.Fatalf("expected 16-byte GCM auth tag, got %d", len(enc.AuthTag))
	}
	if len(enc.HMACSHA256) != 64 {
		t.Fatalf("expected 64-char hex HMAC, got %d", len(enc.HMACSHA256))
	}

	dec, err := svc.Decrypt("tenant-sman1", "participant-001", *enc)
	if err != nil {
		t.Fatalf("Decrypt failed: %v", err)
	}

	if dec.FinalScore != input.FinalScore || dec.EssayScore != input.EssayScore {
		t.Fatalf("mismatch after decrypt: got %+v, want %+v", dec, input)
	}
	if dec.CompetencyBreakdown["CP-MAT-02"] != 88.5 {
		t.Fatalf("expected CP-MAT-02=88.5, got %v", dec.CompetencyBreakdown["CP-MAT-02"])
	}
}

func TestGradeCrypto_DetectsTamperingAndCrossTenantReplay(t *testing.T) {
	svc, err := NewGradeCrypto(1, randomKey(t))
	if err != nil {
		t.Fatalf("NewGradeCrypto error: %v", err)
	}

	enc, err := svc.Encrypt("tenant-a", "participant-100", GradePayload{FinalScore: 84.5})
	if err != nil {
		t.Fatalf("Encrypt failed: %v", err)
	}

	// 1. Cross-tenant replay harus ditolak
	if _, err := svc.Decrypt("tenant-b", "participant-100", *enc); !errors.Is(err, ErrIntegrityMismatch) {
		t.Fatalf("expected ErrIntegrityMismatch on cross-tenant replay, got %v", err)
	}

	// 2. Cross-participant copy/paste di DB harus ditolak (AAD binding)
	if _, err := svc.Decrypt("tenant-a", "participant-999", *enc); !errors.Is(err, ErrIntegrityMismatch) {
		t.Fatalf("expected ErrIntegrityMismatch on participant swap, got %v", err)
	}

	// 3. Modifikasi 1 bit ciphertext harus terdeteksi
	tampered := *enc
	tampered.Ciphertext = append([]byte(nil), enc.Ciphertext...)
	tampered.Ciphertext[0] ^= 0xFF
	if _, err := svc.Decrypt("tenant-a", "participant-100", tampered); !errors.Is(err, ErrIntegrityMismatch) {
		t.Fatalf("expected ErrIntegrityMismatch on tampered ciphertext, got %v", err)
	}
}

func TestGradeCrypto_KeyRotationSupportsLegacyVersion(t *testing.T) {
	v1Key := randomKey(t)
	v2Key := randomKey(t)

	svcV1, err := NewGradeCrypto(1, v1Key)
	if err != nil {
		t.Fatalf("v1 init: %v", err)
	}
	encOld, err := svcV1.Encrypt("tenant-a", "part-77", GradePayload{FinalScore: 78.25})
	if err != nil {
		t.Fatalf("v1 encrypt: %v", err)
	}

	svcV2, err := NewGradeCrypto(2, v2Key)
	if err != nil {
		t.Fatalf("v2 init: %v", err)
	}
	if err := svcV2.RegisterLegacyKey(1, v1Key); err != nil {
		t.Fatalf("register legacy key: %v", err)
	}

	decOld, err := svcV2.Decrypt("tenant-a", "part-77", *encOld)
	if err != nil {
		t.Fatalf("v2 failed to decrypt v1 record: %v", err)
	}
	if decOld.FinalScore != 78.25 {
		t.Fatalf("expected 78.25, got %v", decOld.FinalScore)
	}
}
