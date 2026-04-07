package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
)

type scoreStore struct {
	mu        sync.Mutex
	bestScore int
}

func (s *scoreStore) best() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.bestScore
}

func (s *scoreStore) save(score int) (best int, isTop1 bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if score > s.bestScore {
		s.bestScore = score
		return s.bestScore, true
	}

	return s.bestScore, false
}

func (s *scoreStore) reset() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.bestScore = 0
}

func (s *scoreStore) set(value int) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	if value < 0 {
		value = 0
	}
	s.bestScore = value
	return s.bestScore
}

func main() {
	root, err := os.Getwd()
	if err != nil {
		log.Fatal(err)
	}

	port := strings.TrimSpace(os.Getenv("FLAPPY_PREVIEW_PORT"))
	if port == "" {
		port = "8091"
	}

	store := &scoreStore{}

	mux := http.NewServeMux()
	mux.HandleFunc("/", serveIndex(root))
	mux.HandleFunc("/flappy.js", serveFile(filepath.Join(root, "flappy.js"), "text/javascript; charset=utf-8"))
	mux.HandleFunc("/preview/preview.css", serveFile(filepath.Join(root, "preview", "preview.css"), "text/css; charset=utf-8"))
	mux.HandleFunc("/preview/runtime.js", serveFile(filepath.Join(root, "preview", "runtime.js"), "text/javascript; charset=utf-8"))
	mux.HandleFunc("/wp-json/flappy/v1/best-score", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"best_score": store.best(),
		})
	})
	mux.HandleFunc("/wp-json/flappy/v1/save-score", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		var payload struct {
			Score int `json:"score"`
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		if payload.Score < 0 {
			payload.Score = 0
		}

		best, isTop1 := store.save(payload.Score)
		writeJSON(w, http.StatusOK, map[string]any{
			"best_score": best,
			"is_top1":    isTop1,
		})
	})
	mux.HandleFunc("/__preview/state", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, http.StatusOK, map[string]any{
				"best_score": store.best(),
			})
		case http.MethodPost:
			value, _ := strconv.Atoi(strings.TrimSpace(r.URL.Query().Get("best")))
			writeJSON(w, http.StatusOK, map[string]any{
				"best_score": store.set(value),
			})
		default:
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/__preview/reset", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		store.reset()
		writeJSON(w, http.StatusOK, map[string]any{
			"best_score": 0,
		})
	})
	mux.Handle("/wp-content/themes/lm/assets/img/flappy/", http.StripPrefix(
		"/wp-content/themes/lm/assets/img/flappy/",
		http.FileServer(http.Dir(filepath.Join(root, "preview", "assets", "flappy"))),
	))

	addr := ":" + port
	log.Printf("Flappy preview is running at http://localhost%s", addr)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Fatal(err)
	}
}

func serveIndex(root string) http.HandlerFunc {
	indexPath := filepath.Join(root, "preview", "index.html")
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, indexPath)
	}
}

func serveFile(path string, contentType string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", contentType)
		http.ServeFile(w, r, path)
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
