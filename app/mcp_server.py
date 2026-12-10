"""Backward-compatible MCP entry (`python -m app.mcp_server`)."""

from app.mcp.server import run_stdio_server

if __name__ == "__main__":
    run_stdio_server()