package main

import (
	"log"
	"os"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/handler"
)

func main() {
	log.Println("[System] Starting Campus Sentinel Backend API (Option A PMP Alignment)...")

	database.InitDB()

	r := handler.BuildRouter()

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("[Server] Listening on :%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatalf("[Server Fatal] Failed to start server: %v", err)
	}
}
