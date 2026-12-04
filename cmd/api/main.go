// @title           CashFlow Manager API
// @version         1.0
// @description     API para gestão de fluxo de caixa com relatórios de saldo líquido e faturamento esperado.
// @host            localhost:8080
// @BasePath        /
package main

import (
	"log"
	"net/http"
	"net/url"
	"os"

	"cashflow-manager/internal/database"
	"cashflow-manager/internal/handler"
	"cashflow-manager/internal/middleware"
	"cashflow-manager/internal/repository"
	"cashflow-manager/internal/service"

	"github.com/go-chi/chi/v5"
)

func main() {
	dsn := os.Getenv("DATABASE_DSN")
	if dsn == "" {
		log.Fatal("DATABASE_DSN must be set")
	}

	db, err := database.NewDatabase(dsn)
	if err != nil {
		log.Fatal(err)
	}

	configuracaoRepository := repository.NewConfiguracaoRepository(db)
	lancamentoRepository := repository.NewLancamentoRepository(db)

	configuracaoService := service.NewConfiguracaoService(configuracaoRepository)
	lancamentoService := service.NewLancamentoService(lancamentoRepository)
	relatorioService := service.NewRelatorioService(lancamentoRepository, configuracaoRepository)

	configuracaoHandler := handler.NewConfiguracaoHandler(configuracaoService)
	lancamentoHandler := handler.NewLancamentoHandler(lancamentoService)
	relatorioHandler := handler.NewRelatorioHandler(relatorioService)

	router := chi.NewRouter()
	router.Use(
		localDevelopmentCORS,
		middleware.RequestLogger,
		middleware.Recoverer,
		middleware.ValidateJSON,
	)

	configuracaoHandler.Registrar(router)
	lancamentoHandler.Registrar(router)
	relatorioHandler.Registrar(router)

	// O ponto de entrada fica na raiz do projeto; assets e páginas ficam em web/.
	webDir := os.Getenv("WEB_DIR")
	if webDir == "" {
		webDir = "web"
	}
	router.Get("/", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "index.html")
	})
	router.Handle("/web/*", http.StripPrefix("/web", http.FileServer(http.Dir(webDir))))
	router.Handle("/*", http.FileServer(http.Dir(webDir)))

	addr := os.Getenv("HTTP_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	log.Fatal(http.ListenAndServe(addr, router))
}

func localDevelopmentCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			parsed, err := url.Parse(origin)
			host := ""
			if err == nil {
				host = parsed.Hostname()
			}
			if host == "localhost" || host == "127.0.0.1" || host == "::1" {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Add("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Accept, Content-Type")
			}
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
