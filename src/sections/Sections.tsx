import { forwardRef } from 'react'
import { experience, projects, skills, tabs, type TabId } from '../content'
import './sections.css'

export const Sections = forwardRef<HTMLElement, { activeTab: TabId }>(function Sections({ activeTab }, ref) {
  return (
    <section ref={ref} className="sections" aria-label="Details">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab.id}`}
          hidden={activeTab !== tab.id}
          className="sections__panel"
        >
          <h2 className="sections__title">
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
      ))}
    </section>
  )
})
