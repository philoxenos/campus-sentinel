package service

import (
	"fmt"
	"log"
	"net/smtp"
	"os"
	"strings"
	"sync"
	"time"
)

type EmailAlert struct {
	RecipientEmail string    `json:"recipient_email"`
	RecipientRole  string    `json:"recipient_role"`
	Subject        string    `json:"subject"`
	StudentName    string    `json:"student_name"`
	StudentID      string    `json:"student_id"`
	RiskLevel      string    `json:"risk_level"`
	Reason         string    `json:"reason"`
	Timestamp      time.Time `json:"timestamp"`
	DeliveryMode   string    `json:"delivery_mode"` // LIVE_SMTP or SIMULATED
	Error          string    `json:"error,omitempty"`
}

var (
	alertMu      sync.Mutex
	alertHistory []EmailAlert
)

// GetRecentAlerts returns up to the latest 30 dispatched/simulated alerts transparently.
func GetRecentAlerts() []EmailAlert {
	alertMu.Lock()
	defer alertMu.Unlock()
	out := make([]EmailAlert, len(alertHistory))
	copy(out, alertHistory)
	return out
}

func recordAlertHistory(alert EmailAlert) {
	alertMu.Lock()
	defer alertMu.Unlock()
	alertHistory = append([]EmailAlert{alert}, alertHistory...)
	if len(alertHistory) > 30 {
		alertHistory = alertHistory[:30]
	}
}

// SendCriticalAlert sends a real SMTP email when SMTP_HOST and smtpLive are enabled,
// otherwise logs transparently as [SIMULATED] rather than faking delivery (Audit MED-02).
func SendCriticalAlert(alert EmailAlert, smtpLive bool) {
	go func() {
		smtpHost := strings.TrimSpace(os.Getenv("SMTP_HOST"))
		smtpPort := strings.TrimSpace(os.Getenv("SMTP_PORT"))
		smtpUser := strings.TrimSpace(os.Getenv("SMTP_USER"))
		smtpPass := strings.TrimSpace(os.Getenv("SMTP_PASSWORD"))
		smtpFrom := strings.TrimSpace(os.Getenv("SMTP_FROM"))
		if smtpPort == "" {
			smtpPort = "587"
		}
		if smtpFrom == "" {
			smtpFrom = smtpUser
		}

		if smtpLive && smtpHost != "" && smtpUser != "" && smtpPass != "" {
			addr := fmt.Sprintf("%s:%s", smtpHost, smtpPort)
			auth := smtp.PlainAuth("", smtpUser, smtpPass, smtpHost)
			body := fmt.Sprintf(
				"Subject: %s\r\nFrom: %s\r\nTo: %s\r\nContent-Type: text/plain; charset=\"UTF-8\"\r\n\r\n"+
					"Campus Sentinel Early Warning Notification\nTime: %s\nStudent: %s (%s)\nTier: %s\nTriggers: %s\n\nPlease review via the Guidance Counselor Monitoring Console.",
				alert.Subject, smtpFrom, alert.RecipientEmail,
				alert.Timestamp.Format(time.RFC1123), alert.StudentName, alert.StudentID, alert.RiskLevel, alert.Reason,
			)
			if err := smtp.SendMail(addr, auth, smtpFrom, []string{alert.RecipientEmail}, []byte(body)); err != nil {
				alert.DeliveryMode = "SMTP_FAILED"
				alert.Error = err.Error()
				recordAlertHistory(alert)
				log.Printf("[CAMPUS SENTINEL SMTP ERROR] To=%s Err=%v\n", alert.RecipientEmail, err)
				return
			}
			alert.DeliveryMode = "LIVE_SMTP"
			recordAlertHistory(alert)
			log.Printf("[CAMPUS SENTINEL LIVE SMTP SENT] To=%s Student=%s Level=%s\n", alert.RecipientEmail, alert.StudentName, alert.RiskLevel)
			return
		}

		alert.DeliveryMode = "SIMULATED"
		recordAlertHistory(alert)
		log.Printf("[CAMPUS SENTINEL SIMULATED ALERT] To=%s (%s) Student=%s (%s) Tier=%s Reason=%s\n",
			alert.RecipientEmail, alert.RecipientRole, alert.StudentName, alert.StudentID, alert.RiskLevel, alert.Reason)
	}()
}

// NotifyAssignedStaffOnCriticalRisk dispatches alerts to assigned counselors.
func NotifyAssignedStaffOnCriticalRisk(studentName, studentID, riskLevel, reason string, counselorEmails []string, smtpLive bool) {
	for _, email := range counselorEmails {
		SendCriticalAlert(EmailAlert{
			RecipientEmail: email,
			RecipientRole:  "Guidance Counselor",
			Subject:        fmt.Sprintf("Campus Sentinel Early Warning [%s]: %s", riskLevel, studentName),
			StudentName:    studentName,
			StudentID:      studentID,
			RiskLevel:      riskLevel,
			Reason:         reason,
			Timestamp:      time.Now(),
		}, smtpLive)
	}
}
