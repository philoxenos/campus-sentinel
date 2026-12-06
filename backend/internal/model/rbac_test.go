package model_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"campus-sentinel/backend/internal/model"
)

func TestHierarchyRankAndSuperAdminFullAccess(t *testing.T) {
	super := model.User{ID: 1, Email: "gersanibalerwin@gmail.com", Role: model.RoleAdmin}
	admin := model.User{ID: 2, Email: "admin@sentinel.edu", Role: model.RoleAdmin}
	principal := model.User{ID: 3, Email: "principal@sentinel.edu", Role: model.RolePrincipal}
	counselor := model.User{ID: 6, Email: "counselor@sentinel.edu", Role: model.RoleCounselor}
	teacherGLC := model.User{ID: 4, Email: "glc@sentinel.edu", Role: model.RoleTeacher, IsGLC: true}
	teacherSWC := model.User{ID: 7, Email: "swc@sentinel.edu", Role: model.RoleTeacher, IsSWCMember: true}
	student := model.User{ID: 5, Email: "stu@sentinel.edu", Role: model.RoleStudent}

	if got := model.HierarchyRank(super, "gersanibalerwin@gmail.com"); got != 5 {
		t.Fatalf("expected super admin rank 5, got %d", got)
	}
	if got := model.HierarchyRank(super, "GERSANIBALERWIN@GMAIL.COM"); got != 5 {
		t.Fatalf("expected case-insensitive super admin rank 5, got %d", got)
	}
	if got := model.HierarchyRank(admin, "gersanibalerwin@gmail.com"); got != 4 {
		t.Fatalf("expected admin rank 4, got %d", got)
	}
	if got := model.HierarchyRank(principal, "gersanibalerwin@gmail.com"); got != 3 {
		t.Fatalf("expected principal rank 3, got %d", got)
	}
	if got := model.HierarchyRank(counselor, "gersanibalerwin@gmail.com"); got != 2 {
		t.Fatalf("expected counselor rank 2, got %d", got)
	}
	if got := model.HierarchyRank(teacherGLC, "gersanibalerwin@gmail.com"); got != 1 {
		t.Fatalf("expected teacher rank 1, got %d", got)
	}
	if got := model.HierarchyRank(student, "gersanibalerwin@gmail.com"); got != 0 {
		t.Fatalf("expected student rank 0, got %d", got)
	}

	if len(model.AllPermissionCatalog) != 26 {
		t.Fatalf("expected exactly 26 canonical permission keys, got %d", len(model.AllPermissionCatalog))
	}

	model.HydrateUserRBAC(&super, "gersanibalerwin@gmail.com")
	model.HydrateUserRBAC(&admin, "gersanibalerwin@gmail.com")
	if !super.IsSuperAdmin || admin.IsSuperAdmin {
		t.Fatalf("unexpected IsSuperAdmin flags: super=%v admin=%v", super.IsSuperAdmin, admin.IsSuperAdmin)
	}
	for _, def := range model.AllPermissionCatalog {
		if !super.EffectivePermissions[def.Key] || !admin.EffectivePermissions[def.Key] {
			t.Fatalf("expected full 26-key access on admin/super_admin, missing %s", def.Key)
		}
	}

	model.HydrateUserRBAC(&teacherGLC, "gersanibalerwin@gmail.com")
	if !teacherGLC.EffectivePermissions["incident_glc"] || teacherGLC.EffectivePermissions["incident_swc"] || teacherGLC.EffectivePermissions["admin_users"] {
		t.Fatalf("unexpected GLC defaults: %+v", teacherGLC.EffectivePermissions)
	}

	model.HydrateUserRBAC(&teacherSWC, "gersanibalerwin@gmail.com")
	if !teacherSWC.EffectivePermissions["incident_swc"] || teacherSWC.EffectivePermissions["incident_glc"] {
		t.Fatalf("unexpected SWC defaults: %+v", teacherSWC.EffectivePermissions)
	}

	model.HydrateUserRBAC(&principal, "gersanibalerwin@gmail.com")
	if !principal.EffectivePermissions["principal_overview"] || !principal.EffectivePermissions["principal_incidents"] || !principal.EffectivePermissions["reports_analytics"] || principal.EffectivePermissions["counselor_dashboard"] {
		t.Fatalf("unexpected principal defaults: %+v", principal.EffectivePermissions)
	}

	model.HydrateUserRBAC(&counselor, "gersanibalerwin@gmail.com")
	if !counselor.EffectivePermissions["counselor_dashboard"] || !counselor.EffectivePermissions["reports_analytics"] || counselor.EffectivePermissions["admin_settings"] {
		t.Fatalf("unexpected counselor defaults: %+v", counselor.EffectivePermissions)
	}

	model.HydrateUserRBAC(&student, "gersanibalerwin@gmail.com")
	if !student.EffectivePermissions["wellness_kudos"] || !student.EffectivePermissions["wellness_mood"] || student.EffectivePermissions["teacher_monitoring"] {
		t.Fatalf("unexpected student defaults: %+v", student.EffectivePermissions)
	}
}

func TestValidatePermissionPatchHierarchyAndAntiEscalation(t *testing.T) {
	superEmail := "gersanibalerwin@gmail.com"
	super := model.User{ID: 1, Email: superEmail, Role: model.RoleAdmin}
	admin := model.User{ID: 2, Email: "admin@sentinel.edu", Role: model.RoleAdmin}
	otherAdmin := model.User{ID: 3, Email: "admin2@sentinel.edu", Role: model.RoleAdmin}
	principal := model.User{
		ID: 4, Email: "principal@sentinel.edu", Role: model.RolePrincipal,
		PermissionsJSON: `{"rbac_manage":true}`,
	}
	teacher := model.User{ID: 5, Email: "teacher@sentinel.edu", Role: model.RoleTeacher}

	// Self edit blocked
	if _, _, code := model.ValidatePermissionPatch(admin, admin, map[string]bool{"wellness_kudos": false}, false, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 editing self, got %d", code)
	}
	// Peer admin edit blocked
	if _, _, code := model.ValidatePermissionPatch(admin, otherAdmin, map[string]bool{"wellness_kudos": false}, false, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 editing equal rank admin, got %d", code)
	}
	// Super admin cannot restrict Admin either (full-access role lock)
	if _, _, code := model.ValidatePermissionPatch(super, admin, map[string]bool{"wellness_kudos": false}, false, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 editing full-access Admin role, got %d", code)
	}
	// Principal with rbac_manage cannot grant unheld admin_settings to Teacher
	if _, _, code := model.ValidatePermissionPatch(principal, teacher, map[string]bool{"admin_settings": true}, false, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 granting unheld permission, got %d", code)
	}
	// Principal with rbac_manage cannot revoke teacher_monitoring which Principal does not hold
	if _, _, code := model.ValidatePermissionPatch(principal, teacher, map[string]bool{"teacher_monitoring": false}, false, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 revoking unheld permission, got %d", code)
	}
	// Principal with rbac_manage CAN grant held reports_analytics to Teacher
	raw, err, code := model.ValidatePermissionPatch(principal, teacher, map[string]bool{"reports_analytics": true}, false, superEmail)
	if err != nil || code != http.StatusOK || raw == "" {
		t.Fatalf("expected 200 granting held permission to lower rank, got code=%d err=%v raw=%q", code, err, raw)
	}
	// Subordinate reset_to_default rejected when actor lacks Teacher default keys (e.g. teacher_monitoring)
	if _, _, code := model.ValidatePermissionPatch(principal, teacher, nil, true, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 resetting defaults actor does not hold, got %d", code)
	}
	// Admin reset_to_default succeeds cleanly
	if rawReset, err, code := model.ValidatePermissionPatch(admin, teacher, nil, true, superEmail); err != nil || code != http.StatusOK || rawReset != "" {
		t.Fatalf("expected 200 empty json on admin reset, got code=%d err=%v raw=%q", code, err, rawReset)
	}
}

func TestPermissionOverrideMergeCompactionAndValidation(t *testing.T) {
	superEmail := "gersanibalerwin@gmail.com"
	admin := model.User{ID: 2, Email: "admin@sentinel.edu", Role: model.RoleAdmin}
	teacher := model.User{
		ID:              5,
		Email:           "teacher@sentinel.edu",
		Role:            model.RoleTeacher,
		PermissionsJSON: `{"reports_analytics":true,"teacher_monitoring":true}`,
	}

	// Unknown permission key -> 400
	if _, _, code := model.ValidatePermissionPatch(admin, teacher, map[string]bool{"nonexistent_key": true}, false, superEmail); code != http.StatusBadRequest {
		t.Fatalf("expected 400 on unknown permission key, got %d", code)
	}

	// Merging new override preserves existing non-default override and strips stale default-matching override
	raw, err, code := model.ValidatePermissionPatch(admin, teacher, map[string]bool{"counselor_dashboard": true}, false, superEmail)
	if err != nil || code != http.StatusOK {
		t.Fatalf("expected 200 merging overrides, got code=%d err=%v", code, err)
	}
	var parsed map[string]bool
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		t.Fatalf("expected valid JSON, got %q (%v)", raw, err)
	}
	if !parsed["reports_analytics"] || !parsed["counselor_dashboard"] {
		t.Fatalf("expected both overrides present, got %+v", parsed)
	}
	if _, exists := parsed["teacher_monitoring"]; exists {
		t.Fatalf("expected stale override matching default to be compacted out, got %+v", parsed)
	}

	// Reverting overrides back to defaults compacts JSON to empty string
	teacher.PermissionsJSON = raw
	compacted, err, code := model.ValidatePermissionPatch(admin, teacher, map[string]bool{
		"reports_analytics":   false,
		"counselor_dashboard": false,
	}, false, superEmail)
	if err != nil || code != http.StatusOK || compacted != "" {
		t.Fatalf("expected empty compacted JSON when all overrides match defaults, got code=%d err=%v raw=%q", code, err, compacted)
	}
}

func TestHydrateUsersRBACAndAdminImmunity(t *testing.T) {
	superEmail := "gersanibalerwin@gmail.com"
	users := []model.User{
		{ID: 1, Email: superEmail, Role: model.RoleAdmin, PermissionsJSON: `{"wellness_kudos":false}`},
		{ID: 2, Email: "principal@sentinel.edu", Role: model.RolePrincipal, PermissionsJSON: `{"rbac_manage":true}`},
	}

	model.HydrateUsersRBAC(users, superEmail)
	if !users[0].EffectivePermissions["wellness_kudos"] {
		t.Fatalf("expected super_admin to ignore restrictive overrides")
	}
	if users[0].CustomPermissions != nil {
		t.Fatalf("expected nil custom permissions on admin/super_admin, got %+v", users[0].CustomPermissions)
	}
	if !users[1].EffectivePermissions["rbac_manage"] || !users[1].CustomPermissions["rbac_manage"] {
		t.Fatalf("expected principal custom rbac_manage override to be hydrated")
	}

	if model.CanActorResetUserDefaults(users[1], model.User{ID: 5, Role: model.RoleTeacher}, superEmail) {
		t.Fatalf("expected principal without teacher_monitoring not to be allowed to reset teacher defaults")
	}
	if !model.CanActorResetUserDefaults(users[0], model.User{ID: 5, Role: model.RoleTeacher}, superEmail) {
		t.Fatalf("expected super_admin to be allowed to reset teacher defaults")
	}
}

func TestCanActorResetUserDefaultsBlocksUnheldOverrides(t *testing.T) {
	superEmail := "gersanibalerwin@gmail.com"
	principalWithTeacherDefaults := model.User{
		ID:    4,
		Email: "principal@sentinel.edu",
		Role:  model.RolePrincipal,
		PermissionsJSON: `{
			"rbac_manage": true,
			"teacher_monitoring": true,
			"teacher_concerns": true,
			"incident_file": true,
			"wellness_kudos": true
		}`,
	}
	teacherWithUnheldOverride := model.User{
		ID:              5,
		Email:           "teacher1@sentinel.edu",
		Role:            model.RoleTeacher,
		PermissionsJSON: `{"admin_settings":true}`,
	}
	teacherWithHeldOverride := model.User{
		ID:              6,
		Email:           "teacher2@sentinel.edu",
		Role:            model.RoleTeacher,
		PermissionsJSON: `{"reports_analytics":true}`,
	}

	if model.CanActorResetUserDefaults(principalWithTeacherDefaults, teacherWithUnheldOverride, superEmail) {
		t.Fatalf("expected CanActorResetUserDefaults to be false when target has unheld override admin_settings")
	}
	if _, _, code := model.ValidatePermissionPatch(principalWithTeacherDefaults, teacherWithUnheldOverride, nil, true, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 resetting target with unheld active override, got %d", code)
	}
	if !model.CanActorResetUserDefaults(principalWithTeacherDefaults, teacherWithHeldOverride, superEmail) {
		t.Fatalf("expected CanActorResetUserDefaults to be true when actor holds all target defaults and active overrides")
	}
	if raw, err, code := model.ValidatePermissionPatch(principalWithTeacherDefaults, teacherWithHeldOverride, nil, true, superEmail); err != nil || code != http.StatusOK || raw != "" {
		t.Fatalf("expected 200 resetting target when actor holds all defaults and overrides, got code=%d err=%v raw=%q", code, err, raw)
	}
}
