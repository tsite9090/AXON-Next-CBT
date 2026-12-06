package auth

import (
	"strings"
	"testing"

	"golang.org/x/crypto/bcrypt"
)

func TestPasswordArgon2idRoundTrip(t *testing.T) {
	secret := "AxonCBT#2026!"
	hash, err := HashPasswordArgon2id(secret)
	if err != nil {
		t.Fatalf("HashPasswordArgon2id failed: %v", err)
	}
	if !strings.HasPrefix(hash, "$argon2id$v=19$") {
		t.Fatalf("unexpected hash prefix: %s", hash)
	}
	if NeedsRehash(hash) {
		t.Fatalf("argon2id hash should not require rehash")
	}

	ok, err := VerifyPassword(secret, hash)
	if err != nil || !ok {
		t.Fatalf("expected valid password verification, ok=%v err=%v", ok, err)
	}

	ok, err = VerifyPassword("salah-password", hash)
	if err != nil || ok {
		t.Fatalf("expected wrong password to fail, ok=%v err=%v", ok, err)
	}
}

func TestPasswordLegacyPHPBcryptVerification(t *testing.T) {
	secret := "SiswaLegacy123"
	rawBcrypt, err := bcrypt.GenerateFromPassword([]byte(secret), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("generate bcrypt failed: %v", err)
	}

	// Simulasi hash PHP password_hash() dengan prefix $2y$ dari db_axon
	phpHash := "$2y$" + string(rawBcrypt[4:])
	if !NeedsRehash(phpHash) {
		t.Fatalf("legacy bcrypt hash should be flagged for transparent rehash")
	}

	ok, err := VerifyPassword(secret, phpHash)
	if err != nil || !ok {
		t.Fatalf("expected PHP $2y$ bcrypt verification to pass, ok=%v err=%v", ok, err)
	}

	ok, err = VerifyPassword("wrong-secret", phpHash)
	if err != nil || ok {
		t.Fatalf("expected wrong password on PHP bcrypt to fail, ok=%v err=%v", ok, err)
	}
}
