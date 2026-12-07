package handler

import (
	"os"
	"strings"

	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"github.com/gin-gonic/gin"
)

// BuildRouter mounts the Campus Sentinel API surface with capability-based RBAC middleware.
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
		auth.POST("/auth/refresh", RefreshSession)
		auth.PUT("/auth/profile", UpdateProfile)
		auth.POST("/auth/disclosures/accept", AcceptDisclosure)
		auth.POST("/auth/demo-switch", middleware.RequirePermission("admin_users"), DemoSwitchUser)

		// Universal Daily Widget (available to all authenticated users)
		auth.GET("/daily-widget", GetDailyWidget)
		auth.GET("/widget/daily", GetDailyWidget)
		auth.POST("/daily-widget/respond", RespondDailyWidget)

		// Minimal Student Directory Lookup (for Concerns, Observations, Formal Incidents, Case Intake)
		auth.GET("/students/directory-lookup",
			middleware.RequireAnyPermission("wellness_concerns", "teacher_monitoring", "teacher_concerns", "incident_file", "counselor_concerns", "counselor_dashboard", "counselor_cases"),
			middleware.RequireStudentConsentAndAssent(),
			GetStudentDirectoryLookup,
		)

		// Student Assent & Consent Status (reachable before Assent is signed)
		auth.GET("/student/consent-status", middleware.RequireRole(model.RoleStudent), GetStudentConsentStatus)
		auth.POST("/student/assent", middleware.RequireRole(model.RoleStudent), RecordStudentAssent)

		// Public Kudos read feed
		auth.GET("/kudos",
			middleware.RequireAnyPermission("wellness_kudos", "teacher_monitoring", "counselor_dashboard"),
			middleware.RequireStudentConsentAndAssent(),
			GetKudosPosts,
		)

		// Student & Staff Wellness (RA 10173 Consent + Assent gated strictly for RoleStudent)
		auth.POST("/kudos", middleware.RequirePermission("wellness_kudos"), middleware.RequireStudentConsentAndAssent(), CreateKudosPost)
		auth.GET("/vent", middleware.RequirePermission("wellness_vent"), middleware.RequireStudentConsentAndAssent(), GetVentThread)
		auth.PATCH("/vent/preference", middleware.RequirePermission("wellness_vent"), middleware.RequireStudentConsentAndAssent(), UpdateVentPreference)
		auth.POST("/vent", middleware.RequirePermission("wellness_vent"), middleware.RequireStudentConsentAndAssent(), CreateVentEntry)
		auth.GET("/vent/comfort/another", middleware.RequirePermission("wellness_vent"), middleware.RequireStudentConsentAndAssent(), GetAnotherComfortItem)

		auth.GET("/student/moods", middleware.RequirePermission("wellness_mood"), middleware.RequireStudentConsentAndAssent(), GetStudentMoods)
		auth.POST("/student/moods", middleware.RequirePermission("wellness_mood"), middleware.RequireStudentConsentAndAssent(), LogStudentMood)

		// Named Informal Concerns
		auth.POST("/concerns",
			middleware.RequireAnyPermission("wellness_concerns", "teacher_concerns", "counselor_concerns"),
			middleware.RequireStudentConsentAndAssent(),
			CreateConcernReport,
		)
		auth.GET("/concerns/mine",
			middleware.RequireAnyPermission("wellness_concerns", "teacher_concerns", "counselor_concerns"),
			middleware.RequireStudentConsentAndAssent(),
			GetMyConcerns,
		)

		// Teacher Portal & Advisory Monitoring
		teacher := auth.Group("/teacher")
		{
			teacher.GET("/classes", middleware.RequirePermission("teacher_monitoring"), GetTeacherClasses)
			teacher.GET("/absences", middleware.RequirePermission("teacher_monitoring"), GetTeacherAbsences)
			teacher.POST("/absences", middleware.RequirePermission("teacher_monitoring"), LogAbsence)
			teacher.DELETE("/absences/:id", middleware.RequirePermission("teacher_monitoring"), DeleteAbsence)
			teacher.GET("/mood-flags", middleware.RequirePermission("teacher_monitoring"), GetTeacherMoodFlags)
			teacher.POST("/mood-flags", middleware.RequirePermission("teacher_monitoring"), LogTeacherMoodFlag)
			teacher.GET("/observations", middleware.RequirePermission("teacher_monitoring"), GetTeacherObservations)
			teacher.POST("/observations", middleware.RequirePermission("teacher_monitoring"), CreateObservation)
			teacher.GET("/concerns/escalated", middleware.RequirePermission("teacher_concerns"), GetTeacherEscalatedConcerns)
		}

		// Formal Incident Escalation Workflow
		incidents := auth.Group("/incidents")
		{
			incidents.POST("/formal", middleware.RequirePermission("incident_file"), FileFormalIncident)
			incidents.GET("/formal/mine", middleware.RequirePermission("incident_file"), GetMyFiledIncidents)
			incidents.GET("/glc", middleware.RequirePermission("incident_glc"), GetGLCIncidents)
			incidents.PATCH("/:id/glc-classify", middleware.RequirePermission("incident_glc"), ClassifyIncidentByGLC)
			incidents.GET("/swc", middleware.RequirePermission("incident_swc"), GetSWCIncidents)
			incidents.PATCH("/:id/swc-evaluate", middleware.RequirePermission("incident_swc"), EvaluateIncidentBySWC)
		}

		// Guidance Counselor Clinical Portal
		counselor := auth.Group("/counselor")
		{
			counselor.GET("/dashboard", middleware.RequirePermission("counselor_dashboard"), GetCounselorDashboard)
			counselor.GET("/students/:id", middleware.RequirePermission("counselor_dashboard"), GetCounselorStudentProfile)
			counselor.POST("/students/:id/resolve-flags", middleware.RequirePermission("counselor_dashboard"), ResolveStudentRiskFlags)
			counselor.GET("/alerts", middleware.RequirePermission("counselor_dashboard"), GetCounselorAlerts)

			counselor.GET("/vent-inbox", middleware.RequirePermission("counselor_vent"), GetCounselorVentInbox)
			counselor.POST("/vent/entries/:id/review", middleware.RequirePermission("counselor_vent"), ReviewVentEntry)
			counselor.POST("/vent/:threadId/reply", middleware.RequirePermission("counselor_vent"), ReplyVentThread)
			counselor.GET("/kudos", middleware.RequireAnyPermission("counselor_vent", "counselor_dashboard"), GetCounselorKudos)

			counselor.GET("/concerns", middleware.RequirePermission("counselor_concerns"), GetCounselorConcerns)
			counselor.POST("/concerns/external", middleware.RequirePermission("counselor_concerns"), CreateExternalConcern)
			counselor.PATCH("/concerns/:id", middleware.RequirePermission("counselor_concerns"), UpdateCounselorConcern)

			counselor.GET("/cases", middleware.RequirePermission("counselor_cases"), GetCounselorCases)
			counselor.POST("/cases", middleware.RequirePermission("counselor_cases"), CreateCounselingCase)
			counselor.PATCH("/cases/:id", middleware.RequirePermission("counselor_cases"), UpdateCounselingCase)
			counselor.POST("/cases/:id/encounters", middleware.RequirePermission("counselor_cases"), CreateCaseEncounter)

			counselor.GET("/incidents/formal", middleware.RequirePermission("counselor_incidents"), GetCounselorFormalIncidents)
			counselor.GET("/audit-logs", middleware.RequirePermission("counselor_audit"), GetClinicalAuditLogs)
		}

		// Principal Institutional Oversight & Major Sanctions
		principal := auth.Group("/principal")
		{
			principal.GET("/dashboard", middleware.RequirePermission("principal_overview"), GetPrincipalDashboard)
			principal.GET("/incidents", middleware.RequirePermission("principal_incidents"), GetPrincipalIncidents)
			principal.PATCH("/incidents/:id/decide", middleware.RequirePermission("principal_incidents"), DecidePrincipalIncident)
		}

		// Reports & Authenticated CSV Export
		reports := auth.Group("/reports")
		reports.Use(middleware.RequirePermission("reports_analytics"))
		{
			reports.GET("/overview", GetReportsOverview)
			reports.GET("/export", ExportReportCSV)
		}

		// Hierarchical RBAC User Permission Matrix
		rbac := auth.Group("/rbac")
		rbac.Use(middleware.RequirePermission("rbac_manage"))
		{
			rbac.GET("/matrix", GetRBACMatrix)
			rbac.PUT("/users/:id/permissions", UpdateUserPermissions)
		}

		// System Administration Portal
		admin := auth.Group("/admin")
		{
			admin.GET("/users", middleware.RequirePermission("admin_users"), ListAdminUsers)
			admin.POST("/users", middleware.RequirePermission("admin_users"), CreateAdminUser)
			admin.PATCH("/users/:id/role", middleware.RequirePermission("admin_users"), UpdateAdminUserRoleFlags)
			admin.PATCH("/users/:id/status", middleware.RequirePermission("admin_users"), UpdateAdminUserStatus)
			admin.POST("/users/:id/reset-mfa", middleware.RequirePermission("admin_users"), ResetAdminUserMFA)

			admin.GET("/consents", middleware.RequirePermission("admin_consents"), ListAdminConsents)
			admin.PUT("/consents/:studentId", middleware.RequirePermission("admin_consents"), UpdateAdminConsent)

			admin.GET("/classes", middleware.RequirePermission("admin_classes"), ListAdminClasses)
			admin.POST("/classes", middleware.RequirePermission("admin_classes"), CreateAdminClass)
			admin.PATCH("/classes/:id", middleware.RequirePermission("admin_classes"), UpdateAdminClass)

			admin.POST("/students/import-preview", middleware.RequirePermission("admin_classes"), PreviewStudentCSVImport)
			admin.POST("/students/import-commit", middleware.RequirePermission("admin_classes"), CommitStudentCSVImport)
			admin.POST("/students/graduate-grade12", middleware.RequirePermission("admin_classes"), GraduateGrade12Students)

			admin.GET("/settings", middleware.RequirePermission("admin_settings"), GetAdminSettings)
			admin.PUT("/settings", middleware.RequirePermission("admin_settings"), UpdateAdminSettings)

			admin.GET("/libraries/verses", middleware.RequirePermission("admin_libraries"), ListVerses)
			admin.POST("/libraries/verses", middleware.RequirePermission("admin_libraries"), CreateVerse)
			admin.PUT("/libraries/verses/:id", middleware.RequirePermission("admin_libraries"), UpdateVerse)
			admin.DELETE("/libraries/verses/:id", middleware.RequirePermission("admin_libraries"), DeleteVerse)

			admin.GET("/libraries/quotes", middleware.RequirePermission("admin_libraries"), ListQuotes)
			admin.POST("/libraries/quotes", middleware.RequirePermission("admin_libraries"), CreateQuote)
			admin.PUT("/libraries/quotes/:id", middleware.RequirePermission("admin_libraries"), UpdateQuote)
			admin.DELETE("/libraries/quotes/:id", middleware.RequirePermission("admin_libraries"), DeleteQuote)

			admin.GET("/retention/preview", middleware.RequirePermission("admin_retention"), PreviewRetentionDisposal)
			admin.POST("/retention/execute", middleware.RequirePermission("admin_retention"), ExecuteRetentionDisposal)

			admin.GET("/audit-logs", middleware.RequirePermission("admin_audit"), GetSecurityAuditLogs)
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
