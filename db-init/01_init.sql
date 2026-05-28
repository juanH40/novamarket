-- ─────────────────────────────────────────────────────────────────────────────
-- NovaMarket — Schema único (todos los microservicios comparten esta BD)
-- Se usa una sola BD para permitir JOINs entre productos y tiendas.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS usuarios (
    id         SERIAL PRIMARY KEY,
    nombre     VARCHAR(100) NOT NULL,
    email      VARCHAR(150) UNIQUE NOT NULL,
    password   TEXT NOT NULL,
    rol        VARCHAR(20) DEFAULT 'comprador',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tiendas (
    id               SERIAL PRIMARY KEY,
    usuario_id       INTEGER NOT NULL,
    nombre           VARCHAR(100) NOT NULL,
    descripcion      TEXT,
    color_primario   VARCHAR(7)  DEFAULT '#3B82F6',
    color_secundario VARCHAR(7)  DEFAULT '#1E40AF',
    slug             VARCHAR(100) UNIQUE NOT NULL,
    activa           BOOLEAN DEFAULT TRUE,
    created_at       TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categorias (
    id     SERIAL PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL
);

CREATE TABLE IF NOT EXISTS productos (
    id              SERIAL PRIMARY KEY,
    tienda_id       INTEGER REFERENCES tiendas(id),
    nombre          VARCHAR(200) NOT NULL,
    descripcion     TEXT,
    precio          DECIMAL(10,2) NOT NULL,
    precio_original DECIMAL(10,2),
    stock           INTEGER DEFAULT 0,
    imagen_url      TEXT,
    categoria_id    INTEGER REFERENCES categorias(id),
    rating_promedio DECIMAL(3,2) DEFAULT 0,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
    id           SERIAL PRIMARY KEY,
    producto_id  INTEGER REFERENCES productos(id),
    usuario_id   INTEGER REFERENCES usuarios(id),
    calificacion INTEGER CHECK (calificacion BETWEEN 1 AND 5),
    comentario   TEXT,
    created_at   TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ordenes (
    id              SERIAL PRIMARY KEY,
    usuario_id      INTEGER REFERENCES usuarios(id),
    total           DECIMAL(10,2) NOT NULL,
    direccion_envio TEXT,
    estado          VARCHAR(20) DEFAULT 'pendiente',
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orden_items (
    id              SERIAL PRIMARY KEY,
    orden_id        INTEGER REFERENCES ordenes(id),
    producto_id     INTEGER REFERENCES productos(id),
    cantidad        INTEGER NOT NULL,
    precio_unitario DECIMAL(10,2) NOT NULL
);

-- Categorías iniciales
INSERT INTO categorias (nombre) VALUES
    ('Electrónica'),
    ('Ropa'),
    ('Hogar'),
    ('Alimentos'),
    ('Libros'),
    ('Deportes'),
    ('Juguetes'),
    ('Salud y Belleza')
ON CONFLICT DO NOTHING;
