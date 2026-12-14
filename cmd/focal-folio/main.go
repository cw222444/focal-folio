package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

var version = "dev"

func main() {
	showVersion := flag.Bool("version", false, "print the installed version")
	port := flag.Int("port", 4173, "local dashboard port")
	flag.Parse()
	portWasExplicit := false
	flag.Visit(func(f *flag.Flag) {
		if f.Name == "port" {
			portWasExplicit = true
		}
	})

	if *showVersion {
		fmt.Printf("Focal Folio %s\n", version)
		return
	}
	if *port < 1 || *port > 65535 {
		log.Fatal("port must be between 1 and 65535")
	}
	requestedPort := *port
	usingAlternatePort := false

	webRoot, err := findWebRoot()
	if err != nil {
		log.Fatal(err)
	}
	mime.AddExtensionType(".webmanifest", "application/manifest+json")

	address := net.JoinHostPort("127.0.0.1", strconv.Itoa(*port))
	rootURL := "http://" + address + "/"
	url := rootURL + "app/"
	if existingFocalFolio(rootURL) {
		fmt.Printf("Focal Folio is already running at %s\n", url)
		if err := openBrowser(url); err != nil {
			fmt.Printf("Open this address in your browser: %s\n", url)
		}
		return
	}

	listener, err := net.Listen("tcp", address)
	if err != nil && !portWasExplicit {
		lastPort := min(requestedPort+20, 65535)
		for candidate := requestedPort + 1; candidate <= lastPort; candidate++ {
			candidateAddress := net.JoinHostPort("127.0.0.1", strconv.Itoa(candidate))
			candidateRootURL := "http://" + candidateAddress + "/"
			candidateURL := candidateRootURL + "app/"
			listener, err = net.Listen("tcp", candidateAddress)
			if err == nil {
				address, rootURL, url, *port = candidateAddress, candidateRootURL, candidateURL, candidate
				usingAlternatePort = true
				break
			}
			if existingFocalFolio(candidateRootURL) {
				warnAlternatePort(requestedPort, candidate, candidateURL)
				fmt.Printf("Focal Folio is already running at %s\n", candidateURL)
				if openErr := openBrowser(candidateURL); openErr != nil {
					fmt.Printf("Open this address in your browser: %s\n", candidateURL)
				}
				return
			}
		}
	}
	if err != nil {
		log.Fatalf("could not start Focal Folio on %s: %v\nIf that port is in use, try: focal-folio --port 4174", address, err)
	}

	server := &http.Server{
		Addr:              address,
		Handler:           studioHandler(webRoot),
		ReadHeaderTimeout: 5 * time.Second,
	}
	serveResult := make(chan error, 1)
	go func() {
		serveResult <- server.Serve(listener)
	}()

	if usingAlternatePort {
		warnAlternatePort(requestedPort, *port, url)
	}
	fmt.Printf("Focal Folio is ready at %s\nPress Ctrl+C to stop the local server.\n", url)
	if err := openBrowser(url); err != nil {
		fmt.Printf("Open this address in your browser: %s\n", url)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	select {
	case err := <-serveResult:
		if err != nil && err != http.ErrServerClosed {
			log.Fatal(err)
		}
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdown)
	}
}

func warnAlternatePort(originalPort, alternatePort int, alternateURL string) {
	originalURL := fmt.Sprintf("http://127.0.0.1:%d/app/", originalPort)
	fmt.Printf("Warning: port %d is busy, so Focal Folio will open on port %d.\n", originalPort, alternatePort)
	fmt.Printf("Each port has a separate workspace. Saved studies at %s remain in this browser profile.\n", originalURL)
	fmt.Printf("To return to them, free port %d and run focal-folio again.\n", originalPort)
	fmt.Printf("Opening the separate workspace at %s\n", alternateURL)
}

func findWebRoot() (string, error) {
	var candidates []string
	if override := os.Getenv("FOCAL_FOLIO_WEB"); override != "" {
		candidates = append(candidates, override)
	}
	if workingDir, err := os.Getwd(); err == nil {
		candidates = append(candidates, filepath.Join(workingDir, "web"), workingDir)
	}
	if executable, err := os.Executable(); err == nil {
		executableDir := filepath.Dir(executable)
		candidates = append(candidates, filepath.Join(executableDir, "web"), filepath.Join(filepath.Dir(executableDir), "web"))
	}

	seen := make(map[string]bool)
	for _, candidate := range candidates {
		absolute, err := filepath.Abs(candidate)
		if err != nil || seen[absolute] {
			continue
		}
		seen[absolute] = true
		if fileExists(filepath.Join(absolute, "app", "index.html")) && fileExists(filepath.Join(absolute, "assets", "app.js")) {
			return absolute, nil
		}
	}
	return "", fmt.Errorf("could not find the bundled Focal Folio dashboard files")
}

func fileExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

// studioHandler exposes only the dashboard and the assets it needs. The
// repository's separate product website is never served by the local app.
func studioHandler(webRoot string) http.Handler {
	assets := map[string]string{
		"app.css":         filepath.Join(webRoot, "assets", "app.css"),
		"analysis.js":     filepath.Join(webRoot, "assets", "analysis.js"),
		"storage.js":      filepath.Join(webRoot, "assets", "storage.js"),
		"app.js":          filepath.Join(webRoot, "assets", "app.js"),
		"register-sw.js":  filepath.Join(webRoot, "assets", "register-sw.js"),
		"mark.svg":        filepath.Join(webRoot, "assets", "mark.svg"),
		"sample-coast.jpg": filepath.Join(webRoot, "assets", "sample-coast.jpg"),
	}
	return withSecurityHeaders(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		switch r.URL.Path {
		case "/", "/index.html", "/app", "/app/", "/app/index.html":
			http.ServeFile(w, r, filepath.Join(webRoot, "app", "index.html"))
		case "/manifest.webmanifest":
			http.ServeFile(w, r, filepath.Join(webRoot, "manifest.webmanifest"))
		case "/service-worker.js":
			http.ServeFile(w, r, filepath.Join(webRoot, "service-worker.js"))
		default:
			if strings.HasPrefix(r.URL.Path, "/assets/") {
				name := strings.TrimPrefix(r.URL.Path, "/assets/")
				if file, ok := assets[name]; ok {
					http.ServeFile(w, r, file)
					return
				}
			}
			http.NotFound(w, r)
		}
	}))
}

func existingFocalFolio(url string) bool {
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return false
	}
	client := &http.Client{
		Transport: &http.Transport{Proxy: nil},
		Timeout:   500 * time.Millisecond,
	}
	response, err := client.Do(request)
	if err != nil {
		return false
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return false
	}
	body, _ := io.ReadAll(io.LimitReader(response.Body, 16*1024))
	return strings.Contains(string(body), "<title>Focal Folio Studio</title>")
}

func withSecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; manifest-src 'self'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		next.ServeHTTP(w, r)
	})
}

func openBrowser(url string) error {
	var command *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		command = exec.Command("open", url)
	case "windows":
		command = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
	default:
		if path, err := exec.LookPath("xdg-open"); err == nil {
			command = exec.Command(path, url)
		} else if path, err := exec.LookPath("gio"); err == nil {
			command = exec.Command(path, "open", url)
		} else {
			return fmt.Errorf("no browser opener was found")
		}
	}
	command.Stdout = io.Discard
	command.Stderr = io.Discard
	if err := command.Start(); err != nil {
		return err
	}
	go func() { _ = command.Wait() }()
	return nil
}
