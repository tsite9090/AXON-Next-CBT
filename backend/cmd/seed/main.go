package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/axon-edtech/backend/internal/auth"
	"github.com/axon-edtech/backend/internal/platform"
	"github.com/google/uuid"
)

func main() {
	cfg, err := platform.LoadConfig()
	if err != nil {
		log.Fatalf("[SEED] Gagal memuat config: %v", err)
	}
	if cfg.AppEnv == "production" {
		log.Fatal("[SEED] Seeder development dilarang dijalankan pada APP_ENV=production")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	ds, err := platform.NewDatastores(ctx, cfg)
	if err != nil {
		log.Fatalf("[SEED] Gagal terhubung ke database: %v", err)
	}
	defer ds.Close()

	// Gunakan DEV_SEED_PASSWORD jika diset, atau buat password acak lokal sekali jalan
	devPassword := os.Getenv("DEV_SEED_PASSWORD")
	if devPassword == "" {
		raw := make([]byte, 12)
		if _, err := rand.Read(raw); err != nil {
			log.Fatalf("[SEED] Gagal membuat password dev acak: %v", err)
		}
		devPassword = "Axon!" + base64.RawURLEncoding.EncodeToString(raw)
	}

	passwordHash, err := auth.HashPasswordArgon2id(devPassword)
	if err != nil {
		log.Fatalf("[SEED] Gagal hash password Argon2id: %v", err)
	}

	// 1. Seed Tenant default
	var tenantID uuid.UUID
	const upsertTenant = `
		INSERT INTO tenants (slug, name, type, is_active)
		VALUES ('sman1-jakarta', 'SMA Negeri 1 Jakarta', 'school', TRUE)
		ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, is_active = TRUE
		RETURNING id
	`
	if err := ds.PG.QueryRow(ctx, upsertTenant).Scan(&tenantID); err != nil {
		log.Fatalf("[SEED] Gagal seed tenant: %v", err)
	}

	// 2. Seed Settings tenant
	const upsertSettings = `
		INSERT INTO settings (tenant_id, nama_sekolah, jenjang_sekolah, kota, waiting_room_enabled)
		VALUES ($1, 'SMA Negeri 1 Jakarta', 'sma', 'Jakarta Pusat', TRUE)
		ON CONFLICT (tenant_id) DO NOTHING
	`
	if _, err := ds.PG.Exec(ctx, upsertSettings, tenantID); err != nil {
		log.Fatalf("[SEED] Gagal seed settings: %v", err)
	}

	// 3. Seed 5 Role RBAC
	roleDefs := []struct {
		Code string
		Name string
	}{
		{"superadmin", "Super Administrator"},
		{"admin", "Admin Institusi"},
		{"proktor", "Proktor Ruang Ujian"},
		{"guru", "Guru / Instruktur"},
		{"siswa", "Peserta Ujian / Siswa"},
	}

	roleIDs := make(map[string]uuid.UUID, len(roleDefs))
	for _, r := range roleDefs {
		var rID uuid.UUID
		err := ds.PG.QueryRow(ctx, `
			INSERT INTO roles (tenant_id, code, name, permissions)
			VALUES ($1, $2::user_role_code, $3, '[]'::jsonb)
			ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name
			RETURNING id
		`, tenantID, r.Code, r.Name).Scan(&rID)
		if err != nil {
			log.Fatalf("[SEED] Gagal seed role %s: %v", r.Code, err)
		}
		roleIDs[r.Code] = rID
	}

	// 4. Seed akun uji lokal (admin, proktor01, guru01, siswa01)
	seedUsers := []struct {
		Username string
		Email    string
		Name     string
		RoleCode string
	}{
		{"admin", "admin@sman1.sch.id", "Admin Utama SMAN 1", "admin"},
		{"proktor01", "proktor01@sman1.sch.id", "Budi Santoso (Proktor Lab 1)", "proktor"},
		{"guru01", "guru01@sman1.sch.id", "Siti Rahma, M.Pd. (Guru Matematika)", "guru"},
		{"siswa01", "siswa01@sman1.sch.id", "Alya Putri (XII IPA 1)", "siswa"},
	}

	// 5. Seed master akademik dasar (Tahun Ajaran, Kelas, Mapel)
	_, _ = ds.PG.Exec(ctx, `
		INSERT INTO tahun_ajaran (tenant_id, tahun, semester, is_aktif)
		VALUES ($1, '2026/2027', 'ganjil', TRUE)
		ON CONFLICT (tenant_id, tahun, semester) DO NOTHING
	`, tenantID)
	_, _ = ds.PG.Exec(ctx, `
		INSERT INTO classes (tenant_id, nama_kelas, jenjang, is_aktif)
		VALUES ($1, 'XII IPA 1', '12', TRUE)
		ON CONFLICT (tenant_id, nama_kelas) DO NOTHING
	`, tenantID)
	var subjectID uuid.UUID
	_ = ds.PG.QueryRow(ctx, `
		INSERT INTO subjects (tenant_id, kode_mapel, nama_mapel, is_aktif)
		VALUES ($1, 'MAT-WJB', 'Matematika Wajib', TRUE)
		ON CONFLICT (tenant_id, kode_mapel) DO UPDATE SET nama_mapel = EXCLUDED.nama_mapel
		RETURNING id
	`, tenantID).Scan(&subjectID)

	fmt.Println("=================================================================")
	fmt.Println(" AXON V2 — LOCAL DEV SEED BERHASIL")
	fmt.Println("=================================================================")
	fmt.Printf(" Tenant Slug : sman1-jakarta\n")
	fmt.Printf(" Tenant ID   : %s\n", tenantID.String())
	fmt.Printf(" Subject ID  : %s (MAT-WJB)\n", subjectID.String())
	fmt.Printf(" Dev Password: %s\n", devPassword)
	fmt.Println("-----------------------------------------------------------------")

	for _, u := range seedUsers {
		var uID uuid.UUID
		err := ds.PG.QueryRow(ctx, `
			INSERT INTO users (tenant_id, username, email, nama_lengkap, password_hash, is_aktif)
			VALUES ($1, $2, $3, $4, $5, TRUE)
			ON CONFLICT (tenant_id, username) DO UPDATE
				SET password_hash = EXCLUDED.password_hash, is_aktif = TRUE
			RETURNING id
		`, tenantID, u.Username, u.Email, u.Name, passwordHash).Scan(&uID)
		if err != nil {
			log.Fatalf("[SEED] Gagal seed user %s: %v", u.Username, err)
		}

		if _, err := ds.PG.Exec(ctx, `
			INSERT INTO user_roles (user_id, role_id)
			VALUES ($1, $2)
			ON CONFLICT (user_id, role_id) DO NOTHING
		`, uID, roleIDs[u.RoleCode]); err != nil {
			log.Fatalf("[SEED] Gagal assign role user %s: %v", u.Username, err)
		}

		fmt.Printf(" User %-10s | Role: %-8s | UUID: %s\n", u.Username, u.RoleCode, uID.String())
	}
	fmt.Println("=================================================================")
}
