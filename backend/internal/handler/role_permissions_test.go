package handler_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/model"
)

func TestHierarchicalRBACFullAccessAndSubordinateBoundaries(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)

	superTok, _ := makeJWT(t, db, database.GetBootstrapSuperAdminEmail())
	adminTok, _ := makeJWT(t, db, "admin@sentinel.edu")
	principalTok, _ := makeJWT(t, db, "principal@sentinel.edu")
	counselor78Tok, _ := makeJWT(t, db, "counselor.lim@sentinel.edu")   // Grades 7-8
	counselor910Tok, _ := makeJWT(t, db, "counselor.santos@sentinel.edu") // Grades 9-10
	glcTok, _ := makeJWT(t, db, "glc.reyes@sentinel.edu")              // Teacher IsGLC=true (Grade 9)
	swcTok, _ := makeJWT(t, db, "adviser.cruz@sentinel.edu")           // Teacher IsSWCMember=true
	studentTok, juan := makeJWT(t, db, "student.juan@sentinel.edu")    // Grade 9 student

	// 1. SUPER_ADMIN and ADMIN receive 200 OK across all operational, clinical, monitoring, principal, report, and RBAC routes
	elevatedPaths := []string{
		"/api/counselor/dashboard",
		"/api/counselor/students/" + uintToStr(juan.ID),
		"/api/counselor/vent-inbox",
		"/api/counselor/concerns",
		"/api/counselor/cases",
		"/api/counselor/incidents/formal",
		"/api/counselor/audit-logs",
		"/api/teacher/classes",
		"/api/teacher/absences",
		"/api/teacher/mood-flags",
		"/api/teacher/observations",
		"/api/teacher/concerns/escalated",
		"/api/incidents/glc",
		"/api/incidents/swc",
		"/api/principal/dashboard",
		"/api/principal/incidents",
		"/api/reports/overview",
		"/api/reports/export?type=at-risk",
		"/api/rbac/matrix",
		"/api/admin/users",
		"/api/students/directory-lookup",
		"/api/kudos",
	}
	for _, actor := range []struct {
		name string
		tok  string
	}{
		{"SUPER_ADMIN", superTok},
		{"ADMIN", adminTok},
	} {
		for _, p := range elevatedPaths {
			req := httptest.NewRequest(http.MethodGet, p, nil)
			req.Header.Set("Authorization", "Bearer "+actor.tok)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if w.Code != http.StatusOK {
				t.Fatalf("Hierarchical Full Access violation: %s accessed %s and received %d instead of 200 (%s)", actor.name, p, w.Code, w.Body.String())
			}
		}
	}

	// Verify ADMIN sees all 5 seeded classes school-wide on /api/teacher/classes and gets EXTERNAL reporter_type on POST /api/concerns
	reqAdminClasses := httptest.NewRequest(http.MethodGet, "/api/teacher/classes", nil)
	reqAdminClasses.Header.Set("Authorization", "Bearer "+adminTok)
	wAdminClasses := httptest.NewRecorder()
	r.ServeHTTP(wAdminClasses, reqAdminClasses)
	var clsPayload struct {
		Classes []model.Class `json:"classes"`
	}
	_ = json.Unmarshal(wAdminClasses.Body.Bytes(), &clsPayload)
	if len(clsPayload.Classes) < 5 {
		t.Fatalf("expected ADMIN school-wide /api/teacher/classes to return all 5 classes, got %d", len(clsPayload.Classes))
	}

	adminConcernBody, _ := json.Marshal(map[string]interface{}{
		"subject_student_id":  juan.ID,
		"category":            "WELLNESS",
		"location":            "Library",
		"observation_details": "Admin observed wellness check request",
	})
	reqAdminConcern := httptest.NewRequest(http.MethodPost, "/api/concerns", bytes.NewReader(adminConcernBody))
	reqAdminConcern.Header.Set("Authorization", "Bearer "+adminTok)
	reqAdminConcern.Header.Set("Content-Type", "application/json")
	wAdminConcern := httptest.NewRecorder()
	r.ServeHTTP(wAdminConcern, reqAdminConcern)
	if wAdminConcern.Code != http.StatusCreated {
		t.Fatalf("expected 201 for ADMIN POST /api/concerns, got %d (%s)", wAdminConcern.Code, wAdminConcern.Body.String())
	}
	var adminConcern model.ConcernReport
	_ = json.Unmarshal(wAdminConcern.Body.Bytes(), &adminConcern)
	if adminConcern.ReporterType != "EXTERNAL" {
		t.Fatalf("expected ADMIN concern reporter_type EXTERNAL (not PEER), got %q", adminConcern.ReporterType)
	}

	// Verify /api/auth/me hydrates RBAC fields cleanly for Super Admin
	reqMe := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	reqMe.Header.Set("Authorization", "Bearer "+superTok)
	wMe := httptest.NewRecorder()
	r.ServeHTTP(wMe, reqMe)
	if wMe.Code != http.StatusOK {
		t.Fatalf("expected 200 /api/auth/me, got %d", wMe.Code)
	}
	var mePayload struct {
		User model.User `json:"user"`
	}
	if err := json.Unmarshal(wMe.Body.Bytes(), &mePayload); err != nil {
		t.Fatalf("failed decoding /api/auth/me: %v", err)
	}
	if !mePayload.User.IsSuperAdmin || mePayload.User.HierarchyRank != 5 || !mePayload.User.EffectivePermissions["rbac_manage"] {
		t.Fatalf("expected hydrated Super Admin fields on /api/auth/me, got %+v", mePayload.User)
	}

	// 2. GLC & SWC flagged teachers without counselor grants must STILL receive 403 on clinical endpoints
	flaggedTeacherForbidden := []string{
		"/api/counselor/dashboard",
		"/api/counselor/concerns",
		"/api/counselor/vent-inbox",
		"/api/counselor/cases",
	}
	for _, tok := range []string{glcTok, swcTok} {
		for _, p := range flaggedTeacherForbidden {
			req := httptest.NewRequest(http.MethodGet, p, nil)
			req.Header.Set("Authorization", "Bearer "+tok)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if w.Code != http.StatusForbidden {
				t.Fatalf("teacher without clinical permission must be blocked from %s, got %d", p, w.Code)
			}
		}
	}

	// 3. Regular teacher without GLC cannot open GLC queue; teacher without SWC cannot open SWC queue
	reqNoGLC := httptest.NewRequest(http.MethodGet, "/api/incidents/glc", nil)
	reqNoGLC.Header.Set("Authorization", "Bearer "+swcTok)
	wNoGLC := httptest.NewRecorder()
	r.ServeHTTP(wNoGLC, reqNoGLC)
	if wNoGLC.Code != http.StatusForbidden {
		t.Fatalf("non-GLC teacher must receive 403 on /api/incidents/glc, got %d", wNoGLC.Code)
	}

	reqNoSWC := httptest.NewRequest(http.MethodGet, "/api/incidents/swc", nil)
	reqNoSWC.Header.Set("Authorization", "Bearer "+glcTok)
	wNoSWC := httptest.NewRecorder()
	r.ServeHTTP(wNoSWC, reqNoSWC)
	if wNoSWC.Code != http.StatusForbidden {
		t.Fatalf("non-SWC teacher must receive 403 on /api/incidents/swc, got %d", wNoSWC.Code)
	}

	// 4. Counselor grade-pair scoping: Grades 7-8 counselor cannot view Grade 9 Juan 360 profile
	reqOutOfScope := httptest.NewRequest(http.MethodGet, "/api/counselor/students/"+uintToStr(juan.ID), nil)
	reqOutOfScope.Header.Set("Authorization", "Bearer "+counselor78Tok)
	wOut := httptest.NewRecorder()
	r.ServeHTTP(wOut, reqOutOfScope)
	if wOut.Code != http.StatusForbidden {
		t.Fatalf("expected grade 7-8 counselor to receive 403 on Grade 9 student, got %d", wOut.Code)
	}

	// Grades 9-10 counselor CAN view Juan 360 profile
	reqInScope := httptest.NewRequest(http.MethodGet, "/api/counselor/students/"+uintToStr(juan.ID), nil)
	reqInScope.Header.Set("Authorization", "Bearer "+counselor910Tok)
	wIn := httptest.NewRecorder()
	r.ServeHTTP(wIn, reqInScope)
	if wIn.Code != http.StatusOK {
		t.Fatalf("expected grade 9-10 counselor 200 on Juan, got %d (%s)", wIn.Code, wIn.Body.String())
	}

	// 5. Teacher roster & absence logging scoped strictly to adviser's own classes
	_, bea := makeJWT(t, db, "student.bea@sentinel.edu")
	absBody, _ := json.Marshal(map[string]interface{}{
		"student_id":   bea.ID,
		"absence_date": "2026-11-30",
		"reason":       "Unauthorized cross-section attempt",
		"is_excused":   false,
	})
	reqCrossAbs := httptest.NewRequest(http.MethodPost, "/api/teacher/absences", bytes.NewReader(absBody))
	reqCrossAbs.Header.Set("Authorization", "Bearer "+swcTok)
	reqCrossAbs.Header.Set("Content-Type", "application/json")
	wCrossAbs := httptest.NewRecorder()
	r.ServeHTTP(wCrossAbs, reqCrossAbs)
	if wCrossAbs.Code != http.StatusForbidden {
		t.Fatalf("expected teacher logging absence outside advised class to get 403, got %d", wCrossAbs.Code)
	}

	// 6. PRINCIPAL dashboard & reports MUST contain ZERO student PII
	for _, path := range []string{"/api/principal/dashboard", "/api/reports/overview", "/api/reports/export?type=at-risk"} {
		reqP := httptest.NewRequest(http.MethodGet, path, nil)
		reqP.Header.Set("Authorization", "Bearer "+principalTok)
		wP := httptest.NewRecorder()
		r.ServeHTTP(wP, reqP)
		if wP.Code != http.StatusOK {
			t.Fatalf("expected Principal 200 on %s, got %d (%s)", path, wP.Code, wP.Body.String())
		}
		bodyStr := wP.Body.String()
		for _, leaked := range []string{"Juan", "Dela Cruz", "UPIS-2026-901", "student.juan@sentinel.edu"} {
			if strings.Contains(bodyStr, leaked) {
				t.Fatalf("PII LEAK for PRINCIPAL on %s: found %q in response", path, leaked)
			}
		}
	}

	// 7. Student cannot access Admin, RBAC Matrix, Teacher, Principal, or Counselor endpoints
	for _, path := range []string{"/api/admin/users", "/api/rbac/matrix", "/api/counselor/dashboard"} {
		reqStd := httptest.NewRequest(http.MethodGet, path, nil)
		reqStd.Header.Set("Authorization", "Bearer "+studentTok)
		wStd := httptest.NewRecorder()
		r.ServeHTTP(wStd, reqStd)
		if wStd.Code != http.StatusForbidden {
			t.Fatalf("expected student 403 on %s, got %d", path, wStd.Code)
		}
	}
}

func TestHierarchicalWellnessIsolationOption2A(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	adminTok, adminUser := makeJWT(t, db, "admin@sentinel.edu")
	counselorTok, _ := makeJWT(t, db, "counselor.santos@sentinel.edu")

	// Capture baseline student report counts before Admin wellness activity
	reqRepBefore := httptest.NewRequest(http.MethodGet, "/api/reports/overview", nil)
	reqRepBefore.Header.Set("Authorization", "Bearer "+counselorTok)
	wRepBefore := httptest.NewRecorder()
	r.ServeHTTP(wRepBefore, reqRepBefore)
	if wRepBefore.Code != http.StatusOK {
		t.Fatalf("expected 200 reports before, got %d", wRepBefore.Code)
	}
	var beforeReport struct {
		Reports struct {
			MoodTrends struct {
				SelfMoodEntries int64 `json:"self_mood_entries"`
			} `json:"mood_wellness_trends"`
			KudosVent struct {
				PublicKudos      int64 `json:"public_kudos"`
				ConvertedToVent  int64 `json:"converted_to_vent"`
				TotalVentEntries int64 `json:"total_vent_entries"`
			} `json:"kudos_vent_engagement"`
		} `json:"reports"`
	}
	_ = json.Unmarshal(wRepBefore.Body.Bytes(), &beforeReport)

	// 1. Admin submits interactive Vent entry with red-flag words -> 201
	ventBody, _ := json.Marshal(map[string]string{
		"content": "Admin sandbox test: I feel hopeless and want to hurt myself tonight",
	})
	reqVent := httptest.NewRequest(http.MethodPost, "/api/vent", bytes.NewReader(ventBody))
	reqVent.Header.Set("Authorization", "Bearer "+adminTok)
	reqVent.Header.Set("Content-Type", "application/json")
	wVent := httptest.NewRecorder()
	r.ServeHTTP(wVent, reqVent)
	if wVent.Code != http.StatusCreated {
		t.Fatalf("expected 201 on Admin POST /api/vent, got %d (%s)", wVent.Code, wVent.Body.String())
	}

	// 2. Admin submits Daily Mood -> 201
	moodBody, _ := json.Marshal(map[string]interface{}{
		"score": 1,
		"note":  "Admin mood check test",
	})
	reqMood := httptest.NewRequest(http.MethodPost, "/api/student/moods", bytes.NewReader(moodBody))
	reqMood.Header.Set("Authorization", "Bearer "+adminTok)
	reqMood.Header.Set("Content-Type", "application/json")
	wMood := httptest.NewRecorder()
	r.ServeHTTP(wMood, reqMood)
	if wMood.Code != http.StatusCreated {
		t.Fatalf("expected 201 on Admin POST /api/student/moods, got %d (%s)", wMood.Code, wMood.Body.String())
	}

	// 3. Admin submits flagged Kudos -> 201 (silently converted)
	kudosBody, _ := json.Marshal(map[string]string{
		"recipient_name": "Self",
		"message":        "Admin kudos test I want to end my life",
		"category":       "SUPPORT",
	})
	reqKudos := httptest.NewRequest(http.MethodPost, "/api/kudos", bytes.NewReader(kudosBody))
	reqKudos.Header.Set("Authorization", "Bearer "+adminTok)
	reqKudos.Header.Set("Content-Type", "application/json")
	wKudos := httptest.NewRecorder()
	r.ServeHTTP(wKudos, reqKudos)
	if wKudos.Code != http.StatusCreated {
		t.Fatalf("expected 201 on Admin POST /api/kudos, got %d (%s)", wKudos.Code, wKudos.Body.String())
	}

	// Verify ZERO RiskEvaluation or RiskSnapshot rows created for Admin
	var evalCount, snapCount int64
	db.Model(&model.RiskEvaluation{}).Where("student_id = ?", adminUser.ID).Count(&evalCount)
	db.Model(&model.RiskSnapshot{}).Where("student_id = ?", adminUser.ID).Count(&snapCount)
	if evalCount != 0 || snapCount != 0 {
		t.Fatalf("Option 2A violation: expected 0 RiskEvaluation and 0 RiskSnapshot rows for Admin, got eval=%d snap=%d", evalCount, snapCount)
	}

	// Verify Admin's vent entries do NOT appear in Counselor Vent Inbox (even when queried by Admin!)
	for _, tok := range []string{counselorTok, adminTok} {
		reqInbox := httptest.NewRequest(http.MethodGet, "/api/counselor/vent-inbox", nil)
		reqInbox.Header.Set("Authorization", "Bearer "+tok)
		wInbox := httptest.NewRecorder()
		r.ServeHTTP(wInbox, reqInbox)
		if wInbox.Code != http.StatusOK {
			t.Fatalf("expected 200 on vent inbox, got %d", wInbox.Code)
		}
		if strings.Contains(wInbox.Body.String(), "Admin sandbox test") || strings.Contains(wInbox.Body.String(), "Admin kudos test") {
			t.Fatalf("Option 2A violation: Admin wellness entry leaked into Counselor Vent Inbox: %s", wInbox.Body.String())
		}
	}

	// Verify /api/reports/overview student cohort counts remain untouched
	reqRepAfter := httptest.NewRequest(http.MethodGet, "/api/reports/overview", nil)
	reqRepAfter.Header.Set("Authorization", "Bearer "+counselorTok)
	wRepAfter := httptest.NewRecorder()
	r.ServeHTTP(wRepAfter, reqRepAfter)
	var afterReport struct {
		Reports struct {
			MoodTrends struct {
				SelfMoodEntries int64 `json:"self_mood_entries"`
			} `json:"mood_wellness_trends"`
			KudosVent struct {
				PublicKudos      int64 `json:"public_kudos"`
				ConvertedToVent  int64 `json:"converted_to_vent"`
				TotalVentEntries int64 `json:"total_vent_entries"`
			} `json:"kudos_vent_engagement"`
		} `json:"reports"`
	}
	_ = json.Unmarshal(wRepAfter.Body.Bytes(), &afterReport)
	if afterReport.Reports.MoodTrends.SelfMoodEntries != beforeReport.Reports.MoodTrends.SelfMoodEntries ||
		afterReport.Reports.KudosVent.TotalVentEntries != beforeReport.Reports.KudosVent.TotalVentEntries ||
		afterReport.Reports.KudosVent.ConvertedToVent != beforeReport.Reports.KudosVent.ConvertedToVent {
		t.Fatalf("Option 2A violation: Admin wellness actions inflated student report counts: before=%+v after=%+v", beforeReport.Reports, afterReport.Reports)
	}
}

func TestHierarchicalProvisioningCeilingOption1AAndRoleReset(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	superTok, superUser := makeJWT(t, db, database.GetBootstrapSuperAdminEmail())
	adminTok, adminUser := makeJWT(t, db, "admin@sentinel.edu")
	principalTok, principalUser := makeJWT(t, db, "principal@sentinel.edu")
	teacherTok, teacherUser := makeJWT(t, db, "adviser.cruz@sentinel.edu")

	// 1. Option 1A: ADMIN (Rank 4) CANNOT create a new ADMIN (Rank 4) -> 403, CAN create PRINCIPAL (Rank 3) -> 201
	createAdminBody, _ := json.Marshal(map[string]interface{}{
		"email":      "new.admin.blocked@sentinel.edu",
		"first_name": "Blocked",
		"last_name":  "Admin",
		"role":       "ADMIN",
	})
	reqCreateBlocked := httptest.NewRequest(http.MethodPost, "/api/admin/users", bytes.NewReader(createAdminBody))
	reqCreateBlocked.Header.Set("Authorization", "Bearer "+adminTok)
	reqCreateBlocked.Header.Set("Content-Type", "application/json")
	wCreateBlocked := httptest.NewRecorder()
	r.ServeHTTP(wCreateBlocked, reqCreateBlocked)
	if wCreateBlocked.Code != http.StatusForbidden {
		t.Fatalf("Option 1A violation: expected ADMIN creating ADMIN to return 403, got %d (%s)", wCreateBlocked.Code, wCreateBlocked.Body.String())
	}

	createPrinBody, _ := json.Marshal(map[string]interface{}{
		"email":      "vice.principal@sentinel.edu",
		"first_name": "Vice",
		"last_name":  "Principal",
		"role":       "PRINCIPAL",
	})
	reqCreatePrin := httptest.NewRequest(http.MethodPost, "/api/admin/users", bytes.NewReader(createPrinBody))
	reqCreatePrin.Header.Set("Authorization", "Bearer "+adminTok)
	reqCreatePrin.Header.Set("Content-Type", "application/json")
	wCreatePrin := httptest.NewRecorder()
	r.ServeHTTP(wCreatePrin, reqCreatePrin)
	if wCreatePrin.Code != http.StatusCreated {
		t.Fatalf("expected ADMIN creating PRINCIPAL (Rank 3 < 4) to succeed 201, got %d (%s)", wCreatePrin.Code, wCreatePrin.Body.String())
	}

	// Subordinate granted admin_users (Principal Rank 3) cannot create peer Principal (Rank 3) or Admin (Rank 4) -> 403
	grantAdminUsers, _ := json.Marshal(map[string]interface{}{"permissions": map[string]bool{"admin_users": true}})
	reqGrantAU := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(principalUser.ID)+"/permissions", bytes.NewReader(grantAdminUsers))
	reqGrantAU.Header.Set("Authorization", "Bearer "+adminTok)
	reqGrantAU.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(httptest.NewRecorder(), reqGrantAU)

	peerPrinBody, _ := json.Marshal(map[string]interface{}{
		"email":      "peer.principal@sentinel.edu",
		"first_name": "Peer",
		"last_name":  "Principal",
		"role":       "PRINCIPAL",
	})
	reqPeerPrin := httptest.NewRequest(http.MethodPost, "/api/admin/users", bytes.NewReader(peerPrinBody))
	reqPeerPrin.Header.Set("Authorization", "Bearer "+principalTok)
	reqPeerPrin.Header.Set("Content-Type", "application/json")
	wPeerPrin := httptest.NewRecorder()
	r.ServeHTTP(wPeerPrin, reqPeerPrin)
	if wPeerPrin.Code != http.StatusForbidden {
		t.Fatalf("expected Principal (Rank 3) creating Principal (Rank 3) to return 403, got %d", wPeerPrin.Code)
	}

	// DemoSwitchUser rank ceiling: delegated admin_users on Principal (Rank 3) cannot impersonate ADMIN (Rank 4) or self -> 403
	t.Setenv("DEMO_MODE", "true")
	for _, targetEmail := range []string{"admin@sentinel.edu", "principal@sentinel.edu"} {
		swBody, _ := json.Marshal(map[string]string{"email": targetEmail})
		reqSw := httptest.NewRequest(http.MethodPost, "/api/auth/demo-switch", bytes.NewReader(swBody))
		reqSw.Header.Set("Authorization", "Bearer "+principalTok)
		reqSw.Header.Set("Content-Type", "application/json")
		wSw := httptest.NewRecorder()
		r.ServeHTTP(wSw, reqSw)
		if wSw.Code != http.StatusForbidden {
			t.Fatalf("expected Principal (Rank 3) demo-switch to %s to return 403, got %d (%s)", targetEmail, wSw.Code, wSw.Body.String())
		}
	}
	// Admin (Rank 4) cannot demo-switch to self -> 403, CAN demo-switch to Counselor (Rank 2) -> 200
	selfSwBody, _ := json.Marshal(map[string]string{"email": "admin@sentinel.edu"})
	reqSelfSw := httptest.NewRequest(http.MethodPost, "/api/auth/demo-switch", bytes.NewReader(selfSwBody))
	reqSelfSw.Header.Set("Authorization", "Bearer "+adminTok)
	reqSelfSw.Header.Set("Content-Type", "application/json")
	wSelfSw := httptest.NewRecorder()
	r.ServeHTTP(wSelfSw, reqSelfSw)
	if wSelfSw.Code != http.StatusForbidden {
		t.Fatalf("expected Admin demo-switch to self to return 403, got %d", wSelfSw.Code)
	}
	lowerSwBody, _ := json.Marshal(map[string]string{"email": "counselor.santos@sentinel.edu"})
	reqLowerSw := httptest.NewRequest(http.MethodPost, "/api/auth/demo-switch", bytes.NewReader(lowerSwBody))
	reqLowerSw.Header.Set("Authorization", "Bearer "+adminTok)
	reqLowerSw.Header.Set("Content-Type", "application/json")
	wLowerSw := httptest.NewRecorder()
	r.ServeHTTP(wLowerSw, reqLowerSw)
	if wLowerSw.Code != http.StatusOK {
		t.Fatalf("expected Admin demo-switch to Counselor to succeed 200, got %d (%s)", wLowerSw.Code, wLowerSw.Body.String())
	}

	// 2. Option 1A: ADMIN (Rank 4) CANNOT promote Principal -> ADMIN -> 403
	promoteBody, _ := json.Marshal(map[string]interface{}{"role": "ADMIN"})
	reqPromoteBlocked := httptest.NewRequest(http.MethodPatch, "/api/admin/users/"+uintToStr(principalUser.ID)+"/role", bytes.NewReader(promoteBody))
	reqPromoteBlocked.Header.Set("Authorization", "Bearer "+adminTok)
	reqPromoteBlocked.Header.Set("Content-Type", "application/json")
	wPromoteBlocked := httptest.NewRecorder()
	r.ServeHTTP(wPromoteBlocked, reqPromoteBlocked)
	if wPromoteBlocked.Code != http.StatusForbidden {
		t.Fatalf("Option 1A violation: expected ADMIN promoting Principal to ADMIN to return 403, got %d (%s)", wPromoteBlocked.Code, wPromoteBlocked.Body.String())
	}

	// 3. ADMIN cannot deactivate or reset MFA on Super Admin or self -> 403
	for _, targetID := range []uint{superUser.ID, adminUser.ID} {
		statusBody, _ := json.Marshal(map[string]bool{"is_active": false})
		reqSt := httptest.NewRequest(http.MethodPatch, "/api/admin/users/"+uintToStr(targetID)+"/status", bytes.NewReader(statusBody))
		reqSt.Header.Set("Authorization", "Bearer "+adminTok)
		reqSt.Header.Set("Content-Type", "application/json")
		wSt := httptest.NewRecorder()
		r.ServeHTTP(wSt, reqSt)
		if wSt.Code != http.StatusForbidden {
			t.Fatalf("expected 403 modifying status of user %d by ADMIN, got %d", targetID, wSt.Code)
		}

		reqMFA := httptest.NewRequest(http.MethodPost, "/api/admin/users/"+uintToStr(targetID)+"/reset-mfa", nil)
		reqMFA.Header.Set("Authorization", "Bearer "+adminTok)
		wMFA := httptest.NewRecorder()
		r.ServeHTTP(wMFA, reqMFA)
		if wMFA.Code != http.StatusForbidden {
			t.Fatalf("expected 403 resetting MFA of user %d by ADMIN, got %d", targetID, wMFA.Code)
		}
	}

	// 4. SUPER_ADMIN (Rank 5) CAN create a new ADMIN -> 201, and CAN promote Principal -> ADMIN -> 200
	createAdminAllowed, _ := json.Marshal(map[string]interface{}{
		"email":      "new.admin.allowed@sentinel.edu",
		"first_name": "Allowed",
		"last_name":  "Admin",
		"role":       "ADMIN",
	})
	reqCreateOK := httptest.NewRequest(http.MethodPost, "/api/admin/users", bytes.NewReader(createAdminAllowed))
	reqCreateOK.Header.Set("Authorization", "Bearer "+superTok)
	reqCreateOK.Header.Set("Content-Type", "application/json")
	wCreateOK := httptest.NewRecorder()
	r.ServeHTTP(wCreateOK, reqCreateOK)
	if wCreateOK.Code != http.StatusCreated {
		t.Fatalf("expected SUPER_ADMIN creating ADMIN to succeed 201, got %d (%s)", wCreateOK.Code, wCreateOK.Body.String())
	}

	reqPromoteOK := httptest.NewRequest(http.MethodPatch, "/api/admin/users/"+uintToStr(principalUser.ID)+"/role", bytes.NewReader(promoteBody))
	reqPromoteOK.Header.Set("Authorization", "Bearer "+superTok)
	reqPromoteOK.Header.Set("Content-Type", "application/json")
	wPromoteOK := httptest.NewRecorder()
	r.ServeHTTP(wPromoteOK, reqPromoteOK)
	if wPromoteOK.Code != http.StatusOK {
		t.Fatalf("expected SUPER_ADMIN promoting Principal to ADMIN to succeed 200, got %d (%s)", wPromoteOK.Code, wPromoteOK.Body.String())
	}

	// 5. Role change clears stale custom PermissionsJSON overrides immediately (even with existing JWT)
	grantBody, _ := json.Marshal(map[string]interface{}{
		"permissions": map[string]bool{"counselor_dashboard": true},
	})
	reqGrant := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(teacherUser.ID)+"/permissions", bytes.NewReader(grantBody))
	reqGrant.Header.Set("Authorization", "Bearer "+adminTok)
	reqGrant.Header.Set("Content-Type", "application/json")
	wGrant := httptest.NewRecorder()
	r.ServeHTTP(wGrant, reqGrant)
	if wGrant.Code != http.StatusOK {
		t.Fatalf("expected 200 granting counselor_dashboard to teacher, got %d (%s)", wGrant.Code, wGrant.Body.String())
	}

	// Teacher's existing JWT immediately gains access to /api/counselor/dashboard
	reqDashAllowed := httptest.NewRequest(http.MethodGet, "/api/counselor/dashboard", nil)
	reqDashAllowed.Header.Set("Authorization", "Bearer "+teacherTok)
	wDashAllowed := httptest.NewRecorder()
	r.ServeHTTP(wDashAllowed, reqDashAllowed)
	if wDashAllowed.Code != http.StatusOK {
		t.Fatalf("expected teacher with counselor_dashboard override to get 200, got %d (%s)", wDashAllowed.Code, wDashAllowed.Body.String())
	}

	// Admin changes Teacher's role to PRINCIPAL -> PermissionsJSON must be cleared
	roleChangeBody, _ := json.Marshal(map[string]interface{}{"role": "PRINCIPAL"})
	reqRoleChange := httptest.NewRequest(http.MethodPatch, "/api/admin/users/"+uintToStr(teacherUser.ID)+"/role", bytes.NewReader(roleChangeBody))
	reqRoleChange.Header.Set("Authorization", "Bearer "+adminTok)
	reqRoleChange.Header.Set("Content-Type", "application/json")
	wRoleChange := httptest.NewRecorder()
	r.ServeHTTP(wRoleChange, reqRoleChange)
	if wRoleChange.Code != http.StatusOK {
		t.Fatalf("expected 200 changing teacher role to PRINCIPAL, got %d (%s)", wRoleChange.Code, wRoleChange.Body.String())
	}

	var updatedTeacher model.User
	db.First(&updatedTeacher, teacherUser.ID)
	if updatedTeacher.PermissionsJSON != "" {
		t.Fatalf("expected PermissionsJSON cleared on role change, got %q", updatedTeacher.PermissionsJSON)
	}

	// Same stale JWT now obeys new role defaults and loses counselor_dashboard -> 403
	reqDashRevoked := httptest.NewRequest(http.MethodGet, "/api/counselor/dashboard", nil)
	reqDashRevoked.Header.Set("Authorization", "Bearer "+teacherTok)
	wDashRevoked := httptest.NewRecorder()
	r.ServeHTTP(wDashRevoked, reqDashRevoked)
	if wDashRevoked.Code != http.StatusForbidden {
		t.Fatalf("expected teacher's stale JWT to get 403 after role change cleared overrides, got %d", wDashRevoked.Code)
	}
}

func TestHierarchicalPermissionMatrixAndPIIRedaction(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	superTok, superUser := makeJWT(t, db, database.GetBootstrapSuperAdminEmail())
	adminTok, adminUser := makeJWT(t, db, "admin@sentinel.edu")
	principalTok, principalUser := makeJWT(t, db, "principal@sentinel.edu")
	teacherTok, teacherUser := makeJWT(t, db, "adviser.cruz@sentinel.edu")

	// 1. GET /api/rbac/matrix as ADMIN returns catalog (26 keys), role_defaults, and lock flags
	reqMat := httptest.NewRequest(http.MethodGet, "/api/rbac/matrix", nil)
	reqMat.Header.Set("Authorization", "Bearer "+adminTok)
	wMat := httptest.NewRecorder()
	r.ServeHTTP(wMat, reqMat)
	if wMat.Code != http.StatusOK {
		t.Fatalf("expected 200 GET /api/rbac/matrix, got %d (%s)", wMat.Code, wMat.Body.String())
	}
	var matrixResp struct {
		ActorID           uint                       `json:"actor_id"`
		ActorRank         int                        `json:"actor_rank"`
		PermissionCatalog []model.PermissionDefinition `json:"permission_catalog"`
		RoleDefaults      map[string]map[string]bool `json:"role_defaults"`
		Users             []struct {
			model.User
			CanEditPermissions bool   `json:"can_edit_permissions"`
			CanResetToDefault  bool   `json:"can_reset_to_default"`
			LockReason         string `json:"lock_reason"`
		} `json:"users"`
	}
	if err := json.Unmarshal(wMat.Body.Bytes(), &matrixResp); err != nil {
		t.Fatalf("failed decoding matrix response: %v", err)
	}
	if len(matrixResp.PermissionCatalog) != 26 || matrixResp.ActorRank != 4 || matrixResp.ActorID != adminUser.ID || len(matrixResp.RoleDefaults) != 5 {
		t.Fatalf("unexpected matrix header metadata: catalog=%d rank=%d actor=%d roleDefaults=%d", len(matrixResp.PermissionCatalog), matrixResp.ActorRank, matrixResp.ActorID, len(matrixResp.RoleDefaults))
	}
	for _, u := range matrixResp.Users {
		if u.ID == adminUser.ID && (u.CanEditPermissions || u.LockReason != "SELF") {
			t.Fatalf("expected self locked with SELF reason, got edit=%v reason=%q", u.CanEditPermissions, u.LockReason)
		}
		if u.ID == superUser.ID && (u.CanEditPermissions || u.LockReason != "EQUAL_OR_HIGHER_RANK") {
			t.Fatalf("expected super admin locked for admin with EQUAL_OR_HIGHER_RANK, got edit=%v reason=%q", u.CanEditPermissions, u.LockReason)
		}
		if u.ID == teacherUser.ID && (!u.CanEditPermissions || !u.CanResetToDefault || u.LockReason != "") {
			t.Fatalf("expected teacher editable and resettable by admin, got edit=%v reset=%v reason=%q", u.CanEditPermissions, u.CanResetToDefault, u.LockReason)
		}
	}

	// SUPER_ADMIN matrix check: ADMIN row must be locked with FULL_ACCESS_ROLE
	reqSuperMat := httptest.NewRequest(http.MethodGet, "/api/rbac/matrix", nil)
	reqSuperMat.Header.Set("Authorization", "Bearer "+superTok)
	wSuperMat := httptest.NewRecorder()
	r.ServeHTTP(wSuperMat, reqSuperMat)
	if wSuperMat.Code != http.StatusOK {
		t.Fatalf("expected 200 GET /api/rbac/matrix as super admin, got %d", wSuperMat.Code)
	}
	var superMatrix struct {
		Users []struct {
			ID                 uint   `json:"id"`
			CanEditPermissions bool   `json:"can_edit_permissions"`
			LockReason         string `json:"lock_reason"`
		} `json:"users"`
	}
	_ = json.Unmarshal(wSuperMat.Body.Bytes(), &superMatrix)
	for _, u := range superMatrix.Users {
		if u.ID == adminUser.ID && (u.CanEditPermissions || u.LockReason != "FULL_ACCESS_ROLE") {
			t.Fatalf("expected ADMIN locked with FULL_ACCESS_ROLE for SUPER_ADMIN, got edit=%v reason=%q", u.CanEditPermissions, u.LockReason)
		}
	}

	// 2. ADMIN cannot edit self or SUPER_ADMIN permissions -> 403
	patchSelfBody, _ := json.Marshal(map[string]interface{}{"permissions": map[string]bool{"wellness_kudos": false}})
	for _, tid := range []uint{adminUser.ID, superUser.ID} {
		reqLock := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(tid)+"/permissions", bytes.NewReader(patchSelfBody))
		reqLock.Header.Set("Authorization", "Bearer "+adminTok)
		reqLock.Header.Set("Content-Type", "application/json")
		wLock := httptest.NewRecorder()
		r.ServeHTTP(wLock, reqLock)
		if wLock.Code != http.StatusForbidden {
			t.Fatalf("expected 403 editing permissions on user %d by ADMIN, got %d", tid, wLock.Code)
		}
	}

	// 3. ADMIN grants reports_analytics to TEACHER -> Teacher gets 200 on /api/reports/overview & export WITH strict PII redaction
	grantReports, _ := json.Marshal(map[string]interface{}{
		"permissions": map[string]bool{"reports_analytics": true},
	})
	reqGrantRep := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(teacherUser.ID)+"/permissions", bytes.NewReader(grantReports))
	reqGrantRep.Header.Set("Authorization", "Bearer "+adminTok)
	reqGrantRep.Header.Set("Content-Type", "application/json")
	wGrantRep := httptest.NewRecorder()
	r.ServeHTTP(wGrantRep, reqGrantRep)
	if wGrantRep.Code != http.StatusOK {
		t.Fatalf("expected 200 granting reports_analytics to teacher, got %d (%s)", wGrantRep.Code, wGrantRep.Body.String())
	}

	for _, repPath := range []string{"/api/reports/overview", "/api/reports/export?type=at-risk"} {
		reqRep := httptest.NewRequest(http.MethodGet, repPath, nil)
		reqRep.Header.Set("Authorization", "Bearer "+teacherTok)
		wRep := httptest.NewRecorder()
		r.ServeHTTP(wRep, reqRep)
		if wRep.Code != http.StatusOK {
			t.Fatalf("expected teacher with reports_analytics to receive 200 on %s, got %d (%s)", repPath, wRep.Code, wRep.Body.String())
		}
		body := wRep.Body.String()
		if repPath == "/api/reports/overview" && (!strings.Contains(body, `"pii_redacted":true`) || strings.Contains(body, `"student_rows"`)) {
			t.Fatalf("expected pii_redacted:true and no student_rows for non-clinical teacher, got %s", body)
		}
		for _, leaked := range []string{"Juan", "Dela Cruz", "UPIS-2026-901", "student.juan@sentinel.edu"} {
			if strings.Contains(body, leaked) {
				t.Fatalf("PII LEAK for Teacher without counselor_dashboard on %s: found %q", repPath, leaked)
			}
		}
	}

	// 3b. Granting counselor_dashboard alongside reports_analytics lifts PII redaction cleanly
	grantClinical, _ := json.Marshal(map[string]interface{}{
		"permissions": map[string]bool{"counselor_dashboard": true},
	})
	reqGrantClin := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(teacherUser.ID)+"/permissions", bytes.NewReader(grantClinical))
	reqGrantClin.Header.Set("Authorization", "Bearer "+adminTok)
	reqGrantClin.Header.Set("Content-Type", "application/json")
	wGrantClin := httptest.NewRecorder()
	r.ServeHTTP(wGrantClin, reqGrantClin)
	if wGrantClin.Code != http.StatusOK {
		t.Fatalf("expected 200 granting counselor_dashboard to teacher, got %d", wGrantClin.Code)
	}
	reqRepClin := httptest.NewRequest(http.MethodGet, "/api/reports/overview", nil)
	reqRepClin.Header.Set("Authorization", "Bearer "+teacherTok)
	wRepClin := httptest.NewRecorder()
	r.ServeHTTP(wRepClin, reqRepClin)
	if wRepClin.Code != http.StatusOK || !strings.Contains(wRepClin.Body.String(), `"pii_redacted":false`) || !strings.Contains(wRepClin.Body.String(), `"student_rows"`) {
		t.Fatalf("expected pii_redacted:false and student_rows once counselor_dashboard granted, got %d (%s)", wRepClin.Code, wRepClin.Body.String())
	}

	// 4. Granting incident_glc to non-GLC Teacher via Matrix syncs IsGLC=true and unlocks /api/incidents/glc
	grantGLC, _ := json.Marshal(map[string]interface{}{
		"permissions": map[string]bool{"incident_glc": true},
	})
	reqGrantGLC := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(teacherUser.ID)+"/permissions", bytes.NewReader(grantGLC))
	reqGrantGLC.Header.Set("Authorization", "Bearer "+adminTok)
	reqGrantGLC.Header.Set("Content-Type", "application/json")
	wGrantGLC := httptest.NewRecorder()
	r.ServeHTTP(wGrantGLC, reqGrantGLC)
	if wGrantGLC.Code != http.StatusOK {
		t.Fatalf("expected 200 granting incident_glc, got %d (%s)", wGrantGLC.Code, wGrantGLC.Body.String())
	}
	var refreshedTeacher model.User
	db.First(&refreshedTeacher, teacherUser.ID)
	if !refreshedTeacher.IsGLC {
		t.Fatalf("expected IsGLC=true synced when incident_glc toggled on Teacher")
	}
	reqGLCQueue := httptest.NewRequest(http.MethodGet, "/api/incidents/glc", nil)
	reqGLCQueue.Header.Set("Authorization", "Bearer "+teacherTok)
	wGLCQueue := httptest.NewRecorder()
	r.ServeHTTP(wGLCQueue, reqGLCQueue)
	if wGLCQueue.Code != http.StatusOK {
		t.Fatalf("expected teacher with incident_glc to receive 200 on /api/incidents/glc, got %d", wGLCQueue.Code)
	}

	// 5. Subordinate rbac_manage boundaries: Principal granted rbac_manage can grant held permissions downward, but cannot touch Admin, self, unheld permissions, or reset unheld defaults
	grantRBAC, _ := json.Marshal(map[string]interface{}{
		"permissions": map[string]bool{"rbac_manage": true},
	})
	reqGrantRBAC := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(principalUser.ID)+"/permissions", bytes.NewReader(grantRBAC))
	reqGrantRBAC.Header.Set("Authorization", "Bearer "+adminTok)
	reqGrantRBAC.Header.Set("Content-Type", "application/json")
	wGrantRBAC := httptest.NewRecorder()
	r.ServeHTTP(wGrantRBAC, reqGrantRBAC)
	if wGrantRBAC.Code != http.StatusOK {
		t.Fatalf("expected 200 granting rbac_manage to principal, got %d", wGrantRBAC.Code)
	}

	// Principal cannot touch Admin or self -> 403
	for _, tid := range []uint{adminUser.ID, principalUser.ID} {
		reqBlockHigher := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(tid)+"/permissions", bytes.NewReader(grantReports))
		reqBlockHigher.Header.Set("Authorization", "Bearer "+principalTok)
		reqBlockHigher.Header.Set("Content-Type", "application/json")
		wBlockHigher := httptest.NewRecorder()
		r.ServeHTTP(wBlockHigher, reqBlockHigher)
		if wBlockHigher.Code != http.StatusForbidden {
			t.Fatalf("expected 403 when Principal tries editing user %d, got %d", tid, wBlockHigher.Code)
		}
	}

	// Principal cannot grant unheld admin_settings to teacher -> 403
	unheldPatch, _ := json.Marshal(map[string]interface{}{"permissions": map[string]bool{"admin_settings": true}})
	reqUnheld := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(teacherUser.ID)+"/permissions", bytes.NewReader(unheldPatch))
	reqUnheld.Header.Set("Authorization", "Bearer "+principalTok)
	reqUnheld.Header.Set("Content-Type", "application/json")
	wUnheld := httptest.NewRecorder()
	r.ServeHTTP(wUnheld, reqUnheld)
	if wUnheld.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when Principal tries granting unheld admin_settings, got %d", wUnheld.Code)
	}

	// Principal cannot reset teacher defaults (Principal lacks teacher_monitoring) -> 403
	resetBody, _ := json.Marshal(map[string]bool{"reset_to_default": true})
	reqResetBlocked := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(teacherUser.ID)+"/permissions", bytes.NewReader(resetBody))
	reqResetBlocked.Header.Set("Authorization", "Bearer "+principalTok)
	reqResetBlocked.Header.Set("Content-Type", "application/json")
	wResetBlocked := httptest.NewRecorder()
	r.ServeHTTP(wResetBlocked, reqResetBlocked)
	if wResetBlocked.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when Principal tries resetting defaults they do not hold, got %d", wResetBlocked.Code)
	}

	// Principal CAN grant held principal_overview to Teacher -> 200 and unlocks /api/principal/dashboard
	heldPatch, _ := json.Marshal(map[string]interface{}{"permissions": map[string]bool{"principal_overview": true}})
	reqHeld := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(teacherUser.ID)+"/permissions", bytes.NewReader(heldPatch))
	reqHeld.Header.Set("Authorization", "Bearer "+principalTok)
	reqHeld.Header.Set("Content-Type", "application/json")
	wHeld := httptest.NewRecorder()
	r.ServeHTTP(wHeld, reqHeld)
	if wHeld.Code != http.StatusOK {
		t.Fatalf("expected 200 when Principal grants held principal_overview to Teacher, got %d (%s)", wHeld.Code, wHeld.Body.String())
	}
	reqPrinDash := httptest.NewRequest(http.MethodGet, "/api/principal/dashboard", nil)
	reqPrinDash.Header.Set("Authorization", "Bearer "+teacherTok)
	wPrinDash := httptest.NewRecorder()
	r.ServeHTTP(wPrinDash, reqPrinDash)
	if wPrinDash.Code != http.StatusOK {
		t.Fatalf("expected Teacher granted principal_overview to get 200 on /api/principal/dashboard, got %d", wPrinDash.Code)
	}

	// 6. ADMIN resets Teacher to role defaults -> clears custom overrides & revokes principal_overview
	reqResetOK := httptest.NewRequest(http.MethodPut, "/api/rbac/users/"+uintToStr(teacherUser.ID)+"/permissions", bytes.NewReader(resetBody))
	reqResetOK.Header.Set("Authorization", "Bearer "+adminTok)
	reqResetOK.Header.Set("Content-Type", "application/json")
	wResetOK := httptest.NewRecorder()
	r.ServeHTTP(wResetOK, reqResetOK)
	if wResetOK.Code != http.StatusOK {
		t.Fatalf("expected 200 when Admin resets teacher defaults, got %d (%s)", wResetOK.Code, wResetOK.Body.String())
	}
	reqPrinDashRevoked := httptest.NewRequest(http.MethodGet, "/api/principal/dashboard", nil)
	reqPrinDashRevoked.Header.Set("Authorization", "Bearer "+teacherTok)
	wPrinDashRevoked := httptest.NewRecorder()
	r.ServeHTTP(wPrinDashRevoked, reqPrinDashRevoked)
	if wPrinDashRevoked.Code != http.StatusForbidden {
		t.Fatalf("expected Teacher to get 403 on /api/principal/dashboard after reset_to_default, got %d", wPrinDashRevoked.Code)
	}

	// Verify RBAC_PERMISSIONS_UPDATED audit trail entries were recorded
	var auditCount int64
	db.Model(&model.SecurityAuditLog{}).Where("action_type = ?", "RBAC_PERMISSIONS_UPDATED").Count(&auditCount)
	if auditCount == 0 {
		t.Fatalf("expected RBAC_PERMISSIONS_UPDATED SecurityAuditLog entries to be recorded")
	}
}

func TestCounselorDirectWriteEndpointsEnforceStudentRoleAndGradeScope(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	adminTok, adminUser := makeJWT(t, db, "admin@sentinel.edu")
	counselor78Tok, _ := makeJWT(t, db, "counselor.lim@sentinel.edu")   // Grades 7-8
	counselor910Tok, _ := makeJWT(t, db, "counselor.santos@sentinel.edu") // Grades 9-10
	_, miguel := makeJWT(t, db, "student.miguel@sentinel.edu")            // Grade 9 student

	// Create an Admin Vent entry (creates Admin VentThread + VentEntry under Option 2A)
	adminVentBody, _ := json.Marshal(map[string]string{"content": "Admin private reflection entry"})
	reqAdminVent := httptest.NewRequest(http.MethodPost, "/api/vent", bytes.NewReader(adminVentBody))
	reqAdminVent.Header.Set("Authorization", "Bearer "+adminTok)
	reqAdminVent.Header.Set("Content-Type", "application/json")
	wAdminVent := httptest.NewRecorder()
	r.ServeHTTP(wAdminVent, reqAdminVent)
	if wAdminVent.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating Admin vent entry, got %d", wAdminVent.Code)
	}

	var adminThread model.VentThread
	if err := db.Where("student_id = ?", adminUser.ID).First(&adminThread).Error; err != nil {
		t.Fatalf("expected Admin vent thread to exist: %v", err)
	}
	var adminEntry model.VentEntry
	if err := db.Where("thread_id = ?", adminThread.ID).First(&adminEntry).Error; err != nil {
		t.Fatalf("expected Admin vent entry to exist: %v", err)
	}

	var miguelThread model.VentThread
	if err := db.Where("student_id = ?", miguel.ID).First(&miguelThread).Error; err != nil {
		t.Fatalf("expected seeded Miguel vent thread to exist: %v", err)
	}
	var miguelEntry model.VentEntry
	if err := db.Where("thread_id = ? AND sender_id = ?", miguelThread.ID, miguel.ID).First(&miguelEntry).Error; err != nil {
		t.Fatalf("expected seeded Miguel vent entry to exist: %v", err)
	}

	replyBody, _ := json.Marshal(map[string]string{"content": "Follow-up message"})
	nonStudentCaseBody, _ := json.Marshal(map[string]interface{}{
		"student_id":         adminUser.ID,
		"case_title":         "Invalid non-student case",
		"confidential_notes": "Should be rejected",
	})
	miguelCaseBody, _ := json.Marshal(map[string]interface{}{
		"student_id":         miguel.ID,
		"case_title":         "Grade 9 check-in",
		"confidential_notes": "Initial intake notes",
	})

	// 1. Counselor targeting non-student VentEntry, VentThread, or CreateCounselingCase -> 404
	reqRevNonStd := httptest.NewRequest(http.MethodPost, "/api/counselor/vent/entries/"+uintToStr(adminEntry.ID)+"/review", nil)
	reqRevNonStd.Header.Set("Authorization", "Bearer "+counselor910Tok)
	wRevNonStd := httptest.NewRecorder()
	r.ServeHTTP(wRevNonStd, reqRevNonStd)
	if wRevNonStd.Code != http.StatusNotFound {
		t.Fatalf("expected 404 reviewing non-student vent entry, got %d (%s)", wRevNonStd.Code, wRevNonStd.Body.String())
	}

	reqRepNonStd := httptest.NewRequest(http.MethodPost, "/api/counselor/vent/"+uintToStr(adminThread.ID)+"/reply", bytes.NewReader(replyBody))
	reqRepNonStd.Header.Set("Authorization", "Bearer "+counselor910Tok)
	reqRepNonStd.Header.Set("Content-Type", "application/json")
	wRepNonStd := httptest.NewRecorder()
	r.ServeHTTP(wRepNonStd, reqRepNonStd)
	if wRepNonStd.Code != http.StatusNotFound {
		t.Fatalf("expected 404 replying to non-student vent thread, got %d (%s)", wRepNonStd.Code, wRepNonStd.Body.String())
	}

	reqCaseNonStd := httptest.NewRequest(http.MethodPost, "/api/counselor/cases", bytes.NewReader(nonStudentCaseBody))
	reqCaseNonStd.Header.Set("Authorization", "Bearer "+counselor910Tok)
	reqCaseNonStd.Header.Set("Content-Type", "application/json")
	wCaseNonStd := httptest.NewRecorder()
	r.ServeHTTP(wCaseNonStd, reqCaseNonStd)
	if wCaseNonStd.Code != http.StatusNotFound {
		t.Fatalf("expected 404 creating counseling case for non-student user, got %d (%s)", wCaseNonStd.Code, wCaseNonStd.Body.String())
	}

	// 2. Counselor (Grades 7-8) targeting out-of-scope Grade 9 student on all 3 direct-ID write endpoints -> 403
	reqRevOut := httptest.NewRequest(http.MethodPost, "/api/counselor/vent/entries/"+uintToStr(miguelEntry.ID)+"/review", nil)
	reqRevOut.Header.Set("Authorization", "Bearer "+counselor78Tok)
	wRevOut := httptest.NewRecorder()
	r.ServeHTTP(wRevOut, reqRevOut)
	if wRevOut.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when Grades 7-8 counselor reviews Grade 9 vent entry, got %d (%s)", wRevOut.Code, wRevOut.Body.String())
	}

	reqRepOut := httptest.NewRequest(http.MethodPost, "/api/counselor/vent/"+uintToStr(miguelThread.ID)+"/reply", bytes.NewReader(replyBody))
	reqRepOut.Header.Set("Authorization", "Bearer "+counselor78Tok)
	reqRepOut.Header.Set("Content-Type", "application/json")
	wRepOut := httptest.NewRecorder()
	r.ServeHTTP(wRepOut, reqRepOut)
	if wRepOut.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when Grades 7-8 counselor replies to Grade 9 vent thread, got %d (%s)", wRepOut.Code, wRepOut.Body.String())
	}

	reqCaseOut := httptest.NewRequest(http.MethodPost, "/api/counselor/cases", bytes.NewReader(miguelCaseBody))
	reqCaseOut.Header.Set("Authorization", "Bearer "+counselor78Tok)
	reqCaseOut.Header.Set("Content-Type", "application/json")
	wCaseOut := httptest.NewRecorder()
	r.ServeHTTP(wCaseOut, reqCaseOut)
	if wCaseOut.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when Grades 7-8 counselor creates case for Grade 9 student, got %d (%s)", wCaseOut.Code, wCaseOut.Body.String())
	}

	// 3. In-scope Counselor (Grades 9-10) succeeds on all 3 direct-ID write endpoints -> 200 / 201
	reqRevIn := httptest.NewRequest(http.MethodPost, "/api/counselor/vent/entries/"+uintToStr(miguelEntry.ID)+"/review", nil)
	reqRevIn.Header.Set("Authorization", "Bearer "+counselor910Tok)
	wRevIn := httptest.NewRecorder()
	r.ServeHTTP(wRevIn, reqRevIn)
	if wRevIn.Code != http.StatusOK {
		t.Fatalf("expected 200 when Grades 9-10 counselor reviews Grade 9 vent entry, got %d (%s)", wRevIn.Code, wRevIn.Body.String())
	}

	reqRepIn := httptest.NewRequest(http.MethodPost, "/api/counselor/vent/"+uintToStr(miguelThread.ID)+"/reply", bytes.NewReader(replyBody))
	reqRepIn.Header.Set("Authorization", "Bearer "+counselor910Tok)
	reqRepIn.Header.Set("Content-Type", "application/json")
	wRepIn := httptest.NewRecorder()
	r.ServeHTTP(wRepIn, reqRepIn)
	if wRepIn.Code != http.StatusCreated {
		t.Fatalf("expected 201 when Grades 9-10 counselor replies to Grade 9 vent thread, got %d (%s)", wRepIn.Code, wRepIn.Body.String())
	}

	reqCaseIn := httptest.NewRequest(http.MethodPost, "/api/counselor/cases", bytes.NewReader(miguelCaseBody))
	reqCaseIn.Header.Set("Authorization", "Bearer "+counselor910Tok)
	reqCaseIn.Header.Set("Content-Type", "application/json")
	wCaseIn := httptest.NewRecorder()
	r.ServeHTTP(wCaseIn, reqCaseIn)
	if wCaseIn.Code != http.StatusCreated {
		t.Fatalf("expected 201 when Grades 9-10 counselor creates case for Grade 9 student, got %d (%s)", wCaseIn.Code, wCaseIn.Body.String())
	}
	var createdCase model.CounselingCase
	if err := json.Unmarshal(wCaseIn.Body.Bytes(), &createdCase); err != nil || createdCase.ID == 0 {
		t.Fatalf("expected decoded created case with ID, got err=%v body=%s", err, wCaseIn.Body.String())
	}

	// Create a Grade 9 ConcernReport targeting Miguel (assigned to Grades 9-10 counselor)
	g9ConcernBody, _ := json.Marshal(map[string]interface{}{
		"subject_student_id":  miguel.ID,
		"category":            "WELFARE",
		"location":            "Hallway",
		"observation_details": "Grade 9 welfare concern for direct-ID scope verification",
	})
	reqCreateG9Conc := httptest.NewRequest(http.MethodPost, "/api/concerns", bytes.NewReader(g9ConcernBody))
	reqCreateG9Conc.Header.Set("Authorization", "Bearer "+adminTok)
	reqCreateG9Conc.Header.Set("Content-Type", "application/json")
	wCreateG9Conc := httptest.NewRecorder()
	r.ServeHTTP(wCreateG9Conc, reqCreateG9Conc)
	if wCreateG9Conc.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating Grade 9 concern, got %d (%s)", wCreateG9Conc.Code, wCreateG9Conc.Body.String())
	}
	var g9Concern model.ConcernReport
	if err := json.Unmarshal(wCreateG9Conc.Body.Bytes(), &g9Concern); err != nil || g9Concern.ID == 0 {
		t.Fatalf("expected decoded Grade 9 concern with ID, got err=%v body=%s", err, wCreateG9Conc.Body.String())
	}

	casePatchBody, _ := json.Marshal(map[string]interface{}{
		"stage":              "ACTIVE_COUNSELING",
		"confidential_notes": "Updated confidential notes",
	})
	encounterBody, _ := json.Marshal(map[string]interface{}{
		"mode":             "IN_PERSON",
		"notes":            "Follow-up encounter note",
		"follow_up_needed": true,
	})
	concernPatchBody, _ := json.Marshal(map[string]interface{}{
		"status":   "UNDER_REVIEW",
		"gc_notes": "Triaged by guidance",
	})

	// 4. Grades 7-8 counselor receives 403 when mutating a Grade 9 case, encounter, or concern
	reqUpdCaseOut := httptest.NewRequest(http.MethodPatch, "/api/counselor/cases/"+uintToStr(createdCase.ID), bytes.NewReader(casePatchBody))
	reqUpdCaseOut.Header.Set("Authorization", "Bearer "+counselor78Tok)
	reqUpdCaseOut.Header.Set("Content-Type", "application/json")
	wUpdCaseOut := httptest.NewRecorder()
	r.ServeHTTP(wUpdCaseOut, reqUpdCaseOut)
	if wUpdCaseOut.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when Grades 7-8 counselor updates Grade 9 case, got %d (%s)", wUpdCaseOut.Code, wUpdCaseOut.Body.String())
	}

	reqEncOut := httptest.NewRequest(http.MethodPost, "/api/counselor/cases/"+uintToStr(createdCase.ID)+"/encounters", bytes.NewReader(encounterBody))
	reqEncOut.Header.Set("Authorization", "Bearer "+counselor78Tok)
	reqEncOut.Header.Set("Content-Type", "application/json")
	wEncOut := httptest.NewRecorder()
	r.ServeHTTP(wEncOut, reqEncOut)
	if wEncOut.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when Grades 7-8 counselor creates encounter on Grade 9 case, got %d (%s)", wEncOut.Code, wEncOut.Body.String())
	}

	reqConcOut := httptest.NewRequest(http.MethodPatch, "/api/counselor/concerns/"+uintToStr(g9Concern.ID), bytes.NewReader(concernPatchBody))
	reqConcOut.Header.Set("Authorization", "Bearer "+counselor78Tok)
	reqConcOut.Header.Set("Content-Type", "application/json")
	wConcOut := httptest.NewRecorder()
	r.ServeHTTP(wConcOut, reqConcOut)
	if wConcOut.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when Grades 7-8 counselor updates Grade 9 concern, got %d (%s)", wConcOut.Code, wConcOut.Body.String())
	}

	// 5. Grades 9-10 counselor AND ADMIN succeed (200/201) mutating the Grade 9 case, encounter, and concern
	for _, actor := range []struct {
		name string
		tok  string
	}{
		{"COUNSELOR_9_10", counselor910Tok},
		{"ADMIN", adminTok},
	} {
		reqUpdCaseIn := httptest.NewRequest(http.MethodPatch, "/api/counselor/cases/"+uintToStr(createdCase.ID), bytes.NewReader(casePatchBody))
		reqUpdCaseIn.Header.Set("Authorization", "Bearer "+actor.tok)
		reqUpdCaseIn.Header.Set("Content-Type", "application/json")
		wUpdCaseIn := httptest.NewRecorder()
		r.ServeHTTP(wUpdCaseIn, reqUpdCaseIn)
		if wUpdCaseIn.Code != http.StatusOK {
			t.Fatalf("expected 200 when %s updates Grade 9 case, got %d (%s)", actor.name, wUpdCaseIn.Code, wUpdCaseIn.Body.String())
		}

		reqEncIn := httptest.NewRequest(http.MethodPost, "/api/counselor/cases/"+uintToStr(createdCase.ID)+"/encounters", bytes.NewReader(encounterBody))
		reqEncIn.Header.Set("Authorization", "Bearer "+actor.tok)
		reqEncIn.Header.Set("Content-Type", "application/json")
		wEncIn := httptest.NewRecorder()
		r.ServeHTTP(wEncIn, reqEncIn)
		if wEncIn.Code != http.StatusCreated {
			t.Fatalf("expected 201 when %s creates encounter on Grade 9 case, got %d (%s)", actor.name, wEncIn.Code, wEncIn.Body.String())
		}

		reqConcIn := httptest.NewRequest(http.MethodPatch, "/api/counselor/concerns/"+uintToStr(g9Concern.ID), bytes.NewReader(concernPatchBody))
		reqConcIn.Header.Set("Authorization", "Bearer "+actor.tok)
		reqConcIn.Header.Set("Content-Type", "application/json")
		wConcIn := httptest.NewRecorder()
		r.ServeHTTP(wConcIn, reqConcIn)
		if wConcIn.Code != http.StatusOK {
			t.Fatalf("expected 200 when %s updates Grade 9 concern, got %d (%s)", actor.name, wConcIn.Code, wConcIn.Body.String())
		}
	}
}
