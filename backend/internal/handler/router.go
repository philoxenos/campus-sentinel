package handler

import (
	"os"
	"strings"

	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"github.com/gin-gonic/gin"
)

// BuildRouter mounts the complete Campus Sentinel Option A API surface and middleware boundaries.
func BuildRouter() *gin.Engine {
	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery())
	r.Use(corsMiddleware())

	// Public endpoints
	r.GET("/api/health", func(c *gin.Context) {
		c.JSON(200, gin.H{"status": "ok", "version": "2.0-pmp"})
	})
	r.GET("/api/system/settings", GetPublicSettings)
	r.GET("/api/auth/config", GetAuthConfig)
	r.POST("/api/auth/google", GoogleAuth)
	r.POST("/api/auth/mfa/verify", VerifyMFA)
	r.POST("/api/public/concerns", CreatePublicConcern)
	r.GET("/api/public/concerns/track/:code", TrackPublicConcern)

	// Authenticated endpoints
	auth := r.Group("/api")
	auth.Use(middleware.AuthMiddleware())
	{
		auth.GET("/auth/me", GetMe)
		auth.PUT("/auth/profile", UpdateProfile)
		auth.POST("/auth/disclosures/accept", AcceptDisclosure)
		auth.POST("/auth/demo-switch", middleware.RequireRole(model.RoleAdmin), DemoSwitchUser)

		// Universal Daily Widget (available to all 5 roles)
		auth.GET("/daily-widget", GetDailyWidget)
		auth.GET("/widget/daily", GetDailyWidget)
		auth.POST("/daily-widget/respond", RespondDailyWidget)

		// Minimal Student Directory Lookup (for Concerns, Observations, Formal Incidents)
		auth.GET("/students/directory-lookup",
			middleware.RequireRole(model.RoleStudent, model.RoleTeacher, model.RoleCounselor),
			middleware.RequireStudentConsentAndAssent(),
			GetStudentDirectoryLookup,
		)

		// Student Assent & Consent Status (reachable before Assent is signed)
		auth.GET("/student/consent-status", middleware.RequireRole(model.RoleStudent), GetStudentConsentStatus)
		auth.POST("/student/assent", middleware.RequireRole(model.RoleStudent), RecordStudentAssent)

		// Public Kudos read feed (anonymous to Student, Teacher, Counselor)
		auth.GET("/kudos",
			middleware.RequireRole(model.RoleStudent, model.RoleTeacher, model.RoleCounselor),
			middleware.RequireStudentConsentAndAssent(),
			GetKudosPosts,
		)

		// Student Wellness & Peer Concerns (Consent + Assent gated)
		auth.POST("/kudos", middleware.RequireRole(model.RoleStudent), middleware.RequireStudentConsentAndAssent(), CreateKudosPost)
		auth.GET("/vent", middleware.RequireRole(model.RoleStudent), middleware.RequireStudentConsentAndAssent(), GetVentThread)
		auth.PATCH("/vent/preference", middleware.RequireRole(model.RoleStudent), middleware.RequireStudentConsentAndAssent(), UpdateVentPreference)
		auth.POST("/vent", middleware.RequireRole(model.RoleStudent), middleware.RequireStudentConsentAndAssent(), CreateVentEntry)
		auth.GET("/vent/comfort/another", middleware.RequireRole(model.RoleStudent), middleware.RequireStudentConsentAndAssent(), GetAnotherComfortItem)

		auth.GET("/student/moods", middleware.RequireRole(model.RoleStudent), middleware.RequireStudentConsentAndAssent(), GetStudentMoods)
		auth.POST("/student/moods", middleware.RequireRole(model.RoleStudent), middleware.RequireStudentConsentAndAssent(), LogStudentMood)

		// Named Informal Concerns (Student, Teacher, Counselor - NEVER Admin or Principal, NEVER GLC/SWC triage)
		auth.POST("/concerns",
			middleware.RequireRole(model.RoleStudent, model.RoleTeacher, model.RoleCounselor),
			middleware.RequireStudentConsentAndAssent(),
			CreateConcernReport,
		)
		auth.GET("/concerns/mine",
			middleware.RequireRole(model.RoleStudent, model.RoleTeacher, model.RoleCounselor),
			middleware.RequireStudentConsentAndAssent(),
			GetMyConcerns,
		)

		// Teacher Portal & Advisory Monitoring
		teacher := auth.Group("/teacher")
		teacher.Use(middleware.RequireRole(model.RoleTeacher))
		{
			teacher.GET("/classes", GetTeacherClasses)
			teacher.GET("/absences", GetTeacherAbsences)
			teacher.POST("/absences", LogAbsence)
			teacher.DELETE("/absences/:id", DeleteAbsence)
			teacher.GET("/mood-flags", GetTeacherMoodFlags)
			teacher.POST("/mood-flags", LogTeacherMoodFlag)
			teacher.GET("/observations", GetTeacherObservations)
			teacher.POST("/observations", CreateObservation)
			teacher.GET("/concerns/escalated", GetTeacherEscalatedConcerns)
		}

		// Formal Incident Escalation Workflow (Teacher + Flagged GLC/SWC)
		incidents := auth.Group("/incidents")
		{
			incidents.POST("/formal", middleware.RequireRole(model.RoleTeacher, model.RoleCounselor), FileFormalIncident)
			incidents.GET("/formal/mine", middleware.RequireRole(model.RoleTeacher, model.RoleCounselor), GetMyFiledIncidents)
			incidents.GET("/glc", middleware.RequireTeacherFlag("GLC"), GetGLCIncidents)
			incidents.PATCH("/:id/glc-classify", middleware.RequireTeacherFlag("GLC"), ClassifyIncidentByGLC)
			incidents.GET("/swc", middleware.RequireTeacherFlag("SWC"), GetSWCIncidents)
			incidents.PATCH("/:id/swc-evaluate", middleware.RequireTeacherFlag("SWC"), EvaluateIncidentBySWC)
		}

		// Guidance Counselor Clinical Portal
		counselor := auth.Group("/counselor")
		counselor.Use(middleware.RequireRole(model.RoleCounselor))
		{
			counselor.GET("/dashboard", GetCounselorDashboard)
			counselor.GET("/students/:id", GetCounselorStudentProfile)
			counselor.POST("/students/:id/resolve-flags", ResolveStudentRiskFlags)
			counselor.GET("/vent-inbox", GetCounselorVentInbox)
			counselor.POST("/vent/entries/:id/review", ReviewVentEntry)
			counselor.POST("/vent/:threadId/reply", ReplyVentThread)
			counselor.GET("/kudos", GetCounselorKudos)
			counselor.GET("/concerns", GetCounselorConcerns)
			counselor.POST("/concerns/external", CreateExternalConcern)
			counselor.PATCH("/concerns/:id", UpdateCounselorConcern)
			counselor.GET("/cases", GetCounselorCases)
			counselor.POST("/cases", CreateCounselingCase)
			counselor.PATCH("/cases/:id", UpdateCounselingCase)
			counselor.POST("/cases/:id/encounters", CreateCaseEncounter)
			counselor.GET("/incidents/formal", GetCounselorFormalIncidents)
			counselor.GET("/alerts", GetCounselorAlerts)
			counselor.GET("/audit-logs", GetClinicalAuditLogs)
		}

		// Principal Institutional Oversight & Major Sanctions (Aggregate + PRINCIPAL_REVIEW only)
		principal := auth.Group("/principal")
		principal.Use(middleware.RequireRole(model.RolePrincipal))
		{
			principal.GET("/dashboard", GetPrincipalDashboard)
			principal.GET("/incidents", GetPrincipalIncidents)
			principal.PATCH("/incidents/:id/decide", DecidePrincipalIncident)
		}

		// Static Reports & Authenticated CSV Export (Counselor & Principal ONLY)
		reports := auth.Group("/reports")
		reports.Use(middleware.RequireRole(model.RoleCounselor, model.RolePrincipal))
		{
			reports.GET("/overview", GetReportsOverview)
			reports.GET("/export", ExportReportCSV)
		}

		// System Administrator Portal (Strictly Zero Clinical Access)
		admin := auth.Group("/admin")
		admin.Use(middleware.RequireRole(model.RoleAdmin))
		{
			admin.GET("/users", ListAdminUsers)
			admin.POST("/users", CreateAdminUser)
			admin.PATCH("/users/:id/role", UpdateAdminUserRoleFlags)
			admin.PATCH("/users/:id/status", UpdateAdminUserStatus)
			admin.POST("/users/:id/reset-mfa", ResetAdminUserMFA)

			admin.GET("/consents", ListAdminConsents)
			admin.PUT("/consents/:studentId", UpdateAdminConsent)

			admin.GET("/classes", ListAdminClasses)
			admin.POST("/classes", CreateAdminClass)
			admin.PATCH("/classes/:id", UpdateAdminClass)

			admin.POST("/students/import-preview", PreviewStudentCSVImport)
			admin.POST("/students/import-commit", CommitStudentCSVImport)
			admin.POST("/students/graduate-grade12", GraduateGrade12Students)

			admin.GET("/settings", GetAdminSettings)
			admin.PUT("/settings", UpdateAdminSettings)

			admin.GET("/libraries/verses", ListVerses)
			admin.POST("/libraries/verses", CreateVerse)
			admin.PUT("/libraries/verses/:id", UpdateVerse)
			admin.DELETE("/libraries/verses/:id", DeleteVerse)

			admin.GET("/libraries/quotes", ListQuotes)
			admin.POST("/libraries/quotes", CreateQuote)
			admin.PUT("/libraries/quotes/:id", UpdateQuote)
			admin.DELETE("/libraries/quotes/:id", DeleteQuote)

			admin.GET("/retention/preview", PreviewRetentionDisposal)
			admin.POST("/retention/execute", ExecuteRetentionDisposal)

			admin.GET("/audit-logs", GetSecurityAuditLogs)
		}
	}

	return r
}

func corsMiddleware() gin.HandlerFunc {
	allowedOrigin := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGIN"))
	return func(c *gin.Context) {
		origin := allowedOrigin
		if origin == "" {
			if reqOrigin := c.GetHeader("Origin"); reqOrigin != "" {
				origin = reqOrigin
			} else {
				origin = "*"
			}
		}
		c.Header("Access-Control-Allow-Origin", origin)
		c.Header("Access-Control-Allow-Credentials", "true")
		c.Header("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept")
		c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		if c.Request.Method == "OPTIONS" {
			c.AbortWithStatus(204)
			return
		}
		c.Next()
	}
}
