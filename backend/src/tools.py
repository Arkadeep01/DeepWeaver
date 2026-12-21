import os
import requests
from bs4 import BeautifulSoup
from tavily import TavilyClient
from langchain.tools import tool
from dotenv import load_dotenv
from pathlib import Path

load_dotenv(Path(__file__).resolve().parents[2] / "backend" / ".env", override=True)

tavily = TavilyClient(api_key=os.getenv("TAVILY_API_KEY"))

# Transforming the web search function into a LangChain tool - TOOL 1
@tool
def web_search(query: str) -> str:
    """
    Search the web for recent and reliable information on a topic . Returns Titles , URLs and snippets.
    """
    results = tavily.search(query=query, max_results=5)
    out = []

    # We are running a loop upon all the results coming from the Tavilly API and appending the title, URL, snippet and content of each result to the output list.
    for r in results['results']:
        out.append(
            f"Title: {r['title']}\nURL: {r['url']}\nSnippet: {r['content'][:300]}\n"
        )
    return "\n---\n".join(out)




# Scrapping the content of a webpage using BeautifulSoup - TOOL 2
@tool
def scrape_webpage(url: str) -> str:
    """
    Scrape the content of a webpage given its URL. Returns the text content of the page.
    """
    try:
        # We are sending a GET request to the URL with a User-Agent header so websites don't block us, and raising an error if the request fails.
        response = requests.get(url, timeout=10, headers={"User-Agent": "Mozilla/5.0"})

        # We are checking the HTTP status code so failed requests jump straight to the except block.
        response.raise_for_status()

        # We are skipping non-HTML responses like PDFs or binaries before parsing.
        content_type = response.headers.get("Content-Type", "").lower()
        if "text/html" not in content_type and "xhtml" not in content_type:
            return f"Unsupported content type ({content_type or 'unknown'}) for URL: {url}"

        # We are parsing the HTML response with BeautifulSoup so we can navigate and clean up the page content.
        soup =BeautifulSoup(response.text, "html.parser")

        # We are running a loop to remove the unnecessary tags from the HTML. 
        for tag in soup({"script", "style", "nav", "footer", "header", "aside", "form", "noscript", "sup", "template", "svg", "canvas", "iframe", "button", "input", "select", "textarea",}):
            tag.decompose()

        # We are returning a clean visible script from the pages and returning the first 3000 characters.
        text = soup.get_text(separator=" ", strip=True)
        if len(text) > 3000:
            text = text[:3000].rsplit(" ", 1)[0] + "..."
        return text
    
    except Exception as e:
      return f"Could not scrape URL: {str(e)}"