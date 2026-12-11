import { projects, projectSlug, type Project } from '../../content'
import { useNavActions } from '../navigation/NavContext'
import { TagList } from './TagList'

export function ProjectsSection() {
  return (
    <ul className="cards">
      {projects.map((p) => (
        <ProjectCard key={p.name} project={p} />
      ))}
    </ul>
  )
}

function ProjectCard({ project }: { project: Project }) {
  const { openDemo } = useNavActions()
  return (
    <li className="card">
      <h3>
        {project.href ? (
          <a href={project.href} target="_blank" rel="noreferrer">
            {project.name}
          </a>
        ) : (
          project.name
        )}
      </h3>
      <p>{project.description}</p>
      <TagList tags={project.tags} />
      {project.interactive && (
        <button type="button" className="card__try" onClick={() => openDemo(projectSlug(project))}>
          <span aria-hidden="true">▶ </span>Try it out
        </button>
      )}
    </li>
  )
}
