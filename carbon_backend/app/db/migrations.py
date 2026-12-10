"""Brings the database schema up to date when the API starts, so `uvicorn` is the only command needed."""
import logging

from alembic import command
from alembic.config import Config

from app.core.config import BACKEND_DIR

logger = logging.getLogger(__name__)


def upgrade_to_head() -> None:
    # Built in code instead of from alembic.ini, so Alembic does not replace uvicorn's logging setup.
    # alembic/env.py takes the database URL from the app settings (.env).
    config = Config()
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    logger.info("Applying database migrations (alembic upgrade head)")
    command.upgrade(config, "head")
