package platform

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"fmt"
	"log"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// Config menyimpan seluruh konfigurasi runtime layanan Core Backend Go.
type Config struct {
	AppEnv           string
	AppPort          string
	CORSAllowOrigins []string
	CookieSecure     bool

	DBHost     string
	DBPort     int
	DBUser     string
	DBPassword string
	DBName     string
	DBSSLMode  string
	DBMaxConns int32
	DBMinConns int32

	RedisAddr     string
	RedisPassword string
	RedisDB       int

	JWTIssuer     string
	JWTPrivateKey *rsa.PrivateKey
	JWTPublicKey  *rsa.PublicKey
	AccessTTL     time.Duration
	RefreshTTL    time.Duration

	GradeMasterKey  []byte
	GradeKeyVersion int16
}

// LoadConfig memuat variabel lingkungan, menginisialisasi pasangan kunci RSA untuk JWT RS256,
// serta master key 32-byte untuk enkripsi nilai AES-256-GCM.
func LoadConfig() (*Config, error) {
	_ = godotenv.Load()

	appEnv := getEnv("APP_ENV", "development")
	originsRaw := getEnv("CORS_ALLOW_ORIGINS", "http://localhost:3000,http://localhost:5173")
	origins := make([]string, 0)
	for _, o := range strings.Split(originsRaw, ",") {
		if trimmed := strings.TrimSpace(o); trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	privKey, pubKey, err := loadOrGenerateRSAKeys(
		appEnv,
		os.Getenv("JWT_PRIVATE_KEY_PATH"),
		os.Getenv("JWT_PUBLIC_KEY_PATH"),
	)
	if err != nil {
		return nil, fmt.Errorf("init JWT RSA keys: %w", err)
	}

	masterKey, err := loadOrGenerateMasterKey(appEnv, os.Getenv("GRADE_MASTER_KEY_HEX"))
	if err != nil {
		return nil, fmt.Errorf("init grade master key: %w", err)
	}

	cfg := &Config{
		AppEnv:           appEnv,
		AppPort:          getEnv("APP_PORT", "8000"),
		CORSAllowOrigins: origins,
		CookieSecure:     getEnvBool("COOKIE_SECURE", appEnv == "production"),

		DBHost:     getEnv("DB_HOST", "localhost"),
		DBPort:     getEnvInt("DB_PORT", 5432),
		DBUser:     getEnv("DB_USER", "axon_app"),
		DBPassword: getEnv("DB_PASSWORD", ""),
		DBName:     getEnv("DB_NAME", "axon_v2"),
		DBSSLMode:  getEnv("DB_SSLMODE", "disable"),
		DBMaxConns: int32(getEnvInt("DB_MAX_CONNS", 50)),
		DBMinConns: int32(getEnvInt("DB_MIN_CONNS", 5)),

		RedisAddr:     getEnv("REDIS_ADDR", "localhost:6379"),
		RedisPassword: os.Getenv("REDIS_PASSWORD"),
		RedisDB:       getEnvInt("REDIS_DB", 0),

		JWTIssuer:     getEnv("JWT_ISSUER", "axon-edtech-core"),
		JWTPrivateKey: privKey,
		JWTPublicKey:  pubKey,
		AccessTTL:     time.Duration(getEnvInt("JWT_ACCESS_TTL_MIN", 15)) * time.Minute,
		RefreshTTL:    time.Duration(getEnvInt("JWT_REFRESH_TTL_HOURS", 168)) * time.Hour,

		GradeMasterKey:  masterKey,
		GradeKeyVersion: int16(getEnvInt("GRADE_KEY_VERSION", 1)),
	}

	return cfg, nil
}

func loadOrGenerateRSAKeys(appEnv, privPath, pubPath string) (*rsa.PrivateKey, *rsa.PublicKey, error) {
	if privPath != "" {
		privBytes, err := os.ReadFile(privPath)
		if err != nil {
			return nil, nil, fmt.Errorf("read private key file: %w", err)
		}
		block, _ := pem.Decode(privBytes)
		if block == nil {
			return nil, nil, errors.New("invalid PEM block for JWT private key")
		}
		var priv *rsa.PrivateKey
		if parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
			rsaKey, ok := parsed.(*rsa.PrivateKey)
			if !ok {
				return nil, nil, errors.New("PKCS8 key is not RSA")
			}
			priv = rsaKey
		} else {
			rsaKey, err2 := x509.ParsePKCS1PrivateKey(block.Bytes)
			if err2 != nil {
				return nil, nil, fmt.Errorf("parse RSA private key: %w", err2)
			}
			priv = rsaKey
		}

		if pubPath != "" {
			pubBytes, err := os.ReadFile(pubPath)
			if err != nil {
				return nil, nil, fmt.Errorf("read public key file: %w", err)
			}
			pubBlock, _ := pem.Decode(pubBytes)
			if pubBlock == nil {
				return nil, nil, errors.New("invalid PEM block for JWT public key")
			}
			pubAny, err := x509.ParsePKIXPublicKey(pubBlock.Bytes)
			if err != nil {
				return nil, nil, fmt.Errorf("parse RSA public key: %w", err)
			}
			pub, ok := pubAny.(*rsa.PublicKey)
			if !ok {
				return nil, nil, errors.New("public key is not RSA")
			}
			return priv, pub, nil
		}
		return priv, &priv.PublicKey, nil
	}

	if appEnv == "production" {
		return nil, nil, errors.New("JWT_PRIVATE_KEY_PATH is required in production")
	}

	log.Println("[CONFIG] JWT_PRIVATE_KEY_PATH tidak diset; membuat RSA-2048 ephemeral di memori untuk mode development.")
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return nil, nil, err
	}
	return priv, &priv.PublicKey, nil
}

func loadOrGenerateMasterKey(appEnv, hexKey string) ([]byte, error) {
	if hexKey != "" {
		raw, err := hex.DecodeString(strings.TrimSpace(hexKey))
		if err != nil {
			return nil, fmt.Errorf("decode GRADE_MASTER_KEY_HEX: %w", err)
		}
		if len(raw) != 32 {
			return nil, fmt.Errorf("GRADE_MASTER_KEY_HEX must be 32 bytes (64 hex chars), got %d bytes", len(raw))
		}
		return raw, nil
	}

	if appEnv == "production" {
		return nil, errors.New("GRADE_MASTER_KEY_HEX is required in production")
	}

	log.Println("[CONFIG] GRADE_MASTER_KEY_HEX tidak diset; membuat 32-byte key ephemeral di memori untuk mode development.")
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return nil, err
	}
	return raw, nil
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	val := os.Getenv(key)
	if val == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(val)
	if err != nil {
		return fallback
	}
	return parsed
}

func getEnvBool(key string, fallback bool) bool {
	val := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	switch val {
	case "true", "1", "yes":
		return true
	case "false", "0", "no":
		return false
	default:
		return fallback
	}
}
