import { experience, pages, projects, projectSlug, skills, type TabId } from '../content'
import { CommandBar, Tabs, useNav } from '../nav/nav'
import './sections.css'

/** One full-screen section: tabs to the pages above at the top, the command bar and tabs to the pages below at the bottom. */
export function SectionPage({ index }: { index: number }) {
  const tab = pages[index] as { id: TabId; label: string }
  const { openDemo } = useNav()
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
          {tab.id === 'projects' && (
            <ul className="cards">
              {projects.map((p) => (
                <li key={p.name} className="card">
                  <h3>{p.href ? <a href={p.href} target="_blank" rel="noreferrer">{p.name}</a> : p.name}</h3>
                  <p>{p.description}</p>
                  <ul className="tags">
                    {p.tags.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                  {p.interactive && (
                    <button type="button" className="card__try" onClick={() => openDemo(projectSlug(p))}>
                      <span aria-hidden="true">▶ </span>Try it out
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {tab.id === 'experience' && (
            <ol className="timeline">
              {experience.map((e) => (
                <li key={`${e.company}-${e.period}`} className="card">
                  <p className="timeline__period">{e.period}</p>
                  <h3>
                    {e.role} <span className="timeline__at">@ {e.company}</span>
                  </h3>
                  <p>{e.summary}</p>
                </li>
              ))}
            </ol>
          )}
          {tab.id === 'skills' && (
            <dl className="skills">
              {skills.map((s) => (
                <div key={s.group} className="card">
                  <dt>{s.group}</dt>
                  <dd>
                    <ul className="tags">
                      {s.items.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>

      <div className="section__bottom">
        <CommandBar className="section__cmd" />
        <Tabs from={index + 1} to={pages.length} dir="down" />
      </div>
    </section>
  )
}
