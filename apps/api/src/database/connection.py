from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.engine import URL

from config.settings import get_settings

settings = get_settings()

database_url = URL.create(
    drivername="postgresql+psycopg",
    username=settings.POSTGRES_USER,
    password=settings.POSTGRES_PASSWORD,
    host=settings.POSTGRES_HOST,
    port=settings.POSTGRES_PORT,
    database=settings.POSTGRES_DB,
)

# Keep this module limited to engine construction. SessionLocal belongs
# in database/session.py; importing it here creates a circular import.
engine = create_engine(
    database_url,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
)
