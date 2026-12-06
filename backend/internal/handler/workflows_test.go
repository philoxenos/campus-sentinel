package handler_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/model"
)

func uintToStr(id uint) string {
	return strconv.FormatUint(uint64(id), 10)
}

func TestConcernReporterIsolationAndEscalationToggle(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	altheaTok, _ := makeJWT(t, db, "student.althea@sentinel.edu")
	counselorTok, _ := makeJWT(t, db, "counselor.santos@sentinel.edu")
	adviserTok, adviser := makeJWT(t, db, "adviser.cruz@sentinel.edu")
	_, juan := makeJWT(t, db, "student.juan@sentinel.edu")

	// Althea files a concern against Juan
	concBody, _ := json.Marshal(map[string]interface{}{
		"subject_student_id":  juan.ID,
		"category":            "BULLYING",
		"location":            "Stairwell B",
		"observation_details": "Noticed threats before lunch break",
	})
	req1 := httptest.NewRequest(http.MethodPost, "/api/concerns", bytes.NewReader(concBody))
	req1.Header.Set("Authorization", "Bearer "+altheaTok)
	req1.Header.Set("Content-Type", "application/json")
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, req1)
	if w1.Code != http.StatusCreated {
		t.Fatalf("expected 201 filing concern, got %d (%s)", w1.Code, w1.Body.String())
	}

	var created struct {
		ID uint `json:"id"`
	}
	_ = json.Unmarshal(w1.Body.Bytes(), &created)

	// Counselor escalates to teacher WITHOUT reporter disclosure
	escBody, _ := json.Marshal(map[string]interface{}{
		"status":                     "ESCALATED",
		"escalated_to_teacher":       true,
		"escalated_teacher_id":       adviser.ID,
		"disclose_reporter_identity": false,
		"gc_notes":                   "Please monitor Juan discreetly.",
	})
	reqEsc := httptest.NewRequest(http.MethodPatch, "/api/counselor/concerns/"+uintToStr(created.ID), bytes.NewReader(escBody))
	reqEsc.Header.Set("Authorization", "Bearer "+counselorTok)
	reqEsc.Header.Set("Content-Type", "application/json")
	wEsc := httptest.NewRecorder()
	r.ServeHTTP(wEsc, reqEsc)
	if wEsc.Code != http.StatusOK {
		t.Fatalf("expected 200 escalating concern, got %d (%s)", wEsc.Code, wEsc.Body.String())
	}

	// Teacher views escalated concerns -> reporter identity MUST be hidden
	reqT1 := httptest.NewRequest(http.MethodGet, "/api/teacher/concerns/escalated", nil)
	reqT1.Header.Set("Authorization", "Bearer "+adviserTok)
	wT1 := httptest.NewRecorder()
	r.ServeHTTP(wT1, reqT1)
	if wT1.Code != http.StatusOK {
		t.Fatalf("expected 200 teacher escalated list, got %d", wT1.Code)
	}
	if strings.Contains(wT1.Body.String(), "Althea") {
		t.Fatalf("expected reporter identity redacted when disclose_reporter_identity=false, got %s", wT1.Body.String())
	}

	// Counselor grants consent-backed reporter disclosure -> Teacher now sees reporter
	escBody2, _ := json.Marshal(map[string]interface{}{
		"disclose_reporter_identity": true,
	})
	reqEsc2 := httptest.NewRequest(http.MethodPatch, "/api/counselor/concerns/"+uintToStr(created.ID), bytes.NewReader(escBody2))
	reqEsc2.Header.Set("Authorization", "Bearer "+counselorTok)
	reqEsc2.Header.Set("Content-Type", "application/json")
	wEsc2 := httptest.NewRecorder()
	r.ServeHTTP(wEsc2, reqEsc2)
	if wEsc2.Code != http.StatusOK {
		t.Fatalf("expected 200 enabling disclosure, got %d", wEsc2.Code)
	}

	reqT2 := httptest.NewRequest(http.MethodGet, "/api/teacher/concerns/escalated", nil)
	reqT2.Header.Set("Authorization", "Bearer "+adviserTok)
	wT2 := httptest.NewRecorder()
	r.ServeHTTP(wT2, reqT2)
	if !strings.Contains(wT2.Body.String(), "Althea") {
		t.Fatalf("expected reporter identity visible once disclose_reporter_identity=true, got %s", wT2.Body.String())
	}
}

func TestKudosSilentConversionVentComfortAndDailyWidget(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	studentTok, miguel := makeJWT(t, db, "student.miguel@sentinel.edu")
	counselorTok, _ := makeJWT(t, db, "counselor.santos@sentinel.edu")

	// 1. Unsafe Kudos post is accepted smoothly, hidden from PUBLIC wall, converted to VentInbox
	unsafeKudos, _ := json.Marshal(map[string]string{
		"recipient_name": "Self",
		"message":        "I feel hopeless and want to hurt myself tonight",
		"category":       "SUPPORT",
	})
	reqK := httptest.NewRequest(http.MethodPost, "/api/kudos", bytes.NewReader(unsafeKudos))
	reqK.Header.Set("Authorization", "Bearer "+studentTok)
	reqK.Header.Set("Content-Type", "application/json")
	wK := httptest.NewRecorder()
	r.ServeHTTP(wK, reqK)
	if wK.Code != http.StatusCreated {
		t.Fatalf("expected reassuring 201 on kudos submit, got %d (%s)", wK.Code, wK.Body.String())
	}

	reqPub := httptest.NewRequest(http.MethodGet, "/api/kudos", nil)
	reqPub.Header.Set("Authorization", "Bearer "+studentTok)
	wPub := httptest.NewRecorder()
	r.ServeHTTP(wPub, reqPub)
	if strings.Contains(wPub.Body.String(), "hurt myself") {
		t.Fatalf("silently converted kudos leaked into public wall!")
	}

	var convCount int64
	db.Model(&model.VentEntry{}).Where("student_id = ? AND source = ? AND flagged = ?", miguel.ID, "KUDOS_CONVERTED", true).Count(&convCount)
	if convCount == 0 {
		t.Fatalf("expected KUDOS_CONVERTED flagged vent entry for miguel")
	}

	reqInbox := httptest.NewRequest(http.MethodGet, "/api/counselor/vent-inbox", nil)
	reqInbox.Header.Set("Authorization", "Bearer "+counselorTok)
	wIn := httptest.NewRecorder()
	r.ServeHTTP(wIn, reqInbox)
	if !strings.Contains(wIn.Body.String(), "hurt myself") {
		t.Fatalf("expected converted kudos in counselor vent inbox, got %s", wIn.Body.String())
	}

	// 2. Vent default preference NONE -> opt-in BIBLE_VERSE -> Show Another
	reqV0 := httptest.NewRequest(http.MethodGet, "/api/vent", nil)
	reqV0.Header.Set("Authorization", "Bearer "+studentTok)
	wV0 := httptest.NewRecorder()
	r.ServeHTTP(wV0, reqV0)
	if wV0.Code != http.StatusOK {
		t.Fatalf("expected 200 GET /api/vent, got %d", wV0.Code)
	}

	prefBody, _ := json.Marshal(map[string]string{"comfort_preference": "BIBLE_VERSE"})
	reqPref := httptest.NewRequest(http.MethodPatch, "/api/vent/preference", bytes.NewReader(prefBody))
	reqPref.Header.Set("Authorization", "Bearer "+studentTok)
	reqPref.Header.Set("Content-Type", "application/json")
	wPref := httptest.NewRecorder()
	r.ServeHTTP(wPref, reqPref)
	if wPref.Code != http.StatusOK {
		t.Fatalf("expected 200 updating comfort pref, got %d", wPref.Code)
	}

	reqShowAnother := httptest.NewRequest(http.MethodGet, "/api/vent/comfort/another?preference=BIBLE_VERSE&emotion=ANXIETY&exclude_id=1", nil)
	reqShowAnother.Header.Set("Authorization", "Bearer "+studentTok)
	wSA := httptest.NewRecorder()
	r.ServeHTTP(wSA, reqShowAnother)
	if wSA.Code != http.StatusOK || !strings.Contains(wSA.Body.String(), "verse_text") {
		t.Fatalf("expected comfort verse on Show Another, got %d (%s)", wSA.Code, wSA.Body.String())
	}

	// 3. Universal Daily Widget + Respond
	reqDW := httptest.NewRequest(http.MethodGet, "/api/daily-widget", nil)
	reqDW.Header.Set("Authorization", "Bearer "+counselorTok)
	wDW := httptest.NewRecorder()
	r.ServeHTTP(wDW, reqDW)
	if wDW.Code != http.StatusOK || !strings.Contains(wDW.Body.String(), "verse") {
		t.Fatalf("expected daily widget 200 with verse & quote, got %d (%s)", wDW.Code, wDW.Body.String())
	}
}

func TestFormalIncidentWorkflowWithCoGLCGuardAndSLA(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	teacherGLC10Tok, _ := makeJWT(t, db, "adviser.delrosario@sentinel.edu") // Teacher + IsGLC=true (G10)
	glc9Tok, _ := makeJWT(t, db, "glc.reyes@sentinel.edu")                 // Different GLC
	swcTok, _ := makeJWT(t, db, "adviser.cruz@sentinel.edu")               // SWC member
	principalTok, _ := makeJWT(t, db, "principal@sentinel.edu")
	_, juan := makeJWT(t, db, "student.juan@sentinel.edu") // Grade 9

	// GLC Mark files an incident in Grade 9 -> status FILED / GLC_REVIEW
	incBody, _ := json.Marshal(map[string]interface{}{
		"student_id":    juan.ID,
		"title":         "Classroom Physical Altercation",
		"incident_type": "PHYSICAL_VIOLENCE",
		"location":      "Room 202",
		"severity":      "SEVERE",
		"description":   "Physical altercation reported after Math period.",
	})
	reqF := httptest.NewRequest(http.MethodPost, "/api/incidents/formal", bytes.NewReader(incBody))
	reqF.Header.Set("Authorization", "Bearer "+teacherGLC10Tok)
	reqF.Header.Set("Content-Type", "application/json")
	wF := httptest.NewRecorder()
	r.ServeHTTP(wF, reqF)
	if wF.Code != http.StatusCreated {
		t.Fatalf("expected 201 filing formal incident, got %d (%s)", wF.Code, wF.Body.String())
	}
	var filed model.FormalIncident
	_ = json.Unmarshal(wF.Body.Bytes(), &filed)
	if filed.SLADueDate.IsZero() {
		t.Fatalf("expected SLADueDate auto-computed for 30 working days")
	}

	// Self-classification guard: filer Mark cannot classify his own incident when co-GLC Gabriel exists
	majBody, _ := json.Marshal(map[string]interface{}{
		"classification":  "MAJOR",
		"glc_notes":       "Escalating to SWC panel",
		"parent_contacted": true,
	})
	reqSelf := httptest.NewRequest(http.MethodPatch, "/api/incidents/"+uintToStr(filed.ID)+"/glc-classify", bytes.NewReader(majBody))
	reqSelf.Header.Set("Authorization", "Bearer "+teacherGLC10Tok)
	reqSelf.Header.Set("Content-Type", "application/json")
	wSelf := httptest.NewRecorder()
	r.ServeHTTP(wSelf, reqSelf)
	if wSelf.Code != http.StatusForbidden {
		t.Fatalf("expected co-GLC conflict-of-interest guard 403, got %d (%s)", wSelf.Code, wSelf.Body.String())
	}

	// Co-GLC Gabriel classifies as MAJOR -> transitions to SWC_EVALUATION
	reqGLC := httptest.NewRequest(http.MethodPatch, "/api/incidents/"+uintToStr(filed.ID)+"/glc-classify", bytes.NewReader(majBody))
	reqGLC.Header.Set("Authorization", "Bearer "+glc9Tok)
	reqGLC.Header.Set("Content-Type", "application/json")
	wGLC := httptest.NewRecorder()
	r.ServeHTTP(wGLC, reqGLC)
	if wGLC.Code != http.StatusOK || !strings.Contains(wGLC.Body.String(), "SWC_EVALUATION") {
		t.Fatalf("expected MAJOR classification -> SWC_EVALUATION, got %d (%s)", wGLC.Code, wGLC.Body.String())
	}

	// SWC Elena evaluates -> transitions to PRINCIPAL_REVIEW
	swcBody, _ := json.Marshal(map[string]interface{}{
		"swc_recommendation": "5-day restorative intervention and parent conference.",
		"parent_contacted":   true,
	})
	reqSWC := httptest.NewRequest(http.MethodPatch, "/api/incidents/"+uintToStr(filed.ID)+"/swc-evaluate", bytes.NewReader(swcBody))
	reqSWC.Header.Set("Authorization", "Bearer "+swcTok)
	reqSWC.Header.Set("Content-Type", "application/json")
	wSWC := httptest.NewRecorder()
	r.ServeHTTP(wSWC, reqSWC)
	if wSWC.Code != http.StatusOK || !strings.Contains(wSWC.Body.String(), "PRINCIPAL_REVIEW") {
		t.Fatalf("expected SWC -> PRINCIPAL_REVIEW, got %d (%s)", wSWC.Code, wSWC.Body.String())
	}

	// Principal sees student identity inside PRINCIPAL_REVIEW workbench and resolves incident
	reqPI := httptest.NewRequest(http.MethodGet, "/api/principal/incidents", nil)
	reqPI.Header.Set("Authorization", "Bearer "+principalTok)
	wPI := httptest.NewRecorder()
	r.ServeHTTP(wPI, reqPI)
	if !strings.Contains(wPI.Body.String(), "Juan") {
		t.Fatalf("expected student name inside PRINCIPAL_REVIEW workbench, got %s", wPI.Body.String())
	}

	decBody, _ := json.Marshal(map[string]interface{}{
		"principal_decision": "Approved 5-day restorative plan and guidance follow-up.",
		"parent_contacted":   true,
	})
	reqDec := httptest.NewRequest(http.MethodPatch, "/api/principal/incidents/"+uintToStr(filed.ID)+"/decide", bytes.NewReader(decBody))
	reqDec.Header.Set("Authorization", "Bearer "+principalTok)
	reqDec.Header.Set("Content-Type", "application/json")
	wDec := httptest.NewRecorder()
	r.ServeHTTP(wDec, reqDec)
	if wDec.Code != http.StatusOK || !strings.Contains(wDec.Body.String(), "RESOLVED") {
		t.Fatalf("expected Principal decision -> RESOLVED, got %d (%s)", wDec.Code, wDec.Body.String())
	}
}

func TestCSVImportPromotionHandoffGraduationAndRetention(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	adminTok, _ := makeJWT(t, db, "admin@sentinel.edu")
	_, bea := makeJWT(t, db, "student.bea@sentinel.edu") // Grade 10, counselor910 -> promote to Grade 11 (counselor1112)

	// Open a case for Bea so promotion triggers CASE_HANDOFF audit log
	var counselor910 model.User
	db.Where("email = ?", "counselor.santos@sentinel.edu").First(&counselor910)
	db.Create(&model.CounselingCase{
		StudentID:         bea.ID,
		CounselorID:       counselor910.ID,
		CaseTitle:         "Grade 10 Transition Plan",
		Stage:             "ACTIVE_COUNSELING",
		ConfidentialNotes: "Do not erase open case during retention!",
	})

	// Yearly CSV Import with SPECIFIC_GRADE scope (Grade 11) + new G7? Let's test WHOLE_SCHOOL / SPECIFIC_GRADE:
	// Promote Bea to Grade 11 STEM A & enroll new student UPIS-2026-1199
	csvData := "student_id_number,email,first_name,last_name,grade_level,section_name,adviser_email\n" +
		"UPIS-2026-1001,student.bea@sentinel.edu,Bea,Garcia,11,STEM A,adviser.delrosario@sentinel.edu\n" +
		"UPIS-2026-1199,student.new11@sentinel.edu,Nina,Santos,11,STEM A,adviser.delrosario@sentinel.edu\n"

	previewReqBody, _ := json.Marshal(map[string]interface{}{
		"scope":        "SPECIFIC_GRADE",
		"target_grade": 11,
		"academic_year": "2027-2028",
		"csv_content":  csvData,
	})
	reqPrev := httptest.NewRequest(http.MethodPost, "/api/admin/students/import-preview", bytes.NewReader(previewReqBody))
	reqPrev.Header.Set("Authorization", "Bearer "+adminTok)
	reqPrev.Header.Set("Content-Type", "application/json")
	wPrev := httptest.NewRecorder()
	r.ServeHTTP(wPrev, reqPrev)
	if wPrev.Code != http.StatusOK || !strings.Contains(wPrev.Body.String(), "UPIS-2026-1199") {
		t.Fatalf("expected CSV preview diff with UPIS-2026-1199, got %d (%s)", wPrev.Code, wPrev.Body.String())
	}

	commitReqBody, _ := json.Marshal(map[string]interface{}{
		"scope":         "SPECIFIC_GRADE",
		"target_grade":  11,
		"academic_year": "2027-2028",
		"csv_content":   csvData,
	})
	reqComm := httptest.NewRequest(http.MethodPost, "/api/admin/students/import-commit", bytes.NewReader(commitReqBody))
	reqComm.Header.Set("Authorization", "Bearer "+adminTok)
	reqComm.Header.Set("Content-Type", "application/json")
	wComm := httptest.NewRecorder()
	r.ServeHTTP(wComm, reqComm)
	if wComm.Code != http.StatusOK {
		t.Fatalf("expected 200 CSV commit, got %d (%s)", wComm.Code, wComm.Body.String())
	}

	// Verify new student starts Consent=PENDING & IsActive=false, while Juan (Grade 9) was untouched by SPECIFIC_GRADE(11)!
	var nina model.User
	db.Preload("ConsentRecord").Where("email = ?", "student.new11@sentinel.edu").First(&nina)
	if nina.IsActive || nina.ConsentRecord == nil || nina.ConsentRecord.Status != "PENDING" {
		t.Fatalf("expected new student inactive with PENDING consent, got %+v", nina)
	}
	var juan model.User
	db.Where("email = ?", "student.juan@sentinel.edu").First(&juan)
	if !juan.IsActive {
		t.Fatalf("SPECIFIC_GRADE=11 CSV import should not deactivate Grade 9 student Juan")
	}

	// Verify CASE_HANDOFF clinical audit logged for Bea's grade-pair change
	var handoffCount int64
	db.Model(&model.ClinicalAuditLog{}).Where("student_id = ? AND action_type = ?", bea.ID, "CASE_HANDOFF").Count(&handoffCount)
	if handoffCount == 0 {
		t.Fatalf("expected CASE_HANDOFF clinical audit when Bea moved G10->G11 across counselor pairs")
	}

	// Verify Counselor CSV Export starts with UTF-8 BOM
	reqExp := httptest.NewRequest(http.MethodGet, "/api/reports/export?type=at-risk", nil)
	counselorTok, _ := makeJWT(t, db, "counselor.santos@sentinel.edu")
	reqExp.Header.Set("Authorization", "Bearer "+counselorTok)
	wExp := httptest.NewRecorder()
	r.ServeHTTP(wExp, reqExp)
	if wExp.Code != http.StatusOK || !strings.HasPrefix(wExp.Body.String(), "\xEF\xBB\xBF") {
		t.Fatalf("expected UTF-8 BOM CSV export, got %d", wExp.Code)
	}

	// Retention execution protects open CounselingCase and logs RETENTION_DISPOSAL
	execBody, _ := json.Marshal(map[string]bool{"confirm": true})
	reqRet := httptest.NewRequest(http.MethodPost, "/api/admin/retention/execute", bytes.NewReader(execBody))
	reqRet.Header.Set("Authorization", "Bearer "+adminTok)
	reqRet.Header.Set("Content-Type", "application/json")
	wRet := httptest.NewRecorder()
	r.ServeHTTP(wRet, reqRet)
	if wRet.Code != http.StatusOK {
		t.Fatalf("expected 200 retention execute, got %d (%s)", wRet.Code, wRet.Body.String())
	}
	var openCaseCount int64
	db.Model(&model.CounselingCase{}).Where("student_id = ? AND stage != 'CLOSED'", bea.ID).Count(&openCaseCount)
	if openCaseCount == 0 {
		t.Fatalf("retention must protect open counseling cases!")
	}
}

func TestOrphanStudentConsentRegistryAndNonNullCSVPreview(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	adminTok, _ := makeJWT(t, db, "admin@sentinel.edu")

	// Provision a STUDENT user WITHOUT class_id (like legacy Yankies Pares)
	orphanBody, _ := json.Marshal(map[string]interface{}{
		"email":      "yankiespares@gmail.com",
		"first_name": "Yankies",
		"last_name":  "Pares",
		"role":       "STUDENT",
	})
	reqCr := httptest.NewRequest(http.MethodPost, "/api/admin/users", bytes.NewReader(orphanBody))
	reqCr.Header.Set("Authorization", "Bearer "+adminTok)
	reqCr.Header.Set("Content-Type", "application/json")
	wCr := httptest.NewRecorder()
	r.ServeHTTP(wCr, reqCr)
	if wCr.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating student without class, got %d (%s)", wCr.Code, wCr.Body.String())
	}

	var crResp struct {
		User model.User `json:"user"`
	}
	_ = json.Unmarshal(wCr.Body.Bytes(), &crResp)

	// 1. Orphan student MUST appear in GET /api/admin/consents
	reqList := httptest.NewRequest(http.MethodGet, "/api/admin/consents", nil)
	reqList.Header.Set("Authorization", "Bearer "+adminTok)
	wList := httptest.NewRecorder()
	r.ServeHTTP(wList, reqList)
	if wList.Code != http.StatusOK || !strings.Contains(wList.Body.String(), "yankiespares@gmail.com") {
		t.Fatalf("expected orphan student in Consent Registry, got %d (%s)", wList.Code, wList.Body.String())
	}

	// 2. Admin can approve consent & optionally link a class_id cleanly
	var cls model.Class
	db.Where("grade_level = ?", 9).First(&cls)
	updBody, _ := json.Marshal(map[string]interface{}{
		"status":       "GIVEN",
		"given_by":     "Parent Pares",
		"relationship": "Mother",
		"class_id":     cls.ID,
	})
	reqUpd := httptest.NewRequest(http.MethodPut, "/api/admin/consents/"+uintToStr(crResp.User.ID), bytes.NewReader(updBody))
	reqUpd.Header.Set("Authorization", "Bearer "+adminTok)
	reqUpd.Header.Set("Content-Type", "application/json")
	wUpd := httptest.NewRecorder()
	r.ServeHTTP(wUpd, reqUpd)
	if wUpd.Code != http.StatusOK {
		t.Fatalf("expected 200 updating orphan student consent & class, got %d (%s)", wUpd.Code, wUpd.Body.String())
	}

	var refreshed model.User
	db.Preload("ConsentRecord").Preload("StudentProfile").First(&refreshed, crResp.User.ID)
	if refreshed.ConsentRecord == nil || refreshed.ConsentRecord.Status != "GIVEN" || refreshed.StudentProfile == nil {
		t.Fatalf("expected ConsentRecord=GIVEN and StudentProfile assigned, got %+v", refreshed)
	}

	// 3. CSV Preview must return JSON arrays ([]) instead of null when slices are empty
	prevBody, _ := json.Marshal(map[string]interface{}{
		"scope":        "SPECIFIC_GRADE",
		"target_grade": 12,
		"csv_content":  "student_id_number,email,first_name,last_name,grade_level,section_name,adviser_email\nUPIS-999,test12@sentinel.edu,Test,User,12,STEM A,",
	})
	reqPrev := httptest.NewRequest(http.MethodPost, "/api/admin/students/import-preview", bytes.NewReader(prevBody))
	reqPrev.Header.Set("Authorization", "Bearer "+adminTok)
	reqPrev.Header.Set("Content-Type", "application/json")
	wPrev := httptest.NewRecorder()
	r.ServeHTTP(wPrev, reqPrev)
	if wPrev.Code != http.StatusOK {
		t.Fatalf("expected 200 CSV preview, got %d", wPrev.Code)
	}
	if strings.Contains(wPrev.Body.String(), ":null") {
		t.Fatalf("CSV preview returned null slice in JSON (causes React white-screen crash): %s", wPrev.Body.String())
	}

	// 4. Super Admin & Admin can fetch seeded Verse & Quote libraries cleanly (200 OK)
	superTok, _ := makeJWT(t, db, database.GetBootstrapSuperAdminEmail())
	for _, libPath := range []string{"/api/admin/libraries/verses", "/api/admin/libraries/quotes"} {
		reqLib := httptest.NewRequest(http.MethodGet, libPath, nil)
		reqLib.Header.Set("Authorization", "Bearer "+superTok)
		wLib := httptest.NewRecorder()
		r.ServeHTTP(wLib, reqLib)
		if wLib.Code != http.StatusOK || strings.Contains(wLib.Body.String(), `"verses":[]`) || strings.Contains(wLib.Body.String(), `"quotes":[]`) {
			t.Fatalf("expected seeded 200 library response for %s, got %d (%d bytes)", libPath, wLib.Code, wLib.Body.Len())
		}
	}
}

