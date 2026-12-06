package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"golang.org/x/crypto/hkdf"
)

var (
	ErrInvalidMasterKey    = errors.New("master key harus tepat 32 byte (256-bit)")
	ErrIntegrityMismatch   = errors.New("verifikasi integritas HMAC-SHA256 nilai gagal (indikasi tampering)")
	ErrDecryptionFailed    = errors.New("dekripsi AES-256-GCM gagal (kunci, tenant, atau ciphertext tidak cocok)")
)

// GradePayload adalah struktur terverifikasi yang dienkripsi tingkat kolom di PostgreSQL.
type GradePayload struct {
	FinalScore         float64            `json:"final_score"`
	ObjectiveScore     float64            `json:"objective_score"`
	EssayScore         float64            `json:"essay_score"`
	CompetencyBreakdown map[string]float64 `json:"competency_breakdown,omitempty"`
}

// EncryptedGrade menyimpan representasi siap simpan ke kolom BYTEA + CHAR(64) di `exam_participants`.
type EncryptedGrade struct {
	Ciphertext        []byte
	Nonce             []byte // 12-byte GCM IV
	AuthTag           []byte // 16-byte GCM authentication tag
	HMACSHA256        string // 64 hex chars untuk audit integritas terpisah
	EncryptionKeyVer  int16
}

// GradeCrypto mengelola enkripsi AES-256-GCM + derivasi kunci HKDF per tenant + HMAC-SHA256.
type GradeCrypto struct {
	keysByVersion  map[int16][]byte
	currentVersion int16
}

// NewGradeCrypto membuat layanan enkripsi nilai dengan dukungan rotasi kunci berbasis versi.
func NewGradeCrypto(currentVersion int16, masterKey []byte) (*GradeCrypto, error) {
	if len(masterKey) != 32 {
		return nil, ErrInvalidMasterKey
	}
	keyCopy := make([]byte, 32)
	copy(keyCopy, masterKey)

	return &GradeCrypto{
		keysByVersion: map[int16][]byte{
			currentVersion: keyCopy,
		},
		currentVersion: currentVersion,
	}, nil
}

// RegisterLegacyKey mendaftarkan kunci versi lama agar nilai historis tetap bisa didekripsi saat rotasi kunci.
func (g *GradeCrypto) RegisterLegacyKey(version int16, masterKey []byte) error {
	if len(masterKey) != 32 {
		return ErrInvalidMasterKey
	}
	keyCopy := make([]byte, 32)
	copy(keyCopy, masterKey)
	g.keysByVersion[version] = keyCopy
	return nil
}

// Encrypt mengenkripsi GradePayload dengan DEK unik per tenant (HKDF-SHA256), AAD terikat ke
// (tenantID, participantID), dan menghasilkan HMAC-SHA256 untuk deteksi modifikasi database.
func (g *GradeCrypto) Encrypt(tenantID, participantID string, payload GradePayload) (*EncryptedGrade, error) {
	masterKey := g.keysByVersion[g.currentVersion]
	encKey, macKey, err := deriveTenantKeys(masterKey, tenantID, g.currentVersion)
	if err != nil {
		return nil, err
	}

	plaintext, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal grade payload: %w", err)
	}

	block, err := aes.NewCipher(encKey)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}

	nonce := make([]byte, gcm.NonceSize()) // 12 bytes
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, fmt.Errorf("generate nonce: %w", err)
	}

	aad := buildAAD(tenantID, participantID, g.currentVersion)
	sealed := gcm.Seal(nil, nonce, plaintext, aad)

	// Pisahkan ciphertext murni dan 16-byte GCM AuthTag sesuai kolom DB V2
	tagSize := gcm.Overhead()
	ctLen := len(sealed) - tagSize
	ciphertext := make([]byte, ctLen)
	authTag := make([]byte, tagSize)
	copy(ciphertext, sealed[:ctLen])
	copy(authTag, sealed[ctLen:])

	macHex := computeGradeHMAC(macKey, aad, nonce, ciphertext, authTag)

	return &EncryptedGrade{
		Ciphertext:       ciphertext,
		Nonce:            nonce,
		AuthTag:          authTag,
		HMACSHA256:       macHex,
		EncryptionKeyVer: g.currentVersion,
	}, nil
}

// Decrypt memverifikasi HMAC-SHA256 (constant-time) sebelum mendekripsi AES-256-GCM.
func (g *GradeCrypto) Decrypt(tenantID, participantID string, enc EncryptedGrade) (*GradePayload, error) {
	masterKey, ok := g.keysByVersion[enc.EncryptionKeyVer]
	if !ok {
		return nil, fmt.Errorf("versi kunci enkripsi %d tidak terdaftar", enc.EncryptionKeyVer)
	}

	encKey, macKey, err := deriveTenantKeys(masterKey, tenantID, enc.EncryptionKeyVer)
	if err != nil {
		return nil, err
	}

	aad := buildAAD(tenantID, participantID, enc.EncryptionKeyVer)

	// 1. Verifikasi HMAC-SHA256 terlebih dahulu (Encrypt-then-MAC defense-in-depth)
	expectedMAC := computeGradeHMAC(macKey, aad, enc.Nonce, enc.Ciphertext, enc.AuthTag)
	if !hmac.Equal([]byte(expectedMAC), []byte(enc.HMACSHA256)) {
		return nil, ErrIntegrityMismatch
	}

	// 2. Dekripsi AES-256-GCM
	block, err := aes.NewCipher(encKey)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}

	if len(enc.Nonce) != gcm.NonceSize() || len(enc.AuthTag) != gcm.Overhead() {
		return nil, ErrDecryptionFailed
	}

	sealed := make([]byte, 0, len(enc.Ciphertext)+len(enc.AuthTag))
	sealed = append(sealed, enc.Ciphertext...)
	sealed = append(sealed, enc.AuthTag...)

	plaintext, err := gcm.Open(nil, enc.Nonce, sealed, aad)
	if err != nil {
		return nil, ErrDecryptionFailed
	}

	var payload GradePayload
	if err := json.Unmarshal(plaintext, &payload); err != nil {
		return nil, fmt.Errorf("unmarshal decrypted grade: %w", err)
	}
	return &payload, nil
}

func deriveTenantKeys(masterKey []byte, tenantID string, version int16) (encKey []byte, macKey []byte, err error) {
	salt := []byte(fmt.Sprintf("axon-grade-v%d:%s", version, tenantID))
	reader := hkdf.New(sha256.New, masterKey, salt, []byte("axon-aes256gcm-hmac"))
	derived := make([]byte, 64) // 32 byte AES-256 key + 32 byte HMAC-SHA256 key
	if _, err := io.ReadFull(reader, derived); err != nil {
		return nil, nil, fmt.Errorf("derive tenant DEK via HKDF: %w", err)
	}
	return derived[:32], derived[32:], nil
}

func buildAAD(tenantID, participantID string, version int16) []byte {
	return []byte(fmt.Sprintf("v%d|tenant:%s|participant:%s", version, tenantID, participantID))
}

func computeGradeHMAC(macKey, aad, nonce, ciphertext, authTag []byte) string {
	h := hmac.New(sha256.New, macKey)
	h.Write(aad)
	h.Write(nonce)
	h.Write(ciphertext)
	h.Write(authTag)
	return hex.EncodeToString(h.Sum(nil))
}
