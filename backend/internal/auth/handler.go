package auth

import (
	"errors"
	"time"

	"github.com/axon-edtech/backend/internal/platform"
	"github.com/axon-edtech/backend/internal/platform/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

const RefreshCookieName = "axon_refresh_token"

// Handler mengekspos endpoint HTTP untuk modul Unified Auth & Device Lock.
type Handler struct {
	svc *Service
	cfg *platform.Config
}

func NewHandler(svc *Service, cfg *platform.Config) *Handler {
	return &Handler{
		svc: svc,
		cfg: cfg,
	}
}

// Login menangani POST /api/v1/auth/login.
func (h *Handler) Login(c *fiber.Ctx) error {
	tenantID, ok := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	if !ok {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "konteks tenant tidak ditemukan"})
	}

	var req LoginRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "payload JSON tidak valid"})
	}

	resp, rawRefresh, err := h.svc.Login(c.UserContext(), tenantID, req, c.Get("User-Agent"), c.IP())
	if err != nil {
		switch {
		case errors.Is(err, ErrInvalidCredentials):
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": err.Error()})
		case errors.Is(err, ErrAccountDisabled), errors.Is(err, ErrDeviceLocked):
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": err.Error()})
		case errors.Is(err, ErrDeviceRequired):
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
		default:
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal memproses autentikasi"})
		}
	}

	h.setRefreshCookie(c, rawRefresh)
	return c.Status(fiber.StatusOK).JSON(resp)
}

// Refresh menangani POST /api/v1/auth/refresh (membaca Refresh Token dari Cookie HttpOnly).
func (h *Handler) Refresh(c *fiber.Ctx) error {
	tenantID, ok := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	if !ok {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "konteks tenant tidak ditemukan"})
	}

	rawRefresh := c.Cookies(RefreshCookieName)
	if rawRefresh == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "refresh token cookie tidak ditemukan"})
	}

	resp, newRefresh, err := h.svc.Refresh(
		c.UserContext(),
		tenantID,
		rawRefresh,
		c.Get("X-Device-Fingerprint"),
		c.IP(),
	)
	if err != nil {
		h.clearRefreshCookie(c)
		switch {
		case errors.Is(err, ErrRefreshTokenReused), errors.Is(err, ErrInvalidRefresh):
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": err.Error()})
		case errors.Is(err, ErrDeviceLocked), errors.Is(err, ErrAccountDisabled):
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": err.Error()})
		default:
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal merotasi token sesi"})
		}
	}

	h.setRefreshCookie(c, newRefresh)
	return c.Status(fiber.StatusOK).JSON(resp)
}

// Logout menangani POST /api/v1/auth/logout.
func (h *Handler) Logout(c *fiber.Ctx) error {
	tenantID, _ := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	userID, _ := c.Locals(middleware.LocalUserID).(uuid.UUID)
	jti, _ := c.Locals(middleware.LocalTokenJTI).(string)
	familyID, _ := c.Locals(middleware.LocalFamilyID).(string)
	exp, _ := c.Locals(middleware.LocalTokenExp).(time.Time)
	claims, _ := c.Locals(middleware.LocalAuthClaim).(*middleware.AccessClaims)

	actorName := "User"
	actorRole := "user"
	if claims != nil {
		actorName = claims.Username
		if len(claims.Roles) > 0 {
			actorRole = claims.Roles[0]
		}
	}

	if err := h.svc.Logout(c.UserContext(), tenantID, userID, actorName, actorRole, jti, exp, familyID, c.IP()); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal mencabut sesi logout"})
	}

	h.clearRefreshCookie(c)
	return c.Status(fiber.StatusOK).JSON(fiber.Map{
		"message": "logout berhasil, token telah dimasukkan ke Redis blacklist",
	})
}

// ResetDevice menangani POST /api/v1/auth/reset-device/:user_id (khusus superadmin/admin/proktor).
func (h *Handler) ResetDevice(c *fiber.Ctx) error {
	tenantID, ok := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	if !ok {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "konteks tenant tidak ditemukan"})
	}

	targetUserID, err := uuid.Parse(c.Params("user_id"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "parameter user_id harus berupa UUID valid"})
	}

	actorUserID, _ := c.Locals(middleware.LocalUserID).(uuid.UUID)
	claims, _ := c.Locals(middleware.LocalAuthClaim).(*middleware.AccessClaims)
	actorName := "Proktor"
	actorRole := "proktor"
	if claims != nil {
		actorName = claims.Username
		if len(claims.Roles) > 0 {
			actorRole = claims.Roles[0]
		}
	}

	resp, err := h.svc.ResetDevice(c.UserContext(), tenantID, actorUserID, actorName, actorRole, targetUserID, c.IP())
	if err != nil {
		if errors.Is(err, ErrUserNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "peserta target tidak ditemukan pada tenant ini"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal mereset device lock peserta"})
	}

	return c.Status(fiber.StatusOK).JSON(resp)
}

// Me menangani GET /api/v1/auth/me untuk memverifikasi profil pengguna yang sedang login.
func (h *Handler) Me(c *fiber.Ctx) error {
	tenantID, _ := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	userID, _ := c.Locals(middleware.LocalUserID).(uuid.UUID)

	profile, err := h.svc.GetProfile(c.UserContext(), tenantID, userID)
	if err != nil {
		if errors.Is(err, ErrUserNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "profil tidak ditemukan"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal memuat profil pengguna"})
	}

	return c.Status(fiber.StatusOK).JSON(profile)
}

func (h *Handler) setRefreshCookie(c *fiber.Ctx, rawRefresh string) {
	sameSite := fiber.CookieSameSiteLaxMode
	if h.cfg.CookieSecure {
		sameSite = fiber.CookieSameSiteStrictMode
	}

	c.Cookie(&fiber.Cookie{
		Name:     RefreshCookieName,
		Value:    rawRefresh,
		Path:     "/api/v1/auth",
		Expires:  time.Now().UTC().Add(h.cfg.RefreshTTL),
		MaxAge:   int(h.cfg.RefreshTTL.Seconds()),
		HTTPOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: sameSite,
	})
}

func (h *Handler) clearRefreshCookie(c *fiber.Ctx) {
	sameSite := fiber.CookieSameSiteLaxMode
	if h.cfg.CookieSecure {
		sameSite = fiber.CookieSameSiteStrictMode
	}

	c.Cookie(&fiber.Cookie{
		Name:     RefreshCookieName,
		Value:    "",
		Path:     "/api/v1/auth",
		Expires:  time.Unix(0, 0).UTC(),
		MaxAge:   -1,
		HTTPOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: sameSite,
	})
}
