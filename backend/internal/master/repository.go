package master

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrDuplicateEntry = errors.New("data dengan kode atau identitas yang sama sudah terdaftar")
	ErrRoleNotFound   = errors.New("peran RBAC tidak ditemukan pada tenant ini")
	ErrBankNotFound   = errors.New("bank soal tidak ditemukan pada tenant ini")
)

type Repository struct {
	pg *pgxpool.Pool
}

func NewRepository(pg *pgxpool.Pool) *Repository {
	return &Repository{pg: pg}
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// --- Tahun Ajaran ---

func (r *Repository) ListTahunAjaran(ctx context.Context, tenantID uuid.UUID) ([]TahunAjaran, error) {
	const query = `
		SELECT id, tenant_id, tahun, semester::text, is_aktif, created_at
		FROM tahun_ajaran
		WHERE tenant_id = $1
		ORDER BY is_aktif DESC, tahun DESC, semester DESC
	`
	rows, err := r.pg.Query(ctx, query, tenantID)
	if err != nil {
		return nil, fmt.Errorf("list tahun ajaran: %w", err)
	}
	defer rows.Close()

	items := make([]TahunAjaran, 0)
	for rows.Next() {
		var item TahunAjaran
		if err := rows.Scan(&item.ID, &item.TenantID, &item.Tahun, &item.Semester, &item.IsAktif, &item.CreatedAt); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (r *Repository) CreateTahunAjaran(ctx context.Context, tenantID uuid.UUID, req CreateTahunAjaranRequest) (*TahunAjaran, error) {
	tx, err := r.pg.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if req.IsAktif {
		if _, err := tx.Exec(ctx, `UPDATE tahun_ajaran SET is_aktif = FALSE, updated_at = NOW() WHERE tenant_id = $1 AND is_aktif = TRUE`, tenantID); err != nil {
			return nil, err
		}
	}

	var item TahunAjaran
	err = tx.QueryRow(ctx, `
		INSERT INTO tahun_ajaran (tenant_id, tahun, semester, is_aktif)
		VALUES ($1, $2, $3::semester_type, $4)
		RETURNING id, tenant_id, tahun, semester::text, is_aktif, created_at
	`, tenantID, strings.TrimSpace(req.Tahun), req.Semester, req.IsAktif).Scan(
		&item.ID, &item.TenantID, &item.Tahun, &item.Semester, &item.IsAktif, &item.CreatedAt,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrDuplicateEntry
		}
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &item, nil
}

// --- Classes ---

func (r *Repository) ListClasses(ctx context.Context, tenantID uuid.UUID) ([]ClassItem, error) {
	const query = `
		SELECT id, tenant_id, nama_kelas, jenjang, is_aktif, created_at
		FROM classes
		WHERE tenant_id = $1
		ORDER BY jenjang ASC, nama_kelas ASC
	`
	rows, err := r.pg.Query(ctx, query, tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]ClassItem, 0)
	for rows.Next() {
		var c ClassItem
		if err := rows.Scan(&c.ID, &c.TenantID, &c.NamaKelas, &c.Jenjang, &c.IsAktif, &c.CreatedAt); err != nil {
			return nil, err
		}
		items = append(items, c)
	}
	return items, rows.Err()
}

func (r *Repository) CreateClass(ctx context.Context, tenantID uuid.UUID, req CreateClassRequest) (*ClassItem, error) {
	jenjang := strings.TrimSpace(req.Jenjang)
	if jenjang == "" {
		jenjang = "10"
	}

	var c ClassItem
	err := r.pg.QueryRow(ctx, `
		INSERT INTO classes (tenant_id, nama_kelas, jenjang, is_aktif)
		VALUES ($1, $2, $3, TRUE)
		RETURNING id, tenant_id, nama_kelas, jenjang, is_aktif, created_at
	`, tenantID, strings.TrimSpace(req.NamaKelas), jenjang).Scan(
		&c.ID, &c.TenantID, &c.NamaKelas, &c.Jenjang, &c.IsAktif, &c.CreatedAt,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrDuplicateEntry
		}
		return nil, err
	}
	return &c, nil
}

// --- Subjects ---

func (r *Repository) ListSubjects(ctx context.Context, tenantID uuid.UUID) ([]SubjectItem, error) {
	const query = `
		SELECT id, tenant_id, kode_mapel, nama_mapel, is_aktif, created_at
		FROM subjects
		WHERE tenant_id = $1
		ORDER BY kode_mapel ASC
	`
	rows, err := r.pg.Query(ctx, query, tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]SubjectItem, 0)
	for rows.Next() {
		var s SubjectItem
		if err := rows.Scan(&s.ID, &s.TenantID, &s.KodeMapel, &s.NamaMapel, &s.IsAktif, &s.CreatedAt); err != nil {
			return nil, err
		}
		items = append(items, s)
	}
	return items, rows.Err()
}

func (r *Repository) CreateSubject(ctx context.Context, tenantID uuid.UUID, req CreateSubjectRequest) (*SubjectItem, error) {
	var s SubjectItem
	err := r.pg.QueryRow(ctx, `
		INSERT INTO subjects (tenant_id, kode_mapel, nama_mapel, is_aktif)
		VALUES ($1, $2, $3, TRUE)
		RETURNING id, tenant_id, kode_mapel, nama_mapel, is_aktif, created_at
	`, tenantID, strings.ToUpper(strings.TrimSpace(req.KodeMapel)), strings.TrimSpace(req.NamaMapel)).Scan(
		&s.ID, &s.TenantID, &s.KodeMapel, &s.NamaMapel, &s.IsAktif, &s.CreatedAt,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrDuplicateEntry
		}
		return nil, err
	}
	return &s, nil
}

// --- Users + RBAC Assignment ---

func (r *Repository) ListUsers(ctx context.Context, tenantID uuid.UUID, roleFilter string) ([]UserSummary, error) {
	query := `
		SELECT u.id, u.tenant_id, u.username::text, u.email::text, u.nama_lengkap,
		       u.is_aktif, u.last_login_at, u.created_at,
		       COALESCE(ARRAY_AGG(r.code::text ORDER BY r.code) FILTER (WHERE r.code IS NOT NULL), '{}')
		FROM users u
		LEFT JOIN user_roles ur ON ur.user_id = u.id
		LEFT JOIN roles r ON r.id = ur.role_id
		WHERE u.tenant_id = $1
	`
	args := []any{tenantID}
	if roleFilter != "" {
		query += ` AND EXISTS (
			SELECT 1 FROM user_roles ur2
			JOIN roles r2 ON r2.id = ur2.role_id
			WHERE ur2.user_id = u.id AND r2.code = $2::user_role_code
		)`
		args = append(args, roleFilter)
	}
	query += ` GROUP BY u.id ORDER BY u.created_at DESC LIMIT 200`

	rows, err := r.pg.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]UserSummary, 0)
	for rows.Next() {
		var u UserSummary
		if err := rows.Scan(
			&u.ID, &u.TenantID, &u.Username, &u.Email, &u.NamaLengkap,
			&u.IsAktif, &u.LastLoginAt, &u.CreatedAt, &u.Roles,
		); err != nil {
			return nil, err
		}
		items = append(items, u)
	}
	return items, rows.Err()
}

func (r *Repository) CreateUserWithRole(
	ctx context.Context,
	tenantID uuid.UUID,
	req CreateUserRequest,
	passwordHash string,
	classUUID *uuid.UUID,
) (*UserSummary, error) {
	tx, err := r.pg.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var roleID uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT id FROM roles WHERE tenant_id = $1 AND code = $2::user_role_code LIMIT 1
	`, tenantID, req.RoleCode).Scan(&roleID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrRoleNotFound
		}
		return nil, err
	}

	var u UserSummary
	err = tx.QueryRow(ctx, `
		INSERT INTO users (tenant_id, username, email, nama_lengkap, password_hash, is_aktif)
		VALUES ($1, $2, $3, $4, $5, TRUE)
		RETURNING id, tenant_id, username::text, email::text, nama_lengkap, is_aktif, last_login_at, created_at
	`, tenantID, strings.TrimSpace(req.Username), req.Email, strings.TrimSpace(req.NamaLengkap), passwordHash).Scan(
		&u.ID, &u.TenantID, &u.Username, &u.Email, &u.NamaLengkap, &u.IsAktif, &u.LastLoginAt, &u.CreatedAt,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrDuplicateEntry
		}
		return nil, err
	}

	if _, err := tx.Exec(ctx, `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, u.ID, roleID); err != nil {
		return nil, err
	}

	if req.RoleCode == "siswa" && strings.TrimSpace(req.NISN) != "" {
		if _, err := tx.Exec(ctx, `
			INSERT INTO student_profiles (user_id, tenant_id, nisn, class_id, status)
			VALUES ($1, $2, $3, $4, 'aktif')
		`, u.ID, tenantID, strings.TrimSpace(req.NISN), classUUID); err != nil {
			if isUniqueViolation(err) {
				return nil, ErrDuplicateEntry
			}
			return nil, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	u.Roles = []string{req.RoleCode}
	return &u, nil
}

// --- Question Banks & 11-Type JSONB Questions ---

func (r *Repository) ListQuestionBanks(ctx context.Context, tenantID uuid.UUID) ([]QuestionBank, error) {
	const query = `
		SELECT qb.id, qb.tenant_id, qb.kode_bank_soal, qb.nama_bank_soal, qb.subject_id,
		       qb.jenjang, qb.teacher_user_id, qb.is_aktif, COUNT(q.id)::int, qb.created_at
		FROM question_banks qb
		LEFT JOIN questions q ON q.bank_soal_id = qb.id
		WHERE qb.tenant_id = $1
		GROUP BY qb.id
		ORDER BY qb.created_at DESC
	`
	rows, err := r.pg.Query(ctx, query, tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]QuestionBank, 0)
	for rows.Next() {
		var qb QuestionBank
		if err := rows.Scan(
			&qb.ID, &qb.TenantID, &qb.KodeBankSoal, &qb.NamaBankSoal, &qb.SubjectID,
			&qb.Jenjang, &qb.TeacherUserID, &qb.IsAktif, &qb.QuestionCount, &qb.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, qb)
	}
	return items, rows.Err()
}

func (r *Repository) CreateQuestionBank(
	ctx context.Context,
	tenantID, teacherUserID, subjectID uuid.UUID,
	req CreateQuestionBankRequest,
) (*QuestionBank, error) {
	var qb QuestionBank
	err := r.pg.QueryRow(ctx, `
		INSERT INTO question_banks (tenant_id, kode_bank_soal, nama_bank_soal, subject_id, jenjang, teacher_user_id, is_aktif)
		VALUES ($1, $2, $3, $4, $5, $6, TRUE)
		RETURNING id, tenant_id, kode_bank_soal, nama_bank_soal, subject_id, jenjang, teacher_user_id, is_aktif, created_at
	`, tenantID, strings.ToUpper(strings.TrimSpace(req.KodeBankSoal)), strings.TrimSpace(req.NamaBankSoal), subjectID, req.Jenjang, teacherUserID).Scan(
		&qb.ID, &qb.TenantID, &qb.KodeBankSoal, &qb.NamaBankSoal, &qb.SubjectID,
		&qb.Jenjang, &qb.TeacherUserID, &qb.IsAktif, &qb.CreatedAt,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrDuplicateEntry
		}
		return nil, err
	}
	return &qb, nil
}

func (r *Repository) ListQuestionsByBank(ctx context.Context, tenantID, bankID uuid.UUID) ([]QuestionItem, error) {
	const query = `
		SELECT id, tenant_id, bank_soal_id, tipe::text, konten_soal, tingkat_kesulitan::text,
		       acak_opsi, bobot_skor::float8, competency_code, topic_tags,
		       content_json, answer_key_json, scoring_rule_json, explanation_html, created_at
		FROM questions
		WHERE tenant_id = $1 AND bank_soal_id = $2
		ORDER BY created_at ASC
	`
	rows, err := r.pg.Query(ctx, query, tenantID, bankID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]QuestionItem, 0)
	for rows.Next() {
		var q QuestionItem
		if err := rows.Scan(
			&q.ID, &q.TenantID, &q.BankSoalID, &q.Tipe, &q.KontenSoal, &q.TingkatKesulitan,
			&q.AcakOpsi, &q.BobotSkor, &q.CompetencyCode, &q.TopicTags,
			&q.ContentJSON, &q.AnswerKeyJSON, &q.ScoringRuleJSON, &q.ExplanationHTML, &q.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, q)
	}
	return items, rows.Err()
}

func (r *Repository) CreateQuestion(
	ctx context.Context,
	tenantID, bankID uuid.UUID,
	req CreateQuestionRequest,
) (*QuestionItem, error) {
	// Pastikan bank soal benar-benar milik tenant ini (cegah IDOR lintas tenant)
	var exists bool
	if err := r.pg.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM question_banks WHERE id = $1 AND tenant_id = $2)`, bankID, tenantID).Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrBankNotFound
	}

	acakOpsi := true
	if req.AcakOpsi != nil {
		acakOpsi = *req.AcakOpsi
	}
	bobot := req.BobotSkor
	if bobot <= 0 {
		bobot = 1.0
	}
	tags := req.TopicTags
	if tags == nil {
		tags = []string{}
	}
	scoringRule := req.ScoringRuleJSON
	if len(scoringRule) == 0 || !json.Valid(scoringRule) {
		scoringRule = json.RawMessage(`{"mode":"exact","partial_credit":false}`)
	}

	var q QuestionItem
	err := r.pg.QueryRow(ctx, `
		INSERT INTO questions (
			tenant_id, bank_soal_id, tipe, konten_soal, tingkat_kesulitan,
			acak_opsi, bobot_skor, competency_code, topic_tags,
			content_json, answer_key_json, scoring_rule_json, explanation_html
		)
		VALUES ($1, $2, $3::question_type, $4, $5::difficulty_level, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13)
		RETURNING id, tenant_id, bank_soal_id, tipe::text, konten_soal, tingkat_kesulitan::text,
		          acak_opsi, bobot_skor::float8, competency_code, topic_tags,
		          content_json, answer_key_json, scoring_rule_json, explanation_html, created_at
	`,
		tenantID, bankID, req.Tipe, strings.TrimSpace(req.KontenSoal), req.TingkatKesulitan,
		acakOpsi, bobot, req.CompetencyCode, tags,
		[]byte(req.ContentJSON), []byte(req.AnswerKeyJSON), []byte(scoringRule), req.ExplanationHTML,
	).Scan(
		&q.ID, &q.TenantID, &q.BankSoalID, &q.Tipe, &q.KontenSoal, &q.TingkatKesulitan,
		&q.AcakOpsi, &q.BobotSkor, &q.CompetencyCode, &q.TopicTags,
		&q.ContentJSON, &q.AnswerKeyJSON, &q.ScoringRuleJSON, &q.ExplanationHTML, &q.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &q, nil
}
