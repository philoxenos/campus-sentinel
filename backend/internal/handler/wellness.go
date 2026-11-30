package handler

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"campus-sentinel/backend/internal/service"
	"github.com/gin-gonic/gin"
)

// GetDailyWidget serves the universal deterministic daily verse + quote rotation for all roles (PMP 6.4.1 / 6.4.2).
func GetDailyWidget(c *gin.Context) {
	u, _ := getCurrentUser(c)
	today := time.Now().Format("2006-01-02")

	var verses []model.VerseLibrary
	database.DB.Where("is_daily_suitable = ?", true).Order("id asc").Find(&verses)

	var quotes []model.QuoteLibrary
	database.DB.Where("is_daily_suitable = ?", true).Order("id asc").Find(&quotes)

	dayIdx := int(time.Now().UTC().Unix() / 86400)
	var pickedVerse *model.VerseLibrary
	if len(verses) > 0 {
		v := verses[dayIdx%len(verses)]
		pickedVerse = &v
	}
	var pickedQuote *model.QuoteLibrary
	if len(quotes) > 0 {
		q := quotes[dayIdx%len(quotes)]
		pickedQuote = &q
	}

	var existingResp model.DailyWidgetResponse
	responded := database.DB.Where("user_id = ? AND response_date = ?", u.ID, today).First(&existingResp).Error == nil

	c.JSON(http.StatusOK, gin.H{
		"date":              today,
		"already_responded": responded,
		"response_choice":   existingResp.Choice,
		"verse":             pickedVerse,
		"quote":             pickedQuote,
	})
}

func RespondDailyWidget(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		Choice string `json:"choice" binding:"required"` // VERSE, WORD, SKIP
		ItemID uint   `json:"item_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Choice is required"})
		return
	}
	choice := strings.ToUpper(strings.TrimSpace(req.Choice))
	if choice != "VERSE" && choice != "WORD" && choice != "SKIP" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Choice must be VERSE, WORD, or SKIP"})
		return
	}

	today := time.Now().Format("2006-01-02")
	var resp model.DailyWidgetResponse
	if err := database.DB.Where("user_id = ? AND response_date = ?", u.ID, today).First(&resp).Error; err == nil {
		resp.Choice = choice
		resp.ItemID = req.ItemID
		database.DB.Save(&resp)
	} else {
		resp = model.DailyWidgetResponse{
			UserID:       u.ID,
			ResponseDate: today,
			Choice:       choice,
			ItemID:       req.ItemID,
		}
		database.DB.Create(&resp)
	}

	c.JSON(http.StatusOK, gin.H{"response": resp})
}

// GetKudosPosts returns ONLY PUBLIC posts; sender identity is completely stripped (PMP 6.3).
func GetKudosPosts(c *gin.Context) {
	var posts []model.KudosWallPost
	if err := database.DB.Where("visibility = ?", "PUBLIC").Order("created_at desc").Limit(100).Find(&posts).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed loading Kudos Wall"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"posts": posts})
}

// CreateKudosPost validates safety silently: flagged posts become private Vent entries without alarming the student.
func CreateKudosPost(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		RecipientName string `json:"recipient_name" binding:"required"`
		Message       string `json:"message" binding:"required"`
		Category      string `json:"category"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Message) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Recipient and message are required"})
		return
	}
	cat := strings.TrimSpace(req.Category)
	if cat == "" {
		cat = "APPRECIATION"
	}

	analysis := service.AnalyzeContent(req.Message + " " + req.RecipientName)
	convertEnabled := strings.EqualFold(database.GetSetting(database.DB, "convert_flagged_kudos_to_vent", "true"), "true")

	if (analysis.IsRedFlag || analysis.IsBullying) && convertEnabled {
		thread, err := ensureStudentVentThread(u.ID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to process wall post"})
			return
		}
		entry := model.VentEntry{
			ThreadID:         thread.ID,
			SenderID:         u.ID,
			StudentID:        u.ID,
			Content:          fmt.Sprintf("[Wall entry directed to %s]: %s", strings.TrimSpace(req.RecipientName), strings.TrimSpace(req.Message)),
			Flagged:          true,
			MentionsConflict: analysis.MentionsConflict,
			MatchedEmotion:   analysis.MatchedEmotion,
			Source:           "KUDOS_CONVERTED",
		}
		database.DB.Create(&entry)

		post := model.KudosWallPost{
			SenderID:        u.ID,
			RecipientName:   strings.TrimSpace(req.RecipientName),
			Message:         strings.TrimSpace(req.Message),
			Category:        cat,
			Visibility:      "CONVERTED_TO_VENT",
			ConvertedVentID: &entry.ID,
		}
		database.DB.Create(&post)
		_, _ = service.EvaluateStudentRisk(database.DB, u.ID)

		// Reassuring confirmation — silent routing without public shame or warning banner
		c.JSON(http.StatusCreated, gin.H{
			"posted":  true,
			"message": "Thank you for sharing on the wall. Your message has been received.",
		})
		return
	}

	post := model.KudosWallPost{
		SenderID:      u.ID,
		RecipientName: strings.TrimSpace(req.RecipientName),
		Message:       strings.TrimSpace(req.Message),
		Category:      cat,
		Visibility:    "PUBLIC",
	}
	if err := database.DB.Create(&post).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed saving kudos post"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"posted":  true,
		"message": "Kudos shared on the community wall!",
		"post":    post,
	})
}

func GetVentThread(c *gin.Context) {
	u, _ := getCurrentUser(c)
	thread, err := ensureStudentVentThread(u.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed opening private Vent Space"})
		return
	}

	var entries []model.VentEntry
	database.DB.Preload("Sender").Where("thread_id = ?", thread.ID).Order("created_at asc").Find(&entries)

	var comfort gin.H
	if thread.ComfortPreference != "" && thread.ComfortPreference != "NONE" {
		lastEmotion := "GENERAL"
		for i := len(entries) - 1; i >= 0; i-- {
			if entries[i].SenderID == u.ID && entries[i].MatchedEmotion != "" {
				lastEmotion = entries[i].MatchedEmotion
				break
			}
		}
		comfort = resolveComfortItem(thread.ComfortPreference, lastEmotion, 0)
	}

	c.JSON(http.StatusOK, gin.H{
		"thread":       thread,
		"entries":      entries,
		"comfort_item": comfort,
	})
}

func UpdateVentPreference(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		ComfortPreference string `json:"comfort_preference" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Comfort preference required"})
		return
	}
	pref := strings.ToUpper(strings.TrimSpace(req.ComfortPreference))
	switch pref {
	case "NONE", "BIBLE_VERSE", "GENERAL_QUOTE", "MINDFULNESS":
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "Preference must be NONE, BIBLE_VERSE, GENERAL_QUOTE, or MINDFULNESS"})
		return
	}

	thread, err := ensureStudentVentThread(u.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed resolving thread"})
		return
	}
	thread.ComfortPreference = pref
	database.DB.Save(&thread)

	c.JSON(http.StatusOK, gin.H{
		"thread":       thread,
		"comfort_item": resolveComfortItem(pref, "GENERAL", 0),
	})
}

func CreateVentEntry(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		Content string `json:"content" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Content) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vent message content is required"})
		return
	}

	thread, err := ensureStudentVentThread(u.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed resolving Vent thread"})
		return
	}

	analysis := service.AnalyzeContent(req.Content)
	entry := model.VentEntry{
		ThreadID:         thread.ID,
		SenderID:         u.ID,
		StudentID:        u.ID,
		Content:          strings.TrimSpace(req.Content),
		Flagged:          analysis.IsRedFlag || analysis.IsBullying,
		MentionsConflict: analysis.MentionsConflict,
		MatchedEmotion:   analysis.MatchedEmotion,
		Source:           "VENT_DIRECT",
	}
	if err := database.DB.Create(&entry).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed saving journal entry"})
		return
	}

	_, _ = service.EvaluateStudentRisk(database.DB, u.ID)

	comfort := resolveComfortItem(thread.ComfortPreference, analysis.MatchedEmotion, 0)
	c.JSON(http.StatusCreated, gin.H{
		"entry":        entry,
		"comfort_item": comfort,
	})
}

func GetAnotherComfortItem(c *gin.Context) {
	u, _ := getCurrentUser(c)
	pref := strings.ToUpper(strings.TrimSpace(c.Query("preference")))
	if pref == "" {
		thread, _ := ensureStudentVentThread(u.ID)
		pref = thread.ComfortPreference
	}
	emotion := strings.ToUpper(strings.TrimSpace(c.Query("emotion")))
	excludeInt, _ := strconv.Atoi(c.Query("exclude_id"))

	item := resolveComfortItem(pref, emotion, uint(excludeInt))
	c.JSON(http.StatusOK, gin.H{"comfort_item": item})
}

func GetStudentMoods(c *gin.Context) {
	u, _ := getCurrentUser(c)
	enabled := strings.EqualFold(database.GetSetting(database.DB, "enable_student_self_mood", "true"), "true")
	var moods []model.DailyMood
	database.DB.Where("student_id = ?", u.ID).Order("check_date desc").Limit(30).Find(&moods)
	c.JSON(http.StatusOK, gin.H{"enabled": enabled, "moods": moods})
}

func LogStudentMood(c *gin.Context) {
	if !strings.EqualFold(database.GetSetting(database.DB, "enable_student_self_mood", "true"), "true") {
		c.JSON(http.StatusForbidden, gin.H{"error": "Optional student mood check-in is currently disabled by administrator settings"})
		return
	}
	u, _ := getCurrentUser(c)
	var req struct {
		Score     int    `json:"score" binding:"required"`
		Note      string `json:"note"`
		CheckDate string `json:"check_date"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Score < 1 || req.Score > 5 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mood score between 1 and 5 is required"})
		return
	}
	dateStr := strings.TrimSpace(req.CheckDate)
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}

	var mood model.DailyMood
	if err := database.DB.Where("student_id = ? AND check_date = ?", u.ID, dateStr).First(&mood).Error; err == nil {
		mood.Score = req.Score
		mood.Note = strings.TrimSpace(req.Note)
		database.DB.Save(&mood)
	} else {
		mood = model.DailyMood{
			StudentID: u.ID,
			CheckDate: dateStr,
			Score:     req.Score,
			Note:      strings.TrimSpace(req.Note),
		}
		database.DB.Create(&mood)
	}

	_, _ = service.EvaluateStudentRisk(database.DB, u.ID)
	middleware.LogSecurityAudit(c, "STUDENT_SELF_MOOD_LOGGED", "DailyMood", &mood.ID, fmt.Sprintf(`{"score":%d}`, mood.Score))
	c.JSON(http.StatusCreated, gin.H{"mood": mood})
}
