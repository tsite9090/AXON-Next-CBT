package master

import (
	"encoding/json"
	"errors"
	"strings"

	"github.com/axon-edtech/backend/internal/auth"
	"github.com/axon-edtech/backend/internal/platform/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// Handler mengekspos endpoint REST CRUD Master Data & Bank Soal JSONB (Tahap 1).
type Handler struct {
	repo *Repository
}

func NewHandler(repo *Repository) *Handler {
	return &Handler{repo: repo}
}

func (h *Handler) ListTahunAjaran(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	items, err := h.repo.ListTahunAjaran(c.UserContext(), tenantID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal memuat tahun ajaran"})
	}
	return c.JSON(fiber.Map{"data": items})
}

func (h *Handler) CreateTahunAjaran(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	var req CreateTahunAjaranRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "payload JSON tidak valid"})
	}
	req.Semester = strings.ToLower(strings.TrimSpace(req.Semester))
	if strings.TrimSpace(req.Tahun) == "" || (req.Semester != "ganjil" && req.Semester != "genap") {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "tahun (mis. 2026/2027) dan semester (ganjil/genap) wajib valid"})
	}

	item, err := h.repo.CreateTahunAjaran(c.UserContext(), tenantID, req)
	if err != nil {
		if errors.Is(err, ErrDuplicateEntry) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal membuat tahun ajaran"})
	}
	return c.Status(fiber.StatusCreated).JSON(item)
}

func (h *Handler) ListClasses(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	items, err := h.repo.ListClasses(c.UserContext(), tenantID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal memuat daftar kelas"})
	}
	return c.JSON(fiber.Map{"data": items})
}

func (h *Handler) CreateClass(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	var req CreateClassRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "payload JSON tidak valid"})
	}
	if strings.TrimSpace(req.NamaKelas) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "nama_kelas wajib diisi"})
	}

	item, err := h.repo.CreateClass(c.UserContext(), tenantID, req)
	if err != nil {
		if errors.Is(err, ErrDuplicateEntry) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal membuat kelas"})
	}
	return c.Status(fiber.StatusCreated).JSON(item)
}

func (h *Handler) ListSubjects(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	items, err := h.repo.ListSubjects(c.UserContext(), tenantID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal memuat mata pelajaran"})
	}
	return c.JSON(fiber.Map{"data": items})
}

func (h *Handler) CreateSubject(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	var req CreateSubjectRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "payload JSON tidak valid"})
	}
	if strings.TrimSpace(req.KodeMapel) == "" || strings.TrimSpace(req.NamaMapel) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "kode_mapel dan nama_mapel wajib diisi"})
	}

	item, err := h.repo.CreateSubject(c.UserContext(), tenantID, req)
	if err != nil {
		if errors.Is(err, ErrDuplicateEntry) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal membuat mata pelajaran"})
	}
	return c.Status(fiber.StatusCreated).JSON(item)
}

func (h *Handler) ListUsers(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	roleFilter := strings.ToLower(strings.TrimSpace(c.Query("role")))
	if roleFilter != "" {
		if _, ok := ValidRoleCodes[roleFilter]; !ok {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "parameter role tidak valid"})
		}
	}

	items, err := h.repo.ListUsers(c.UserContext(), tenantID, roleFilter)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal memuat daftar pengguna"})
	}
	return c.JSON(fiber.Map{"data": items})
}

func (h *Handler) CreateUser(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	var req CreateUserRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "payload JSON tidak valid"})
	}

	req.RoleCode = strings.ToLower(strings.TrimSpace(req.RoleCode))
	if _, ok := ValidRoleCodes[req.RoleCode]; !ok {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "role_code harus salah satu dari: superadmin, admin, proktor, guru, siswa"})
	}
	if strings.TrimSpace(req.Username) == "" || strings.TrimSpace(req.NamaLengkap) == "" || len(req.Password) < 8 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "username, nama_lengkap, dan password (minimal 8 karakter) wajib diisi"})
	}

	var classUUID *uuid.UUID
	if req.ClassID != nil && strings.TrimSpace(*req.ClassID) != "" {
		parsed, err := uuid.Parse(strings.TrimSpace(*req.ClassID))
		if err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "class_id harus berupa UUID valid"})
		}
		classUUID = &parsed
	}

	hash, err := auth.HashPasswordArgon2id(req.Password)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal mengamankan password pengguna"})
	}

	user, err := h.repo.CreateUserWithRole(c.UserContext(), tenantID, req, hash, classUUID)
	if err != nil {
		switch {
		case errors.Is(err, ErrDuplicateEntry):
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": err.Error()})
		case errors.Is(err, ErrRoleNotFound):
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
		default:
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal membuat akun pengguna"})
		}
	}
	return c.Status(fiber.StatusCreated).JSON(user)
}

func (h *Handler) ListQuestionBanks(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	items, err := h.repo.ListQuestionBanks(c.UserContext(), tenantID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal memuat bank soal"})
	}
	return c.JSON(fiber.Map{"data": items})
}

func (h *Handler) CreateQuestionBank(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	teacherUserID := c.Locals(middleware.LocalUserID).(uuid.UUID)

	var req CreateQuestionBankRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "payload JSON tidak valid"})
	}
	subjectID, err := uuid.Parse(strings.TrimSpace(req.SubjectID))
	if err != nil || strings.TrimSpace(req.KodeBankSoal) == "" || strings.TrimSpace(req.NamaBankSoal) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "kode_bank_soal, nama_bank_soal, dan subject_id (UUID) wajib valid"})
	}

	qb, err := h.repo.CreateQuestionBank(c.UserContext(), tenantID, teacherUserID, subjectID, req)
	if err != nil {
		if errors.Is(err, ErrDuplicateEntry) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal membuat bank soal"})
	}
	return c.Status(fiber.StatusCreated).JSON(qb)
}

func (h *Handler) ListQuestions(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	bankID, err := uuid.Parse(c.Params("bank_id"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "bank_id harus berupa UUID valid"})
	}

	items, err := h.repo.ListQuestionsByBank(c.UserContext(), tenantID, bankID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal memuat daftar soal"})
	}
	return c.JSON(fiber.Map{"data": items})
}

func (h *Handler) CreateQuestion(c *fiber.Ctx) error {
	tenantID := c.Locals(middleware.LocalTenantID).(uuid.UUID)
	bankID, err := uuid.Parse(c.Params("bank_id"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "bank_id harus berupa UUID valid"})
	}

	var req CreateQuestionRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "payload JSON tidak valid"})
	}

	req.Tipe = strings.ToLower(strings.TrimSpace(req.Tipe))
	if _, ok := ValidQuestionTypes[req.Tipe]; !ok {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "tipe soal tidak dikenali; gunakan salah satu dari 11 tipe soal V2"})
	}
	req.TingkatKesulitan = strings.ToLower(strings.TrimSpace(req.TingkatKesulitan))
	if req.TingkatKesulitan == "" {
		req.TingkatKesulitan = "sedang"
	}
	if _, ok := ValidDifficultyLevels[req.TingkatKesulitan]; !ok {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "tingkat_kesulitan harus mudah, sedang, atau sulit"})
	}
	if strings.TrimSpace(req.KontenSoal) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "konten_soal wajib diisi"})
	}
	if len(req.ContentJSON) == 0 || !json.Valid(req.ContentJSON) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "content_json harus berupa objek JSON valid"})
	}
	if len(req.AnswerKeyJSON) == 0 || !json.Valid(req.AnswerKeyJSON) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "answer_key_json harus berupa objek JSON valid"})
	}

	item, err := h.repo.CreateQuestion(c.UserContext(), tenantID, bankID, req)
	if err != nil {
		if errors.Is(err, ErrBankNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "gagal menyimpan soal JSONB"})
	}
	return c.Status(fiber.StatusCreated).JSON(item)
}
