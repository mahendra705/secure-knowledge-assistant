"""Secure Knowledge Assistant package."""

import os
import sys

# PyTorch MPS can crash during CrossEncoder linear ops on some macOS builds.
if sys.platform == "darwin":
    os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
