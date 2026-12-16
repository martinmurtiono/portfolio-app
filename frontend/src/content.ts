// Edit this file to change what the site shows.

import type { IconName } from './components/Icon'

export type Profile = {
  firstName: string
  lastName: string
  role: string
  location: string
  bio: string
  links: { label: string; href: string; icon: IconName }[]
}

export const profile: Profile = {
  firstName: 'Martin',
  lastName: 'Murtiono',
  role: 'Software Engineer',
  location: 'Austin, TX',
  bio: "I'm a software engineer who likes making tools that help people. I graduated from the University of Texas at Austin, interning at companies such as Indeed and VMware. I've worked on web apps, backend services, cloud infrastructure, and internal tools.",
  links: [
    { label: 'GitHub', href: 'https://github.com/martinmurtiono', icon: 'github' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/martin-murtiono-a95291182/', icon: 'linkedin' }
  ],
}

/** Who runs the site, for the privacy notice and accessibility statement (/privacy, /accessibility). */
export const legal = {
  owner: `${profile.firstName} ${profile.lastName}`,
  location: 'Austin, Texas, United States',
  /** How visitors reach the owner about their data or an accessibility problem. */
  contact: { label: 'a message on LinkedIn', href: 'https://www.linkedin.com/in/martin-murtiono-a95291182/' },
  /** Change this whenever the privacy notice or accessibility statement changes. */
  updated: '16 December 2026',
}

export type Project = {
  name: string
  description: string
  tags: string[]
  href: string
  /** Shows a "Try it out" button that opens the app in a live Android emulator (see features/demo). */
  interactive?: boolean
}

/** URL-safe id for a project, used in /try/<slug>. */
export const projectSlug = (p: Project) => p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

export const projects: Project[] = [
  {
    name: 'GorillaLifts',
    description:
      'An Android workout tracker, built with two teammates: log sets, reps and weight by day, browse an exercise library, and work out one-rep maxes and how to load the bar.',
    tags: ['Kotlin', 'Android', 'Room', 'Jetpack Navigation'],
    href: 'https://github.com/martinmurtiono/GorillaLifts',
    interactive: true,
  },
  {
    name: 'Emulator Orchestrator',
    description:
      'Gives every visitor of this site their own Android phone, streamed into the page: redroid containers managed through Docker, with a warm pool, a queue, session limits and a kiosked app, and screen and input sharing one WebSocket over scrcpy.',
    tags: ['TypeScript', 'Node.js', 'Docker', 'redroid', 'scrcpy', 'WebSockets'],
    href: 'https://github.com/martinmurtiono/emulator-orchestrator',
  },
  {
    name: 'RAG Chatbot',
    description:
      'The self-hosted retrieval-augmented generation service behind the Ask tab: hybrid search (embeddings + BM25 in SQLite), reranking with a relevance gate, and answers streamed from a local Qwen2.5-3B, all running in llama.cpp on the GPU. No hosted AI API.',
    tags: ['Python', 'FastAPI', 'llama.cpp', 'SQLite', 'Docker'],
    href: 'https://github.com/martinmurtiono/rag-chatbot',
  },
  {
    name: 'Portfolio',
    description:
      'This site: a React frontend served by nginx and a Hono backend that relays the live Android demo and enforces the chatbot’s daily question limits.',
    tags: ['React', 'TypeScript', 'Vite', 'Hono', 'nginx', 'Playwright'],
    href: 'https://github.com/martinmurtiono/portfolio-app',
  },
]

export type Experience = { role: string; company: string; period: string; summary: string }

export const experience: Experience[] = [
  {
    role: 'Software Engineering Intern, Enterprise Engage',
    company: 'Indeed',
    period: 'Summer 2022',
    summary:
      "Implemented rate limiting across multiple teams' websites and services, and added dynamic CAPTCHA challenges triggered by bot activity, cutting unwanted scraping and automated traffic by 60%.",
  },
  {
    role: 'Software Engineering Intern, Indeed Passport',
    company: 'Indeed',
    period: 'Summer 2021',
    summary:
      'Built a device management settings page, with the Account Management and Authorization teams, that lets users see their signed-in devices and log out ones they don’t recognize, using React and TypeScript. Also separated UI components from the host web app so features could ship faster.',
  },
  {
    role: 'Software Engineer, Part-Time',
    company: 'GoBubble',
    period: 'Nov 2020 — May 2021',
    summary:
      'Built features and backend API endpoints for a GCP web app at a startup, migrated it to microservices on Google Cloud Run (30% lower operating costs), and added end-to-end integration tests and CI/CD with GitHub Actions.',
  },
  {
    role: 'Software Engineering Intern, VMC Monitoring Team',
    company: 'VMware',
    period: 'Summer 2020',
    summary:
      'Replaced instance-level in-memory caching with a distributed Redis cache to improve scalability and cut memory use, enriched monitoring alerts with more context, and added Slack as an alert notification endpoint.',
  },
  {
    role: 'Software Engineering Intern, Indeed Targeted Ads',
    company: 'Indeed',
    period: 'Summer 2019',
    summary:
      'Built a Jira indexing system that aggregates ticket and issue statuses so teams can follow project progress and velocity, extended its schema for complex SQL queries, and cut index build time by 80%.',
  },
]

export type SkillGroup = { group: string; items: string[] }

export const skills: SkillGroup[] = [
  { group: 'Languages', items: ['TypeScript', 'JavaScript', 'Python', 'Java', 'Kotlin', 'C', 'C++', 'SQL'] },
  { group: 'Frontend', items: ['React', 'HTML', 'CSS', 'Vite'] },
  {
    group: 'Backend',
    items: ['Node.js', 'Hono', 'FastAPI', 'REST APIs', 'WebSockets', 'Redis', 'SQLite', 'Microservices'],
  },
  { group: 'Mobile', items: ['Android', 'Room', 'Jetpack Navigation'] },
  { group: 'AI / LLMs', items: ['RAG', 'llama.cpp', 'Embeddings', 'Reranking', 'Hybrid search'] },
  {
    group: 'Cloud & DevOps',
    items: ['Docker', 'Docker Compose', 'Kubernetes', 'Jenkins', 'GitHub Actions', 'Google Cloud (Cloud Run)', 'nginx'],
  },
  { group: 'Tools & Testing', items: ['Git', 'GitHub', 'Jira', 'Playwright', 'pytest'] },
]

export const tabs = [
  { id: 'projects', label: 'Projects' },
  { id: 'experience', label: 'Experience' },
  { id: 'skills', label: 'Skills' },
  // The chatbot (features/chat): answers questions about you from your documents (../rag-chatbot/knowledge/).
  { id: 'ask', label: 'Ask' },
] as const

/** Questions the chat page suggests before the first one is asked. */
export const suggestedQuestions = [
  'What does Martin do?',
  'What has he built?',
  'What is his professional experience?',
  'What are his hobbies?',
]

export type Tab = (typeof tabs)[number]
export type TabId = Tab['id']

// Full-screen pages, in scroll order. `cmd` is what the command bar types to get there.
export const pages = [{ id: 'home', label: 'Home', cmd: '~' }, ...tabs.map((t) => ({ ...t, cmd: t.id }))] as const
