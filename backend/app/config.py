"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


class Settings:
    """Runtime settings supporting seamless switching between Local Demo Mode and AWS."""

    def __init__(self) -> None:
        self.app_name: str = os.getenv("APP_NAME", "KambalConnect API")
        self.app_version: str = os.getenv("APP_VERSION", "1.0.0")

        # When true, uses local JSON file storage + smart deterministic fallback AI parser.
        # On AWS Lambda, template.yaml sets USE_MOCK_AWS=false.
        self.use_mock_aws: bool = _as_bool(os.getenv("USE_MOCK_AWS"), default=True)

        # AWS settings
        self.aws_region: str = os.getenv("AWS_REGION", os.getenv("AWS_DEFAULT_REGION", "ap-south-1"))
        self.bedrock_region: str = os.getenv("BEDROCK_REGION", self.aws_region)
        # Amazon Nova Lite / Micro or Anthropic Claude Haiku cross-region / regional model IDs
        self.bedrock_model_id: str = os.getenv(
            "BEDROCK_MODEL_ID", "apac.amazon.nova-lite-v1:0"
        )

        # DynamoDB table names
        self.needs_table: str = os.getenv("NEEDS_TABLE", "kambalconnect-needs")
        self.shelters_table: str = os.getenv("SHELTERS_TABLE", "kambalconnect-shelters")
        self.pledges_table: str = os.getenv("PLEDGES_TABLE", "kambalconnect-pledges")

        # Local JSON persistence path (used when USE_MOCK_AWS=true)
        default_data_path = Path(__file__).resolve().parent.parent / "data" / "local_store.json"
        self.local_store_path: str = os.getenv("LOCAL_STORE_PATH", str(default_data_path))

        # CORS
        raw_origins = os.getenv("CORS_ORIGINS", "*")
        self.cors_origins: list[str] = [
            origin.strip() for origin in raw_origins.split(",") if origin.strip()
        ] or ["*"]

        # Optional static frontend mount (convenient for single-command local launch)
        self.serve_frontend: bool = _as_bool(os.getenv("SERVE_FRONTEND"), default=True)

    @property
    def storage_backend(self) -> str:
        return "local-json" if self.use_mock_aws else "amazon-dynamodb"

    @property
    def ai_backend(self) -> str:
        return "local-fallback" if self.use_mock_aws else "amazon-bedrock"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
