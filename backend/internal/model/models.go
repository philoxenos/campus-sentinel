package model

import (
	"time"
)

type Role string

const (
	RoleStudent   Role = "STUDENT"
	RoleTeacher   Role = "TEACHER"
	RoleCounselor Role = "COUNSELOR"
	RolePrincipal Role = "PRINCIPAL"
	RoleAdmin     Role = "ADMIN"
)

// IsValid reports whether r is one of the 5 canonical Option A Campus Sentinel roles.
func (r Role) IsValid() bool {
	switch r {
	case RoleStudent, RoleTeacher, RoleCounselor, RolePrincipal, RoleAdmin:
		return true
	default:
		return false
	}
}

type User struct {
	ID                      uint      `gorm:"primaryKey" json:"id"`
	GoogleID                string    `gorm:"size:255;index" json:"google_id,omitempty"`
	Email                   string    `gorm:"size:191;uniqueIndex;not null" json:"email"`
	PasswordHash            string    `gorm:"size:255" json:"-"`
	Role                    Role      `gorm:"size:50;not null;default:'STUDENT'" json:"role"`
	FirstName               string    `gorm:"size:100;not null" json:"first_name"`
	LastName                string    `gorm:"size:100;not null" json:"last_name"`
	AvatarURL               string    `gorm:"size:500" json:"avatar_url"`
	IsActive                bool      `gorm:"default:true" json:"is_active"`
	TOTPSecret              string    `gorm:"size:64" json:"-"`
	TOTPEnabled             bool      `gorm:"default:false" json:"totp_enabled"`
	ProfileCompleted        bool      `gorm:"default:false" json:"profile_completed"`
	PhoneNumber             string    `gorm:"size:50" json:"phone_number"`
	Bio                     string    `gorm:"size:255" json:"bio"`
	DisclosuresAcceptedJSON string    `gorm:"type:text" json:"disclosures_accepted_json"`

	// Counselor grade-pair assignment (e.g., 7-8, 9-10, 11-12)
	AssignedGradeStart *int `json:"assigned_grade_start,omitempty"`
	AssignedGradeEnd   *int `json:"assigned_grade_end,omitempty"`

	// Teacher sub-flags for Formal Incident Escalation (PMP Sec. 5.10)
	IsGLC         bool `gorm:"default:false" json:"is_glc"`
	GLCGradeLevel *int `json:"glc_grade_level,omitempty"`
	IsSWCMember   bool `gorm:"default:false" json:"is_swc_member"`
	SWCGradeLevel *int `json:"swc_grade_level,omitempty"`

	// Persisted sparse JSON map of per-user permission overrides relative to role defaults
	PermissionsJSON string `gorm:"type:text" json:"-"`

	// Transient RBAC fields hydrated by HydrateUserRBAC for API responses and middleware
	IsSuperAdmin         bool            `gorm:"-" json:"is_super_admin"`
	HierarchyRank        int             `gorm:"-" json:"hierarchy_rank"`
	EffectivePermissions map[string]bool `gorm:"-" json:"effective_permissions"`
	CustomPermissions    map[string]bool `gorm:"-" json:"custom_permissions,omitempty"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	StudentProfile *StudentProfile `gorm:"foreignKey:UserID" json:"student_profile,omitempty"`
	ConsentRecord  *ConsentRecord  `gorm:"foreignKey:StudentID;references:ID" json:"consent_record,omitempty"`
}

type Class struct {
	ID          uint      `gorm:"primaryKey" json:"id"`
	GradeLevel  int       `gorm:"not null;index" json:"grade_level"`
	SectionName string    `gorm:"size:100;not null" json:"section_name"`
	SchoolYear  string    `gorm:"size:50;not null" json:"school_year"`
	AdviserID   *uint     `json:"adviser_id"`
	Adviser     *User     `gorm:"foreignKey:AdviserID" json:"adviser,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
}

type StudentProfile struct {
	ID                  uint       `gorm:"primaryKey" json:"id"`
	UserID              uint       `gorm:"uniqueIndex;not null" json:"user_id"`
	User                *User      `gorm:"foreignKey:UserID" json:"user,omitempty"`
	StudentIDNumber     string     `gorm:"size:50;uniqueIndex;not null" json:"student_id_number"`
	ClassID             uint       `gorm:"not null;index" json:"class_id"`
	Class               *Class     `gorm:"foreignKey:ClassID" json:"class,omitempty"`
	ParentConsentGiven  bool       `gorm:"default:false" json:"parent_consent_given"`
	LifecycleStatus     string     `gorm:"size:40;default:'ACTIVE'" json:"lifecycle_status"` // ACTIVE, INACTIVE_TRANSFERRED, GRADUATED
	LifecycleChangedAt  *time.Time `json:"lifecycle_changed_at,omitempty"`
	AssignedCounselorID *uint      `json:"assigned_counselor_id"`
	AssignedCounselor   *User      `gorm:"foreignKey:AssignedCounselorID" json:"assigned_counselor,omitempty"`
	CreatedAt           time.Time  `json:"created_at"`
	UpdatedAt           time.Time  `json:"updated_at"`
}

type EnrollmentHistory struct {
	ID           uint      `gorm:"primaryKey" json:"id"`
	StudentID    uint      `gorm:"not null;index" json:"student_id"`
	Student      *User     `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	AcademicYear string    `gorm:"size:50;not null;index" json:"academic_year"`
	GradeLevel   int       `gorm:"not null" json:"grade_level"`
	SectionName  string    `gorm:"size:100;not null" json:"section_name"`
	AdviserID    *uint     `json:"adviser_id"`
	Adviser      *User     `gorm:"foreignKey:AdviserID" json:"adviser,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
}

type ConsentRecord struct {
	ID            uint       `gorm:"primaryKey" json:"id"`
	StudentID     uint       `gorm:"uniqueIndex;not null" json:"student_id"`
	Student       *User      `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	Status        string     `gorm:"size:30;not null;default:'PENDING'" json:"status"` // PENDING, GIVEN, WITHDRAWN
	GivenBy       string     `gorm:"size:150" json:"given_by"`
	Relationship  string     `gorm:"size:80" json:"relationship"`
	NoticeVersion string     `gorm:"size:40;default:'v1.0-RA10173'" json:"notice_version"`
	DateGiven     *time.Time `json:"date_given,omitempty"`
	DateWithdrawn *time.Time `json:"date_withdrawn,omitempty"`
	StudentAssent bool       `gorm:"default:false" json:"student_assent"`
	AssentDate    *time.Time `json:"assent_date,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

// KudosWallPost represents public positive posts or silently converted unsafe entries (PMP 6.3).
type KudosWallPost struct {
	ID              uint      `gorm:"primaryKey" json:"id"`
	SenderID        uint      `gorm:"not null;index" json:"-"`
	Sender          *User     `gorm:"foreignKey:SenderID" json:"sender,omitempty"`
	RecipientName   string    `gorm:"size:150" json:"recipient_name"`
	Message         string    `gorm:"type:text;not null" json:"message"`
	Category        string    `gorm:"size:50;default:'APPRECIATION'" json:"category"`
	Visibility      string    `gorm:"size:30;not null;default:'PUBLIC';index" json:"visibility"` // PUBLIC, CONVERTED_TO_VENT
	ConvertedVentID *uint     `json:"converted_vent_id,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
}

type VentThread struct {
	ID                uint        `gorm:"primaryKey" json:"id"`
	StudentID         uint        `gorm:"uniqueIndex;not null" json:"student_id"`
	Student           *User       `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	CounselorID       uint        `gorm:"not null;index" json:"counselor_id"`
	Counselor         *User       `gorm:"foreignKey:CounselorID" json:"counselor,omitempty"`
	ComfortPreference string      `gorm:"size:40;not null;default:'NONE'" json:"comfort_preference"` // NONE, BIBLE_VERSE, GENERAL_QUOTE, MINDFULNESS
	Status            string      `gorm:"size:40;default:'OPEN'" json:"status"`                     // OPEN, COUNSELOR_REPLIED, RESOLVED
	CreatedAt         time.Time   `json:"created_at"`
	UpdatedAt         time.Time   `json:"updated_at"`
	Entries           []VentEntry `gorm:"foreignKey:ThreadID" json:"entries,omitempty"`
}

type VentEntry struct {
	ID               uint       `gorm:"primaryKey" json:"id"`
	ThreadID         uint       `gorm:"not null;index" json:"thread_id"`
	SenderID         uint       `gorm:"not null" json:"sender_id"`
	Sender           *User      `gorm:"foreignKey:SenderID" json:"sender,omitempty"`
	StudentID        uint       `gorm:"not null;index" json:"student_id"`
	Content          string     `gorm:"type:text;not null" json:"content"`
	Flagged          bool       `gorm:"default:false;index" json:"flagged"`
	MentionsConflict bool       `gorm:"default:false;index" json:"mentions_conflict"`
	MatchedEmotion   string     `gorm:"size:30;default:'GENERAL'" json:"matched_emotion"` // ANGER, SADNESS, ANXIETY, LONELINESS, HOPELESSNESS, GENERAL
	Source           string     `gorm:"size:30;default:'VENT_DIRECT'" json:"source"`      // VENT_DIRECT, KUDOS_CONVERTED
	ReviewedAt       *time.Time `json:"reviewed_at,omitempty"`
	ReviewedByID     *uint      `json:"reviewed_by_id,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
}

type VerseLibrary struct {
	ID              uint      `gorm:"primaryKey" json:"id"`
	EmotionCategory string    `gorm:"size:30;not null;index" json:"emotion_category"` // ANGER, SADNESS, ANXIETY, LONELINESS, HOPELESSNESS, GENERAL
	VerseText       string    `gorm:"type:text;not null" json:"verse_text"`
	Reference       string    `gorm:"size:120;not null" json:"reference"`
	IsDailySuitable bool      `gorm:"default:true" json:"is_daily_suitable"`
	SourceNotes     string    `gorm:"size:255" json:"source_notes"`
	CreatedAt       time.Time `json:"created_at"`
}

type QuoteLibrary struct {
	ID              uint      `gorm:"primaryKey" json:"id"`
	EmotionCategory string    `gorm:"size:30;not null;index" json:"emotion_category"`
	QuoteText       string    `gorm:"type:text;not null" json:"quote_text"`
	Attribution     string    `gorm:"size:120" json:"attribution"`
	IsDailySuitable bool      `gorm:"default:true" json:"is_daily_suitable"`
	SourceNotes     string    `gorm:"size:255" json:"source_notes"`
	CreatedAt       time.Time `json:"created_at"`
}

type DailyWidgetResponse struct {
	ID           uint      `gorm:"primaryKey" json:"id"`
	UserID       uint      `gorm:"not null;index:idx_widget_user_date,unique" json:"user_id"`
	ResponseDate string    `gorm:"size:20;not null;index:idx_widget_user_date,unique" json:"response_date"` // YYYY-MM-DD
	Choice       string    `gorm:"size:20;not null" json:"choice"`                                         // VERSE, WORD, SKIP
	ItemID       uint      `json:"item_id"`
	CreatedAt    time.Time `json:"created_at"`
}

// AbsenceLog records absent-only signals (PMP 5.11).
type AbsenceLog struct {
	ID           uint       `gorm:"primaryKey" json:"id"`
	StudentID    uint       `gorm:"not null;index:idx_absence_student_date,unique" json:"student_id"`
	Student      *User      `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	ClassID      uint       `gorm:"not null;index" json:"class_id"`
	TeacherID    uint       `gorm:"not null" json:"teacher_id"`
	Teacher      *User      `gorm:"foreignKey:TeacherID" json:"teacher,omitempty"`
	AbsenceDate  string     `gorm:"size:20;not null;index:idx_absence_student_date,unique" json:"absence_date"` // YYYY-MM-DD
	Reason       string     `gorm:"size:255" json:"reason"`
	IsExcused    bool       `gorm:"default:false" json:"is_excused"`
	Flagged      bool       `gorm:"default:false;index" json:"flagged"`
	ReviewedAt   *time.Time `json:"reviewed_at,omitempty"`
	ReviewedByID *uint      `json:"reviewed_by_id,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
}

// TeacherMoodCheckIn records ad-hoc significant mood flags observed by teachers (PMP 5.7/5.8).
type TeacherMoodCheckIn struct {
	ID           uint       `gorm:"primaryKey" json:"id"`
	StudentID    uint       `gorm:"not null;index" json:"student_id"`
	Student      *User      `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	TeacherID    uint       `gorm:"not null" json:"teacher_id"`
	Teacher      *User      `gorm:"foreignKey:TeacherID" json:"teacher,omitempty"`
	CheckDate    string     `gorm:"size:20;not null;index" json:"check_date"` // YYYY-MM-DD
	MoodSelected string     `gorm:"size:30;not null" json:"mood_selected"`    // HAPPY, OKAY, SAD, ANGRY, ANXIOUS
	Notes        string     `gorm:"size:255" json:"notes"`
	Flagged      bool       `gorm:"default:false;index" json:"flagged"`
	ReviewedAt   *time.Time `json:"reviewed_at,omitempty"`
	ReviewedByID *uint      `json:"reviewed_by_id,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
}

// DailyMood stores optional student self-reported daily check-ins when enabled.
type DailyMood struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	StudentID uint      `gorm:"not null;index:idx_student_date,unique" json:"student_id"`
	Student   *User     `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	CheckDate string    `gorm:"size:20;not null;index:idx_student_date,unique" json:"check_date"` // YYYY-MM-DD
	Score     int       `gorm:"not null" json:"score"`                                             // 1..5
	Note      string    `gorm:"size:255" json:"note"`
	CreatedAt time.Time `json:"created_at"`
}

type BehavioralObservation struct {
	ID              uint       `gorm:"primaryKey" json:"id"`
	StudentID       uint       `gorm:"not null;index" json:"student_id"`
	Student         *User      `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	ObserverID      uint       `gorm:"not null" json:"observer_id"`
	Observer        *User      `gorm:"foreignKey:ObserverID" json:"observer,omitempty"`
	ObservationDate string     `gorm:"size:20;not null" json:"observation_date"`
	Category        string     `gorm:"size:50;not null" json:"category"` // SOCIAL_WITHDRAWAL, AGGRESSION, ACADEMIC_DROP, DISRUPTIVE, DISTRESS, POSITIVE_GROWTH
	Details         string     `gorm:"type:text;not null" json:"details"`
	Severity        string     `gorm:"size:30;default:'MILD'" json:"severity"` // MILD, MODERATE, URGENT
	ReviewedAt      *time.Time `json:"reviewed_at,omitempty"`
	ReviewedByID    *uint      `json:"reviewed_by_id,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
}

// ConcernReport implements PMP 5.4 / 5.6 / 6.6 named informal concern reporting (no GLC/SWC access).
type ConcernReport struct {
	ID                       uint       `gorm:"primaryKey" json:"id"`
	TrackingCode             string     `gorm:"size:32;uniqueIndex;not null" json:"tracking_code"`
	SubjectStudentID         *uint      `gorm:"index" json:"subject_student_id"`
	SubjectStudent           *User      `gorm:"foreignKey:SubjectStudentID" json:"subject_student,omitempty"`
	SubjectStudentName       string     `gorm:"size:150" json:"subject_student_name"`
	SubjectGradeLevel        *int       `gorm:"index" json:"subject_grade_level"`
	ReporterType             string     `gorm:"size:30;not null" json:"reporter_type"` // PEER, TEACHER, EXTERNAL, PUBLIC_GUEST
	Category                 string     `gorm:"size:50;not null" json:"category"`
	ObservationDetails       string     `gorm:"type:text;not null" json:"observation_details"`
	Location                 string     `gorm:"size:150" json:"location"`
	Status                   string     `gorm:"size:30;not null;default:'SUBMITTED'" json:"status"` // SUBMITTED, UNDER_REVIEW, ESCALATED, RESOLVED, DISMISSED
	AssignedCounselorID      *uint      `gorm:"index" json:"assigned_counselor_id"`
	AssignedCounselor        *User      `gorm:"foreignKey:AssignedCounselorID" json:"assigned_counselor,omitempty"`
	EscalatedToTeacher       bool       `gorm:"default:false" json:"escalated_to_teacher"`
	EscalatedTeacherID       *uint      `gorm:"index" json:"escalated_teacher_id"`
	EscalatedTeacher         *User      `gorm:"foreignKey:EscalatedTeacherID" json:"escalated_teacher,omitempty"`
	DiscloseReporterIdentity bool       `gorm:"default:false" json:"disclose_reporter_identity"`
	GCNotes                  string     `gorm:"type:text" json:"gc_notes"`
	CreatedAt                time.Time  `json:"created_at"`
	UpdatedAt                time.Time  `json:"updated_at"`
}

// ConcernReportReporter isolates reporter identity in a restricted table (PMP 5.6).
type ConcernReportReporter struct {
	ID                           uint      `gorm:"primaryKey" json:"id"`
	ReportID                     uint      `gorm:"uniqueIndex;not null" json:"report_id"`
	ReporterUserID               *uint     `gorm:"index" json:"reporter_user_id,omitempty"`
	ReporterUser                 *User     `gorm:"foreignKey:ReporterUserID" json:"reporter_user,omitempty"`
	ExternalReporterName         string    `gorm:"size:150" json:"external_reporter_name,omitempty"`
	ExternalReporterRelationship string    `gorm:"size:100" json:"external_reporter_relationship,omitempty"`
	ExternalContact              string    `gorm:"size:150" json:"external_contact,omitempty"`
	CreatedAt                    time.Time `json:"created_at"`
}

// FormalIncident implements PMP 5.10 / 6.8 formal disciplinary escalation (GLC -> SWC -> Principal).
type FormalIncident struct {
	ID                  uint       `gorm:"primaryKey" json:"id"`
	ReferenceCode       string     `gorm:"size:32;uniqueIndex;not null" json:"reference_code"`
	StudentID           uint       `gorm:"not null;index" json:"student_id"`
	Student             *User      `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	FiledByID           uint       `gorm:"not null" json:"filed_by_id"`
	FiledBy             *User      `gorm:"foreignKey:FiledByID" json:"filed_by,omitempty"`
	GradeLevel          int        `gorm:"not null;index" json:"grade_level"`
	AssignedGLCID       *uint      `json:"assigned_glc_id,omitempty"`
	AssignedGLC         *User      `gorm:"foreignKey:AssignedGLCID" json:"assigned_glc,omitempty"`
	AssignedSWCID       *uint      `json:"assigned_swc_id,omitempty"`
	AssignedSWC         *User      `gorm:"foreignKey:AssignedSWCID" json:"assigned_swc,omitempty"`
	Title               string     `gorm:"size:200;not null" json:"title"`
	IncidentType        string     `gorm:"size:50;not null" json:"incident_type"` // BULLYING, PHYSICAL_VIOLENCE, WEAPON_THREAT, VERBAL_THREAT, SELF_HARM, SUBSTANCE, ACADEMIC_DISHONESTY, OTHER
	Location            string     `gorm:"size:150;not null" json:"location"`
	IncidentDate        time.Time  `json:"incident_date"`
	Severity            string     `gorm:"size:30;default:'MODERATE'" json:"severity"` // MINOR_CONCERN, MODERATE, SEVERE
	Description         string     `gorm:"type:text;not null" json:"description"`
	Classification      string     `gorm:"size:20;default:'PENDING'" json:"classification"` // PENDING, MINOR, MAJOR
	Status              string     `gorm:"size:30;default:'FILED';index" json:"status"`    // FILED, GLC_REVIEW, SETTLED, SWC_EVALUATION, PRINCIPAL_REVIEW, RESOLVED
	GLCNotes            string     `gorm:"type:text" json:"glc_notes"`
	SettlementDetails   string     `gorm:"type:text" json:"settlement_details"`
	SWCRecommendation   string     `gorm:"type:text" json:"swc_recommendation"`
	PrincipalDecision   string     `gorm:"type:text" json:"principal_decision"`
	ParentContacted     bool       `gorm:"default:false" json:"parent_contacted"`
	ParentContactDate   *time.Time `json:"parent_contact_date,omitempty"`
	SLADueDate          time.Time  `json:"sla_due_date"`
	DateFiled           time.Time  `json:"date_filed"`
	DateResolved        *time.Time `json:"date_resolved,omitempty"`
	UpdatedAt           time.Time  `json:"updated_at"`
}

type CounselingCase struct {
	ID                uint            `gorm:"primaryKey" json:"id"`
	StudentID         uint            `gorm:"not null;index" json:"student_id"`
	Student           *User           `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	CounselorID       uint            `gorm:"not null;index" json:"counselor_id"`
	Counselor         *User           `gorm:"foreignKey:CounselorID" json:"counselor,omitempty"`
	CaseTitle         string          `gorm:"size:200;not null" json:"case_title"`
	Stage             string          `gorm:"size:50;default:'INTAKE'" json:"stage"` // INTAKE, ACTIVE_COUNSELING, SWC_REFERRED, MONITORING, CLOSED
	ConfidentialNotes string          `gorm:"type:text;not null" json:"confidential_notes"`
	ParentNotified    bool            `gorm:"default:false" json:"parent_notified"`
	PTCDate           *time.Time      `json:"ptc_date,omitempty"`
	SWCRecommendation string          `gorm:"type:text" json:"swc_recommendation"`
	PrincipalAction   string          `gorm:"type:text" json:"principal_action"`
	Encounters        []CaseEncounter `gorm:"foreignKey:CaseID" json:"encounters,omitempty"`
	CreatedAt         time.Time       `json:"created_at"`
	UpdatedAt         time.Time       `json:"updated_at"`
}

type CaseEncounter struct {
	ID             uint      `gorm:"primaryKey" json:"id"`
	CaseID         uint      `gorm:"not null;index" json:"case_id"`
	CounselorID    uint      `gorm:"not null" json:"counselor_id"`
	Counselor      *User     `gorm:"foreignKey:CounselorID" json:"counselor,omitempty"`
	EncounterDate  time.Time `json:"encounter_date"`
	Mode           string    `gorm:"size:50;default:'IN_PERSON'" json:"mode"` // IN_PERSON, VENT_FOLLOWUP, PARENT_CONFERENCE, HOME_CALL
	Notes          string    `gorm:"type:text;not null" json:"notes"`
	FollowUpNeeded bool      `gorm:"default:false" json:"follow_up_needed"`
	CreatedAt      time.Time `json:"created_at"`
}

type RiskEvaluation struct {
	ID                    uint       `gorm:"primaryKey" json:"id"`
	StudentID             uint       `gorm:"uniqueIndex;not null" json:"student_id"`
	Student               *User      `gorm:"foreignKey:StudentID" json:"student,omitempty"`
	RiskLevel             string     `gorm:"size:30;default:'LOW';index" json:"risk_level"` // LOW, MEDIUM, HIGH, CRITICAL
	TotalScore            int        `gorm:"default:0" json:"total_score"`
	BreakdownJSON         string     `gorm:"type:text" json:"breakdown_json"`
	ReviewedByCounselorID *uint      `json:"reviewed_by_counselor_id,omitempty"`
	ReviewedAt            *time.Time `json:"reviewed_at,omitempty"`
	LastEvaluatedAt       time.Time  `json:"last_evaluated_at"`
}

type RiskSnapshot struct {
	ID            uint      `gorm:"primaryKey" json:"id"`
	StudentID     uint      `gorm:"not null;index:idx_snapshot_student_month,unique" json:"student_id"`
	GradeLevel    int       `gorm:"not null;index" json:"grade_level"`
	SectionName   string    `gorm:"size:100;not null" json:"section_name"`
	SnapshotMonth string    `gorm:"size:10;not null;index:idx_snapshot_student_month,unique" json:"snapshot_month"` // YYYY-MM
	RiskLevel     string    `gorm:"size:30;not null" json:"risk_level"`
	TotalScore    int       `gorm:"not null" json:"total_score"`
	RecordedAt    time.Time `json:"recorded_at"`
}

// ClinicalAuditLog supports Guidance Counselor case & handoff accountability (PMP 6.10).
type ClinicalAuditLog struct {
	ID             uint      `gorm:"primaryKey" json:"id"`
	ActorID        *uint     `gorm:"index" json:"actor_id"`
	ActorEmail     string    `gorm:"size:191;not null" json:"actor_email"`
	ActorName      string    `gorm:"size:150" json:"actor_name"`
	AcademicYear   string    `gorm:"size:30;not null;index" json:"academic_year"`
	ActionType     string    `gorm:"size:50;not null;index" json:"action_type"` // VIEW_PROFILE, REVIEW_FLAG, CONVERTED_POST_REVIEW, ESCALATE_CONCERN, CASE_CREATED, CASE_UPDATED, CASE_HANDOFF, RETENTION_DISPOSAL
	StudentID      *uint     `gorm:"index" json:"student_id,omitempty"`
	TargetResource string    `gorm:"size:100;not null" json:"target_resource"`
	TargetID       *uint     `json:"target_id,omitempty"`
	Metadata       string    `gorm:"type:text" json:"metadata"`
	CreatedAt      time.Time `json:"created_at"`
}

// SecurityAuditLog records technical authentication, RBAC, provisioning, CSV import, and disposal logs (Admin-only).
type SecurityAuditLog struct {
	ID             uint      `gorm:"primaryKey" json:"id"`
	ActorID        *uint     `gorm:"index" json:"actor_id"`
	ActorEmail     string    `gorm:"size:191;not null" json:"actor_email"`
	ActorRole      string    `gorm:"size:50;not null" json:"actor_role"`
	ActionType     string    `gorm:"size:50;not null;index" json:"action_type"`
	TargetResource string    `gorm:"size:100;not null" json:"target_resource"`
	TargetID       *uint     `json:"target_id,omitempty"`
	IPAddress      string    `gorm:"size:45" json:"ip_address"`
	UserAgent      string    `gorm:"size:255" json:"user_agent"`
	Metadata       string    `gorm:"type:text" json:"metadata"`
	CreatedAt      time.Time `json:"created_at"`
}

type SystemSetting struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	Key       string    `gorm:"size:100;uniqueIndex;not null" json:"key"`
	Value     string    `gorm:"type:text;not null" json:"value"`
	Category  string    `gorm:"size:50;default:'GENERAL'" json:"category"`
	UpdatedAt time.Time `json:"updated_at"`
}

// ---------------------------------------------------------------------------
// Legacy models preserved strictly for idempotent startup migration (MigrateLegacyData)
// ---------------------------------------------------------------------------

type KudosPost struct {
	ID            uint      `gorm:"primaryKey"`
	SenderID      uint      `gorm:"not null"`
	RecipientName string    `gorm:"size:150"`
	Message       string    `gorm:"type:text;not null"`
	Category      string    `gorm:"size:50"`
	CreatedAt     time.Time
}

type VentMessage struct {
	ID        uint      `gorm:"primaryKey"`
	ThreadID  uint      `gorm:"not null"`
	SenderID  uint      `gorm:"not null"`
	Message   string    `gorm:"type:text;not null"`
	CreatedAt time.Time
}

type DailyWidget struct {
	ID                uint      `gorm:"primaryKey"`
	DisplayDate       string    `gorm:"size:20;uniqueIndex;not null"`
	QuoteText         string    `gorm:"type:text;not null"`
	SourceAttribution string    `gorm:"size:150"`
	Category          string    `gorm:"size:50"`
	CreatedAt         time.Time
}

type AttendanceLog struct {
	ID           uint      `gorm:"primaryKey"`
	StudentID    uint      `gorm:"not null"`
	ClassID      uint      `gorm:"not null"`
	RecordedDate string    `gorm:"size:20;not null"`
	Status       string    `gorm:"size:50;not null"`
	Remarks      string    `gorm:"size:255"`
	RecordedByID uint      `gorm:"not null"`
	CreatedAt    time.Time
}

type IncidentReport struct {
	ID                  uint      `gorm:"primaryKey"`
	TrackingCode        string    `gorm:"size:32;uniqueIndex;not null"`
	ReporterType        string    `gorm:"size:50;not null"`
	ReporterID          *uint
	ReporterContact     string    `gorm:"size:191"`
	TargetStudentID     *uint
	IncidentDate        time.Time
	Location            string    `gorm:"size:150;not null"`
	Category            string    `gorm:"size:50;not null"`
	Urgency             string    `gorm:"size:50"`
	Narrative           string    `gorm:"type:text;not null"`
	Status              string    `gorm:"size:50"`
	AssignedCounselorID *uint
	CreatedAt           time.Time
}

type AuditLog struct {
	ID             uint      `gorm:"primaryKey"`
	ActorID        *uint
	ActorEmail     string    `gorm:"size:191;not null"`
	ActorRole      string    `gorm:"size:50;not null"`
	ActionType     string    `gorm:"size:50;not null"`
	TargetResource string    `gorm:"size:100;not null"`
	TargetID       *uint
	IPAddress      string    `gorm:"size:45"`
	UserAgent      string    `gorm:"size:255"`
	Metadata       string    `gorm:"type:text"`
	CreatedAt      time.Time
}
