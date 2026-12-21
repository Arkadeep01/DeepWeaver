import sys
from pathlib import Path

# We are adding the repo root (D:\Deep Weaver) to sys.path so importing backend.src.tools works from any working directory.
ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.src.tools import scrape_webpage


# Test script for TOOL 2 - scrape_webpage
def main() -> None:
    url = "https://en.wikipedia.org/wiki/Federated_learning"
    output = scrape_webpage.invoke({"url": url})
    print(output)


if __name__ == "__main__":
    main()