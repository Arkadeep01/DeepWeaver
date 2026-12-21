from backend.src.agents import build_search_agent, build_reader_agent, writer_chain, critic_chain

def run_research_pipeline(topic : str) -> dict:
  state = {}

  # search agent working
  print("\n" + " ="*50)
  print("STEP 1 - Search Agent is Working ...")
  print(" ="*50)

  search_agent = build_search_agent()
  search_result = search_agent.invoke(
    {
      "messages" : [("user", f"Find recent, reliable and detailed information about: {topic}")]
    }
  )
  state["search_results"] = search_result['messages'][-1].content

  print("\nSearch Result", state['search_results'])



  # reader agent working
  print("\n" + " ="*50)
  print("STEP 2 - Reader Agent is Scraping top resources ...")
  print(" ="*50)

  reader_agent = build_reader_agent()
  reader_response = reader_agent.invoke(
    {
      "messages": [("user",
          f"Based on the following search results about '{topic}', "
          f"pick the most relevant URL and scrape it for deeper content.\n\n"
          f"Search Results:\n{state['search_results'][:800]}"
      )]
    }
  )

  state['scraped_content'] = reader_response['messages'][-1].content

  print("\nScraped Content: \n", state['scraped_content'])



  # Writer chain working
  print("\n" + " ="*50)
  print("STEP 3 - Writer Chain is Drafting the report ...")
  print(" ="*50)

  research_combined = (
    f"SEARCH RESULTS : \n {state['search_results']} \n\n"
    f"DETAILED SCRAPED CONTENT : \n {state['scraped_content']}"
  )
  state['report'] = writer_chain.invoke(
    {
      "topic" : topic,
      "research" : research_combined
    }
  )

  print("\n Final Report\n", state['report'])



  # reader agent working
  print("\n" + " ="*50)
  print("STEP 4 - Critic is reviewing the report ...")
  print(" ="*50)

  state['feedback'] = critic_chain.invoke(
    {
      "report" : state['report']
    }
  )

  print("\n Critic Report\n", state['report'])

  return state



if __name__ == "__main__":
  topic = input("\nEnter a research topic : ")
  run_research_pipeline(topic)