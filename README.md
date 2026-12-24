<div align="center">

# Deep Weaver

### Research deeper. Connect evidence. Build understanding.

**An autonomous multi-agent AI research assistant with live web search, evidence-driven reports and contextual conversations.**

![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![LangChain](https://img.shields.io/badge/LangChain-1C3C3C?style=for-the-badge&logo=langchain&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Turso](https://img.shields.io/badge/Turso-4FF8D2?style=for-the-badge&logo=turso&logoColor=black)

[Overview](#overview) · [Architecture](#architecture) · [Features](#features) · [Getting Started](#getting-started) · [Deployment](#deployment) · [Documentation](#documentation)

</div>

---

## Overview

Deep Weaver is a multi-agent research assistant designed to think, search, read and write through a coordinated AI workflow. Instead of relying on a single model to answer from memory, it brings together specialized agents to discover current information, extract meaningful evidence, synthesize structured reports and critically evaluate their quality.

The research workspace extends this pipeline with persistent conversations, configurable memory, report-scoped question answering, evidence inspection and real-time execution updates.

## Architecture

<div align="center">
  <img src="docs/diagram/Concept%20Diagram.png" alt="Deep Weaver multi-agent research concept diagram" width="900" />
</div>

### Meet the agents

| Agent | Responsibility | Technology |
| :--- | :--- | :--- |
| Search Agent | Discover relevant and recent web sources | Tavily + LLM |
| Reader Agent | Retrieve webpages and extract meaningful content | BeautifulSoup + LLM |
| Writer Agent | Synthesize collected intelligence into a structured report | LLM |
| Critic Agent | Review the report, assign a quality score and provide feedback | LLM |

Each agent is powered by a large language model and connected through LangChain Expression Language (LCEL), with shared research context coordinating the workflow.

```mermaid
flowchart LR
    U[Research topic] --> S[Search Agent]
    S --> R[Reader Agent]
    R --> W[Writer Agent]
    W --> C[Critic Agent]
    C --> O[Report and feedback]
    S -.-> T[Tavily]
    R -.-> B[BeautifulSoup]
```

### Full-stack architecture

```mermaid
flowchart TD
    U[Researcher] --> F[React / Vite workspace]
    F <-->|REST and SSE| A[FastAPI]
    A --> P[Multi-agent research pipeline]
    A --> M[Conversation memory]
    A --> Q[Scoped Q&A]
    A --> E[Report export]
    A --> D[(Turso / libSQL)]
    P --> D
    M --> D
    Q --> D
```

These diagrams describe logical responsibilities; the source code remains authoritative for execution details.

## Features

| Capability | Description |
| :--- | :--- |
| Autonomous research | Coordinated search, reading, writing and critical evaluation |
| Live web discovery | Relevant sources retrieved through Tavily |
| Evidence inspection | Inspect source material, citations and critic feedback |
| Conversational memory | Configurable context window scoped to the active thread |
| Scoped Q&A | Ask follow-up questions about a selected research report |
| Persistent history | Revisit conversations, messages and research executions |
| Conversation management | Create, rename, archive and delete conversations |
| Real-time updates | Supported research progress streamed using SSE |
| Report export | Markdown, Microsoft Word and plain text |
| Customizable workspace | Light, Dark and System modes with independent accent colors |

Recent UI refinements are subject to verification on the current branch.

## Research workspace

| Section | Purpose |
| :--- | :--- |
| Dashboard | Research metrics, active conversation and backend health |
| Research Chat | Start research and ask contextual follow-up questions |
| Knowledge Base | Explore available research knowledge and sources |
| Evidence Inspector | Examine evidence, citations and critic evaluations |
| Retrieval Logs | Inspect available retrieval and execution information |

### Conversation history

Conversations, messages and research runs are persisted in Turso, allowing researchers to revisit earlier work without rerunning the entire pipeline.

<div align="center">
  <img src="docs/diagram/deepweaver_conversation_history.png" alt="Conversation history architecture" width="900" />
</div>

### Conversational memory

Memory supplies relevant previous interactions to the active conversation while preserving thread isolation. The established configuration baseline enables memory with a window of five, thread scope and history summarization disabled.

<div align="center">
  <img src="docs/diagram/deepweaver_message_memory.png" alt="Message memory architecture" width="900" />
</div>

### Scoped question answering

Follow-up questions can use the selected report and its associated evidence instead of automatically launching a new full research execution.

<div align="center">
  <img src="docs/diagram/deepweaver_scoped_qa_architecture.png" alt="Scoped question answering architecture" width="900" />
</div>

### Critic evaluation

| Score | Rating | Indicator |
| :--- | :--- | :--- |
| Below 5 | Very Low | 🔴 Red |
| 5 to below 8 | Moderate | 🟡 Yellow |
| 8 to below 10 | Good | 🔵 Sea Blue |
| 10 | Great | 🟢 Green |

The critic score is an AI-generated quality assessment, not an independent guarantee of factual accuracy.

## Technology stack

| Layer | Technologies |
| :--- | :--- |
| AI orchestration | LangChain, LCEL, large language models |
| Search and extraction | Tavily, BeautifulSoup |
| Backend | Python, FastAPI, Uvicorn |
| Frontend | React, TypeScript, Vite, Tailwind CSS, Lucide React |
| Persistence | Turso, libSQL |
| Communication | REST API, Server-Sent Events |
| Target hosting | Render, Vercel |

## Repository structure

```text
Deep Weaver/
├── backend/
│   └── src/
├── frontend/
├── docs/
│   ├── diagram/
│   │   ├── Concept Diagram.png
│   │   ├── deepweaver_conversation_history.png
│   │   ├── deepweaver_message_memory.png
│   │   └── deepweaver_scoped_qa_architecture.png
│   ├── backend_performance_report.md
│   ├── project_desc.md
│   └── tech_spec.md
└── README.md
```

Selected directories and documentation files are shown; this is not an exhaustive source tree.

## Getting started

### Prerequisites

- Python and Node.js versions compatible with the repository dependency files.
- Turso database credentials, Tavily API credentials and configured LLM provider credentials.
- Git and npm.

### Backend setup

From the repository root, on Windows PowerShell:

```powershell
python -m venv multi-agent-venv
.\multi-agent-venv\Scripts\Activate.ps1
```

Install dependencies from the existing backend requirements file, using its actual location. Configure the backend environment according to the repository configuration. Start the verified ASGI entry point with Uvicorn:

```powershell
python -m uvicorn <actual_module>:app --host 127.0.0.1 --port 8000
```

Replace `<actual_module>` with the actual application import path before running. Port 8000 is illustrative of the observed Vite proxy target; match the configured backend listener and proxy. Keep the backend running in its own terminal.

### Frontend setup

In a separate terminal, from the repository root:

```bash
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173` (or the URL printed by Vite).

### Connectivity checks

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/health
```

Adjust ports to match the running services. Activating the Python environment alone does not start the backend.

## API and persistence

| Known endpoint | Purpose |
| :--- | :--- |
| `GET /api/health` | Backend and available database health |
| `GET /api/conversations` | Conversation retrieval |

The backend also supports conversation lifecycle operations, research execution, memory, scoped Q&A and exports. Consult the running FastAPI OpenAPI schema for exact routes and payloads.

The established logical database tables are `conversations`, `messages` and `research_runs`. See the technical specification for architectural details.

## Performance and verification

The project has previously reported successful backend API integration, memory tests, scoped Q&A checks and frontend integration testing. These are historical development results rather than a current release certification.

For performance measurements and optimization findings, consult the [Backend Performance Report](docs/backend_performance_report.md). No unverified latency or throughput figures are asserted here.

## Deployment

The intended deployment separates the frontend, backend and persistent database.

```mermaid
flowchart LR
    U[Browser] <-->|HTTPS| V[Vercel / Vite]
    U <-->|REST and SSE| R[Render / FastAPI]
    R <--> T[(Turso)]
    R --> L[LLM and search services]
```

| Service | Configuration |
| :--- | :--- |
| Render | Native Python runtime; install existing requirements; start verified Uvicorn entry point on `0.0.0.0:$PORT` |
| Vercel | Frontend root `frontend`; build `npm run build`; output `dist` |
| Turso | Remote database configured through backend environment variables |

No Dockerfile is required unless specialized system dependencies demand containerization. Before release, verify production API routing, CORS, SSE streaming, request timeouts, cold starts, database connectivity and access controls. Keep all private credentials on the backend; Vite client configuration is public.

## Documentation

| Document | Description |
| :--- | :--- |
| [Project Description](docs/project_desc.md) | Project vision, agents and capabilities |
| [Technical Specification](docs/tech_spec.md) | Architecture, contracts, persistence and deployment requirements |
| [Backend Performance Report](docs/backend_performance_report.md) | Backend performance findings |
| [Concept Diagram](docs/diagram/Concept%20Diagram.png) | Multi-agent research concept |
| [Conversation History](docs/diagram/deepweaver_conversation_history.png) | Persistent conversation architecture |
| [Message Memory](docs/diagram/deepweaver_message_memory.png) | Conversational context architecture |
| [Scoped Q&A](docs/diagram/deepweaver_scoped_qa_architecture.png) | Report-scoped question answering architecture |

## Responsible research

Generated reports and critic assessments may contain errors. Inspect original sources and independently verify important claims. Retrieved web content should be treated as untrusted input, and production security controls must be verified before public deployment.

---

<div align="center">

**Deep Weaver**

*From a question to evidence. From evidence to understanding.*

</div>
