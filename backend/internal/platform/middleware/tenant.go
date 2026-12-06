package middleware

import (
	"context"
	"fmt"
	"net"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

const (
	LocalTenantID   = "tenant_id"
	LocalTenantSlug = "tenant_slug"
)

// TenantResolver menyelesaikan identitas tenant dari header X-Tenant-ID (UUID atau slug)
// atau dari subdomain host (mis. sman1.axon.id -> slug "sman1"), dengan caching di Redis.
func TenantResolver(pg *pgxpool.Pool, rdb *redis.Client) fiber.Handler {
	return func(c *fiber.Ctx) error {
		identifier := strings.TrimSpace(c.Get("X-Tenant-ID"))
		if identifier == "" {
			identifier = extractSubdomain(c.Hostname())
		}
		if identifier == "" {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"error": "header X-Tenant-ID atau subdomain tenant wajib disertakan",
			})
		}

		ctx := c.UserContext()
		tenantID, tenantSlug, err := resolveTenant(ctx, pg, rdb, strings.ToLower(identifier))
		if err != nil {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
				"error": "tenant tidak ditemukan atau tidak aktif",
			})
		}

		c.Locals(LocalTenantID, tenantID)
		c.Locals(LocalTenantSlug, tenantSlug)
		return c.Next()
	}
}

func resolveTenant(ctx context.Context, pg *pgxpool.Pool, rdb *redis.Client, identifier string) (uuid.UUID, string, error) {
	cacheKey := fmt.Sprintf("axon:tenant:resolve:%s", identifier)
	if cached, err := rdb.Get(ctx, cacheKey).Result(); err == nil && cached != "" {
		parts := strings.SplitN(cached, "|", 2)
		if len(parts) == 2 {
			if id, err := uuid.Parse(parts[0]); err == nil {
				return id, parts[1], nil
			}
		}
	}

	var id uuid.UUID
	var slug string
	var queryErr error

	if parsedUUID, err := uuid.Parse(identifier); err == nil {
		queryErr = pg.QueryRow(ctx,
			`SELECT id, slug FROM tenants WHERE id = $1 AND is_active = TRUE LIMIT 1`,
			parsedUUID,
		).Scan(&id, &slug)
	} else {
		queryErr = pg.QueryRow(ctx,
			`SELECT id, slug FROM tenants WHERE slug = $1 AND is_active = TRUE LIMIT 1`,
			identifier,
		).Scan(&id, &slug)
	}

	if queryErr != nil {
		return uuid.Nil, "", queryErr
	}

	_ = rdb.Set(ctx, cacheKey, fmt.Sprintf("%s|%s", id.String(), slug), 5*time.Minute).Err()
	return id, slug, nil
}

func extractSubdomain(host string) string {
	h := host
	if stripped, _, err := net.SplitHostPort(host); err == nil {
		h = stripped
	}
	if h == "" || h == "localhost" || net.ParseIP(h) != nil {
		return ""
	}
	parts := strings.Split(h, ".")
	if len(parts) < 3 {
		return ""
	}
	sub := strings.ToLower(strings.TrimSpace(parts[0]))
	if sub == "www" || sub == "api" {
		return ""
	}
	return sub
}
