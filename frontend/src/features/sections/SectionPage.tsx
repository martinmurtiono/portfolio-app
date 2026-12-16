import { useEffect, useRef, useState, type ComponentType, type RefObject } from 'react'
import { pages, type Tab, type TabId } from '../../content'
import { AskSection } from '../chat/AskSection'
import { SiteFooter } from '../legal/SiteFooter'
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
  const bodyRef = useRef<HTMLDivElement>(null)
  const overflows = useOverflows(bodyRef)
  const next = pages[index + 1]
  return (
    <section id={tab.id} aria-labelledby={`${tab.id}-title`} className="section">
      <div className="section__top">
        <Tabs from={0} to={index} dir="up" />
      </div>

      {/* Scrolls on its own if the content is taller than the screen. */}
      <div ref={bodyRef} className="section__body" data-scroll>
        <div className="section__inner">
          <h2 id={`${tab.id}-title`} className="section__title" tabIndex={-1} data-page-focus>
            <span aria-hidden="true">// </span>
            {tab.label}
          </h2>
          <Content />
          {next && (
            // At the end of a section taller than the screen: the scroll that got here stops here (usePageGestures),
            // so say that one more moves on. Always laid out, shown only when the section scrolls, so showing it
            // can't change whether it scrolls. Hidden from screen readers: the tabs below say the same.
            <p className={`section__more${overflows ? ' is-shown' : ''}`} aria-hidden="true">
              <span className="section__more-pointer">Scroll</span>
              <span className="section__more-touch">Swipe</span> again for {next.label}{' '}
              <span className="section__more-arrow">↓</span>
            </p>
          )}
        </div>
      </div>

      <div className="section__bottom">
        <CommandBar className="section__cmd" />
        <Tabs from={index + 1} to={pages.length} dir="down" />
        {/* The last page has no tabs below it: the small print goes there instead. */}
        {index === pages.length - 1 && <SiteFooter />}
      </div>
    </section>
  )
}

/** Whether the element's content is taller than the element, kept up to date as either changes size. */
function useOverflows(ref: RefObject<HTMLElement | null>) {
  const [overflows, setOverflows] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1)
    const ro = new ResizeObserver(check)
    ro.observe(el)
    for (const child of el.children) ro.observe(child)
    check()
    return () => ro.disconnect()
  }, [ref])
  return overflows
}
