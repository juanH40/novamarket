# Documento Técnico — NovaMarket
## Proyecto Final: Contenedores, Docker Swarm y PySpark

**Asignatura:** Infraestructura y Despliegue de Software  
**Integrantes:** Juan Carlos  
**Repositorio:** https://github.com/juanH40/novamarket  

---

## 1. Descripción General

NovaMarket es un marketplace digital donde múltiples vendedores pueden crear su propia tienda (stand) y publicar productos. Los compradores pueden navegar la plaza, filtrar por categoría y agregar productos al carrito.

El proyecto fue desarrollado originalmente con máquinas virtuales usando Vagrant. En esta entrega fue completamente migrado a contenedores Docker y orquestado con Docker Swarm, incorporando además un componente de procesamiento de datos con PySpark para ETL y análisis de demanda de productos.

---

## 2. Arquitectura

### 2.1 Diagrama de servicios

```
┌─────────────────────────────────────────────────────────────────┐
│                        Docker Swarm                             │
│                                                                 │
│   ┌──────────────────────────────────────────────────────────┐  │
│   │  Overlay Network: novamarket_novamarket-net              │  │
│   │                                                          │  │
│   │   Browser                                                │  │
│   │      │                                                   │  │
│   │      ▼                                                   │  │
│   │  ┌─────────────────────────────────────┐                 │  │
│   │  │  nginx :8080                        │                 │  │
│   │  │  (Reverse proxy + Frontend)         │                 │  │
│   │  └──┬──────────┬──────────┬────────────┘                 │  │
│   │     │          │          │         │                    │  │
│   │     ▼          ▼          ▼         ▼                    │  │
│   │  ┌──────┐  ┌────────┐ ┌──────┐ ┌────────┐               │  │
│   │  │auth  │  │tiendas │ │prods │ │ordenes │               │  │
│   │  │:3001 │  │:3002   │ │:3003 │ │:3004   │               │  │
│   │  └──┬───┘  └───┬────┘ └──┬───┘ └───┬────┘               │  │
│   │     └──────────┴─────────┴─────────┘                    │  │
│   │                         │                                │  │
│   │                         ▼                                │  │
│   │              ┌─────────────────┐                         │  │
│   │              │  PostgreSQL 16  │                         │  │
│   │              │  BD: novamarket │                         │  │
│   │              └────────┬────────┘                         │  │
│   │                       │                                  │  │
│   │              ┌────────┴────────┐                         │  │
│   │              │   ETL PySpark   │ ← (job one-shot)        │  │
│   │              │  Kaggle → BD    │                         │  │
│   │              └─────────────────┘                         │  │
│   └──────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

### 2.2 Servicios y responsabilidades

| Servicio | Imagen base | Puerto | Responsabilidad |
|---|---|---|---|
| nginx | nginx:alpine | 8080 | Serve frontend estático + reverse proxy a los microservicios |
| auth-service | node:20-alpine | 3001 | Registro de usuarios, login, generación y validación de JWT |
| tiendas-service | node:20-alpine | 3002 | CRUD de tiendas (stands): crear, listar, actualizar |
| productos-service | node:20-alpine | 3003 | Catálogo de productos, reseñas, métricas de dashboard y analytics |
| ordenes-service | node:20-alpine | 3004 | Creación de órdenes, historial de compras, carrito |
| postgres | postgres:16-alpine | 5432 | Base de datos relacional única para todos los servicios |
| etl-job | eclipse-temurin:17 | — | Job one-shot: ETL desde Kaggle + análisis de demanda con PySpark |

---

## 3. Flujo de Datos

### 3.1 Flujo de usuario (runtime)

```
Usuario → Nginx (puerto 8080)
         ├── GET /              → Sirve index.html (frontend estático)
         ├── POST /api/auth/*   → auth-service → PostgreSQL (tabla usuarios)
         ├── GET /api/tiendas/  → tiendas-service → PostgreSQL (tabla tiendas)
         ├── GET /api/productos/→ productos-service → PostgreSQL (tablas productos, categorias)
         └── POST /api/ordenes/ → ordenes-service → PostgreSQL (tablas ordenes, orden_items)
```

El frontend es una SPA (Single Page Application) en HTML/CSS/JavaScript vanilla. Usa `fetch()` para llamar a los endpoints con el token JWT en el header `Authorization: Bearer <token>`.

### 3.2 Flujo ETL (inicio del stack)

```
1. etl-job arranca
2. Espera a que PostgreSQL esté disponible (reintentos cada 5 segundos)
3. Verifica si existe el archivo CSV en /data/amazon.csv
   ├── Si existe → lo usa directamente
   └── Si no existe → descarga desde Kaggle usando la API (KAGGLE_USERNAME + KAGGLE_KEY)
4. PySpark lee el CSV
5. Transforma los datos (limpieza de precios, categorías, ratings)
6. Carga 500 productos en PostgreSQL (idempotente)
7. Calcula analytics con PySpark (scores de demanda)
8. Guarda resultados en tabla analytics_productos
9. Job termina (exit 0)
```

### 3.3 Flujo de analytics (dashboard)

```
Usuario (vendedor) → GET /api/productos/analytics/ranking
                   → productos-service consulta analytics_productos
                   → Devuelve: top 10, bottom 10, distribución por categoría
                   → Dashboard renderiza 3 gráficas con Chart.js
```

---

## 4. Componente PySpark

### 4.1 Rol de PySpark en la solución

PySpark se usa en dos fases dentro del job ETL:

**Fase 1 — ETL (Extract, Transform, Load):**
- Lee el CSV del dataset de Amazon Products (Kaggle) con `SparkSession.read.csv()`
- Detecta automáticamente las columnas relevantes (nombre, precio, categoría, rating, imagen)
- Aplica transformaciones distribuidas:
  - `regexp_replace()` para limpiar precios con símbolos de moneda (`₹1,234` → `1234.0`)
  - `cast(FloatType())` para convertir strings a numéricos
  - `when().otherwise()` para normalizar ratings fuera de rango
  - `trim()` para limpiar espacios en strings
  - `limit(500)` para tomar solo los primeros 500 registros

**Fase 2 — Analytics (Análisis de demanda):**
- Lee los productos ya cargados directamente desde PostgreSQL
- Crea un DataFrame con el schema tipado
- Calcula estadísticas por categoría con `groupBy().agg(avg())`
- Hace un `join` entre productos y estadísticas de categoría
- Calcula un **score de demanda** para cada producto:

```
score = (rating_promedio / 5.0) × 0.65 + precio_competitivo × 0.35

Donde precio_competitivo (0.0 – 1.0):
  precio < 70% del promedio de su categoría  → 1.00 (muy competitivo)
  precio < 90% del promedio de su categoría  → 0.80
  precio ≈ promedio de su categoría          → 0.60
  precio > 130% del promedio de su categoría → 0.15 (poco competitivo)
```

- Calcula ventas mensuales estimadas: `score × 200`
- Clasifica tendencia: `alta` (≥0.70), `media` (≥0.45), `baja` (<0.45)
- Asigna ranking global con `Window.orderBy(score.desc())`
- Guarda resultados en tabla `analytics_productos` (TRUNCATE + INSERT)

### 4.2 Configuración de Spark

```python
spark = SparkSession.builder
    .appName("NovaMarket ETL + Analytics")
    .master("local[*]")           # usa todos los cores del contenedor
    .config("spark.sql.shuffle.partitions", "4")  # optimizado para dataset pequeño
    .getOrCreate()
```

Se usa modo `local[*]` porque el job corre en un único contenedor. No se necesita un cluster Spark externo — PySpark corre la JVM internamente y paraleliza usando los cores disponibles.

### 4.3 Dataset utilizado

- **Fuente:** Kaggle — [lokeshparab/amazon-product-dataset](https://www.kaggle.com/datasets/lokeshparab/amazon-product-dataset)
- **Tamaño:** 1,465 filas brutas → 500 productos cargados
- **Columnas usadas:** `product_name`, `category`, `discounted_price`, `actual_price`, `rating`, `img_link`, `about_product`

---

## 5. Configuración de Docker Swarm

### 5.1 Inicialización

```bash
docker swarm init
# Genera un token para agregar workers: docker swarm join --token <token> <ip>:2377
```

En este proyecto se usa un Swarm de un solo nodo (el manager también actúa como worker), lo cual es suficiente para desarrollo y demostración.

### 5.2 Despliegue del stack

```bash
docker stack deploy -c docker-compose.yml novamarket
```

### 5.3 Configuración Swarm en docker-compose.yml

Cada servicio tiene una sección `deploy:` que define su comportamiento en Swarm:

```yaml
deploy:
  replicas: 1                    # número de instancias del servicio
  restart_policy:
    condition: on-failure        # reiniciar solo si falla
    delay: 5s
    max_attempts: 5
```

PostgreSQL tiene además una restricción de placement:
```yaml
placement:
  constraints:
    - node.role == manager       # solo corre en el nodo manager
```

El ETL usa `condition: on-failure` con `max_attempts: 3` — si no puede conectar a la BD en el primer intento, Docker lo reinicia automáticamente hasta que PostgreSQL esté listo.

### 5.4 Red overlay

```yaml
networks:
  novamarket-net:
    driver: overlay              # red que permite comunicación entre nodos Swarm
```

La red overlay permite que los contenedores se comuniquen por nombre de servicio (`auth-service`, `postgres`, etc.) sin importar en qué nodo físico estén corriendo.

### 5.5 Nginx con resolución DNS lazy

Un problema encontrado fue que nginx falla al arrancar si los servicios upstream aún no están registrados en el DNS de Swarm. La solución fue configurar el resolver interno de Docker y usar variables para la resolución:

```nginx
resolver 127.0.0.11 valid=10s ipv6=off;

location /api/auth/ {
    set $upstream auth-service:3001;
    proxy_pass http://$upstream;   # resuelve en cada request, no al inicio
}
```

---

## 6. Base de Datos

### 6.1 Decisión de diseño: base de datos única

Se optó por una **sola base de datos** (`novamarket`) en lugar de una BD por microservicio. Esta decisión se tomó porque el microservicio de productos necesita hacer JOINs con la tabla `tiendas` (para mostrar el nombre y slug de la tienda junto al producto), lo cual no es posible entre bases de datos separadas sin un API intermedio.

Para un entorno de producción a escala, lo correcto sería separar las BDs y usar eventos/mensajería para sincronizar datos entre servicios. Para el alcance de este proyecto la BD única es la solución pragmática correcta.

### 6.2 Schema principal

```
usuarios       → auth-service
tiendas        → tiendas-service
categorias     → productos-service (seed)
productos      → productos-service
reviews        → productos-service
ordenes        → ordenes-service
orden_items    → ordenes-service
analytics_productos → etl-job (PySpark)
```

---

## 7. Frontend

El frontend es una SPA en HTML5 + CSS3 + JavaScript vanilla, sin frameworks. Se sirve como archivo estático desde nginx.

**Páginas:**
- `index.html` — Plaza principal con stands y productos destacados
- `stand.html` — Catálogo de una tienda específica
- `dashboard.html` — Panel del vendedor con métricas y gráficas PySpark
- `login.html` — Autenticación (login + registro)
- `carrito.html` — Carrito de compras y checkout

**Características implementadas:**
- Paginación de 50 productos por página (frontend pagination sobre datos ya cargados)
- Fallback de imágenes: cuando la URL externa falla, muestra emoji 🛍️
- Gráficas de analytics con Chart.js (servido localmente para evitar dependencia de CDN)
- Autenticación JWT almacenada en localStorage

---

## 8. Decisiones Técnicas

| Decisión | Alternativa considerada | Razón de la elección |
|---|---|---|
| BD única para todos los servicios | Una BD por microservicio | Los JOINs entre productos y tiendas hacen inviable la separación para este alcance |
| PySpark en modo `local[*]` | Cluster Spark (master + workers) | El dataset es pequeño (500 productos); un cluster completo sería sobredimensionado |
| `eclipse-temurin:17-jre-jammy` como base del ETL | `python:3.11-slim` con OpenJDK | La imagen python:slim no tiene OpenJDK 17 disponible en el repositorio apt de su versión de Debian |
| Chart.js servido localmente | CDN externo | La red del servidor no tiene acceso externo estable desde el browser; local garantiza disponibilidad |
| Nginx con resolver lazy | Depends_on en Swarm | Swarm no garantiza orden de arranque; el resolver lazy evita que nginx falle si los upstreams no están listos |
| Token clásico de GitHub para push | Fine-grained token | Los fine-grained tokens requieren configuración de permisos por repositorio que es más compleja |

---

## 9. Problemas Encontrados y Soluciones

### 9.1 Incompatibilidad `docker-compose` v1 con Docker Engine 29
**Problema:** `docker-compose` v1.29.2 lanza `KeyError: 'ContainerConfig'` con imágenes creadas por Docker Engine 29.x porque la API eliminó ese campo.  
**Solución:** Instalación de `docker-compose` v2.27.1 descargando el binario directamente desde GitHub Releases.

### 9.2 Volumen PostgreSQL con datos de versión anterior
**Problema:** El volumen `postgres_data` tenía datos inicializados con PostgreSQL 15 y el nuevo contenedor usa PostgreSQL 16 — versiones incompatibles.  
**Solución:** `docker-compose down -v` para eliminar el volumen y que PostgreSQL 16 inicializara la BD desde cero.

### 9.3 Red overlay en conflicto con docker-compose
**Problema:** Al intentar `docker stack deploy` después de haber usado `docker-compose up`, la red `novamarket_novamarket-net` ya existía con driver `bridge` y Swarm no podía crear la overlay con el mismo nombre.  
**Solución:** Bajar docker-compose con `docker-compose down` (que elimina la red bridge) antes de hacer el stack deploy.

### 9.4 `openjdk-17-jre-headless` no disponible en `python:3.11-slim`
**Problema:** La imagen base `python:3.11-slim` (Debian Bookworm) no encontraba el paquete `openjdk-17-jre-headless` en los repositorios apt.  
**Solución:** Cambio de imagen base a `eclipse-temurin:17-jre-jammy` (Ubuntu 22.04 con Java 17 preinstalado) e instalación de Python encima.

### 9.5 ETL duplicaba productos al re-ejecutarse
**Problema:** Cada vez que el job ETL corría, intentaba insertar los 500 productos nuevamente.  
**Solución:** Se agregó una verificación antes de insertar: si la tienda demo ya tiene productos, se omite la carga y solo se actualiza el analytics.

### 9.6 Nginx falla al arrancar en Swarm por DNS no resuelto
**Problema:** Nginx verifica los nombres de upstream al iniciar. Si los otros servicios aún no están registrados en el DNS de la red overlay, nginx falla con `host not found in upstream`.  
**Solución:** Configurar `resolver 127.0.0.11` (DNS interno de Docker) y usar variables en `proxy_pass` para que la resolución sea lazy (en cada request, no al inicio).

### 9.7 Token Kaggle sin permisos de datasets
**Problema:** El API token de Kaggle con formato `KGAT_` retornaba error 403 `Permission 'datasets.get' was denied`.  
**Solución:** Descarga manual del dataset CSV y ubicarlo en `etl/data/amazon.csv`. El ETL detecta automáticamente cualquier CSV en ese directorio.

---

## 10. Instrucciones de Despliegue

### Requisitos previos
- Docker Engine 20.10+
- Docker Compose v2
- 4 GB RAM mínimo
- Dataset `amazon.csv` en `etl/data/` (ver sección 3.2)

### Pasos

```bash
# 1. Clonar
git clone https://github.com/juanH40/novamarket.git
cd novamarket

# 2. Configurar variables
cp .env.example .env
# Editar .env con contraseñas y JWT_SECRET

# 3. Colocar dataset
# Descargar desde kaggle.com/datasets/lokeshparab/amazon-product-dataset
# Copiar amazon.csv a etl/data/

# 4. Desplegar en Swarm
make deploy

# 5. Verificar servicios
make services

# 6. Acceder a la aplicación
# http://localhost:8080
# Dashboard: demo@novamarket.com / demo123
```

---

## 11. Stack Tecnológico

| Capa | Tecnología | Versión |
|---|---|---|
| Frontend | HTML5, CSS3, JavaScript vanilla | — |
| Gráficas | Chart.js | 4.4.0 |
| Backend | Node.js + Express | 20 / 5.x |
| Base de datos | PostgreSQL | 16 |
| ETL / Analytics | Python + PySpark | 3.10 / 3.5.3 |
| JVM (PySpark) | Eclipse Temurin OpenJDK | 17 |
| Reverse proxy | Nginx | Alpine |
| Orquestación | Docker Swarm | Engine 29.x |
| Dataset | Amazon Product Dataset (Kaggle) | — |
