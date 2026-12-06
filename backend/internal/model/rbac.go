package model

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
)

// PermissionDefinition describes a single canonical RBAC module capability.
type PermissionDefinition struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	Description string `json:"description"`
	Group       string `json:"group"`
}

// AllPermissionCatalog defines the 26 canonical module permissions grouped across 5 domains.
var AllPermissionCatalog = []PermissionDefinition{
	// Wellness (4)
	{
		Key:         "wellness_kudos",
		Label:       "Kudos Wall",
		Description: "View and post uplifting shout-outs on the school Kudos Wall.",
		Group:       "Wellness",
	},
	{
		Key:         "wellness_vent",
		Label:       "Private Vent Box",
		Description: "Write private vent journal entries and view personal vent threads.",
		Group:       "Wellness",
	},
	{
		Key:         "wellness_concerns",
		Label:       "Concern Reports",
		Description: "Submit and track student or peer safety concern reports.",
		Group:       "Wellness",
	},
	{
		Key:         "wellness_mood",
		Label:       "Daily Mood Check",
		Description: "Record daily personal mood check-ins and reflection history.",
		Group:       "Wellness",
	},

	// Monitoring (5)
	{
		Key:         "teacher_monitoring",
		Label:       "Class Monitoring",
		Description: "Access class rosters, attendance absences, quick mood flags, and behavioral observations.",
		Group:       "Monitoring",
	},
	{
		Key:         "teacher_concerns",
		Label:       "Escalated Concerns",
		Description: "Review and act on concerns escalated to teachers and advisers.",
		Group:       "Monitoring",
	},
	{
		Key:         "incident_file",
		Label:       "File Formal Incident",
		Description: "Create and submit formal student incident reports.",
		Group:       "Monitoring",
	},
	{
		Key:         "incident_glc",
		Label:       "GLC Review Queue",
		Description: "Review and manage formal incidents in the Grade Level Coordinator queue.",
		Group:       "Monitoring",
	},
	{
		Key:         "incident_swc",
		Label:       "SWC Evaluation Queue",
		Description: "Evaluate and act on incidents escalated to the Student Welfare Committee.",
		Group:       "Monitoring",
	},

	// Counseling (6)
	{
		Key:         "counselor_dashboard",
		Label:       "Risk Radar & 360 Profiles",
		Description: "View student risk radar, clinical scores, and 360-degree student wellness profiles.",
		Group:       "Counseling",
	},
	{
		Key:         "counselor_vent",
		Label:       "Student Vent Inbox",
		Description: "Read and respond to student vent threads flagged for counselor follow-up.",
		Group:       "Counseling",
	},
	{
		Key:         "counselor_concerns",
		Label:       "Concerns Triage",
		Description: "Triage incoming concern reports and external intake submissions.",
		Group:       "Counseling",
	},
	{
		Key:         "counselor_cases",
		Label:       "Counseling Cases",
		Description: "Create, update, and document confidential counseling cases and encounters.",
		Group:       "Counseling",
	},
	{
		Key:         "counselor_incidents",
		Label:       "Formal Incidents Monitor",
		Description: "Monitor formal incident workflows from a guidance and clinical perspective.",
		Group:       "Counseling",
	},
	{
		Key:         "counselor_audit",
		Label:       "Clinical Access Audit",
		Description: "Inspect clinical data access audit logs for student privacy compliance.",
		Group:       "Counseling",
	},

	// Principal (3)
	{
		Key:         "principal_overview",
		Label:       "School Overview & Trends",
		Description: "View school-wide behavioral trends, incident summaries, and grade-level indicators.",
		Group:       "Principal",
	},
	{
		Key:         "principal_incidents",
		Label:       "Major Sanction Approvals",
		Description: "Review and approve or return major disciplinary sanction recommendations.",
		Group:       "Principal",
	},
	{
		Key:         "reports_analytics",
		Label:       "Analytics & CSV Export",
		Description: "View institutional analytics dashboards and export summary or clinical CSV reports.",
		Group:       "Principal",
	},

	// Administration (8)
	{
		Key:         "admin_users",
		Label:       "Directory & Role Management",
		Description: "Create, update, activate/deactivate, and manage staff and student user accounts.",
		Group:       "Administration",
	},
	{
		Key:         "rbac_manage",
		Label:       "User Permission Matrix",
		Description: "Inspect and customize module permissions for accounts strictly below your hierarchy rank.",
		Group:       "Administration",
	},
	{
		Key:         "admin_consents",
		Label:       "Consent Registry",
		Description: "Manage parent consent and student assent records for data privacy compliance.",
		Group:       "Administration",
	},
	{
		Key:         "admin_classes",
		Label:       "Classes & CSV Import",
		Description: "Manage academic classes, advisers, and bulk student roster CSV imports.",
		Group:       "Administration",
	},
	{
		Key:         "admin_settings",
		Label:       "System Settings & Risk Rules",
		Description: "Configure institutional branding, hotlines, academic term, and risk scoring thresholds.",
		Group:       "Administration",
	},
	{
		Key:         "admin_libraries",
		Label:       "Verse & Quote Library",
		Description: "Curate daily reflection verses and motivational quotes displayed across portals.",
		Group:       "Administration",
	},
	{
		Key:         "admin_retention",
		Label:       "Retention Disposal",
		Description: "Execute scheduled data retention policies and review disposal logs.",
		Group:       "Administration",
	},
	{
		Key:         "admin_audit",
		Label:       "Security Audit",
		Description: "Inspect system-wide security, authentication, and RBAC mutation audit trails.",
		Group:       "Administration",
	},
}

var validPermissionKeys = func() map[string]bool {
	m := make(map[string]bool, len(AllPermissionCatalog))
	for _, def := range AllPermissionCatalog {
		m[def.Key] = true
	}
	return m
}()

// IsValidPermissionKey reports whether key is one of the 26 canonical permission keys.
func IsValidPermissionKey(key string) bool {
	return validPermissionKeys[key]
}

// IsSuperAdminUser reports whether u is an ADMIN matching the configured bootstrap super-admin email.
func IsSuperAdminUser(u User, superAdminEmail string) bool {
	if u.Role != RoleAdmin {
		return false
	}
	targetEmail := strings.TrimSpace(superAdminEmail)
	if targetEmail == "" {
		return false
	}
	return strings.EqualFold(strings.TrimSpace(u.Email), targetEmail)
}

// HierarchyRank returns the strict RBAC rank (0..5) for u.
func HierarchyRank(u User, superAdminEmail string) int {
	if IsSuperAdminUser(u, superAdminEmail) {
		return 5
	}
	switch u.Role {
	case RoleAdmin:
		return 4
	case RolePrincipal:
		return 3
	case RoleCounselor:
		return 2
	case RoleTeacher:
		return 1
	case RoleStudent:
		return 0
	default:
		return 0
	}
}

// DefaultPermissionsForUser returns the baseline 26-key capability map for u's role and teacher flags.
func DefaultPermissionsForUser(u User) map[string]bool {
	perms := make(map[string]bool, len(AllPermissionCatalog))
	for _, def := range AllPermissionCatalog {
		perms[def.Key] = false
	}

	switch u.Role {
	case RoleAdmin:
		for _, def := range AllPermissionCatalog {
			perms[def.Key] = true
		}
	case RolePrincipal:
		perms["principal_overview"] = true
		perms["principal_incidents"] = true
		perms["reports_analytics"] = true
	case RoleCounselor:
		perms["counselor_dashboard"] = true
		perms["counselor_vent"] = true
		perms["counselor_concerns"] = true
		perms["counselor_cases"] = true
		perms["counselor_incidents"] = true
		perms["counselor_audit"] = true
		perms["reports_analytics"] = true
		perms["teacher_concerns"] = true
		perms["incident_file"] = true
		perms["wellness_kudos"] = true
	case RoleTeacher:
		perms["teacher_monitoring"] = true
		perms["teacher_concerns"] = true
		perms["incident_file"] = true
		perms["wellness_kudos"] = true
		if u.IsGLC {
			perms["incident_glc"] = true
		}
		if u.IsSWCMember {
			perms["incident_swc"] = true
		}
	case RoleStudent:
		perms["wellness_kudos"] = true
		perms["wellness_vent"] = true
		perms["wellness_concerns"] = true
		perms["wellness_mood"] = true
	}

	return perms
}

// ResolveUserPermissions computes u's effective 26-key permission map and sparse custom overrides.
func ResolveUserPermissions(u User) (effective map[string]bool, custom map[string]bool) {
	defaults := DefaultPermissionsForUser(u)
	effective = make(map[string]bool, len(defaults))
	for k, v := range defaults {
		effective[k] = v
	}

	// Admin / Super-Admin retain full access permanently and ignore restrictive overrides.
	if u.Role == RoleAdmin {
		return effective, nil
	}

	raw := strings.TrimSpace(u.PermissionsJSON)
	if raw == "" {
		return effective, nil
	}

	var parsed map[string]bool
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return effective, nil
	}

	overrides := make(map[string]bool)
	for k, v := range parsed {
		if !IsValidPermissionKey(k) {
			continue
		}
		effective[k] = v
		if v != defaults[k] {
			overrides[k] = v
		}
	}
	if len(overrides) == 0 {
		return effective, nil
	}
	return effective, overrides
}

// HydrateUserRBAC populates transient RBAC fields onto u.
func HydrateUserRBAC(u *User, superAdminEmail string) {
	if u == nil {
		return
	}
	u.IsSuperAdmin = IsSuperAdminUser(*u, superAdminEmail)
	u.HierarchyRank = HierarchyRank(*u, superAdminEmail)
	u.EffectivePermissions, u.CustomPermissions = ResolveUserPermissions(*u)
}

// HydrateUsersRBAC populates transient RBAC fields onto every user in users.
func HydrateUsersRBAC(users []User, superAdminEmail string) {
	for i := range users {
		HydrateUserRBAC(&users[i], superAdminEmail)
	}
}

func isSameUser(actor, target User) bool {
	if actor.ID != 0 || target.ID != 0 {
		return actor.ID == target.ID
	}
	return actor.Email != "" && strings.EqualFold(strings.TrimSpace(actor.Email), strings.TrimSpace(target.Email))
}

// CanActorResetUserDefaults reports whether actor may reset target's permissions back to role defaults.
func CanActorResetUserDefaults(actor User, target User, superAdminEmail string) bool {
	if isSameUser(actor, target) {
		return false
	}
	if HierarchyRank(actor, superAdminEmail) <= HierarchyRank(target, superAdminEmail) {
		return false
	}
	if target.Role == RoleAdmin || IsSuperAdminUser(target, superAdminEmail) {
		return false
	}

	actorEffective, _ := ResolveUserPermissions(actor)
	targetDefaults := DefaultPermissionsForUser(target)
	targetEffective, _ := ResolveUserPermissions(target)
	for key, isDefault := range targetDefaults {
		if (isDefault || targetEffective[key] != isDefault) && !actorEffective[key] {
			return false
		}
	}
	return true
}

// ValidatePermissionPatch validates a downward-only permission update or default reset and returns
// the compacted PermissionsJSON string, or an error with the corresponding HTTP status code.
func ValidatePermissionPatch(
	actor User,
	target User,
	requested map[string]bool,
	resetToDefault bool,
	superAdminEmail string,
) (normalizedJSON string, err error, statusCode int) {
	if isSameUser(actor, target) {
		return "", errors.New("You cannot edit your own permissions."), http.StatusForbidden
	}
	if HierarchyRank(actor, superAdminEmail) <= HierarchyRank(target, superAdminEmail) {
		return "", errors.New("You can only edit permissions for users in roles strictly below yours."), http.StatusForbidden
	}
	if target.Role == RoleAdmin || IsSuperAdminUser(target, superAdminEmail) {
		return "", errors.New("Admin and Super-Admin accounts retain full access to all system modules."), http.StatusForbidden
	}

	if resetToDefault {
		if !CanActorResetUserDefaults(actor, target, superAdminEmail) {
			return "", errors.New("You cannot reset defaults for permissions you do not hold."), http.StatusForbidden
		}
		return "", nil, http.StatusOK
	}

	if requested == nil {
		return "", errors.New("No permission changes were provided."), http.StatusBadRequest
	}

	actorEffective, _ := ResolveUserPermissions(actor)
	targetDefaults := DefaultPermissionsForUser(target)
	targetEffective, existingCustom := ResolveUserPermissions(target)

	for key := range requested {
		if !IsValidPermissionKey(key) {
			return "", fmt.Errorf("Unknown permission key: %s", key), http.StatusBadRequest
		}
	}
	for key, val := range requested {
		if val != targetEffective[key] && !actorEffective[key] {
			return "", errors.New("You cannot grant or modify permissions you do not hold."), http.StatusForbidden
		}
	}

	merged := make(map[string]bool, len(existingCustom)+len(requested))
	for k, v := range existingCustom {
		merged[k] = v
	}
	for k, v := range requested {
		merged[k] = v
	}
	for k, v := range merged {
		if v == targetDefaults[k] {
			delete(merged, k)
		}
	}

	if len(merged) == 0 {
		return "", nil, http.StatusOK
	}

	raw, marshalErr := json.Marshal(merged)
	if marshalErr != nil {
		return "", marshalErr, http.StatusInternalServerError
	}
	return string(raw), nil, http.StatusOK
}
