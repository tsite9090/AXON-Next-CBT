package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"

	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/bcrypt"
)

const (
	argonMemory      uint32 = 64 * 1024 // 64 MiB
	argonIterations  uint32 = 3
	argonParallelism uint8  = 2
	argonSaltLen     uint32 = 16
	argonKeyLen      uint32 = 32
)

// HashPasswordArgon2id menghasilkan hash password standar PHC string format Argon2id.
func HashPasswordArgon2id(password string) (string, error) {
	if len(password) == 0 {
		return "", errors.New("password tidak boleh kosong")
	}

	salt := make([]byte, argonSaltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generate argon2id salt: %w", err)
	}

	hash := argon2.IDKey([]byte(password), salt, argonIterations, argonMemory, argonParallelism, argonKeyLen)
	b64Salt := base64.RawStdEncoding.EncodeToString(salt)
	b64Hash := base64.RawStdEncoding.EncodeToString(hash)

	return fmt.Sprintf(
		"$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version, argonMemory, argonIterations, argonParallelism, b64Salt, b64Hash,
	), nil
}

// VerifyPassword memverifikasi password terhadap hash Argon2id maupun hash bcrypt
// hasil migrasi PHP/Laravel ($2y$, $2a$, $2b$) dari database lama `db_axon`.
func VerifyPassword(password, encodedHash string) (bool, error) {
	if password == "" || encodedHash == "" {
		return false, nil
	}

	switch {
	case strings.HasPrefix(encodedHash, "$argon2id$"):
		return verifyArgon2id(password, encodedHash)
	case strings.HasPrefix(encodedHash, "$2y$"),
		strings.HasPrefix(encodedHash, "$2a$"),
		strings.HasPrefix(encodedHash, "$2b$"):
		return verifyBcrypt(password, encodedHash)
	default:
		return false, errors.New("format hash password tidak didukung")
	}
}

// NeedsRehash mengembalikan true jika hash lama (mis. bcrypt dari db_axon PHP)
// sebaiknya di-upgrade otomatis ke Argon2id setelah pengguna berhasil login.
func NeedsRehash(encodedHash string) bool {
	return !strings.HasPrefix(encodedHash, "$argon2id$")
}

func verifyBcrypt(password, encodedHash string) (bool, error) {
	// PHP password_hash() memakai prefix $2y$; golang.org/x/crypto/bcrypt menerima $2a$/$2b$.
	normalized := encodedHash
	if strings.HasPrefix(normalized, "$2y$") {
		normalized = "$2a$" + normalized[4:]
	}

	err := bcrypt.CompareHashAndPassword([]byte(normalized), []byte(password))
	if err == nil {
		return true, nil
	}
	if errors.Is(err, bcrypt.ErrMismatchedHashAndPassword) {
		return false, nil
	}
	return false, fmt.Errorf("verifikasi bcrypt: %w", err)
}

func verifyArgon2id(password, encodedHash string) (bool, error) {
	parts := strings.Split(encodedHash, "$")
	if len(parts) != 6 {
		return false, errors.New("format hash argon2id tidak valid")
	}

	var version int
	if _, err := fmt.Sscanf(parts[2], "v=%d", &version); err != nil {
		return false, fmt.Errorf("parse versi argon2id: %w", err)
	}
	if version != argon2.Version {
		return false, fmt.Errorf("versi argon2id tidak didukung: %d", version)
	}

	var memory, iterations uint32
	var parallelism uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &memory, &iterations, &parallelism); err != nil {
		return false, fmt.Errorf("parse parameter argon2id: %w", err)
	}

	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		return false, fmt.Errorf("decode salt argon2id: %w", err)
	}

	expectedHash, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil {
		return false, fmt.Errorf("decode digest argon2id: %w", err)
	}
	if len(expectedHash) == 0 {
		return false, errors.New("digest argon2id kosong")
	}

	computed := argon2.IDKey([]byte(password), salt, iterations, memory, parallelism, uint32(len(expectedHash)))
	return subtle.ConstantTimeCompare(computed, expectedHash) == 1, nil
}
