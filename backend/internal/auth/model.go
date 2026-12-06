package auth

import (
	"time"

	"github.com/google/uuid"
)

// UserRecord merepresentasikan baris tabel `users` beserta peran RBAC-nya.
type UserRecord struct {
	ID           uuid.UUID  `json:"id"`
	TenantID     uuid.UUID  `json:"tenant_id"`
	Username     string     `json:"username"`
	Email        *string    `json:"email,omitempty"`
	NamaLengkap  string     `json:"nama_lengkap"`
	PasswordHash string     `json:"-"`
	FotoURL      *string    `json:"foto_url,omitempty"`
	IsAktif      bool       `json:"is_aktif"`
	Roles        []string   `json:"roles"`
	LastLoginAt  *time.Time `json:"last_login_at,omitempty"`
}

// DeviceLockRecord merepresentasikan baris tabel `device_locks` untuk penguncian perangkat siswa.
type DeviceLockRecord struct {
	ID                uuid.UUID  `json:"id"`
	TenantID          uuid.UUID  `json:"tenant_id"`
	StudentUserID     uuid.UUID  `json:"student_user_id"`
	DeviceID          string     `json:"device_id"`
	DeviceFingerprint string     `json:"device_fingerprint"`
	UserAgent         string     `json:"user_agent"`
	IPAddress         string     `json:"ip_address"`
	TokenFamilyID     *uuid.UUID `json:"token_family_id,omitempty"`
	RiskFlags         []string   `json:"risk_flags"`
	IsActive          bool       `json:"is_active"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

// LoginRequest adalah payload JSON untuk POST /api/v1/auth/login.
type LoginRequest struct {
	Username          string   `json:"username"`
	Password          string   `json:"password"`
	DeviceID          string   `json:"device_id"`
	DeviceFingerprint string   `json:"device_fingerprint"`
	RiskFlags         []string `json:"risk_flags,omitempty"`
}

// AuthUserDTO adalah ringkasan profil aman yang dikembalikan ke klien.
type AuthUserDTO struct {
	ID          uuid.UUID `json:"id"`
	TenantID    uuid.UUID `json:"tenant_id"`
	Username    string    `json:"username"`
	Email       *string   `json:"email,omitempty"`
	NamaLengkap string    `json:"nama_lengkap"`
	FotoURL     *string   `json:"foto_url,omitempty"`
	Roles       []string  `json:"roles"`
}

// LoginResponse dikembalikan bersama cookie HttpOnly `axon_refresh_token`.
type LoginResponse struct {
	AccessToken      string      `json:"access_token"`
	TokenType        string      `json:"token_type"`
	ExpiresIn        int64       `json:"expires_in"`
	User             AuthUserDTO `json:"user"`
	DeviceLockStatus string      `json:"device_lock_status"`
}

// RefreshResponse dikembalikan saat rotasi token berhasil.
type RefreshResponse struct {
	AccessToken string `json:"access_token"`
	TokenType   string `json:"token_type"`
	ExpiresIn   int64  `json:"expires_in"`
}

// ResetDeviceResponse dikembalikan saat Admin/Proktor membuka kunci perangkat siswa.
type ResetDeviceResponse struct {
	TargetUserID       uuid.UUID `json:"target_user_id"`
	UnlockedDevices    int64     `json:"unlocked_devices"`
	RevokedTokenChains int       `json:"revoked_token_chains"`
	Message            string    `json:"message"`
}

// RefreshFamilyState disimpan di Redis pada key `axon:auth:rt:{family_id}`
// untuk mendukung rotasi refresh token dan deteksi reuse attack.
type RefreshFamilyState struct {
	FamilyID          string    `json:"family_id"`
	TenantID          uuid.UUID `json:"tenant_id"`
	UserID            uuid.UUID `json:"user_id"`
	Username          string    `json:"username"`
	Roles             []string  `json:"roles"`
	DeviceID          string    `json:"device_id"`
	DeviceFingerprint string    `json:"device_fingerprint"`
	TokenHash         string    `json:"token_hash"`
	RotatedAt         time.Time `json:"rotated_at"`
}
