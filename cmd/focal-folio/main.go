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

	if *showVersion {
		fmt.Printf("Focal Folio %s\n", version)
		return
	}
	if *port < 1 || *port > 65535 {
		log.Fatal("port must be between 1 and 65535")
	}

	webRoot, err := findWebRoot()
	if err != nil {
		log.Fatal(err)
	}
	mime.AddExtensionType(".webmanifest", "application/manifest+json")

	address := net.JoinHostPort("127.0.0.1", strconv.Itoa(*port))
	url := "http://" + address + "/app/"
	if existingFocalFolio(url) {
		fmt.Printf("Focal Folio is already running at %s\n", url)
		if err := openBrowser(url); err != nil {
			fmt.Printf("Open this address in your browser: %s\n", url)
		}
		return
	}

	listener, err := net.Listen("tcp", address)
	if err != nil {
		log.Fatalf("could not start Focal Folio on %s: %v\nIf that port is in use, try: focal-folio --port 4174", address, err)
	}

	server := &http.Server{
		Addr:              address,
		Handler:           withSecurityHeaders(http.FileServer(http.Dir(webRoot))),
		ReadHeaderTimeout: 5 * time.Second,
	}
	serveResult := make(chan error, 1)
	go func() {
		serveResult <- server.Serve(listener)
	}()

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
