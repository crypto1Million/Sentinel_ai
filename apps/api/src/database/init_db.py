from database.connection import engine
from models.base import Base

# Import mapped classes so SQLAlchemy registers their tables before create_all.
from database.canonical_state import CanonicalStateRevision  # noqa: F401
from models.state_history import StateSnapshot  # noqa: F401


def init_database() -> None:
    Base.metadata.create_all(bind=engine)
