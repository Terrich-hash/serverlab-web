package main

import (
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
)

const config = "/root/serverlab/upstream.conf"
const expected = "{\"service\":\"inventory\",\"status\":\"ok\"}\n"
const inventoryAddress = "127.0.0.1:9000"
const gatewayAddress = "127.0.0.1:8080"
const stockPath = "/tmp/serverlab-inventory/stock.json"
const stockGroup = 2001

func target() (string, error) {
	raw, err := os.ReadFile(config)
	if err != nil {
		return "", err
	}
	port := strings.TrimSpace(string(raw))
	if port != "9000" && port != "9001" {
		return "", fmt.Errorf("expected upstream port 9000 or 9001")
	}
	return "127.0.0.1:" + port, nil
}

func inventory(checkStock bool) {
	if checkStock {
		// Run this incident's HTTP service with real unprivileged credentials.
		if err := syscall.Setgroups([]int{}); err != nil {
			log.Fatal(err)
		}
		if err := syscall.Setgid(stockGroup); err != nil {
			log.Fatal(err)
		}
		if err := syscall.Setuid(stockGroup); err != nil {
			log.Fatal(err)
		}
		log.Printf("inventory worker uid=%d gid=%d", os.Geteuid(), os.Getegid())
	}
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/health" && r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		if checkStock {
			stock, err := os.ReadFile(stockPath)
			if err != nil {
				log.Printf("cannot read stock snapshot: %v", err)
				http.Error(w, "503 Inventory Unavailable", http.StatusServiceUnavailable)
				return
			}
			if string(stock) != expected {
				log.Printf("invalid stock snapshot: %s", stockPath)
				http.Error(w, "503 Inventory Unavailable", http.StatusServiceUnavailable)
				return
			}
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, expected)
	})
	log.Printf("inventory listening on %s", inventoryAddress)
	server := &http.Server{Addr: inventoryAddress, Handler: handler, ReadHeaderTimeout: 3 * time.Second}
	log.Fatal(server.ListenAndServe())
}

func writeHeartbeat() error {
	f, err := os.OpenFile("/root/serverlab/spool/heartbeat", os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0600)
	if err != nil {
		return err
	}
	_, writeErr := f.WriteString("ok\n")
	closeErr := f.Close()
	if writeErr != nil {
		return writeErr
	}
	return closeErr
}

func gateway(needsSpool bool) {
	var loaded atomic.Value
	update := func() error {
		address, err := target()
		if err != nil {
			return err
		}
		loaded.Store(address)
		log.Printf("loaded upstream %s", address)
		return nil
	}
	if err := update(); err != nil {
		log.Fatal(err)
	}
	hup := make(chan os.Signal, 1)
	signal.Notify(hup, syscall.SIGHUP)
	go func() {
		for range hup {
			if err := update(); err != nil {
				log.Printf("reload rejected: %v", err)
			}
		}
	}()
	p := &httputil.ReverseProxy{
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(&url.URL{Scheme: "http", Host: loaded.Load().(string)})
		},
		Transport: &http.Transport{
			DialContext:           (&net.Dialer{Timeout: 2 * time.Second}).DialContext,
			ResponseHeaderTimeout: 2 * time.Second,
			DisableKeepAlives:     true,
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			log.Printf("upstream %s failed: %v", loaded.Load(), err)
			http.Error(w, "502 Bad Gateway", http.StatusBadGateway)
		},
	}
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if needsSpool {
			if err := writeHeartbeat(); err != nil {
				log.Printf("cannot write local heartbeat: %v", err)
				http.Error(w, "507 Insufficient Storage", http.StatusInsufficientStorage)
				return
			}
		}
		p.ServeHTTP(w, r)
	})
	log.Fatal((&http.Server{Addr: gatewayAddress, Handler: handler, ReadHeaderTimeout: 3 * time.Second}).ListenAndServe())
}

func failProbe(err error, verify bool) {
	log.Print(err)
	if verify {
		fmt.Fprintln(os.Stderr, "NOT RECOVERED")
	}
	os.Exit(1)
}

func probe(verify bool) {
	client := &http.Client{Timeout: 3 * time.Second}
	res, err := client.Get("http://" + gatewayAddress + "/health")
	if err != nil {
		failProbe(err, verify)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 4096))
	if err != nil {
		failProbe(err, verify)
	}
	fmt.Printf("HTTP %d\n%s", res.StatusCode, body)
	if verify {
		if res.StatusCode != 200 || string(body) != expected {
			fmt.Fprintln(os.Stderr, "NOT RECOVERED")
			os.Exit(1)
		}
		if os.Getenv("SERVERLAB_SCENARIO") == "stock-permissions" {
			if err := checkStockPermissions(); err != nil {
				fmt.Fprintln(os.Stderr, err)
				fmt.Fprintln(os.Stderr, "NOT RECOVERED")
				os.Exit(1)
			}
		}
		fmt.Println("REPAIR VERIFIED")
	}
}

func checkStockPermissions() error {
	fi, err := os.Lstat(stockPath)
	if err != nil {
		return err
	}
	st, ok := fi.Sys().(*syscall.Stat_t)
	if !ok || !fi.Mode().IsRegular() || fi.Mode() != 0640 || st.Uid != 0 || st.Gid != stockGroup {
		return fmt.Errorf("make the stock snapshot readable only by its owner and service group; preserve its ownership")
	}
	return nil
}

func main() {
	if len(os.Args) != 2 {
		log.Fatal("usage: labctl inventory|inventory-stock|gateway|gateway-spool|probe|check")
	}
	switch os.Args[1] {
	case "inventory":
		inventory(false)
	case "inventory-stock":
		inventory(true)
	case "gateway":
		gateway(false)
	case "gateway-spool":
		gateway(true)
	case "probe":
		probe(false)
	case "check":
		probe(true)
	default:
		log.Fatal("unknown operation")
	}
}
