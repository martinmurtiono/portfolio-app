import { experience } from '../../content'

export function ExperienceSection() {
  return (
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
  )
}
