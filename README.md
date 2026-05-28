# 🛍️ NovaMarket

Marketplace digital donde cada vendedor tiene su propio stand único. Arquitectura de microservicios orquestada con **Docker Swarm**, ETL de datos con **PySpark** y analytics de demanda en el dashboard.

---

## Arquitectura

```
Browser
  └── Nginx :8080  (reverse proxy + frontend estático)
        ├── /api/auth/      → auth-service:3001
        ├── /api/tiendas/   → tiendas-service:3002
        ├── /api/productos/ → productos-service:3003
        └── /api/ordenes/   → ordenes-service:3004
                                    ↓
                           PostgreSQL:5432 (BD única: novamarket)
                                    ↑
                          ETL PySpark (job one-shot al iniciar)
```

### Servicios

| Servicio | Tecnología | Descripción |
|---|---|---|
| nginx | Nginx Alpine | Reverse proxy + frontend estático |
| auth-service | Node.js + Express | Registro, login, JWT |
| tiendas-service | Node.js + Express | CRUD de tiendas/stands |
| productos-service | Node.js + Express | Catálogo, reviews, analytics |
| ordenes-service | Node.js + Express | Carrito y órdenes |
| postgres | PostgreSQL 16 | Base de datos única |
| etl-job | Python + PySpark | ETL Kaggle → BD + analytics |

---

## Requisitos

- Docker Engine 20.10+
- Docker Compose v2 (`docker compose`) o v1 (`docker-compose`)
- 4 GB RAM mínimo (PySpark requiere JVM)

---

## Despliegue rápido

### 1. Clonar el repositorio

```bash
git clone https://github.com/JUANh40/novamarket.git
cd novamarket
```

### 2. Configurar variables de entorno

```bash
cp .env.example .env
```

Edita `.env` con tus valores:

```env
POSTGRES_USER=novamarket
POSTGRES_PASSWORD=tu_password_seguro
JWT_SECRET=tu_secreto_jwt_muy_largo

# Opcional: descarga automática del dataset desde Kaggle
KAGGLE_USERNAME=tu_usuario_kaggle
KAGGLE_KEY=tu_api_key_kaggle
```

### 3. Preparar el dataset

**Opción A — Descarga automática** (requiere credenciales Kaggle en `.env`):
El ETL lo descarga solo al iniciar el stack.

**Opción B — Manual** (recomendada):
1. Descarga el dataset: [kaggle.com/datasets/lokeshparab/amazon-product-dataset](https://www.kaggle.com/datasets/lokeshparab/amazon-product-dataset)
2. Coloca `amazon.csv` en `etl/data/`

### 4. Levantar el stack

**Desarrollo (docker-compose):**
```bash
make up
```

**Producción (Docker Swarm):**
```bash
make deploy
```

La aplicación queda disponible en **http://localhost:8080**

---

## ETL y Analytics

El job ETL corre automáticamente al iniciar el stack:

1. **Lee** el dataset CSV con PySpark
2. **Limpia** precios, ratings y categorías
3. **Carga** hasta 500 productos en PostgreSQL
4. **Calcula** scores de demanda por producto:
   - 65% rating del producto
   - 35% competitividad de precio dentro de su categoría
5. **Guarda** rankings en tabla `analytics_productos`

Para re-ejecutar manualmente:
```bash
make etl
```

---

## Credenciales demo

| Campo | Valor |
|---|---|
| Email | `demo@novamarket.com` |
| Password | `demo123` |
| Rol | Vendedor |

---

## Comandos Makefile

```bash
make up            # Levantar con docker-compose (desarrollo)
make stop          # Bajar docker-compose
make deploy        # Build + Swarm init + stack deploy
make redeploy      # Re-desplegar sin bajar el Swarm
make down          # Eliminar stack de Swarm
make services      # Estado de los servicios del stack
make ps            # Estado de las tareas del stack
make logs s=nginx  # Logs de un servicio (ej: nginx, postgres, auth-service)
make etl           # Ejecutar ETL manualmente
make clean         # Eliminar contenedores, volúmenes e imágenes
```

---

## Estructura del proyecto

```
novamarket/
├── services/
│   ├── auth-service/        # Autenticación JWT
│   ├── tiendas-service/     # Gestión de tiendas
│   ├── productos-service/   # Catálogo + analytics
│   └── ordenes-service/     # Órdenes y carrito
├── frontend/                # HTML + CSS + JS vanilla
│   ├── index.html           # Plaza principal
│   ├── stand.html           # Página de tienda
│   ├── dashboard.html       # Panel vendedor + gráficas
│   ├── login.html           # Autenticación
│   └── carrito.html         # Carrito de compras
├── etl/
│   ├── Dockerfile           # Python + Java + PySpark
│   ├── etl_job.py           # Job ETL + analytics
│   └── data/                # Coloca aquí amazon.csv
├── nginx/
│   ├── Dockerfile
│   └── default.conf         # Reverse proxy config
├── db-init/
│   └── 01_init.sql          # Schema completo + seed
├── docker-compose.yml       # Stack definition
├── Makefile                 # Comandos de conveniencia
└── .env.example             # Plantilla de variables
```

---

## Stack tecnológico

- **Frontend:** HTML5, CSS3, JavaScript vanilla, Chart.js
- **Backend:** Node.js 20, Express 5
- **Base de datos:** PostgreSQL 16
- **ETL / Analytics:** Python 3.10, PySpark 3.5, psycopg2
- **Proxy:** Nginx Alpine
- **Orquestación:** Docker Swarm
- **Dataset:** [Amazon Product Dataset — Kaggle](https://www.kaggle.com/datasets/lokeshparab/amazon-product-dataset)
