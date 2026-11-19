package database

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"os"
	"sync"
	"time"

	"campus-sentinel/backend/internal/model"
	"github.com/redis/go-redis/v9"
)

var (
	redisClient     *redis.Client
	redisOnce       sync.Once
	redisAvailable  bool
	memCacheMu      sync.RWMutex
	memTicketStore  = make(map[string]memItem)
	ErrTicketNotFound = errors.New("mfa ticket not found or expired")
)

type memItem struct {
	data      MFATicketData
	expiresAt time.Time
}

type MFATicketData struct {
	UserID        uint       `json:"user_id"`
	Email         string     `json:"email"`
	Role          model.Role `json:"role"`
	PendingSecret string     `json:"pending_secret,omitempty"`
	IsNewSetup    bool       `json:"is_new_setup"`
}

func initRedis() {
	redisAddr := os.Getenv("REDIS_ADDR")
	if redisAddr == "" {
		redisAddr = "localhost:6379"
	}

	client := redis.NewClient(&redis.Options{
		Addr:        redisAddr,
		DialTimeout: 200 * time.Millisecond,
		ReadTimeout: 200 * time.Millisecond,
	})

	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()

	if err := client.Ping(ctx).Err(); err != nil {
		log.Printf("[Redis Warning] Redis unavailable at %s (%v). Using in-memory fallback cache.", redisAddr, err)
		redisAvailable = false
	} else {
		log.Printf("[Redis] Successfully connected to Redis at %s", redisAddr)
		redisClient = client
		redisAvailable = true
	}
}

func ensureRedis() {
	redisOnce.Do(initRedis)
}

// SetMFATicket stores temporary MFA ticket data with a given TTL.
func SetMFATicket(ticket string, data MFATicketData, ttl time.Duration) error {
	ensureRedis()

	if redisAvailable && redisClient != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()

		bytes, err := json.Marshal(data)
		if err != nil {
			return err
		}

		err = redisClient.Set(ctx, "mfa_ticket:"+ticket, bytes, ttl).Err()
		if err == nil {
			return nil
		}
		log.Printf("[Redis Error] SetMFATicket failed, falling back to memory: %v", err)
	}

	memCacheMu.Lock()
	defer memCacheMu.Unlock()
	memTicketStore[ticket] = memItem{
		data:      data,
		expiresAt: time.Now().Add(ttl),
	}
	return nil
}

// GetMFATicket retrieves ticket data if it exists and has not expired.
func GetMFATicket(ticket string) (*MFATicketData, error) {
	ensureRedis()

	if redisAvailable && redisClient != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()

		val, err := redisClient.Get(ctx, "mfa_ticket:"+ticket).Result()
		if err == nil {
			var data MFATicketData
			if err := json.Unmarshal([]byte(val), &data); err != nil {
				return nil, err
			}
			return &data, nil
		}
		if errors.Is(err, redis.Nil) {
			return nil, nil
		}
		log.Printf("[Redis Error] GetMFATicket failed, checking in-memory fallback: %v", err)
	}

	memCacheMu.Lock()
	defer memCacheMu.Unlock()

	item, exists := memTicketStore[ticket]
	if !exists {
		return nil, nil
	}

	if time.Now().After(item.expiresAt) {
		delete(memTicketStore, ticket)
		return nil, nil
	}

	return &item.data, nil
}

// DeleteMFATicket deletes a ticket once verified or invalidated.
func DeleteMFATicket(ticket string) error {
	ensureRedis()

	if redisAvailable && redisClient != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()

		_ = redisClient.Del(ctx, "mfa_ticket:"+ticket).Err()
	}

	memCacheMu.Lock()
	defer memCacheMu.Unlock()
	delete(memTicketStore, ticket)
	return nil
}
