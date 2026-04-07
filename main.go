package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
)

const (
	defaultLevelThresholds = "0,5,10,15,20"
	levelCount             = 5
)

type app struct {
	levelThresholds []int
	topScoreToday   int
	topScoreAllTime int
	telegramBotURL  string
	bonusDays       int
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	levelThresholds := parseLevelThresholds(os.Getenv("GAME_LEVEL_THRESHOLDS"))
	topScoreToday := parseNonNegativeInt(os.Getenv("GAME_TOP_SCORE_TODAY"), 0)
	topScoreAllTime := parseNonNegativeInt(os.Getenv("GAME_TOP_SCORE_ALLTIME"), topScoreToday)
	if topScoreAllTime < topScoreToday {
		topScoreAllTime = topScoreToday
	}
	telegramBotURL := strings.TrimSpace(os.Getenv("GAME_TELEGRAM_BOT_URL"))
	bonusDays := parseNonNegativeInt(os.Getenv("GAME_BONUS_DAYS"), 7)
	if bonusDays == 0 {
		bonusDays = 7
	}

	a := &app{
		levelThresholds: levelThresholds,
		topScoreToday:   topScoreToday,
		topScoreAllTime: topScoreAllTime,
		telegramBotURL:  telegramBotURL,
		bonusDays:       bonusDays,
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/health", healthHandler)
	mux.HandleFunc("/config.js", a.configJSHandler)
	mux.HandleFunc("/", a.indexHandler)
	mux.Handle("/static/", http.StripPrefix("/static/", http.FileServer(http.Dir("./static"))))

	addr := ":" + port
	log.Printf(
		"FlapyLM running at http://localhost%s (levelThresholds=%v topToday=%d topAllTime=%d)",
		addr,
		levelThresholds,
		topScoreToday,
		topScoreAllTime,
	)
	if err := http.ListenAndServe(addr, withCORS(mux)); err != nil {
		log.Fatal(err)
	}
}

func parseLevelThresholds(raw string) []int {
	normalized := strings.TrimSpace(raw)
	if normalized == "" {
		normalized = defaultLevelThresholds
	}

	parts := strings.Split(normalized, ",")
	if len(parts) != levelCount {
		return parseLevelThresholds(defaultLevelThresholds)
	}

	thresholds := make([]int, levelCount)
	for i, part := range parts {
		value, err := strconv.Atoi(strings.TrimSpace(part))
		if err != nil {
			return parseLevelThresholds(defaultLevelThresholds)
		}
		thresholds[i] = value
	}

	if thresholds[0] != 0 {
		return parseLevelThresholds(defaultLevelThresholds)
	}
	for i := 1; i < len(thresholds); i++ {
		if thresholds[i] <= thresholds[i-1] {
			return parseLevelThresholds(defaultLevelThresholds)
		}
	}

	return thresholds
}

func parseNonNegativeInt(raw string, fallback int) int {
	normalized := strings.TrimSpace(raw)
	if normalized == "" {
		return fallback
	}
	value, err := strconv.Atoi(normalized)
	if err != nil || value < 0 {
		return fallback
	}
	return value
}

func (a *app) indexHandler(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	http.ServeFile(w, r, "./static/index.html")
}

func (a *app) configJSHandler(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")

	cfg := map[string]any{
		"levelThresholds": a.levelThresholds,
		"topScoreToday":   a.topScoreToday,
		"topScoreAllTime": a.topScoreAllTime,
		"telegramBotURL":  a.telegramBotURL,
		"bonusDays":       a.bonusDays,
	}
	payload, err := json.Marshal(cfg)
	if err != nil {
		http.Error(w, "failed to build config", http.StatusInternalServerError)
		return
	}

	_, _ = fmt.Fprintf(
		w,
		"window.GAME_CONFIG = Object.freeze(%s);\n",
		string(payload),
	)
}

func healthHandler(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cross-Origin-Resource-Policy", "cross-origin")
		next.ServeHTTP(w, r)
	})
}
