package middleware

import (
	"crypto/rsa"
	"errors"
	"fmt"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

const (
	LocalUserID    = "user_id"
	LocalRoles     = "user_roles"
	LocalTokenJTI  = "token_jti"
	LocalTokenExp  = "token_exp"
	LocalFamilyID  = "token_family_id"
	LocalAuthClaim = "auth_claims"
)

// AccessClaims adalah struktur payload JWT RS256 yang diterbitkan oleh modul auth.
type AccessClaims struct {
	TenantID string   `json:"tid"`
	Username string   `json:"usr"`
	Roles    []string `json:"roles"`
	FamilyID string   `json:"fid"`
	DeviceID string   `json:"did,omitempty"`
	jwt.RegisteredClaims
}

// RequireAuth memverifikasi JWT RS256, kecocokan issuer + tenant_id, serta memastikan
// jti dan token_family_id belum dicabut di Redis blacklist.
func RequireAuth(pubKey *rsa.PublicKey, issuer string, rdb *redis.Client) fiber.Handler {
	return func(c *fiber.Ctx) error {
		authHeader := c.Get("Authorization")
		if !strings.HasPrefix(authHeader, "Bearer ") {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
				"error": "token otorisasi Bearer tidak ditemukan",
			})
		}

		rawToken := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		claims := &AccessClaims{}

		token, err := jwt.ParseWithClaims(rawToken, claims, func(t *jwt.Token) (any, error) {
			if _, ok := t.Method.(*jwt.SigningMethodRSA); !ok {
				return nil, fmt.Errorf("metode tanda tangan tidak valid: %v", t.Header["alg"])
			}
			return pubKey, nil
		}, jwt.WithIssuer(issuer), jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}))

		if err != nil || !token.Valid {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
				"error": "access token tidak valid atau sudah kedaluwarsa",
			})
		}

		// Verifikasi isolasi tenant: token tidak boleh dipakai lintas tenant
		if reqTenant, ok := c.Locals(LocalTenantID).(uuid.UUID); ok {
			if claims.TenantID != reqTenant.String() {
				return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
					"error": "token tidak berlaku untuk tenant ini",
				})
			}
		}

		ctx := c.UserContext()
		// Cek blacklist jti (logout) & family revocation (deteksi refresh token reuse) di Redis
		pipe := rdb.Pipeline()
		jtiRevoked := pipe.Exists(ctx, fmt.Sprintf("axon:auth:revoked:%s", claims.ID))
		famRevoked := pipe.Exists(ctx, fmt.Sprintf("axon:auth:revoked_family:%s", claims.FamilyID))
		if _, err := pipe.Exec(ctx); err != nil && !errors.Is(err, redis.Nil) {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{
				"error": "gagal memverifikasi status sesi autentikasi",
			})
		}

		if jtiRevoked.Val() > 0 || famRevoked.Val() > 0 {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
				"error": "sesi telah dicabut, silakan login kembali",
			})
		}

		userUUID, err := uuid.Parse(claims.Subject)
		if err != nil {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
				"error": "subjek token tidak valid",
			})
		}

		c.Locals(LocalUserID, userUUID)
		c.Locals(LocalRoles, claims.Roles)
		c.Locals(LocalTokenJTI, claims.ID)
		c.Locals(LocalFamilyID, claims.FamilyID)
		c.Locals(LocalAuthClaim, claims)
		if claims.ExpiresAt != nil {
			c.Locals(LocalTokenExp, claims.ExpiresAt.Time)
		}

		return c.Next()
	}
}

// RequireRole membatasi akses endpoint hanya untuk pengguna yang memiliki minimal satu peran yang diizinkan.
func RequireRole(allowedRoles ...string) fiber.Handler {
	allowed := make(map[string]struct{}, len(allowedRoles))
	for _, r := range allowedRoles {
		allowed[strings.ToLower(strings.TrimSpace(r))] = struct{}{}
	}

	return func(c *fiber.Ctx) error {
		userRoles, ok := c.Locals(LocalRoles).([]string)
		if !ok || len(userRoles) == 0 {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
				"error": "akses ditolak: peran pengguna tidak ditemukan",
			})
		}

		for _, r := range userRoles {
			if _, match := allowed[strings.ToLower(r)]; match {
				return c.Next()
			}
		}

		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error": "akses ditolak: peran Anda tidak memiliki izin untuk aksi ini",
		})
	}
}
