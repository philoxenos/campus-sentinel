package service

import (
	"errors"
	"regexp"
	"strings"
)

type ContentAnalysis struct {
	IsRedFlag        bool
	IsBullying       bool
	MentionsConflict bool
	MatchedEmotion   string // ANGER, SADNESS, ANXIETY, LONELINESS, HOPELESSNESS, GENERAL
}

var redFlagWords = []string{
	// Severe violence / self-harm / weapon keywords (English & Tagalog)
	"suicide", "kill myself", "end my life", "self-harm", "self harm", "cut myself",
	"want to die", "hang myself", "overdose", "shoot", "gun", "firearm", "knife",
	"bomb", "stab", "murder", "patayin", "magpakamatay", "laslas", "baril", "barilin",
	"bomba", "saksak", "saksakin", "ayoko na mabuhay",
}

var bullyingWords = []string{
	"kill", "hurt", "die", "hate", "punch", "assault", "fight", "idiot", "moron",
	"stupid", "loser", "ugly", "bitch", "bastard", "fuck", "shit", "damn", "crap",
	"threat", "bully", "patay", "sapak", "bugbog", "bugbugin", "gago", "tanga",
	"bobo", "inutil", "ulol", "puta", "putangina", "tangina", "pakyu", "leche",
	"tarantado", "hayop", "punyeta", "kupal", "pokpok", "buwisit",
}

var conflictIndicators = []string{
	"punch", "hit", "cornered", "threaten", "threat", "fight", "sapak", "bugbog",
	"harass", "bully", "idiot", "loser", "gago", "bobo", "tanga", "hate", "enemy",
	"revenge", "attack", "galit",
}

var emotionKeywords = []struct {
	category string
	words    []string
}{
	{"HOPELESSNESS", []string{"hopeless", "give up", "giving up", "pointless", "no future", "can't go on", "worthless", "trapped", "pagod na sa buhay", "wala nang pag-asa"}},
	{"ANXIETY", []string{"anxious", "anxiety", "panic", "panicking", "nervous", "terrified", "scared", "fear", "overwhelmed", "stressed", "kabado", "natatakot", "can't breathe", "worried"}},
	{"LONELINESS", []string{"lonely", "alone", "nobody", "no one", "left out", "isolated", "invisible", "abandoned", "mag-isa", "walang kaibigan"}},
	{"SADNESS", []string{"sad", "cry", "crying", "tears", "heartbroken", "grief", "depressed", "miserable", "hurt", "malungkot", "umiiyak", "broken"}},
	{"ANGER", []string{"angry", "furious", "mad", "frustrated", "hate", "annoyed", "unfair", "rage", "galit", "nakakainis", "badtrip"}},
}

// AnalyzeContent performs rule-based keyword classification for safety moderation and Comfort Message matching (no ML).
func AnalyzeContent(text string) ContentAnalysis {
	normalized := strings.ToLower(text)
	reg := regexp.MustCompile(`[^a-zA-Z0-9\s-]`)
	cleaned := reg.ReplaceAllString(normalized, " ")
	tokens := strings.Fields(cleaned)

	tokenMap := make(map[string]bool, len(tokens))
	for _, t := range tokens {
		tokenMap[t] = true
	}

	res := ContentAnalysis{MatchedEmotion: "GENERAL"}

	for _, kw := range redFlagWords {
		if strings.Contains(kw, " ") {
			if strings.Contains(normalized, kw) {
				res.IsRedFlag = true
				res.MentionsConflict = true
				break
			}
		} else if tokenMap[kw] || (len(kw) > 4 && strings.Contains(normalized, kw)) {
			res.IsRedFlag = true
			res.MentionsConflict = true
			break
		}
	}

	for _, w := range bullyingWords {
		if tokenMap[w] || (len(w) > 4 && strings.Contains(normalized, w)) {
			res.IsBullying = true
			res.MentionsConflict = true
			break
		}
	}

	if !res.MentionsConflict {
		for _, c := range conflictIndicators {
			if tokenMap[c] || (len(c) > 4 && strings.Contains(normalized, c)) {
				res.MentionsConflict = true
				break
			}
		}
	}

	for _, group := range emotionKeywords {
		matched := false
		for _, w := range group.words {
			if strings.Contains(w, " ") {
				if strings.Contains(normalized, w) {
					matched = true
					break
				}
			} else if tokenMap[w] || strings.Contains(normalized, w) {
				matched = true
				break
			}
		}
		if matched {
			res.MatchedEmotion = group.category
			break
		}
	}

	return res
}

// CheckHarmfulContent returns an error if red-flag or bullying content is present.
func CheckHarmfulContent(text string) error {
	analysis := AnalyzeContent(text)
	if analysis.IsRedFlag || analysis.IsBullying {
		return errors.New("harmful or prohibited language detected")
	}
	return nil
}
