STACK   = novamarket
# Usa 'docker compose' (plugin v2) si está disponible, si no 'docker-compose'
COMPOSE := $(shell docker compose version > /dev/null 2>&1 && echo "docker compose" || echo "docker-compose")

# ─── Build ────────────────────────────────────────────────────────────────────
.PHONY: build
build:
	$(COMPOSE) build

# ─── Docker Compose (desarrollo local) ───────────────────────────────────────
.PHONY: up
up: build
	$(COMPOSE) up -d

.PHONY: stop
stop:
	$(COMPOSE) down

.PHONY: restart
restart: stop up

# ─── Docker Swarm (producción / orquestado) ───────────────────────────────────
.PHONY: swarm-init
swarm-init:
	docker swarm init 2>/dev/null || echo "Ya en modo Swarm."

.PHONY: deploy
deploy: build swarm-init
	docker stack deploy -c docker-compose.yml $(STACK)

.PHONY: redeploy
redeploy: build
	docker stack deploy -c docker-compose.yml $(STACK)

.PHONY: down
down:
	docker stack rm $(STACK)

# ─── Observabilidad ───────────────────────────────────────────────────────────
.PHONY: ps
ps:
	docker stack ps $(STACK) --no-trunc

.PHONY: services
services:
	docker stack services $(STACK)

# Uso: make logs s=auth-service
.PHONY: logs
logs:
	docker service logs $(STACK)_$(s) --follow --tail 100

# ─── ETL manual ───────────────────────────────────────────────────────────────
.PHONY: etl
etl:
	$(COMPOSE) run --rm etl-job

# ─── Limpieza ─────────────────────────────────────────────────────────────────
.PHONY: clean
clean:
	$(COMPOSE) down -v --remove-orphans
	docker image rm -f \
	    novamarket/nginx \
	    novamarket/auth-service \
	    novamarket/tiendas-service \
	    novamarket/productos-service \
	    novamarket/ordenes-service \
	    novamarket/etl 2>/dev/null || true

.PHONY: help
help:
	@echo ""
	@echo "  NovaMarket — comandos disponibles"
	@echo "  ──────────────────────────────────"
	@echo "  make build       Construir todas las imágenes"
	@echo "  make up          Levantar con docker compose (desarrollo)"
	@echo "  make stop        Bajar docker compose"
	@echo "  make deploy      Build + Swarm init + stack deploy"
	@echo "  make redeploy    Re-deploy sin reiniciar el Swarm"
	@echo "  make down        Eliminar stack de Swarm"
	@echo "  make ps          Estado de las tareas del stack"
	@echo "  make services    Estado de los servicios del stack"
	@echo "  make logs s=<svc> Logs de un servicio  (ej: make logs s=nginx)"
	@echo "  make etl         Ejecutar ETL manualmente"
	@echo "  make clean       Eliminar contenedores, volúmenes e imágenes"
	@echo ""
