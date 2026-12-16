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
  bio: 'I design and build reliable, fast software end to end — from backend systems and APIs to interfaces people actually enjoy using.',
  links: [
    { label: 'GitHub', href: 'https://github.com/martinmurtiono', icon: 'github' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/martin-murtiono-a95291182/', icon: 'linkedin' }
  ],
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

// Placeholder content for the tabs below the hero: replace with the real thing.
export const projects: Project[] = [
  {
    name: 'GorillaLifts',
    description:
      'An Android workout tracker: log sets, reps and weight by day, browse an exercise library, and work out one-rep maxes and how to load the bar.',
    tags: ['Kotlin', 'Android', 'Room', 'Jetpack Navigation'],
    href: 'https://github.com/martinmurtiono/GorillaLifts',
    interactive: true,
  },
  {
    name: 'Another project',
    description: 'What you built, the interesting problem, and the result.',
    tags: ['Go', 'PostgreSQL'],
    href: '',
  },
]

export type Experience = { role: string; company: string; period: string; summary: string }

export const experience: Experience[] = [
  {
    role: 'Software Engineer',
    company: 'Company',
    period: '20XX — Present',
    summary: 'What you worked on and the impact it had.',
  },
]

export type SkillGroup = { group: string; items: string[] }

export const skills: SkillGroup[] = [
  { group: 'Languages', items: ['TypeScript', 'Python', 'Go'] },
  { group: 'Frontend', items: ['React', 'CSS', 'Canvas'] },
  { group: 'Backend', items: ['Node.js', 'PostgreSQL', 'Docker'] },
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
  'What are his strongest skills?',
  'What does he do outside work?',
]

export type Tab = (typeof tabs)[number]
export type TabId = Tab['id']

// Full-screen pages, in scroll order. `cmd` is what the command bar types to get there.
export const pages = [{ id: 'home', label: 'Home', cmd: '~' }, ...tabs.map((t) => ({ ...t, cmd: t.id }))] as const
