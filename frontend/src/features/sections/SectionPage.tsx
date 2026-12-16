import type { ComponentType } from 'react'
import { pages, type Tab, type TabId } from '../../content'
import { AskSection } from '../chat/AskSection'
import { CommandBar } from '../navigation/CommandBar'
import { Tabs } from '../navigation/Tabs'
import { ExperienceSection } from './ExperienceSection'
import { ProjectsSection } from './ProjectsSection'
import { SkillsSection } from './SkillsSection'
import './sections.css'

const CONTENT: Record<TabId, ComponentType> = {
  projects: ProjectsSection,
  experience: ExperienceSection,
  skills: SkillsSection,
  ask: AskSection,
}

type Props = {
  tab: Tab
  /** This page's index in `pages`. */
  index: number
}

/** One full-screen section: tabs to the pages above at the top, the command bar and tabs to the pages below at the bottom. */
export function SectionPage({ tab, index }: Props) {
  const Content = CONTENT[tab.id]
  return (
    <section id={tab.id} aria-labelledby={`${tab.id}-title`} className="section">
      <div className="section__top">
        <Tabs from={0} to={index} dir="up" />
      </div>

      {/* Scrolls on its own if the content is taller than the screen. */}
      <div className="section__body" data-scroll>
        <div className="section__inner">
          <h2 id={`${tab.id}-title`} className="section__title" tabIndex={-1} data-page-focus>
            <span aria-hidden="true">// </span>
            {tab.label}
          </h2>
          <Content />
        </div>
      </div>

      <div className="section__bottom">
        <CommandBar className="section__cmd" />
        <Tabs from={index + 1} to={pages.length} dir="down" />
      </div>
    </section>
  )
}
