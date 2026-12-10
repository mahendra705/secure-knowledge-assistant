"""Application configuration and API key registry."""

import sys
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _running_in_docker() -> bool:
    return Path("/.dockerenv").exists()


def _resolve_data_path(path: str) -> str:
    """Map Docker /app/... paths to the project root when running locally."""
    if path.startswith("/app/") and not _running_in_docker():
        return str(PROJECT_ROOT / path.removeprefix("/app/"))
    candidate = Path(path)
    if not candidate.is_absolute():
        return str((PROJECT_ROOT / candidate).resolve())
    return path


DEFAULT_DOCS_DIR = str(PROJECT_ROOT.parent / "C2 Level _ Assessment " / "sample_docs")
DEFAULT_BASE_DIR = PROJECT_ROOT


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables or .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    llm_provider: Literal["anthropic", "openai", "ollama", "gemini", "mock"] = "anthropic"
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-3-5-sonnet-latest"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    docs_dir: str = DEFAULT_DOCS_DIR
    chroma_dir: str = str(DEFAULT_BASE_DIR / "data" / "chroma")
    audit_log_path: str = str(DEFAULT_BASE_DIR / "logs" / "audit.jsonl")

    chunk_mode: Literal["subsection", "chapter"] = "subsection"
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    reranker_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"
    top_k_retrieve: int = 15
    top_n_rerank: int = 5
    # Use cpu by default — CrossEncoder on MPS can crash on macOS (Apple Silicon).
    torch_device: str = "cpu"
    # CrossEncoder + PyTorch 2.x MPS can SIGABRT on macOS; use vector distances locally.
    rerank_with_cross_encoder: bool = sys.platform != "darwin"

    # Standard uniform responses to prevent existence leaks
    standard_refusal: str = "I don't know."
    standard_not_found: str = "Document or section not found."

    @model_validator(mode="after")
    def normalize_paths(self) -> "Settings":
        self.docs_dir = _resolve_data_path(self.docs_dir)
        self.chroma_dir = _resolve_data_path(self.chroma_dir)
        self.audit_log_path = _resolve_data_path(self.audit_log_path)
        return self


# Server-side API key registry: key -> {team, active}
# Never trust team identity from user prompts or request payloads.
API_KEYS: dict[str, dict[str, object]] = {
    "hr_key": {"team": "hr", "active": True},
    "finance_key": {"team": "finance", "active": True},
    "general_key": {"team": "general", "active": True},
    "revoked_key": {"team": "hr", "active": False},
}


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
