.PHONY: up down logs keys tidy test seed run

COMPOSE_FILE := ../deploy/docker-compose.yml

## Jalankan PostgreSQL 16 (otomatis migrasi 001_v2_axon_schema.sql), Redis 7, dan Adminer
up:
	docker compose -f $(COMPOSE_FILE) up -d

## Hentikan stack Docker lokal
down:
	docker compose -f $(COMPOSE_FILE) down

## Lihat log container PostgreSQL & Redis
logs:
	docker compose -f $(COMPOSE_FILE) logs -f

## Buat pasangan kunci RSA-2048 (RS256) & contoh 32-byte Master Key hex untuk enkripsi nilai
keys:
	mkdir -p ./keys
	openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out ./keys/jwt_private.pem
	openssl rsa -pubout -in ./keys/jwt_private.pem -out ./keys/jwt_public.pem
	@echo "Kunci RSA disimpan di backend/keys/jwt_private.pem & jwt_public.pem"
	@echo "Contoh GRADE_MASTER_KEY_HEX:"
	@openssl rand -hex 32

## Sinkronkan go.mod / go.sum
tidy:
	go mod tidy

## Jalankan seluruh unit test (AES-256-GCM + HMAC + Argon2id + PHP $2y$ bcrypt)
test:
	go test -v -race ./internal/...

## Jalankan seeder development lokal (tenant, 5 role, user uji, tahun ajaran, kelas, mapel)
seed:
	go run ./cmd/seed

## Jalankan AXON V2 Core Backend API (port 8000)
run:
	go run ./cmd/api
