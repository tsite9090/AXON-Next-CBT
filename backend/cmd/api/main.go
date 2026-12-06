package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/axon-edtech/backend/internal/auth"
	"github.com/axon-edtech/backend/internal/crypto"
	"github.com/axon-edtech/backend/internal/master"
	"github.com/axon-edtech/backend/internal/platform"
	"github.com/axon-edtech/backend/internal/platform/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/helmet"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"
)

func main() {
	cfg, err := platform.LoadConfig()
	if err != nil {
		log.Fatalf("[BOOT] Gagal memuat konfigurasi: %v", err)
	}

	bootCtx, cancelBoot := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelBoot()

	ds, err := platform.NewDatastores(bootCtx, cfg)
	if err != nil {
		log.Fatalf("[BOOT] Gagal terhubung ke PostgreSQL/Redis: %v", err)
	}
	defer ds.Close()

	// Inisialisasi engine enkripsi nilai AES-256-GCM + HMAC-SHA256 (siap diinjeksi ke Modul 2)
	gradeCrypto, err := crypto.NewGradeCrypto(cfg.GradeKeyVersion, cfg.GradeMasterKey)
	if err != nil {
		log.Fatalf("[BOOT] Gagal menginisialisasi GradeCrypto: %v", err)
	}
	_ = gradeCrypto

	// Wiring Modul 1: Unified Auth, Device Lock & Master Data / Bank Soal JSONB
	authRepo := auth.NewRepository(ds.PG)
	authSvc := auth.NewService(authRepo, ds.Redis, cfg)
	authHandler := auth.NewHandler(authSvc, cfg)

	masterRepo := master.NewRepository(ds.PG)
	masterHandler := master.NewHandler(masterRepo)

	app := fiber.New(fiber.Config{
		AppName:      "AXON V2 Core Backend",
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
		BodyLimit:    4 * 1024 * 1024,
		ErrorHandler: func(c *fiber.Ctx, err error) error {
			code := fiber.StatusInternalServerError
			msg := "terjadi kesalahan internal server"
			if e, ok := err.(*fiber.Error); ok {
				code = e.Code
				msg = e.Message
			}
			return c.Status(code).JSON(fiber.Map{"error": msg})
		},
	})

	// Middleware global keamanan & observabilitas
	app.Use(recover.New())
	app.Use(helmet.New())
	app.Use(logger.New(logger.Config{
		Format: "[${time}] ${status} ${latency} ${method} ${path}\n",
	}))
	app.Use(cors.New(cors.Config{
		AllowOrigins:     strings.Join(cfg.CORSAllowOrigins, ","),
		AllowMethods:     "GET,POST,PUT,PATCH,DELETE,OPTIONS",
		AllowHeaders:     "Origin,Content-Type,Accept,Authorization,X-Tenant-ID,X-Device-Fingerprint",
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// Endpoint Healthcheck (bebas tenant resolver agar bisa dipanggil Docker/K8s probe)
	app.Get("/health", func(c *fiber.Ctx) error {
		status, ok := ds.HealthCheck(c.UserContext())
		httpCode := fiber.StatusOK
		overall := "ok"
		if !ok {
			httpCode = fiber.StatusServiceUnavailable
			overall = "degraded"
		}
		return c.Status(httpCode).JSON(fiber.Map{
			"status":             overall,
			"service":            "axon-core-api",
			"env":                cfg.AppEnv,
			"crypto_key_version": cfg.GradeKeyVersion,
			"services":           status,
			"timestamp":          time.Now().UTC().Format(time.RFC3339),
		})
	})

	// Grup API v1 dengan Multi-Tenant Resolver wajib
	v1 := app.Group("/api/v1", middleware.TenantResolver(ds.PG, ds.Redis))

	// Rute Auth Publik (dilindungi Redis Rate Limiter per tenant + IP)
	authGroup := v1.Group("/auth")
	authGroup.Post("/login", middleware.RateLimit(ds.Redis, "auth-login", 20, time.Minute), authHandler.Login)
	authGroup.Post("/refresh", middleware.RateLimit(ds.Redis, "auth-refresh", 30, time.Minute), authHandler.Refresh)

	// Middleware Autentikasi RS256 + Redis Blacklist
	requireAuth := middleware.RequireAuth(cfg.JWTPublicKey, cfg.JWTIssuer, ds.Redis)

	// Rute Auth Terproteksi
	authProtected := authGroup.Group("", requireAuth)
	authProtected.Post("/logout", authHandler.Logout)
	authProtected.Get("/me", authHandler.Me)
	authProtected.Post(
		"/reset-device/:user_id",
		middleware.RequireRole("superadmin", "admin", "proktor"),
		authHandler.ResetDevice,
	)

	// Rute Master Data & Bank Soal JSONB (Tahap 1 — RBAC ketat)
	masterGroup := v1.Group("/master", requireAuth)
	adminOnly := middleware.RequireRole("superadmin", "admin")
	academicStaff := middleware.RequireRole("superadmin", "admin", "guru")

	masterGroup.Get("/tahun-ajaran", academicStaff, masterHandler.ListTahunAjaran)
	masterGroup.Post("/tahun-ajaran", adminOnly, masterHandler.CreateTahunAjaran)

	masterGroup.Get("/classes", academicStaff, masterHandler.ListClasses)
	masterGroup.Post("/classes", adminOnly, masterHandler.CreateClass)

	masterGroup.Get("/subjects", academicStaff, masterHandler.ListSubjects)
	masterGroup.Post("/subjects", adminOnly, masterHandler.CreateSubject)

	masterGroup.Get("/users", adminOnly, masterHandler.ListUsers)
	masterGroup.Post("/users", adminOnly, masterHandler.CreateUser)

	masterGroup.Get("/question-banks", academicStaff, masterHandler.ListQuestionBanks)
	masterGroup.Post("/question-banks", academicStaff, masterHandler.CreateQuestionBank)
	masterGroup.Get("/question-banks/:bank_id/questions", academicStaff, masterHandler.ListQuestions)
	masterGroup.Post("/question-banks/:bank_id/questions", academicStaff, masterHandler.CreateQuestion)

	// Jalankan server di goroutine + tangkap SIGINT/SIGTERM untuk graceful shutdown
	addr := ":" + cfg.AppPort
	go func() {
		log.Printf("[AXON CORE] Mendengarkan pada %s (env=%s)", addr, cfg.AppEnv)
		if err := app.Listen(addr); err != nil {
			log.Printf("[AXON CORE] Listener berhenti: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, os.Interrupt, syscall.SIGTERM)
	<-quit

	log.Println("[AXON CORE] Menerima sinyal shutdown, menutup koneksi aktif dengan aman...")
	shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelShutdown()

	if err := app.ShutdownWithContext(shutdownCtx); err != nil {
		log.Printf("[AXON CORE] Shutdown error: %v", err)
	}
	log.Println("[AXON CORE] Server berhenti dengan bersih.")
}
