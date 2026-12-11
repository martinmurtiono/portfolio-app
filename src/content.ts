// Edit this file to change what the site shows.

export type IconName = 'github' | 'linkedin' | 'mail'

export const profile = {
  firstName: 'Martin',
  lastName: 'Murtiono',
  role: 'Software Engineer',
  location: 'Austin, TX',
  bio: 'I design and build reliable, fast software end to end — from backend systems and APIs to interfaces people actually enjoy using.',
  links: [{ label: 'GitHub', href: 'https://github.com/martinmurtiono', icon: 'github' as IconName }],
}

export type Project = {
  name: string
  description: string
  tags: string[]
  href: string
  /** Shows a "Try it out" button that opens the app in a live Android emulator (see src/demo). */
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

export const experience = [
  {
    role: 'Software Engineer',
    company: 'Company',
    period: '20XX — Present',
    summary: 'What you worked on and the impact it had.',
  },
]

export const skills = [
  { group: 'Languages', items: ['TypeScript', 'Python', 'Go'] },
  { group: 'Frontend', items: ['React', 'CSS', 'Canvas'] },
  { group: 'Backend', items: ['Node.js', 'PostgreSQL', 'Docker'] },
]

export const tabs = [
  { id: 'projects', label: 'Projects' },
  { id: 'experience', label: 'Experience' },
  { id: 'skills', label: 'Skills' },
] as const

export type TabId = (typeof tabs)[number]['id']

// Full-screen pages, in scroll order. `cmd` is what the command bar types to get there.
export const pages = [{ id: 'home', label: 'Home', cmd: '~' }, ...tabs.map((t) => ({ ...t, cmd: t.id }))] as const
