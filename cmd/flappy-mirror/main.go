package main

import (
	"bytes"
	"io"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

const (
	upstreamBaseURL   = "https://logomachine-school.ru"
	localFlappyRoute  = "/__local/flappy.js"
	healthRoute       = "/__mirror/health"
	defaultMirrorPort = "8092"
	defaultMirrorHost = "127.0.0.1"
)

func main() {
	root, err := os.Getwd()
	if err != nil {
		log.Fatal(err)
	}

	port := strings.TrimSpace(os.Getenv("FLAPPY_MIRROR_PORT"))
	if port == "" {
		port = defaultMirrorPort
	}
	host := strings.TrimSpace(os.Getenv("FLAPPY_MIRROR_HOST"))
	if host == "" {
		host = defaultMirrorHost
	}

	upstream, err := url.Parse(upstreamBaseURL)
	if err != nil {
		log.Fatal(err)
	}

	localFlappyPath := filepath.Join(root, "flappy.js")
	proxy := newMirrorProxy(upstream)

	mux := http.NewServeMux()
	mux.HandleFunc(healthRoute, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("ok"))
	})
	mux.HandleFunc(localFlappyRoute, serveFile(localFlappyPath, "text/javascript; charset=utf-8"))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		proxy.ServeHTTP(w, r)
	})

	addr := host + ":" + port
	log.Printf("Flappy mirror is running at http://%s", addr)
	log.Printf("Production page is proxied from %s", upstreamBaseURL)
	log.Printf("Local override: %s -> %s", localFlappyRoute, localFlappyPath)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Fatal(err)
	}
}

func newMirrorProxy(upstream *url.URL) *httputil.ReverseProxy {
	proxy := httputil.NewSingleHostReverseProxy(upstream)
	originalDirector := proxy.Director

	proxy.Director = func(req *http.Request) {
		originalDirector(req)
		req.Host = upstream.Host
		req.Header.Del("Accept-Encoding")
		req.Header.Set("Origin", upstreamBaseURL)

		if referer := req.Header.Get("Referer"); referer != "" {
			if parsedReferer, err := url.Parse(referer); err == nil {
				parsedReferer.Scheme = upstream.Scheme
				parsedReferer.Host = upstream.Host
				req.Header.Set("Referer", parsedReferer.String())
			} else {
				req.Header.Set("Referer", upstreamBaseURL+"/")
			}
		}

		req.Header.Set("X-Forwarded-Host", upstream.Host)
		req.Header.Set("X-Forwarded-Proto", upstream.Scheme)
	}

	proxy.ModifyResponse = func(res *http.Response) error {
		contentType := strings.ToLower(res.Header.Get("Content-Type"))
		if !strings.Contains(contentType, "text/html") {
			return nil
		}

		body, err := io.ReadAll(res.Body)
		if err != nil {
			return err
		}
		_ = res.Body.Close()

		rewritten := rewriteHTML(body)
		res.Body = io.NopCloser(bytes.NewReader(rewritten))
		res.ContentLength = int64(len(rewritten))
		res.Header.Set("Content-Length", strconv.Itoa(len(rewritten)))
		return nil
	}

	return proxy
}

func rewriteHTML(body []byte) []byte {
	html := string(body)

	replacements := map[string]string{
		`https://logomachine-school.ru/wp-content/themes/lm/assets/js/flappy.js`: localFlappyRoute,
		`http://logomachine-school.ru/wp-content/themes/lm/assets/js/flappy.js`:  localFlappyRoute,
		`src="/wp-content/themes/lm/assets/js/flappy.js"`:                        `src="` + localFlappyRoute + `"`,
		`src='/wp-content/themes/lm/assets/js/flappy.js'`:                        `src='` + localFlappyRoute + `'`,
	}

	for from, to := range replacements {
		html = strings.ReplaceAll(html, from, to)
	}

	return []byte(html)
}

func serveFile(path string, contentType string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", contentType)
		http.ServeFile(w, r, path)
	}
}
