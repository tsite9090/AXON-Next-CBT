package middleware

import (
	"fmt"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

// rateLimitLua mengeksekusi INCR + EXPIRE secara atomik di Redis
// agar tidak ada race condition TTL pada trafik tinggi (10.000+ req/detik).
var rateLimitLua = redis.NewScript(`
local current = redis.call("INCR", KEYS[1])
if current == 1 then
	redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local pttl = redis.call("PTTL", KEYS[1])
return {current, pttl}
`)

// RateLimit membatasi jumlah request per (tenant, IP) dalam jendela waktu tertentu menggunakan Redis.
func RateLimit(rdb *redis.Client, scope string, maxRequests int, window time.Duration) fiber.Handler {
	windowMs := window.Milliseconds()
	return func(c *fiber.Ctx) error {
		tenantPart := "global"
		if tid, ok := c.Locals(LocalTenantID).(uuid.UUID); ok {
			tenantPart = tid.String()
		}

		key := fmt.Sprintf("axon:rl:%s:%s:%s", scope, tenantPart, c.IP())
		res, err := rateLimitLua.Run(c.UserContext(), rdb, []string{key}, windowMs).Int64Slice()
		if err != nil || len(res) != 2 {
			// Fail-open terkontrol jika Redis sesaat mengalami lonjakan; tetap izinkan request lewat.
			return c.Next()
		}

		count := int(res[0])
		pttlMs := res[1]
		remaining := maxRequests - count
		if remaining < 0 {
			remaining = 0
		}

		c.Set("X-RateLimit-Limit", strconv.Itoa(maxRequests))
		c.Set("X-RateLimit-Remaining", strconv.Itoa(remaining))

		if count > maxRequests {
			retrySec := int((pttlMs + 999) / 1000)
			if retrySec < 1 {
				retrySec = 1
			}
			c.Set("Retry-After", strconv.Itoa(retrySec))
			return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{
				"error":               "terlalu banyak percobaan request; silakan coba lagi beberapa saat",
				"retry_after_seconds": retrySec,
			})
		}

		return c.Next()
	}
}
