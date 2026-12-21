import sys
from pathlib import Path

# We are adding the repo root (D:\Deep Weaver) to sys.path so importing backend.src.tools works from any working directory.
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))


from backend.src.tools import web_search

def main() -> None:
    query = "What are the recent news on war?"
    output = web_search.invoke(query)
    print(output)


if __name__ == "__main__":
    main()