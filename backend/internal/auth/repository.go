package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrUserNotFound = errors.New("pengguna tidak ditemukan")

// Repository mengelola akses PostgreSQL terparameterisasi untuk Unified Auth, Device Lock, dan Audit Log.
type Repository struct {
	pg *pgxpool.Pool
}

func NewRepository(pg *pgxpool.Pool) *Repository {
	return &Repository{pg: pg}
}

// FindUserByUsername mengambil akun pengguna dalam lingkup tenant tertentu (isolasi multi-tenant).
func (r *Repository) FindUserByUsername(ctx context.Context, tenantID uuid.UUID, username string) (*UserRecord, error) {
	const query = `
		SELECT id, tenant_id, username::text, email::text, nama_lengkap, password_hash, foto_url, is_aktif, last_login_at
		FROM users
		WHERE tenant_id = $1 AND username = $2
		LIMIT 1
	`
	var u UserRecord
	err := r.pg.QueryRow(ctx, query, tenantID, strings.TrimSpace(username)).Scan(
		&u.ID, &u.TenantID, &u.Username, &u.Email, &u.NamaLengkap,
		&u.PasswordHash, &u.FotoURL, &u.IsAktif, &u.LastLoginAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrUserNotFound
		}
		return nil, fmt.Errorf("query user by username: %w", err)
	}

	roles, err := r.GetUserRoles(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	u.Roles = roles
	return &u, nil
}

// FindUserByID mengambil profil akun pengguna dalam lingkup tenant tertentu.
func (r *Repository) FindUserByID(ctx context.Context, tenantID, userID uuid.UUID) (*UserRecord, error) {
	const query = `
		SELECT id, tenant_id, username::text, email::text, nama_lengkap, password_hash, foto_url, is_aktif, last_login_at
		FROM users
		WHERE tenant_id = $1 AND id = $2
		LIMIT 1
	`
	var u UserRecord
	err := r.pg.QueryRow(ctx, query, tenantID, userID).Scan(
		&u.ID, &u.TenantID, &u.Username, &u.Email, &u.NamaLengkap,
		&u.PasswordHash, &u.FotoURL, &u.IsAktif, &u.LastLoginAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrUserNotFound
		}
		return nil, fmt.Errorf("query user by id: %w", err)
	}

	roles, err := r.GetUserRoles(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	u.Roles = roles
	return &u, nil
}

// GetUserRoles mengambil daftar kode peran RBAC milik user.
func (r *Repository) GetUserRoles(ctx context.Context, userID uuid.UUID) ([]string, error) {
	const query = `
		SELECT r.code::text
		FROM user_roles ur
		JOIN roles r ON r.id = ur.role_id
		WHERE ur.user_id = $1
		ORDER BY r.code ASC
	`
	rows, err := r.pg.Query(ctx, query, userID)
	if err != nil {
		return nil, fmt.Errorf("query user roles: %w", err)
	}
	defer rows.Close()

	roles := make([]string, 0, 2)
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			return nil, fmt.Errorf("scan user role: %w", err)
		}
		roles = append(roles, code)
	}
	return roles, rows.Err()
}

// UpdateLastLogin memperbarui timestamp login terakhir pengguna.
func (r *Repository) UpdateLastLogin(ctx context.Context, tenantID, userID uuid.UUID) error {
	const query = `
		UPDATE users
		SET last_login_at = NOW(), updated_at = NOW()
		WHERE tenant_id = $1 AND id = $2
	`
	_, err := r.pg.Exec(ctx, query, tenantID, userID)
	return err
}

// UpdatePasswordHash melakukan transparent upgrade dari bcrypt lama ke Argon2id.
func (r *Repository) UpdatePasswordHash(ctx context.Context, tenantID, userID uuid.UUID, newHash string) error {
	const query = `
		UPDATE users
		SET password_hash = $3, updated_at = NOW()
		WHERE tenant_id = $1 AND id = $2
	`
	_, err := r.pg.Exec(ctx, query, tenantID, userID, newHash)
	return err
}

// GetActiveDeviceLock mengambil kunci perangkat aktif terbaru milik siswa di tenant tersebut.
func (r *Repository) GetActiveDeviceLock(ctx context.Context, tenantID, studentUserID uuid.UUID) (*DeviceLockRecord, error) {
	const query = `
		SELECT id, tenant_id, student_user_id, device_id, TRIM(device_fingerprint),
		       user_agent, host(ip_address), token_family_id, risk_flags, is_active, created_at, updated_at
		FROM device_locks
		WHERE tenant_id = $1 AND student_user_id = $2 AND is_active = TRUE
		ORDER BY updated_at DESC
		LIMIT 1
	`
	var lock DeviceLockRecord
	var riskJSON []byte
	err := r.pg.QueryRow(ctx, query, tenantID, studentUserID).Scan(
		&lock.ID, &lock.TenantID, &lock.StudentUserID, &lock.DeviceID, &lock.DeviceFingerprint,
		&lock.UserAgent, &lock.IPAddress, &lock.TokenFamilyID, &riskJSON, &lock.IsActive,
		&lock.CreatedAt, &lock.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("query active device lock: %w", err)
	}
	if len(riskJSON) > 0 {
		_ = json.Unmarshal(riskJSON, &lock.RiskFlags)
	}
	return &lock, nil
}

// UpsertDeviceLock mencatat atau memperbarui kunci perangkat aktif siswa beserta token_family_id-nya.
func (r *Repository) UpsertDeviceLock(ctx context.Context, lock *DeviceLockRecord) error {
	riskJSON, err := json.Marshal(lock.RiskFlags)
	if err != nil || lock.RiskFlags == nil {
		riskJSON = []byte("[]")
	}

	const query = `
		INSERT INTO device_locks (
			tenant_id, student_user_id, device_id, device_fingerprint,
			user_agent, ip_address, token_family_id, risk_flags, is_active, created_at, updated_at
		)
		VALUES ($1, $2, $3, $4, $5, $6::inet, $7, $8::jsonb, TRUE, NOW(), NOW())
		ON CONFLICT (tenant_id, student_user_id, device_id)
		DO UPDATE SET
			device_fingerprint = EXCLUDED.device_fingerprint,
			user_agent         = EXCLUDED.user_agent,
			ip_address         = EXCLUDED.ip_address,
			token_family_id    = EXCLUDED.token_family_id,
			risk_flags         = EXCLUDED.risk_flags,
			is_active          = TRUE,
			updated_at         = NOW()
	`
	_, err = r.pg.Exec(ctx, query,
		lock.TenantID, lock.StudentUserID, lock.DeviceID, lock.DeviceFingerprint,
		lock.UserAgent, lock.IPAddress, lock.TokenFamilyID, riskJSON,
	)
	if err != nil {
		return fmt.Errorf("upsert device lock: %w", err)
	}
	return nil
}

// ResetStudentDeviceLocks menonaktifkan seluruh kunci perangkat aktif milik siswa
// dan mengembalikan jumlah baris yang dibuka beserta daftar token_family_id untuk dicabut di Redis.
func (r *Repository) ResetStudentDeviceLocks(ctx context.Context, tenantID, studentUserID uuid.UUID) (int64, []string, error) {
	const query = `
		UPDATE device_locks
		SET is_active = FALSE, updated_at = NOW()
		WHERE tenant_id = $1 AND student_user_id = $2 AND is_active = TRUE
		RETURNING token_family_id
	`
	rows, err := r.pg.Query(ctx, query, tenantID, studentUserID)
	if err != nil {
		return 0, nil, fmt.Errorf("reset student device locks: %w", err)
	}
	defer rows.Close()

	var count int64
	families := make([]string, 0)
	for rows.Next() {
		count++
		var famID *uuid.UUID
		if err := rows.Scan(&famID); err != nil {
			return 0, nil, fmt.Errorf("scan reset device token_family_id: %w", err)
		}
		if famID != nil {
			families = append(families, famID.String())
		}
	}
	return count, families, rows.Err()
}

// LogActivity menulis jejak audit ke tabel `activity_logs`.
func (r *Repository) LogActivity(
	ctx context.Context,
	tenantID uuid.UUID,
	actorUserID *uuid.UUID,
	actorName, actorRole, activity, category, ipAddress string,
) error {
	const query = `
		INSERT INTO activity_logs (tenant_id, user_id, actor_name, actor_role, activity, category, ip_address)
		VALUES ($1, $2, $3, $4, $5, $6, $7::inet)
	`
	_, err := r.pg.Exec(ctx, query, tenantID, actorUserID, actorName, actorRole, activity, category, ipAddress)
	return err
}
