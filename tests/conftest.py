import sys
from pathlib import Path

# Add all package sources to sys.path for imports to work in tests
workspace_root = Path(__file__).parent.parent
packages_dir = workspace_root / "packages"

for package_dir in packages_dir.glob("*/src"):
    if package_dir.exists():
        sys.path.insert(0, str(package_dir))
