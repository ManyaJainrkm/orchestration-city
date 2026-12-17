# Brief: repository concert halls and interior exploration

Manya's brief of December 17, kept in her words. Only the dashes are changed to colons, per the docs rule. Where this brief and PLAN section 11 differ, this brief wins unless PLAN 11 records a reason and Manya has agreed. Storyboards (local only, not committed): `references/interiors/`.

## Three things she insists on

- **The conductor must actually conduct the generated music.** Don't animate a random baton. Synchronize it to the score's tempo, section entrances and transitions.
- **The modules must be selectable.** The visitor should be able to hear the backend independently, for example, and understand which actual files it represents.
- **Real engineering evidence must be accessible.** The hall should lead to source code, architecture diagrams, demos and GitHub links. The experience cannot stop at pretty music.

And, from the same day: we need the stroll option eventually; that's the point of it being a city.

---

ADDITIONAL SPECIFICATION: REPOSITORY CONCERT HALLS & INTERIOR EXPLORATION

Orchestration City | Interior Environment Design

This section extends the existing Orchestration City visual and animation brief. All interior environments must maintain exactly the same colourful, atmospheric retro pixel-art aesthetic as the exterior city reference images.

## 1. The transition from street to concert hall

When a visitor approaches a repository building and chooses to enter, create a smooth transition from the exterior street into the interior.

The experience should feel like entering a grand Parisian opera house.

Show:

- Large wooden entrance doors opening.
- Warm golden light spilling onto the pavement.
- A short entrance corridor with framed project artwork.
- Ornamental columns, chandeliers and velvet curtains.
- A gradual reveal of the grand auditorium.
- The repository's name displayed prominently above the stage.

The camera should move naturally from the exterior into the auditorium without abruptly switching to an unrelated scene.

The visitor should be able to remain in the hall, walk around, approach the orchestra and inspect different sections.

## 2. The grand auditorium

The main interior should be a beautiful, ornate, Parisian concert hall.

Use:

- Burgundy and dark-plum velvet curtains.
- Gilded architectural decorations.
- Large chandeliers.
- Curved balconies and multiple seating levels.
- Decorative ceiling panels.
- Arched windows.
- Warm theatrical lighting.
- Wooden flooring and a raised stage.
- Decorative musical motifs incorporated into the architecture.

The visual style should remain pixelated, colourful and detailed.

The auditorium should feel grand but slightly whimsical, like an elaborate environment from a beloved retro adventure game.

The stage must be the main focal point.

The visitor should immediately understand that the orchestra is the central attraction.

## 3. The repository as an orchestra

Every repository has its own performance.

Display the repository name above the stage, together with a short description.

The orchestra represents the actual structure of that repository.

The main stage should be divided into visually distinct musical sections.

For example:

- Frontend: strings.
- Backend: brass or woodwinds.
- Data processing: piano and melodic instruments.
- Infrastructure: percussion.
- Supporting modules: additional musical sections.

These assignments are illustrative. The actual mapping should be generated deterministically by the application's code-analysis and music-generation system.

Do not randomly assign instruments to modules without a consistent mapping.

Each section should have its own group of pixel-art musicians, instruments and musical motifs.

## 4. Representing modules and files

Do not create one musician for every source file or function. Large repositories could otherwise produce overcrowded and unreadable stages.

Instead, use a hierarchy:

Repository → Major modules/packages → Submodules → Files → Functions.

Major modules are represented by orchestra sections.

Individual files and functions are revealed progressively when the visitor selects a section.

Clicking a module should highlight the corresponding musicians and smoothly move the camera closer to that part of the stage.

The visitor should be able to:

- Select a module.
- Listen to its individual musical layer.
- Solo or mute the section.
- View its files.
- Inspect important functions.
- See dependencies and relationships.
- Open the relevant GitHub source.

When a section is selected, visually distinguish it from the rest of the orchestra without making the other musicians disappear.

## 5. The conductor

Place a conductor at the centre of the stage, facing the musicians.

The conductor symbolizes the coordination of the repository's modules.

Give the conductor simple, expressive pixel-art animations:

- Raising the baton.
- Beginning the performance.
- Conducting different sections.
- Responding to changes in musical intensity.
- Completing the performance.

The conductor's movements should be synchronized with the generated score.

When the entire repository plays, the conductor coordinates the full orchestra.

When a visitor solos a module, the relevant section should become prominent.

When the visitor pauses playback, the orchestra should respond appropriately.

Do not make the conductor a decorative character with no relationship to the actual playback system.

## 6. Interactive module gallery

Along the left and right sides of the auditorium, incorporate elegant framed panels.

These are the Module Gallery.

Each panel represents a major repository component.

For example:

FRONTEND

- UI components.
- Pages.
- Client-side logic.
- Routing.

BACKEND

- API endpoints.
- Controllers.
- Business logic.
- Services.

DATA

- Processing pipelines.
- Storage.
- Database models.
- Retrieval components.

INFRASTRUCTURE

- Docker.
- Kubernetes.
- CI/CD.
- Deployment configuration.

The exact categories must be generated from the repository's actual structure.

When the visitor approaches or selects a panel, display an information interface in the same retro pixel-art visual language.

The interface should reveal the corresponding module without overwhelming the main auditorium.

## 7. Project details panel

Every concert hall should have a dedicated project-information interface.

Display relevant information such as:

- Repository name.
- Project description.
- Programming languages.
- Frameworks and technologies.
- Repository URL.
- Recent commit activity.
- Open pull requests.
- Issues.
- CI/CD status.
- Latest successful or failed checks.
- Project documentation.
- Available demonstrations.

Use a dark plum or burgundy interface with warm golden borders, pixel-art icons and clear typography.

The panel should feel like a natural part of the game environment rather than a modern dashboard pasted over it.

Important: all displayed project facts must come from actual GitHub data or verified repository analysis. Use clearly identified placeholders during prototyping.

## 8. GitHub activity and commit timeline

Create a dedicated display inside the hall that communicates the repository's recent activity.

Possible elements:

- A pixel-art contribution/activity heatmap.
- A recent commits timeline.
- Open pull request indicators.
- Outstanding issues.
- CI status.
- Release information.

The timeline should be interactive.

Selecting a commit can reveal:

- Commit message.
- Date.
- Author, where available.
- Associated files.
- Relevant GitHub link.

Do not treat activity volume as a direct measure of software quality.

Keep the display visually interesting but compact.

## 9. Architecture gallery

Include a smaller exhibition area or side room within the repository hall.

This is where visitors can inspect how the project works.

Possible displays:

- System architecture diagrams.
- Module dependency graphs.
- API interaction diagrams.
- Database relationships.
- Deployment architecture.
- Data-processing pipelines.

Use pixel-art-inspired diagrams, miniature buildings, connected pathways and animated lines.

Where modules depend on each other, show the actual relationship through visible connections.

The connections must reflect verified static analysis, dependency metadata or explicit documentation.

Do not invent architectural relationships simply to make the diagrams look interesting.

Selecting an architectural component should highlight the corresponding orchestra section and reveal its supporting project files.

## 10. Live demo and GitHub access

Give each repository hall a small demonstration area.

It can include:

- A screen showing project screenshots.
- A playable demo where technically possible.
- A video preview.
- A link to the live deployment.
- A link to the GitHub repository.
- Documentation access.

This section should allow recruiters to move from the musical representation to actual evidence of engineering work.

Do not make the visitor search through the city to find the real project.

## 11. Orchestra playback controls

Provide a consistent set of playback controls.

Include:

- Play.
- Pause.
- Restart.
- Volume.
- Solo selected section.
- Mute selected section.
- Return to full orchestra.

A visitor must be able to understand which module is playing.

Audio should start only through an appropriate user interaction.

When switching between sections, use smooth musical transitions rather than abruptly cutting audio.

Playback should remain synchronized with the conductor's movements and relevant stage lighting.

## 12. Visual and camera interactions

Support several interior viewpoints:

A. Auditorium overview: camera at the back of the hall, showing the stage and seating.
B. Stage view: closer view of the conductor and full orchestra.
C. Section view: camera focuses on a selected module.
D. Balcony view: elevated view of the auditorium.
E. Gallery view: close-up of the information displays.
F. Exit view: camera moves back towards the entrance, returning the visitor to the city.

Use smooth camera movement and preserve orientation.

The visitor should never feel trapped in a forced cinematic animation.

Provide a clear exit interaction.

## 13. Repository health and musical behaviour

The concert hall should reflect the repository's actual status.

Examples:

Passing CI:

- Warm, stable stage lighting.
- Normal orchestra performance.

Failing CI:

- Affected musical section may become dissonant or stop.
- Warning lights appear.
- A status indicator appears above the affected section.

No CI configured:

- Clearly indicate that CI is not configured.
- Do not portray the absence of CI as a failure.

Stale or unavailable data:

- Display an explicit status.
- Do not pretend that the repository is currently healthy or unhealthy without evidence.

Merged pull request:

- The relevant notification disappears.
- A musical transition can resolve.

The musical behaviour must be driven by the actual score and GitHub state.

## 14. Design consistency

All repository halls should share the same fundamental architectural language.

However, allow subtle variations based on repository identity.

For example:

- Research repositories can use more academic interiors.
- AI projects can have observatory-inspired decoration.
- Product repositories can have more modern theatrical interiors.
- Infrastructure repositories can use industrial musical motifs.

Do not build an entirely different visual style for every repository.

The halls must feel like different venues inside one coherent city.

## 15. Important implementation principles

- Keep all text and data interfaces readable.
- Do not bake dynamic text into environmental textures.
- Use separate UI elements for repository information.
- Do not create musicians for every individual source file.
- Avoid excessive visual effects that obscure the orchestra.
- Ensure selected sections remain identifiable without audio.
- Keep the world performant on ordinary laptops.
- Use reusable architectural and musician assets.
- Load complex interior details only when required.
- Preserve the same art direction between exterior and interior scenes.

## Final experience

The visitor should feel as though they have entered a grand concert hall to watch an actual software project perform.

They should first appreciate the orchestra, then discover the architecture behind it, then inspect real source-code evidence and project demonstrations.

The orchestra is the emotional and visual experience.

The repository information is the technical substance.

Both must work together.

The goal is not simply to put musicians inside a building. It is to make the software architecture itself feel like an orchestra.
