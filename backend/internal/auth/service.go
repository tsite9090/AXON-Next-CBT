package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"strings"
	"time"

	"github.com/axon-edtech/backend/internal/platform"
	"github.com/axon-edtech/backend/internal/platform/middleware"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

var (
	ErrInvalidCredentials = errors.New("username atau password salah")
	ErrAccountDisabled    = errors.New("akun Anda sedang dinonaktifkan")
	ErrDeviceRequired     = errors.New("device_id dan device_fingerprint wajib disertakan untuk peserta ujian")
	ErrDeviceLocked       = errors.New("akun terkunci pada perangkat lain; hubungi Proktor untuk Reset Device")
	ErrInvalidRefresh     = errors.New("refresh token tidak valid atau sudah kedaluwarsa")
	ErrRefreshTokenReused = errors.New("terdeteksi penyalahgunaan refresh token (reuse attack); seluruh sesi dicabut")
)

// Service mengelola alur bisnis Unified Auth RS256, Device Lock siswa, rotasi refresh token, dan pencabutan sesi.
type Service struct {
	repo *Repository
	rdb  *redis.Client
	cfg  *platform.Config
}

func NewService(repo *Repository, rdb *redis.Client, cfg *platform.Config) *Service {
	return &Service{
		repo: repo,
		rdb:  rdb,
		cfg:  cfg,
	}
}

// Login memverifikasi kredensial (bcrypt legacy PHP $2y$/$2a$ atau Argon2id),
// menegakkan Device Lock 1-perangkat untuk siswa, lalu menerbitkan Access Token RS256 (15m)
// dan opaque Refresh Token yang terikat pada token_family_id di Redis.
func (s *Service) Login(
	ctx context.Context,
	tenantID uuid.UUID,
	req LoginRequest,
	userAgent, rawIP string,
) (*LoginResponse, string, error) {
	if strings.TrimSpace(req.Username) == "" || req.Password == "" {
		return nil, "", ErrInvalidCredentials
	}

	user, err := s.repo.FindUserByUsername(ctx, tenantID, req.Username)
	if err != nil {
		if errors.Is(err, ErrUserNotFound) {
			return nil, "", ErrInvalidCredentials
		}
		return nil, "", err
	}

	if !user.IsAktif {
		return nil, "", ErrAccountDisabled
	}

	ok, err := VerifyPassword(req.Password, user.PasswordHash)
	if err != nil || !ok {
		return nil, "", ErrInvalidCredentials
	}

	// Transparent rehash: otomatis upgrade bcrypt legacy db_axon -> Argon2id saat login sukses
	if NeedsRehash(user.PasswordHash) {
		if upgraded, hashErr := HashPasswordArgon2id(req.Password); hashErr == nil {
			_ = s.repo.UpdatePasswordHash(ctx, tenantID, user.ID, upgraded)
		}
	}

	ipAddr := sanitizeIP(rawIP)
	deviceID := strings.TrimSpace(req.DeviceID)
	fingerprint := normalizeFingerprint(req.DeviceFingerprint)
	familyUUID := uuid.New()
	familyID := familyUUID.String()

	isStudent := hasRole(user.Roles, "siswa")
	lockStatus := "not_applicable"

	if isStudent {
		if deviceID == "" || fingerprint == "" {
			return nil, "", ErrDeviceRequired
		}

		existingLock, err := s.repo.GetActiveDeviceLock(ctx, tenantID, user.ID)
		if err != nil {
			return nil, "", err
		}

		if existingLock != nil {
			sameDevice := existingLock.DeviceID == deviceID && existingLock.DeviceFingerprint == fingerprint
			if !sameDevice {
				_ = s.repo.LogActivity(
					ctx, tenantID, &user.ID, user.NamaLengkap, "siswa",
					fmt.Sprintf("Login ditolak oleh Device Lock: perangkat baru (%s) berbeda dari perangkat terkunci (%s)", deviceID, existingLock.DeviceID),
					"keamanan", ipAddr,
				)
				return nil, "", ErrDeviceLocked
			}
			// Cabut rantai refresh token lama milik perangkat yang sama agar 1 perangkat = 1 sesi aktif
			if existingLock.TokenFamilyID != nil {
				oldFam := existingLock.TokenFamilyID.String()
				_ = s.revokeTokenFamily(ctx, oldFam)
			}
			lockStatus = "matched_existing_lock"
		} else {
			lockStatus = "newly_locked"
		}

		if err := s.repo.UpsertDeviceLock(ctx, &DeviceLockRecord{
			TenantID:          tenantID,
			StudentUserID:     user.ID,
			DeviceID:          deviceID,
			DeviceFingerprint: fingerprint,
			UserAgent:         sanitizeUserAgent(userAgent),
			IPAddress:         ipAddr,
			TokenFamilyID:     &familyUUID,
			RiskFlags:         req.RiskFlags,
		}); err != nil {
			return nil, "", err
		}
	}

	accessToken, err := s.signAccessToken(user, familyID, deviceID)
	if err != nil {
		return nil, "", err
	}

	rawRefresh, tokenHash, err := generateRefreshToken(familyID)
	if err != nil {
		return nil, "", err
	}

	state := RefreshFamilyState{
		FamilyID:          familyID,
		TenantID:          tenantID,
		UserID:            user.ID,
		Username:          user.Username,
		Roles:             user.Roles,
		DeviceID:          deviceID,
		DeviceFingerprint: fingerprint,
		TokenHash:         tokenHash,
		RotatedAt:         time.Now().UTC(),
	}
	if err := s.saveRefreshFamily(ctx, state); err != nil {
		return nil, "", err
	}

	_ = s.repo.UpdateLastLogin(ctx, tenantID, user.ID)
	_ = s.repo.LogActivity(
		ctx, tenantID, &user.ID, user.NamaLengkap, primaryRole(user.Roles),
		fmt.Sprintf("Login berhasil (device_lock=%s)", lockStatus),
		"auth", ipAddr,
	)

	resp := &LoginResponse{
		AccessToken: accessToken,
		TokenType:   "Bearer",
		ExpiresIn:   int64(s.cfg.AccessTTL.Seconds()),
		User: AuthUserDTO{
			ID:          user.ID,
			TenantID:    user.TenantID,
			Username:    user.Username,
			Email:       user.Email,
			NamaLengkap: user.NamaLengkap,
			FotoURL:     user.FotoURL,
			Roles:       user.Roles,
		},
		DeviceLockStatus: lockStatus,
	}
	return resp, rawRefresh, nil
}

// Refresh melakukan rotasi refresh token berbasis `token_family_id` di Redis.
// Jika refresh token lama dipakai ulang (mismatch hash / family sudah terpakai),
// seluruh family langsung dicabut untuk mencegah session hijacking.
func (s *Service) Refresh(
	ctx context.Context,
	tenantID uuid.UUID,
	rawRefreshToken, deviceFingerprint, rawIP string,
) (*RefreshResponse, string, error) {
	familyID, incomingHash, ok := parseRefreshToken(rawRefreshToken)
	if !ok {
		return nil, "", ErrInvalidRefresh
	}

	// Cek apakah family ini sudah dicabut sebelumnya
	revokedKey := fmt.Sprintf("axon:auth:revoked_family:%s", familyID)
	if exists, err := s.rdb.Exists(ctx, revokedKey).Result(); err == nil && exists > 0 {
		return nil, "", ErrRefreshTokenReused
	}

	stateKey := fmt.Sprintf("axon:auth:rt:%s", familyID)
	rawState, err := s.rdb.Get(ctx, stateKey).Bytes()
	if err != nil {
		if errors.Is(err, redis.Nil) {
			return nil, "", ErrInvalidRefresh
		}
		return nil, "", fmt.Errorf("read refresh family from redis: %w", err)
	}

	var state RefreshFamilyState
	if err := json.Unmarshal(rawState, &state); err != nil {
		return nil, "", ErrInvalidRefresh
	}

	// Isolasi tenant
	if state.TenantID != tenantID {
		return nil, "", ErrInvalidRefresh
	}

	// Deteksi Refresh Token Reuse Attack (constant-time comparison)
	if subtle.ConstantTimeCompare([]byte(state.TokenHash), []byte(incomingHash)) != 1 {
		_ = s.revokeTokenFamily(ctx, familyID)
		_ = s.repo.LogActivity(
			ctx, tenantID, &state.UserID, state.Username, primaryRole(state.Roles),
			fmt.Sprintf("PERINGATAN KEAMANAN: Refresh token reuse terdeteksi pada family %s; seluruh sesi dicabut", familyID),
			"keamanan", sanitizeIP(rawIP),
		)
		return nil, "", ErrRefreshTokenReused
	}

	// Jika klien menyertakan header X-Device-Fingerprint pada sesi siswa, pastikan cocok
	if state.DeviceFingerprint != "" && strings.TrimSpace(deviceFingerprint) != "" {
		if normalizeFingerprint(deviceFingerprint) != state.DeviceFingerprint {
			_ = s.revokeTokenFamily(ctx, familyID)
			return nil, "", ErrDeviceLocked
		}
	}

	// Pastikan user masih aktif dan role terbaru ditarik dari PostgreSQL
	user, err := s.repo.FindUserByID(ctx, tenantID, state.UserID)
	if err != nil || !user.IsAktif {
		_ = s.revokeTokenFamily(ctx, familyID)
		return nil, "", ErrAccountDisabled
	}

	// Rotasi refresh token baru pada family yang sama
	newRawRefresh, newHash, err := generateRefreshToken(familyID)
	if err != nil {
		return nil, "", err
	}

	state.Roles = user.Roles
	state.TokenHash = newHash
	state.RotatedAt = time.Now().UTC()
	if err := s.saveRefreshFamily(ctx, state); err != nil {
		return nil, "", err
	}

	newAccessToken, err := s.signAccessToken(user, familyID, state.DeviceID)
	if err != nil {
		return nil, "", err
	}

	return &RefreshResponse{
		AccessToken: newAccessToken,
		TokenType:   "Bearer",
		ExpiresIn:   int64(s.cfg.AccessTTL.Seconds()),
	}, newRawRefresh, nil
}

// Logout mencabut jti access token saat ini dan seluruh token_family_id ke Redis blacklist.
func (s *Service) Logout(
	ctx context.Context,
	tenantID, userID uuid.UUID,
	actorName, actorRole, jti string,
	accessExp time.Time,
	familyID, rawIP string,
) error {
	pipe := s.rdb.Pipeline()

	if jti != "" {
		ttl := time.Until(accessExp)
		if ttl <= 0 {
			ttl = time.Minute
		}
		pipe.Set(ctx, fmt.Sprintf("axon:auth:revoked:%s", jti), "1", ttl)
	}
	if familyID != "" {
		pipe.Del(ctx, fmt.Sprintf("axon:auth:rt:%s", familyID))
		pipe.Set(ctx, fmt.Sprintf("axon:auth:revoked_family:%s", familyID), "1", s.cfg.RefreshTTL)
	}

	if _, err := pipe.Exec(ctx); err != nil {
		return fmt.Errorf("revoke session in redis: %w", err)
	}

	_ = s.repo.LogActivity(
		ctx, tenantID, &userID, actorName, actorRole,
		"Logout berhasil dan sesi dicabut di Redis blacklist",
		"auth", sanitizeIP(rawIP),
	)
	return nil
}

// ResetDevice membuka kunci perangkat siswa oleh Admin/Proktor dan mencabut sesi aktif perangkat lama di Redis.
func (s *Service) ResetDevice(
	ctx context.Context,
	tenantID, actorUserID uuid.UUID,
	actorName, actorRole string,
	targetUserID uuid.UUID,
	rawIP string,
) (*ResetDeviceResponse, error) {
	targetUser, err := s.repo.FindUserByID(ctx, tenantID, targetUserID)
	if err != nil {
		return nil, err
	}

	unlockedCount, oldFamilies, err := s.repo.ResetStudentDeviceLocks(ctx, tenantID, targetUserID)
	if err != nil {
		return nil, err
	}

	for _, famID := range oldFamilies {
		_ = s.revokeTokenFamily(ctx, famID)
	}

	_ = s.repo.LogActivity(
		ctx, tenantID, &actorUserID, actorName, actorRole,
		fmt.Sprintf("Reset Device Lock untuk peserta %s (%s): %d perangkat dibuka, %d rantai sesi dicabut",
			targetUser.Username, targetUser.NamaLengkap, unlockedCount, len(oldFamilies)),
		"proctoring", sanitizeIP(rawIP),
	)

	return &ResetDeviceResponse{
		TargetUserID:       targetUserID,
		UnlockedDevices:    unlockedCount,
		RevokedTokenChains: len(oldFamilies),
		Message:            fmt.Sprintf("Kunci perangkat untuk %s berhasil direset", targetUser.NamaLengkap),
	}, nil
}

// GetProfile mengambil profil terbaru pengguna yang sedang login.
func (s *Service) GetProfile(ctx context.Context, tenantID, userID uuid.UUID) (*AuthUserDTO, error) {
	u, err := s.repo.FindUserByID(ctx, tenantID, userID)
	if err != nil {
		return nil, err
	}
	return &AuthUserDTO{
		ID:          u.ID,
		TenantID:    u.TenantID,
		Username:    u.Username,
		Email:       u.Email,
		NamaLengkap: u.NamaLengkap,
		FotoURL:     u.FotoURL,
		Roles:       u.Roles,
	}, nil
}

func (s *Service) signAccessToken(user *UserRecord, familyID, deviceID string) (string, error) {
	now := time.Now().UTC()
	claims := middleware.AccessClaims{
		TenantID: user.TenantID.String(),
		Username: user.Username,
		Roles:    user.Roles,
		FamilyID: familyID,
		DeviceID: deviceID,
		RegisteredClaims: jwt.RegisteredClaims{
			ID:        uuid.NewString(),
			Issuer:    s.cfg.JWTIssuer,
			Subject:   user.ID.String(),
			IssuedAt:  jwt.NewNumericDate(now),
			NotBefore: jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(s.cfg.AccessTTL)),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	signed, err := token.SignedString(s.cfg.JWTPrivateKey)
	if err != nil {
		return "", fmt.Errorf("sign RS256 access token: %w", err)
	}
	return signed, nil
}

func (s *Service) saveRefreshFamily(ctx context.Context, state RefreshFamilyState) error {
	payload, err := json.Marshal(state)
	if err != nil {
		return fmt.Errorf("marshal refresh family: %w", err)
	}
	key := fmt.Sprintf("axon:auth:rt:%s", state.FamilyID)
	if err := s.rdb.Set(ctx, key, payload, s.cfg.RefreshTTL).Err(); err != nil {
		return fmt.Errorf("store refresh family in redis: %w", err)
	}
	return nil
}

func (s *Service) revokeTokenFamily(ctx context.Context, familyID string) error {
	pipe := s.rdb.Pipeline()
	pipe.Del(ctx, fmt.Sprintf("axon:auth:rt:%s", familyID))
	pipe.Set(ctx, fmt.Sprintf("axon:auth:revoked_family:%s", familyID), "1", s.cfg.RefreshTTL)
	_, err := pipe.Exec(ctx)
	return err
}

// generateRefreshToken menghasilkan token opaque `<family_id>.<32-byte-hex>` dan SHA-256 hash-nya.
func generateRefreshToken(familyID string) (rawToken string, tokenHash string, err error) {
	secret := make([]byte, 32)
	if _, err = rand.Read(secret); err != nil {
		return "", "", fmt.Errorf("generate refresh token bytes: %w", err)
	}
	rawToken = fmt.Sprintf("%s.%s", familyID, hex.EncodeToString(secret))
	sum := sha256.Sum256([]byte(rawToken))
	tokenHash = hex.EncodeToString(sum[:])
	return rawToken, tokenHash, nil
}

func parseRefreshToken(rawToken string) (familyID string, tokenHash string, ok bool) {
	parts := strings.Split(strings.TrimSpace(rawToken), ".")
	if len(parts) != 2 {
		return "", "", false
	}
	if _, err := uuid.Parse(parts[0]); err != nil {
		return "", "", false
	}
	if len(parts[1]) != 64 {
		return "", "", false
	}
	sum := sha256.Sum256([]byte(strings.TrimSpace(rawToken)))
	return parts[0], hex.EncodeToString(sum[:]), true
}

func normalizeFingerprint(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	// Jika klien sudah mengirim SHA-256 hex 64 karakter, simpan versi lowercase.
	if len(trimmed) == 64 {
		if _, err := hex.DecodeString(trimmed); err == nil {
			return strings.ToLower(trimmed)
		}
	}
	// Jika klien mengirim string mentah fingerprint, hash ke SHA-256 agar tepat CHAR(64).
	sum := sha256.Sum256([]byte(trimmed))
	return hex.EncodeToString(sum[:])
}

func sanitizeIP(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if host, _, err := net.SplitHostPort(trimmed); err == nil {
		trimmed = host
	}
	if ip := net.ParseIP(trimmed); ip != nil {
		return ip.String()
	}
	return "127.0.0.1"
}

func sanitizeUserAgent(ua string) string {
	trimmed := strings.TrimSpace(ua)
	if trimmed == "" {
		return "unknown"
	}
	if len(trimmed) > 512 {
		return trimmed[:512]
	}
	return trimmed
}

func hasRole(roles []string, target string) bool {
	for _, r := range roles {
		if strings.EqualFold(r, target) {
			return true
		}
	}
	return false
}

func primaryRole(roles []string) string {
	if len(roles) == 0 {
		return "user"
	}
	return roles[0]
}
