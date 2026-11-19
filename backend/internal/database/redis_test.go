package database

import (
	"testing"
	"time"

	"campus-sentinel/backend/internal/model"
)

func TestMFATicketStore(t *testing.T) {
	ticket := "test-ticket-uuid-1234"
	data := MFATicketData{
		UserID:        42,
		Email:         "tester@sentinel.edu",
		Role:          model.RoleStudent,
		PendingSecret: "TESTSECRET123",
		IsNewSetup:    true,
	}

	// 1. Set ticket
	err := SetMFATicket(ticket, data, 500*time.Millisecond)
	if err != nil {
		t.Fatalf("SetMFATicket failed: %v", err)
	}

	// 2. Get ticket
	retrieved, err := GetMFATicket(ticket)
	if err != nil {
		t.Fatalf("GetMFATicket failed: %v", err)
	}
	if retrieved == nil {
		t.Fatal("Expected retrieved ticket data to be non-nil")
	}
	if retrieved.Email != data.Email || retrieved.PendingSecret != data.PendingSecret {
		t.Fatalf("Retrieved data mismatch: got %+v, want %+v", retrieved, data)
	}

	// 3. Delete ticket
	err = DeleteMFATicket(ticket)
	if err != nil {
		t.Fatalf("DeleteMFATicket failed: %v", err)
	}

	// 4. Verify gone
	afterDelete, err := GetMFATicket(ticket)
	if err != nil {
		t.Fatalf("GetMFATicket after delete returned unexpected error: %v", err)
	}
	if afterDelete != nil {
		t.Fatalf("Expected nil after delete, got: %+v", afterDelete)
	}
}
