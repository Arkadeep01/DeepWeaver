## Deep Weaver

Deep Weaver is a Multi-Agent Research Assistant, a fully autonomoous AI system that thinks, searches, reads and writes on its own.

Instead of a single AI answering your questions from memory, we are deploying a team of specialized intelligent agents that collaborate together to produce a professional research report on any topic you give them.


### Agents Description

- The Search Agent - It goes out on the live internet and finds the most relevant and recent sources.
- The Reader Agent - It dives deep into those sources, scraping, and extracting meaningful content.
- The Writer Agent - It takes all that gathered intelligence and crafts a well-structured, detailed report.
- The Critic Agent - It reviews the entire report, scores it and gives feedback.


---
Every Single agent is powered by a Large Language Model, connected through LangChain's modern LCEL pipeline, and orchestrated through a shared memory system that makes them work as one unified brain.
---


- For the Search agent the tool we are going to use is the Tavily and for scraping various data from various webpages will be BeautifulSoup.


### Research Pipeline

- The research pipeline begins with a user-provided research topic, which is passed through the specialized agents in a coordinated workflow.
- The Search Agent discovers relevant sources from the live internet using Tavily.
- The Reader Agent extracts and processes meaningful information from the discovered sources using BeautifulSoup.
- The Writer Agent synthesizes the collected information into a comprehensive and structured research report.
- The Critic Agent evaluates the generated report, assigns a quality score and provides constructive feedback.


### Conversational Intelligence

- The system supports continuous research conversations rather than limiting the user to a single research query.
- The conversational memory allows the system to retain relevant information from previous interactions within the same conversation.
- The user can configure the memory window and enable or disable conversational memory according to their research requirements.
- The Scoped Question and Answer system allows users to ask follow-up questions based on a selected research report and its associated evidence.
- The system maintains conversation-level isolation to prevent unrelated research conversations from interfering with one another.


### Conversation Management

- Every research conversation is persistently stored in the database along with its associated messages and research executions.
- The user can create, rename, archive and delete conversations directly from the research workspace.
- Previously generated research reports and conversation histories can be accessed without executing the entire research pipeline again.
- Research reports can be exported in Markdown, Microsoft Word and plain text formats.


### Research Workspace

- The Dashboard - Provides an overview of saved conversations, selected conversation messages, research reports, research executions and backend system health.
- The Research Chat - Allows users to initiate new research queries, interact with generated reports and ask contextual follow-up questions.
- The Knowledge Base - Provides access to available research knowledge and associated source information.
- The Evidence Inspector - Allows users to inspect research evidence, extracted content, citations and the Critic Agent's evaluation.
- The Retrieval Logs - Provides visibility into the available retrieval and research execution information.


### Critic Feedback and Evaluation

- Every generated research report is evaluated by the Critic Agent to provide a quality assessment and constructive feedback.
- The evaluation score is displayed on a scale of 10 with distinct visual indicators.

    - Very Low (Below 5/10) - Red.
    - Moderate (5–7/10) - Yellow.
    - Good (8–9/10) - Sea Blue.
    - Great (10/10) - Green.

- These visual indicators allow users to quickly understand the assessed quality of a generated research report.


### Real-Time Communication

- The frontend communicates with the backend through REST API endpoints.
- Server-Sent Events (SSE) are used to stream supported research execution updates from the backend to the frontend.
- The streaming architecture allows the research workspace to present execution progress without waiting for the entire research process to finish.


### User Interface and Customization

- The frontend provides a unified research workspace for managing conversations, generating research reports and inspecting research evidence.
- The system supports Light, Dark and System appearance modes.
- The user can independently customize the accent color of the research workspace across both Light and Dark themes.
- The interface uses responsive layouts, custom modal dialogs, semantic status indicators and reusable UI components.


### Technology Stack

- Python - The primary programming language used for the backend and multi-agent research pipeline.
- FastAPI - The backend framework responsible for exposing API endpoints and managing frontend communication.
- LangChain - The framework used for integrating Large Language Models with the research agents.
- LCEL - LangChain Expression Language used for constructing and connecting the agent pipelines.
- Tavily - The search tool used for discovering relevant information from the live internet.
- BeautifulSoup - The web scraping library used for extracting meaningful content from webpages.
- Turso - The remote libSQL database used for persistent conversation, message and research execution storage.
- React - The frontend library used for building the interactive research workspace.
- TypeScript - The programming language used for type-safe frontend development.
- Vite - The frontend development server and build tool.
- Tailwind CSS - The utility-first CSS framework used for styling the research workspace.
- Lucide React - The icon library used throughout the frontend interface.
- Uvicorn - The ASGI server used for running the FastAPI backend.


### Deployment Architecture

- The Backend - The FastAPI backend and the multi-agent research pipeline are intended to be deployed on Render using its native Python runtime.
- The Frontend - The React and Vite based research workspace is intended to be deployed on Vercel.
- The Database - Turso provides remote and persistent database storage independently of the frontend and backend deployment environments.


---
Deep Weaver brings together autonomous multi-agent research, live internet search, intelligent content extraction, evidence inspection, report generation, critical evaluation and conversational intelligence into a single unified AI-powered research workspace.
---