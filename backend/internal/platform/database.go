package platform

import (
	"context"
	"fmt"
	"net"
	"net/url"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

// Datastores membungkus connection pool PostgreSQL dan client Redis.
type Datastores struct {
	PG    *pgxpool.Pool
	Redis *redis.Client
}

// HealthStatus merepresentasikan status konektivitas infrastruktur inti.
type HealthStatus struct {
	Postgres string `json:"postgres"`
	Redis    string `json:"redis"`
}

// NewDatastores membuka pgxpool (PostgreSQL 16) dan go-redis (Redis 7) dengan parameter produksi.
func NewDatastores(ctx context.Context, cfg *Config) (*Datastores, error) {
	u := &url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(cfg.DBUser, cfg.DBPassword),
		Host:   net.JoinHostPort(cfg.DBHost, strconv.Itoa(cfg.DBPort)),
		Path:   "/" + cfg.DBName,
	}
	q := u.Query()
	q.Set("sslmode", cfg.DBSSLMode)
	u.RawQuery = q.Encode()

	poolCfg, err := pgxpool.ParseConfig(u.String())
	if err != nil {
		return nil, fmt.Errorf("parse pgx config: %w", err)
	}

	poolCfg.MaxConns = cfg.DBMaxConns
	poolCfg.MinConns = cfg.DBMinConns
	poolCfg.MaxConnLifetime = 30 * time.Minute
	poolCfg.MaxConnIdleTime = 5 * time.Minute
	poolCfg.HealthCheckPeriod = 30 * time.Second

	pgPool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		return nil, fmt.Errorf("create pgx pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := pgPool.Ping(pingCtx); err != nil {
		pgPool.Close()
		return nil, fmt.Errorf("ping postgresql: %w", err)
	}

	rdb := redis.NewClient(&redis.Options{
		Addr:         cfg.RedisAddr,
		Password:     cfg.RedisPassword,
		DB:           cfg.RedisDB,
		PoolSize:     100,
		MinIdleConns: 10,
		DialTimeout:  3 * time.Second,
		ReadTimeout:  2 * time.Second,
		WriteTimeout: 2 * time.Second,
	})

	if err := rdb.Ping(pingCtx).Err(); err != nil {
		pgPool.Close()
		_ = rdb.Close()
		return nil, fmt.Errorf("ping redis: %w", err)
	}

	return &Datastores{
		PG:    pgPool,
		Redis: rdb,
	}, nil
}

// HealthCheck memverifikasi koneksi aktif ke PostgreSQL dan Redis.
func (d *Datastores) HealthCheck(ctx context.Context) (HealthStatus, bool) {
	checkCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	status := HealthStatus{
		Postgres: "up",
		Redis:    "up",
	}
	healthy := true

	if err := d.PG.Ping(checkCtx); err != nil {
		status.Postgres = "down"
		healthy = false
	}
	if err := d.Redis.Ping(checkCtx).Err(); err != nil {
		status.Redis = "down"
		healthy = false
	}
	return status, healthy
}

// Close menutup seluruh pool koneksi secara aman saat graceful shutdown.
func (d *Datastores) Close() {
	if d.PG != nil {
		d.PG.Close()
	}
	if d.Redis != nil {
		_ = d.Redis.Close()
	}
}
