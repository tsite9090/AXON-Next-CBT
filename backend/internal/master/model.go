package master

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// ValidQuestionTypes mencocokkan 11 nilai ENUM `question_type` di PostgreSQL V2.
var ValidQuestionTypes = map[string]struct{}{
	"pg":             {},
	"pg_kompleks":    {},
	"isian":          {},
	"benar_salah":    {},
	"menjodohkan":    {},
	"essay":          {},
	"ordering":       {},
	"hotspot_gambar": {},
	"audio_response": {},
	"formula_latex":  {},
	"code_runner":    {},
}

var ValidDifficultyLevels = map[string]struct{}{
	"mudah":  {},
	"sedang": {},
	"sulit":  {},
}

var ValidRoleCodes = map[string]struct{}{
	"superadmin": {},
	"admin":      {},
	"proktor":    {},
	"guru":       {},
	"siswa":      {},
}

type TahunAjaran struct {
	ID        uuid.UUID `json:"id"`
	TenantID  uuid.UUID `json:"tenant_id"`
	Tahun     string    `json:"tahun"`
	Semester  string    `json:"semester"`
	IsAktif   bool      `json:"is_aktif"`
	CreatedAt time.Time `json:"created_at"`
}

type CreateTahunAjaranRequest struct {
	Tahun    string `json:"tahun"`
	Semester string `json:"semester"`
	IsAktif  bool   `json:"is_aktif"`
}

type ClassItem struct {
	ID        uuid.UUID `json:"id"`
	TenantID  uuid.UUID `json:"tenant_id"`
	NamaKelas string    `json:"nama_kelas"`
	Jenjang   string    `json:"jenjang"`
	IsAktif   bool      `json:"is_aktif"`
	CreatedAt time.Time `json:"created_at"`
}

type CreateClassRequest struct {
	NamaKelas string `json:"nama_kelas"`
	Jenjang   string `json:"jenjang"`
}

type SubjectItem struct {
	ID        uuid.UUID `json:"id"`
	TenantID  uuid.UUID `json:"tenant_id"`
	KodeMapel string    `json:"kode_mapel"`
	NamaMapel string    `json:"nama_mapel"`
	IsAktif   bool      `json:"is_aktif"`
	CreatedAt time.Time `json:"created_at"`
}

type CreateSubjectRequest struct {
	KodeMapel string `json:"kode_mapel"`
	NamaMapel string `json:"nama_mapel"`
}

type UserSummary struct {
	ID          uuid.UUID  `json:"id"`
	TenantID    uuid.UUID  `json:"tenant_id"`
	Username    string     `json:"username"`
	Email       *string    `json:"email,omitempty"`
	NamaLengkap string     `json:"nama_lengkap"`
	IsAktif     bool       `json:"is_aktif"`
	Roles       []string   `json:"roles"`
	LastLoginAt *time.Time `json:"last_login_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
}

type CreateUserRequest struct {
	Username    string  `json:"username"`
	Email       *string `json:"email,omitempty"`
	NamaLengkap string  `json:"nama_lengkap"`
	Password    string  `json:"password"`
	RoleCode    string  `json:"role_code"`
	NISN        string  `json:"nisn,omitempty"`
	ClassID     *string `json:"class_id,omitempty"`
}

type QuestionBank struct {
	ID            uuid.UUID  `json:"id"`
	TenantID      uuid.UUID  `json:"tenant_id"`
	KodeBankSoal  string     `json:"kode_bank_soal"`
	NamaBankSoal  string     `json:"nama_bank_soal"`
	SubjectID     uuid.UUID  `json:"subject_id"`
	Jenjang       *string    `json:"jenjang,omitempty"`
	TeacherUserID uuid.UUID  `json:"teacher_user_id"`
	IsAktif       bool       `json:"is_aktif"`
	QuestionCount int        `json:"question_count"`
	CreatedAt     time.Time  `json:"created_at"`
}

type CreateQuestionBankRequest struct {
	KodeBankSoal string  `json:"kode_bank_soal"`
	NamaBankSoal string  `json:"nama_bank_soal"`
	SubjectID    string  `json:"subject_id"`
	Jenjang      *string `json:"jenjang,omitempty"`
}

type QuestionItem struct {
	ID               uuid.UUID       `json:"id"`
	TenantID         uuid.UUID       `json:"tenant_id"`
	BankSoalID       uuid.UUID       `json:"bank_soal_id"`
	Tipe             string          `json:"tipe"`
	KontenSoal       string          `json:"konten_soal"`
	TingkatKesulitan string          `json:"tingkat_kesulitan"`
	AcakOpsi         bool            `json:"acak_opsi"`
	BobotSkor        float64         `json:"bobot_skor"`
	CompetencyCode   *string         `json:"competency_code,omitempty"`
	TopicTags        []string        `json:"topic_tags"`
	ContentJSON      json.RawMessage `json:"content_json"`
	AnswerKeyJSON    json.RawMessage `json:"answer_key_json"`
	ScoringRuleJSON  json.RawMessage `json:"scoring_rule_json"`
	ExplanationHTML  *string         `json:"explanation_html,omitempty"`
	CreatedAt        time.Time       `json:"created_at"`
}

type CreateQuestionRequest struct {
	Tipe             string          `json:"tipe"`
	KontenSoal       string          `json:"konten_soal"`
	TingkatKesulitan string          `json:"tingkat_kesulitan"`
	AcakOpsi         *bool           `json:"acak_opsi,omitempty"`
	BobotSkor        float64         `json:"bobot_skor"`
	CompetencyCode   *string         `json:"competency_code,omitempty"`
	TopicTags        []string        `json:"topic_tags,omitempty"`
	ContentJSON      json.RawMessage `json:"content_json"`
	AnswerKeyJSON    json.RawMessage `json:"answer_key_json"`
	ScoringRuleJSON  json.RawMessage `json:"scoring_rule_json,omitempty"`
	ExplanationHTML  *string         `json:"explanation_html,omitempty"`
}
